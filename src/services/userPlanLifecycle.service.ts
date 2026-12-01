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
     * Assigns or updates a user's subscription plan (Free, Pro, Enterprise).
     * Atomically updates:
     * 1. `users` table (`plan_id`)
     * 2. `subscriptions` table (cancels active subscriptions, creates a new active one)
     * 3. Quota initialization via QuotaService (DB, Redis, and socket live broadcast)
     *
     * @param userId - User ID.
     * @param planId - Target subscription plan ID.
     * @param options - Optional settings (acquisitionMethod, note, customDurationDays, transaction, orderId).
     * @returns Object containing the user, new subscription, userQuota, and initial remaining quota.
     * @throws Error if the plan or user is not found.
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
     * Resets a user's quota usage back to 0 via QuotaService.
     *
     * @param userId - User ID.
     * @param transaction - Optional database transaction.
     * @returns Updated user quota entity.
     */
    static async resetQuota(userId: number, transaction?: Transaction): Promise<UserQuotaModel> {
        return await quotaService.resetQuota(userId, transaction);
    }

    /**
     * Sets a custom total quota for a user via QuotaService.
     *
     * @param userId - User ID.
     * @param newTotalQuota - New total quota value.
     * @param newNextResetDate - Next quota reset date (optional).
     * @param transaction - Optional database transaction.
     * @returns Updated user quota entity.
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
     * Evaluates expired active subscriptions.
     * Downgrades expired paid users back to the Free Plan and resets monthly quota for Free Plan users.
     *
     * @param referenceDate - Reference date for checking expiration (default: current time).
     * @returns Number of paid users downgraded to the Free Plan.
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
