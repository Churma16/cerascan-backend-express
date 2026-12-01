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
     * Extracts `userId` and `planId` from an `orderId` string formatted as `ORDER-<userId>-<planId>-<timestamp>`.
     *
     * @param orderId - Midtrans order ID.
     * @returns Object with `userId` and `planId`, or `null` values if the format is invalid.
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
     * Creates a Midtrans checkout transaction for a subscription plan,
     * records a `pending` payment in the database, and returns the Snap token and redirect URL.
     *
     * @param userId - ID of the user making the payment.
     * @param planId - ID of the subscription plan being purchased.
     * @returns Midtrans Snap token and redirect URL.
     * @throws Error if the user or plan is not found.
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
     * Verifies a Midtrans webhook notification and publishes a `payment.success`
     * or `payment.failed` event to RabbitMQ.
     *
     * @param notificationPayload - Raw webhook notification payload from Midtrans.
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
     * Processes a successful payment event from the queue idempotently,
     * updates the payment record in the database, and activates the user's plan.
     *
     * @param eventData - Payment event data from RabbitMQ.
     * @throws Error if the `orderId` format is invalid or the database transaction fails.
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
                const expectedAmount = Number(paymentRecord.amount);
                const paidAmount = Number(eventData.amount);
                if (Number.isFinite(expectedAmount) && (!Number.isFinite(paidAmount) || paidAmount < expectedAmount)) {
                    throw new Error(
                        `Nominal pembayaran tidak sesuai untuk Order ID ${eventData.orderId}: diterima ${eventData.amount}, diharapkan ${paymentRecord.amount}`
                    );
                }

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
     * Fetches all payment records ordered by newest first.
     *
     * @returns List of all payment entities.
     */
    async getAllPayments(): Promise<Payment[]> {
        return await this.paymentRepo.findAll({
            order: [["created_at", "DESC"]]
        });
    }

    /**
     * Fetches all payment records for a user.
     *
     * @param userId - User ID.
     * @returns List of payment entities belonging to the user.
     */
    async getPaymentsByUserId(userId: number): Promise<Payment[]> {
        return await this.paymentRepo.findByUserId(userId);
    }

    /**
     * Fetches a single payment record by ID.
     *
     * @param id - Payment record ID.
     * @returns Payment entity, or `null` if not found.
     */
    async getPaymentById(id: number): Promise<Payment | null> {
        return await this.paymentRepo.findById(id);
    }

    /**
     * Fetches a single payment record by `orderId`.
     *
     * @param orderId - Midtrans order ID.
     * @returns Payment entity, or `null` if not found.
     */
    async getPaymentByOrderId(orderId: string): Promise<Payment | null> {
        return await this.paymentRepo.findByOrderId(orderId);
    }

    /**
     * Creates a payment record directly in the database.
     *
     * @param payload - Payment attributes to create.
     * @returns Newly created payment entity.
     */
    async createPayment(payload: CreationAttributes<Payment>): Promise<Payment> {
        return await this.paymentRepo.create(payload);
    }

    /**
     * Updates a payment's status by record ID.
     *
     * @param id - Payment record ID.
     * @param status - New payment status.
     * @returns `true` if any row was updated.
     */
    async updatePaymentStatus(id: number, status: string): Promise<boolean> {
        const affectedRows = await this.paymentRepo.update(id, { status: status as any });
        return affectedRows > 0;
    }

    /**
     * Deletes a payment record by ID.
     *
     * @param id - Payment record ID.
     * @returns `true` if deleted.
     */
    async deletePayment(id: number): Promise<boolean> {
        return await this.paymentRepo.destroy(id);
    }

    /**
     * Calculates revenue and transaction count KPIs for the current month
     * compared against the previous month.
     *
     * @returns Revenue total, growth percentage, and transaction counts.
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
     * Sends a payment confirmation email to the user for the given `orderId`.
     *
     * @param orderId - Midtrans order ID.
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
