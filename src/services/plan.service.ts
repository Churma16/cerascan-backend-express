import { planRepository, PlanRepository } from "../repositories/plan.repository";
import { subscriptionRepository, SubscriptionRepository } from "../repositories/subscription.repository";
import type { PlanAttributes } from "../models/plan.model";

/**
 * Menghitung sisa hari langganan dari tanggal acuan hingga tanggal berakhir.
 *
 * @param endDate - Tanggal berakhirnya langganan.
 * @param today - Tanggal acuan perhitungan (default: waktu saat ini).
 * @returns Jumlah sisa hari (dibulatkan ke atas).
 */
export const calculateRemainingDays = (endDate: Date, today: Date = new Date()): number => {
    const diffTime = endDate.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

/**
 * Menghitung nilai sisa (prorata) dari paket lama berdasarkan sisa hari.
 *
 * @param oldPrice - Harga paket lama.
 * @param durationDays - Durasi total paket lama dalam hari.
 * @param remainingDays - Sisa hari aktif paket lama.
 * @returns Nilai sisa paket lama (dibulatkan ke bawah), atau 0 jika tidak valid.
 */
export const calculateResidualValue = (oldPrice: number, durationDays: number, remainingDays: number): number => {
    if (remainingDays <= 0 || durationDays <= 0) return 0;
    const oldDailyRate = oldPrice / durationDays;
    return Math.floor(remainingDays * oldDailyRate);
};

/**
 * Menghitung harga akhir paket baru setelah dikurangi nilai sisa paket lama,
 * dengan batas minimum Rp1.000.
 *
 * @param newPrice - Harga asli paket baru.
 * @param residualValue - Nilai sisa dari paket lama.
 * @returns Harga akhir yang harus dibayar.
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
     * Membuat paket langganan baru di database.
     *
     * @param payload - Data paket yang akan dibuat.
     * @returns Data paket yang baru dibuat.
     */
    async createPlan(payload: { name: string; price: number; scan_quota: number; duration_days: number }): Promise<PlanAttributes> {
        const newPlan = await this.planRepo.create(payload);
        return newPlan.toJSON();
    }

    /**
     * Mengambil daftar seluruh paket langganan.
     *
     * @returns Daftar semua paket langganan.
     */
    async getAllPlans(): Promise<PlanAttributes[]> {
        const plans = await this.planRepo.findAll();
        return plans.map((plan) => plan.toJSON());
    }

    /**
     * Mengambil detail satu paket langganan berdasarkan ID.
     *
     * @param id - ID paket langganan.
     * @returns Data paket langganan.
     * @throws Error jika paket tidak ditemukan.
     */
    async getPlanById(id: number): Promise<PlanAttributes> {
        const plan = await this.planRepo.findByPk(id);
        if (!plan) {
            throw new Error("Plan tidak ditemukan");
        }
        return plan.toJSON();
    }

    /**
     * Memperbarui data paket langganan berdasarkan ID.
     *
     * @param id - ID paket langganan.
     * @param payload - Data atribut paket yang ingin diubah.
     * @returns Data paket setelah diperbarui, atau `null` jika tidak ditemukan setelah update.
     * @throws Error jika paket tidak ditemukan.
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
     * Menghapus paket langganan berdasarkan ID.
     *
     * @param id - ID paket langganan.
     * @returns Pesan konfirmasi penghapusan.
     * @throws Error jika paket tidak ditemukan.
     */
    async deletePlan(id: number): Promise<{ message: string }> {
        const isDeleted = await this.planRepo.destroy(id);
        if (!isDeleted) {
            throw new Error("Plan tidak ditemukan");
        }
        return { message: `Plan dengan ID ${id} berhasil dihapus` };
    }

    /**
     * Menghitung harga upgrade paket langganan dengan memperhitungkan diskon prorata
     * dari sisa masa aktif paket pengguna saat ini.
     *
     * @param userId - ID pengguna.
     * @param newPlanId - ID paket tujuan.
     * @returns Rincian harga asli, diskon prorata, dan harga akhir.
     * @throws Error jika paket tujuan tidak ditemukan.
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
