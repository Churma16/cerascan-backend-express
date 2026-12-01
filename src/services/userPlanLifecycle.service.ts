import { Transaction } from "sequelize";
import sequelize from "../config/database";
import type { User, Subscription, UserQuotaModel } from "../models";
import { planRepository, PlanRepository } from "../repositories/plan.repository";
import { userRepository, UserRepository } from "../repositories/user.repository";
import { subscriptionRepository, SubscriptionRepository } from "../repositories/subscription.repository";
import { quotaLedgerRepository, QuotaLedgerRepository } from "../repositories/quotaLedger.repository";
import { quotaService } from "./quota.service";
import { log } from "../utils/logger.util";

export interface AssignPlanOptions {
    acquisitionMethod?: string;
    note?: string;
    customDurationDays?: number;
    transaction?: Transaction;
    orderId?: string;
}

export class UserPlanLifecycleService {
    private static planRepo: PlanRepository = planRepository;
    private static userRepo: UserRepository = userRepository;
    private static subRepo: SubscriptionRepository = subscriptionRepository;
    private static quotaLedgerRepo: QuotaLedgerRepository = quotaLedgerRepository;

    /**
     * Menetapkan atau memperbarui paket pengguna (Free, Pro, Enterprise).
     * Mengelola sinkronisasi atomik pada:
     * 1. Tabel users (plan_id)
     * 2. Tabel subscriptions (membatalkan subscription lama, membuat subscription aktif baru)
     * 3. Delegasi kuota ke QuotaService (DB + Redis + Socket live broadcast)
     *
     * @param userId - ID pengguna.
     * @param planId - ID paket langganan tujuan.
     * @param options - Opsi tambahan (metode akuisisi, catatan, durasi kustom, transaksi, orderId).
     * @returns Objek berisi entitas user, subscription baru, userQuota, dan sisa kuota awal.
     * @throws Error jika paket atau pengguna tidak ditemukan.
     */
    static async assignPlan(
        userId: number,
        planId: number,
        options: AssignPlanOptions = {}
    ): Promise<{
        user: User;
        subscription: Subscription;
        userQuota: UserQuotaModel;
        remainingQuota: number;
    }> {
        const isExternalTransaction = !!options.transaction;
        const transactionInstance = options.transaction || (await sequelize.transaction());

        try {
            const selectedPlan = await this.planRepo.findByPk(planId, transactionInstance);

            if (!selectedPlan) {
                throw new Error(`Plan dengan ID ${planId} tidak ditemukan.`);
            }

            const isFreePlan = selectedPlan.id === 1;

            const user = await this.userRepo.findByPk(userId, transactionInstance);

            if (!user) {
                throw new Error(`Pengguna dengan ID ${userId} tidak ditemukan.`);
            }

            user.plan_id = selectedPlan.id;
            await this.userRepo.save(user, transactionInstance);

            const durationDays = options.customDurationDays || selectedPlan.duration_days || 30;
            const startDate = new Date();
            const endDate = new Date();
            endDate.setDate(endDate.getDate() + durationDays);

            await this.subRepo.cancelActiveSubscriptionsByUserId(userId, transactionInstance);

            const newSubscription = await this.subRepo.create(
                {
                    user_id: userId,
                    plan_id: selectedPlan.id,
                    status: 'active',
                    start_date: startDate,
                    end_date: endDate,
                    acquisition_method: options.acquisitionMethod || (isFreePlan ? 'free_registration' : 'midtrans_payment'),
                    note: options.note || (isFreePlan ? 'Default free plan' : 'Paid subscription plan'),
                },
                transactionInstance
            );

            const ledgerTransactionId = options.orderId || `SUB-${userId}-${selectedPlan.id}-${Date.now()}`;
            await this.quotaLedgerRepo.create(
                {
                    transaction_id: ledgerTransactionId,
                    user_id: userId,
                    type: "GRANT",
                    amount: selectedPlan.scan_quota,
                    reference_id: options.orderId || null
                },
                transactionInstance
            );

            const userQuota = await quotaService.initializeUserQuota({
                userId,
                totalQuota: selectedPlan.scan_quota,
                nextResetDate: endDate,
                transaction: transactionInstance
            });

            if (!isExternalTransaction) {
                await transactionInstance.commit();
            }

            const initialRemainingQuota = selectedPlan.scan_quota;

            log.success(
                'UserPlanService',
                `Plan ${selectedPlan.name} (ID: ${selectedPlan.id}) berhasil diberikan kepada User ID ${userId}.`
            );

            return {
                user,
                subscription: newSubscription,
                userQuota,
                remainingQuota: initialRemainingQuota,
            };
        } catch (error) {
            if (!isExternalTransaction) {
                await transactionInstance.rollback();
            }
            throw error;
        }
    }

    /**
     * Mereset penggunaan kuota user kembali ke 0 via QuotaService.
     *
     * @param userId - ID pengguna.
     * @param transaction - Transaksi database opsional.
     * @returns Entitas kuota pengguna yang telah direset.
     */
    static async resetQuota(userId: number, transaction?: Transaction): Promise<UserQuotaModel> {
        return await quotaService.resetQuota(userId, transaction);
    }

    /**
     * Menyesuaikan total kuota user secara kustom via QuotaService.
     *
     * @param userId - ID pengguna.
     * @param newTotalQuota - Nilai total kuota baru.
     * @param newNextResetDate - Tanggal reset kuota berikutnya (opsional).
     * @param transaction - Transaksi database opsional.
     * @returns Entitas kuota pengguna yang telah diperbarui.
     */
    static async updateCustomQuota(
        userId: number,
        newTotalQuota: number,
        newNextResetDate?: Date,
        transaction?: Transaction
    ): Promise<UserQuotaModel> {
        return await quotaService.updateCustomQuota(userId, newTotalQuota, newNextResetDate, transaction);
    }

    /**
     * Menjalankan evaluasi berkala untuk langganan yang telah habis masa berlakunya.
     * Mengembalikan user berbayar yang kedaluwarsa ke Free Plan secara otomatis,
     * serta mereset kuota bulanan untuk pengguna Free Plan.
     *
     * @param referenceDate - Tanggal acuan pengecekan kedaluwarsa (default: waktu saat ini).
     * @returns Jumlah pengguna berbayar yang diturunkan ke Free Plan.
     */
    static async downgradeExpiredUsers(referenceDate: Date = new Date()): Promise<number> {
        const expiredSubscriptions = await this.subRepo.findExpiredActive(referenceDate);

        let downgradedCount = 0;

        for (const subscription of expiredSubscriptions) {
            if (subscription.plan_id > 1) {
                try {
                    await this.assignPlan(subscription.user_id, 1, {
                        acquisitionMethod: 'cron_expired_downgrade',
                        note: 'Otomatis diturunkan ke Free Plan karena masa aktif habis',
                    });
                    downgradedCount++;
                    log.info(
                        'UserPlanService',
                        `User ID ${subscription.user_id} otomatis di-downgrade ke Free Plan karena masa aktif habis.`
                    );
                } catch (downgradeError) {
                    log.error(
                        'UserPlanService',
                        `Gagal melakukan downgrade otomatis untuk user ${subscription.user_id}:`,
                        downgradeError
                    );
                }
            } else {
                try {
                    await this.resetQuota(subscription.user_id);
                    const updatedEndDate = new Date(referenceDate);
                    updatedEndDate.setDate(updatedEndDate.getDate() + 30);
                    subscription.end_date = updatedEndDate;
                    await this.subRepo.save(subscription);
                } catch (freeResetError) {
                    log.error(
                        'UserPlanService',
                        `Gagal mereset kuota bulanan Free Plan untuk user ${subscription.user_id}:`,
                        freeResetError
                    );
                }
            }
        }

        return downgradedCount;
    }
}
