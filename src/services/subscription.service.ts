import { Transaction } from "sequelize";
import { subscriptionRepository, SubscriptionRepository } from "../repositories/subscription.repository";
import { planRepository, PlanRepository } from "../repositories/plan.repository";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import type { Subscription } from "../models";
import type { SubscriptionAttributes } from "../models/subscription.model";

export interface CreateSubscriptionOptions {
    userId: number;
    planId: number;
    status?: "active" | "expired" | "canceled";
    acquisitionMethod?: string;
    note?: string;
    transaction?: Transaction;
}

export interface GiveSubscriptionOptions {
    userId: number;
    planId: number;
    acquisitionMethod?: string;
    note?: string;
    transaction?: Transaction;
}

export class SubscriptionService {
    private subRepo: SubscriptionRepository;
    private planRepo: PlanRepository;

    constructor(
        subRepo: SubscriptionRepository = subscriptionRepository,
        planRepo: PlanRepository = planRepository
    ) {
        this.subRepo = subRepo;
        this.planRepo = planRepo;
    }

    /**
     * Creates a new subscription for a user based on the selected plan's duration.
     *
     * @param options - Subscription creation options (userId, planId, status, acquisitionMethod, note, transaction).
     * @returns Newly created subscription entity.
     * @throws Error if the plan with `planId` is not found.
     */
    async createSubscription(options: CreateSubscriptionOptions): Promise<Subscription> {
        const {
            userId,
            planId,
            status = "active",
            acquisitionMethod = "midtrans_payment",
            note,
            transaction
        } = options;

        const plan = await this.planRepo.findByPk(planId, transaction);
        if (!plan) {
            throw new Error(`Plan dengan ID ${planId} tidak ditemukan`);
        }

        const startDate = new Date();
        const endDate = new Date();
        endDate.setDate(startDate.getDate() + (plan.duration_days || 30));

        return await this.subRepo.create({
            user_id: userId,
            plan_id: planId,
            start_date: startDate,
            end_date: endDate,
            status,
            acquisition_method: acquisitionMethod,
            note
        }, transaction);
    }

    /**
     * Fetches all subscriptions along with their plan and user relations.
     *
     * @returns List of all subscription entities.
     */
    async getAllSubscriptions(): Promise<Subscription[]> {
        return await this.subRepo.findAll({
            include: ["plan", "user"]
        });
    }

    /**
     * Fetches a single subscription by ID.
     *
     * @param id - Subscription ID.
     * @returns The matching subscription entity.
     * @throws Error if the subscription is not found.
     */
    async getSubscriptionById(id: number): Promise<Subscription> {
        const subscription = await this.subRepo.findById(id);
        if (!subscription) {
            throw new Error("Subscription tidak ditemukan");
        }
        return subscription;
    }

    /**
     * Fetches all subscription records for a user.
     *
     * @param userId - User ID.
     * @returns List of subscriptions belonging to the user.
     */
    async getSubscriptionsByUserId(userId: number): Promise<Subscription[]> {
        return await this.subRepo.findByUserId(userId);
    }

    /**
     * Fetches the currently active subscription for a user.
     *
     * @param userId - User ID.
     * @returns Active subscription entity, or `null` if none exists.
     */
    async getActiveSubscriptionByUserId(userId: number): Promise<Subscription | null> {
        return await this.subRepo.findActiveByUserId(userId);
    }

    /**
     * Updates a subscription by ID.
     *
     * @param id - Subscription ID.
     * @param payload - Subscription attributes to update.
     * @returns Updated subscription entity.
     * @throws Error if the subscription is not found.
     */
    async updateSubscription(id: number, payload: Partial<SubscriptionAttributes>): Promise<Subscription> {
        const subscription = await this.subRepo.findById(id);
        if (!subscription) {
            throw new Error("Subscription tidak ditemukan");
        }

        await this.subRepo.update(payload, { where: { id } });
        const updated = await this.subRepo.findById(id);
        return updated!;
    }

    /**
     * Deletes a subscription by ID.
     *
     * @param id - Subscription ID.
     * @returns Deletion confirmation message.
     * @throws Error if the subscription is not found.
     */
    async deleteSubscription(id: number): Promise<{ message: string }> {
        const isDeleted = await this.subRepo.destroy(id);
        if (!isDeleted) {
            throw new Error("Subscription tidak ditemukan");
        }
        return { message: `Subscription dengan ID ${id} berhasil dihapus` };
    }

    /**
     * Grants a subscription plan directly to a user (e.g., by an admin).
     *
     * @param options - Grant options (userId, planId, acquisitionMethod, note, transaction).
     * @returns Result of the plan assignment.
     */
    async giveSubscription(options: GiveSubscriptionOptions) {
        const {
            userId,
            planId,
            acquisitionMethod = "admin_grant",
            note = "Diberikan langsung oleh Administrator",
            transaction
        } = options;

        return await UserPlanLifecycleService.assignPlan(userId, planId, {
            acquisitionMethod,
            note,
            transaction
        });
    }
}

export const subscriptionService = new SubscriptionService();
