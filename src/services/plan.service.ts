import { planRepository, PlanRepository } from "../repositories/plan.repository";
import { subscriptionRepository, SubscriptionRepository } from "../repositories/subscription.repository";
import type { PlanAttributes } from "../models/plan.model";

/**
 * Calculates remaining subscription days from the reference date until the end date.
 *
 * @param endDate - Subscription end date.
 * @param today - Reference date (default: current time).
 * @returns Remaining days rounded up.
 */
export const calculateRemainingDays = (endDate: Date, today: Date = new Date()): number => {
    const diffTime = endDate.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

/**
 * Calculates the prorated residual value of an old plan based on remaining days.
 *
 * @param oldPrice - Price of the old plan.
 * @param durationDays - Total duration of the old plan in days.
 * @param remainingDays - Remaining active days on the old plan.
 * @returns Residual value rounded down, or 0 if invalid.
 */
export const calculateResidualValue = (oldPrice: number, durationDays: number, remainingDays: number): number => {
    if (remainingDays <= 0 || durationDays <= 0) return 0;
    const oldDailyRate = oldPrice / durationDays;
    return Math.floor(remainingDays * oldDailyRate);
};

/**
 * Calculates the final price of a new plan after subtracting the old plan's residual value,
 * with a minimum floor of Rp1,000.
 *
 * @param newPrice - Original price of the new plan.
 * @param residualValue - Residual value from the old plan.
 * @returns Final price to pay.
 */
export const calculateAdjustedPrice = (newPrice: number, residualValue: number): number => {
    let finalPrice = newPrice - residualValue;
    if (finalPrice < 1000) {
        finalPrice = 1000;
    }
    return finalPrice;
};

export class PlanService {
    private planRepo: PlanRepository;
    private subRepo: SubscriptionRepository;

    constructor(
        planRepo: PlanRepository = planRepository,
        subRepo: SubscriptionRepository = subscriptionRepository
    ) {
        this.planRepo = planRepo;
        this.subRepo = subRepo;
    }

    /**
     * Creates a new subscription plan in the database.
     *
     * @param payload - Plan details to create.
     * @returns Newly created plan data.
     */
    async createPlan(payload: { name: string; price: number; scan_quota: number; duration_days: number }): Promise<PlanAttributes> {
        const newPlan = await this.planRepo.create(payload);
        return newPlan.toJSON();
    }

    /**
     * Fetches all subscription plans.
     *
     * @returns List of all subscription plans.
     */
    async getAllPlans(): Promise<PlanAttributes[]> {
        const plans = await this.planRepo.findAll();
        return plans.map((plan) => plan.toJSON());
    }

    /**
     * Fetches a single subscription plan by ID.
     *
     * @param id - Plan ID.
     * @returns Plan data.
     * @throws Error if the plan is not found.
     */
    async getPlanById(id: number): Promise<PlanAttributes> {
        const plan = await this.planRepo.findByPk(id);
        if (!plan) {
            throw new Error("Plan tidak ditemukan");
        }
        return plan.toJSON();
    }

    /**
     * Updates a subscription plan by ID.
     *
     * @param id - Plan ID.
     * @param payload - Plan attributes to update.
     * @returns Updated plan data, or `null` if not found after the update.
     * @throws Error if the plan is not found.
     */
    async updatePlan(id: number, payload: Partial<PlanAttributes>): Promise<PlanAttributes | null> {
        const plan = await this.planRepo.findByPk(id);
        if (!plan) {
            throw new Error("Plan tidak ditemukan");
        }
        await this.planRepo.update(id, payload);
        const updatedPlan = await this.planRepo.findByPk(id);
        return updatedPlan ? updatedPlan.toJSON() : null;
    }

    /**
     * Deletes a subscription plan by ID.
     *
     * @param id - Plan ID.
     * @returns Deletion confirmation message.
     * @throws Error if the plan is not found.
     */
    async deletePlan(id: number): Promise<{ message: string }> {
        const isDeleted = await this.planRepo.destroy(id);
        if (!isDeleted) {
            throw new Error("Plan tidak ditemukan");
        }
        return { message: `Plan dengan ID ${id} berhasil dihapus` };
    }

    /**
     * Calculates the upgrade price for a target plan, applying a prorated discount
     * from the remaining active days of the user's current plan.
     *
     * @param userId - User ID.
     * @param newPlanId - Target plan ID.
     * @returns Breakdown of original price, prorated discount, and final price.
     * @throws Error if the target plan is not found.
     */
    async calculateUpgradePrice(userId: number, newPlanId: number) {
        const activeSubscription = await this.subRepo.findActiveByUserId(userId);

        const targetPlan = await this.planRepo.findByPk(newPlanId);
        if (!targetPlan) {
            throw new Error(`Plan tujuan dengan ID ${newPlanId} tidak ditemukan`);
        }

        if (!activeSubscription || !activeSubscription.plan || activeSubscription.plan.price === 0) {
            return {
                original_price: targetPlan.price,
                discount_prorata: 0,
                final_price: targetPlan.price
            };
        }

        const currentPlan = activeSubscription.plan;
        const remainingDays = calculateRemainingDays(new Date(activeSubscription.end_date));

        if (remainingDays <= 0) {
            return {
                original_price: targetPlan.price,
                discount_prorata: 0,
                final_price: targetPlan.price
            };
        }

        const residualValue = calculateResidualValue(currentPlan.price, currentPlan.duration_days, remainingDays);
        const finalPrice = calculateAdjustedPrice(targetPlan.price, residualValue);

        return {
            original_price: targetPlan.price,
            discount_prorata: residualValue,
            final_price: finalPrice
        };
    }
}

export const planService = new PlanService();
