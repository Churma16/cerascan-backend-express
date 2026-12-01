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
     * Membuat data langganan baru untuk pengguna berdasarkan durasi paket yang dipilih.
     *
     * @param options - Opsi pembuatan langganan (userId, planId, status, metode akuisisi, catatan, transaksi).
     * @returns Entitas langganan yang baru dibuat.
     * @throws Error jika paket dengan `planId` tidak ditemukan.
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
     * Mengambil seluruh data langganan beserta relasi paket dan pengguna.
     *
     * @returns Daftar seluruh entitas langganan.
     */
    async getAllSubscriptions(): Promise<Subscription[]> {
        return await this.subRepo.findAll({
            include: ["plan", "user"]
        });
    }

    /**
     * Mengambil detail satu langganan berdasarkan ID.
     *
     * @param id - ID langganan.
     * @returns Entitas langganan yang ditemukan.
     * @throws Error jika langganan tidak ditemukan.
     */
    async getSubscriptionById(id: number): Promise<Subscription> {
        const subscription = await this.subRepo.findById(id);
        if (!subscription) {
            throw new Error("Subscription tidak ditemukan");
        }
        return subscription;
    }

    /**
     * Mengambil seluruh riwayat langganan milik seorang pengguna.
     *
     * @param userId - ID pengguna.
     * @returns Daftar langganan milik pengguna tersebut.
     */
    async getSubscriptionsByUserId(userId: number): Promise<Subscription[]> {
        return await this.subRepo.findByUserId(userId);
    }

    /**
     * Mengambil langganan yang sedang aktif milik seorang pengguna.
     *
     * @param userId - ID pengguna.
     * @returns Entitas langganan aktif, atau `null` jika tidak ada.
     */
    async getActiveSubscriptionByUserId(userId: number): Promise<Subscription | null> {
        return await this.subRepo.findActiveByUserId(userId);
    }

    /**
     * Memperbarui data langganan berdasarkan ID.
     *
     * @param id - ID langganan.
     * @param payload - Data atribut langganan yang ingin diubah.
     * @returns Entitas langganan setelah diperbarui.
     * @throws Error jika langganan tidak ditemukan.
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
     * Menghapus data langganan berdasarkan ID.
     *
     * @param id - ID langganan.
     * @returns Pesan konfirmasi penghapusan.
     * @throws Error jika langganan tidak ditemukan.
     */
    async deleteSubscription(id: number): Promise<{ message: string }> {
        const isDeleted = await this.subRepo.destroy(id);
        if (!isDeleted) {
            throw new Error("Subscription tidak ditemukan");
        }
        return { message: `Subscription dengan ID ${id} berhasil dihapus` };
    }

    /**
     * Memberikan paket langganan secara langsung kepada pengguna (misalnya oleh admin).
     *
     * @param options - Opsi pemberian langganan (userId, planId, metode akuisisi, catatan, transaksi).
     * @returns Hasil penetapan paket langganan.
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
