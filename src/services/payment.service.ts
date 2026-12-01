import { CreationAttributes } from "sequelize";
import sequelize from "../config/database";
import { MidtransClient } from "../clients/midtrans.client";
import { EmailService } from "../clients/email.client";
import { paymentRepository, PaymentRepository } from "../repositories/payment.repository";
import { userRepository, UserRepository } from "../repositories/user.repository";
import { planRepository, PlanRepository } from "../repositories/plan.repository";
import { RabbitmqPublisher } from "../transport/rabbitmq/infrastructure/rabbitmq.publisher";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import type { Payment } from "../models";
import type { PaymentAttributes } from "../models/payment.model";
import { log } from "../utils/logger.util";

export interface CreateCheckoutResult {
    token: string;
    redirect_url: string;
}

export interface PaymentKpiResult {
    revenue: {
        total: number;
        growth_percentage: number;
        is_positive: boolean;
    };
    payments: {
        successful: number;
        pending: number;
    };
}

export class PaymentService {
    private paymentRepo: PaymentRepository;
    private userRepo: UserRepository;
    private planRepo: PlanRepository;

    constructor(
        paymentRepo: PaymentRepository = paymentRepository,
        userRepo: UserRepository = userRepository,
        planRepo: PlanRepository = planRepository
    ) {
        this.paymentRepo = paymentRepo;
        this.userRepo = userRepo;
        this.planRepo = planRepo;
    }

    /**
     * Mengekstrak `userId` dan `planId` dari string `orderId` berformat `ORDER-<userId>-<planId>-<timestamp>`.
     *
     * @param orderId - ID pesanan Midtrans.
     * @returns Objek berisi `userId` dan `planId`, atau `null` jika format tidak sesuai.
     */
    private parseOrderId(orderId: string): { userId: number | null; planId: number | null } {
        const parts = orderId.split("-");
        if (parts.length >= 3) {
            const userId = parseInt(parts[1], 10);
            const planId = parseInt(parts[2], 10);
            return {
                userId: isNaN(userId) ? null : userId,
                planId: isNaN(planId) ? null : planId
            };
        }
        return { userId: null, planId: null };
    }

    /**
     * Membuat transaksi checkout Midtrans untuk pembelian paket langganan,
     * mencatat transaksi berstatus `pending` di database, dan mengembalikan token serta URL redirect.
     *
     * @param userId - ID pengguna yang melakukan pembayaran.
     * @param planId - ID paket langganan yang dibeli.
     * @returns Token Snap dan URL redirect pembayaran Midtrans.
     * @throws Error jika pengguna atau paket tidak ditemukan.
     */
    async createCheckoutTransaction(userId: number, planId: number): Promise<CreateCheckoutResult> {
        const user = await this.userRepo.findById(userId);
        if (!user) {
            throw new Error("User tidak ditemukan");
        }

        const selectedPlan = await this.planRepo.findByPk(planId);
        if (!selectedPlan) {
            throw new Error(`Plan dengan ID ${planId} tidak ditemukan`);
        }

        const secureAmount = selectedPlan.price;
        const orderId = `ORDER-${userId}-${planId}-${Date.now()}`;

        await this.paymentRepo.create({
            user_id: userId,
            plan_id: planId,
            order_id: orderId,
            amount: secureAmount,
            status: "pending"
        });

        const transactionParameter = {
            transaction_details: {
                order_id: orderId,
                gross_amount: secureAmount
            },
            item_details: [{
                id: selectedPlan.id,
                price: secureAmount,
                quantity: 1,
                name: selectedPlan.name
            }],
            customer_details: {
                first_name: `User ID: ${userId}`,
                email: user.email
            }
        };

        const midtransTransaction = await MidtransClient.createTransaction(transactionParameter);

        return {
            token: midtransTransaction.token,
            redirect_url: midtransTransaction.redirect_url
        };
    }

    /**
     * Memverifikasi notifikasi webhook dari Midtrans dan meneruskan event
     * `payment.success` atau `payment.failed` ke RabbitMQ.
     *
     * @param notificationPayload - Payload mentah notifikasi webhook dari Midtrans.
     */
    async handleMidtransWebhook(notificationPayload: any): Promise<void> {
        const statusResponse = await MidtransClient.verifyNotification(notificationPayload);

        const orderId = statusResponse.order_id;
        const transactionStatus = statusResponse.transaction_status;
        const fraudStatus = statusResponse.fraud_status;
        const transactionId = statusResponse.transaction_id;
        const amount = statusResponse.gross_amount;
        const paymentType = statusResponse.payment_type;
        const isSuccess = (transactionStatus === "capture" || transactionStatus === "settlement") &&
                          (fraudStatus === "accept" || !fraudStatus);

        if (isSuccess) {
            await RabbitmqPublisher.publishEvent("payment.success", {
                orderId,
                transactionId,
                amount,
                payment_type: paymentType,
                status: transactionStatus,
                timestamp: new Date().toISOString()
            });
            return;
        }

        if (["deny", "cancel", "expire"].includes(transactionStatus)) {
            await RabbitmqPublisher.publishEvent("payment.failed", {
                orderId,
                transactionId,
                status: transactionStatus,
                timestamp: new Date().toISOString()
            });
            return;
        }
    }

    /**
     * Memproses event pembayaran sukses dari antrean secara idempoten,
     * memperbarui status pembayaran di database, dan mengaktifkan paket pengguna.
     *
     * @param eventData - Data event pembayaran dari RabbitMQ.
     * @throws Error jika format `orderId` tidak valid atau transaksi database gagal.
     */
    async processPaymentWebhookEvent(eventData: any): Promise<void> {
        if (!eventData || !eventData.orderId) {
            log.error("PaymentWebhook", "Payload webhook tidak memiliki orderId");
            return;
        }

        const { userId, planId } = this.parseOrderId(eventData.orderId);

        if (!userId || !planId) {
            throw new Error(`Format order ID tidak valid: ${eventData.orderId}`);
        }

        const dbTransaction = await sequelize.transaction();

        try {
            const lockOption = (dbTransaction as any).LOCK?.UPDATE ?? true;
            let paymentRecord = await this.paymentRepo.findByOrderId(eventData.orderId, {
                transaction: dbTransaction,
                lock: lockOption
            });

            if (paymentRecord && (paymentRecord.status === "settlement" || paymentRecord.status === "capture")) {
                await dbTransaction.commit();
                log.info("PaymentWebhook", `Order ID ${eventData.orderId} sudah pernah diproses (Idempotent).`);
                return;
            }

            const targetStatus = (eventData.status === "capture" || eventData.status === "settlement")
                ? eventData.status
                : "settlement";

            if (!paymentRecord) {
                paymentRecord = await this.paymentRepo.create(
                    {
                        user_id: userId,
                        plan_id: planId,
                        order_id: eventData.orderId,
                        transaction_id: eventData.transactionId,
                        amount: eventData.amount,
                        payment_type: eventData.payment_type,
                        status: targetStatus
                    },
                    dbTransaction
                );
            } else {
                paymentRecord.status = targetStatus;
                paymentRecord.transaction_id = eventData.transactionId || paymentRecord.transaction_id;
                paymentRecord.payment_type = eventData.payment_type || paymentRecord.payment_type;
                paymentRecord.amount = eventData.amount || paymentRecord.amount;
                await this.paymentRepo.save(paymentRecord, dbTransaction);
            }

            await UserPlanLifecycleService.assignPlan(userId, planId, {
                acquisitionMethod: eventData.payment_type || "midtrans_payment",
                note: `Pembayaran terverifikasi Midtrans. Order ID: ${eventData.orderId}`,
                transaction: dbTransaction,
                orderId: eventData.orderId
            });

            await dbTransaction.commit();
            log.success("PaymentWebhook", `Order ID ${eventData.orderId} berhasil diproses dan disinkronkan.`);
        } catch (error) {
            await dbTransaction.rollback();
            log.error("PaymentWebhook", `Gagal memproses webhook pembayaran untuk Order ID ${eventData.orderId}:`, error);
            throw error;
        }
    }

    /**
     * Mengambil seluruh riwayat transaksi pembayaran diurutkan dari yang terbaru.
     *
     * @returns Daftar seluruh entitas pembayaran.
     */
    async getAllPayments(): Promise<Payment[]> {
        return await this.paymentRepo.findAll({
            order: [["created_at", "DESC"]]
        });
    }

    /**
     * Mengambil daftar transaksi pembayaran milik seorang pengguna.
     *
     * @param userId - ID pengguna.
     * @returns Daftar entitas pembayaran milik pengguna tersebut.
     */
    async getPaymentsByUserId(userId: number): Promise<Payment[]> {
        return await this.paymentRepo.findByUserId(userId);
    }

    /**
     * Mengambil detail satu pembayaran berdasarkan ID record.
     *
     * @param id - ID record pembayaran.
     * @returns Entitas pembayaran, atau `null` jika tidak ditemukan.
     */
    async getPaymentById(id: number): Promise<Payment | null> {
        return await this.paymentRepo.findById(id);
    }

    /**
     * Mengambil detail satu pembayaran berdasarkan `orderId`.
     *
     * @param orderId - ID pesanan Midtrans.
     * @returns Entitas pembayaran, atau `null` jika tidak ditemukan.
     */
    async getPaymentByOrderId(orderId: string): Promise<Payment | null> {
        return await this.paymentRepo.findByOrderId(orderId);
    }

    /**
     * Membuat record pembayaran baru secara langsung di database.
     *
     * @param payload - Data atribut pembayaran yang akan dibuat.
     * @returns Entitas pembayaran yang baru dibuat.
     */
    async createPayment(payload: CreationAttributes<Payment>): Promise<Payment> {
        return await this.paymentRepo.create(payload);
    }

    /**
     * Memperbarui status pembayaran berdasarkan ID record.
     *
     * @param id - ID record pembayaran.
     * @param status - Status pembayaran baru.
     * @returns `true` jika ada baris yang diperbarui.
     */
    async updatePaymentStatus(id: number, status: string): Promise<boolean> {
        const affectedRows = await this.paymentRepo.update(id, { status: status as any });
        return affectedRows > 0;
    }

    /**
     * Menghapus record pembayaran berdasarkan ID.
     *
     * @param id - ID record pembayaran.
     * @returns `true` jika berhasil dihapus.
     */
    async deletePayment(id: number): Promise<boolean> {
        return await this.paymentRepo.destroy(id);
    }

    /**
     * Menghitung ringkasan KPI pendapatan dan jumlah transaksi bulan ini
     * dibandingkan dengan bulan sebelumnya.
     *
     * @returns Data KPI pendapatan, persentase pertumbuhan, dan jumlah transaksi.
     */
    async getPaymentKpi(): Promise<PaymentKpiResult> {
        const now = new Date();
        const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

        const thisMonthKpi = await this.paymentRepo.getMonthlyRevenueStats(startOfThisMonth);
        const lastMonthKpi = await this.paymentRepo.getMonthlyRevenueStats(startOfLastMonth, startOfThisMonth);

        const currentRevenue = thisMonthKpi.total_revenue;
        const lastRevenue = lastMonthKpi.total_revenue;
        const successfulTrx = thisMonthKpi.successful_trx;
        const pendingTrx = thisMonthKpi.pending_trx;

        let growthPercentage = 0;
        if (lastRevenue > 0) {
            growthPercentage = ((currentRevenue - lastRevenue) / lastRevenue) * 100;
        } else if (currentRevenue > 0) {
            growthPercentage = 100;
        }

        return {
            revenue: {
                total: currentRevenue,
                growth_percentage: parseFloat(growthPercentage.toFixed(1)),
                is_positive: growthPercentage >= 0
            },
            payments: {
                successful: successfulTrx,
                pending: pendingTrx
            }
        };
    }
    /**
     * Mengirim email konfirmasi pembayaran kepada pengguna berdasarkan `orderId`.
     *
     * @param orderId - ID pesanan Midtrans.
     */
    async sendPaymentConfirmationEmail(orderId: string): Promise<void> {
        try {
            const { userId, planId } = this.parseOrderId(orderId);
            if (!userId || !planId) {
                log.error("PaymentService", `Invalid orderId format for payment email: ${orderId}`);
                return;
            }

            const user = await this.userRepo.findByPk(userId);
            if (!user) throw new Error(`User ID ${userId} tidak ditemukan`);

            const plan = await this.planRepo.findByPk(planId);
            const planName = plan ? plan.name : "Premium";
            const planPrice = plan ? plan.price : 5000;

            await EmailService.sendPaymentEmail({
                toEmail: user.email,
                fullName: user.full_name,
                orderId,
                planName,
                planPrice
            });
        } catch (error) {
            log.error("PaymentService", `Failed to prepare payment email for order ${orderId}`, error);
        }
    }
}

export const paymentService = new PaymentService();
