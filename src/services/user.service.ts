import { Transaction } from "sequelize";
import type { User } from "../models";
import { userRepository, UserRepository } from "../repositories/user.repository";
import type { UserAttributes } from "../models/user.model";
import { hashPassword } from "../utils/auth.util";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";

export class UserService {
    private userRepo: UserRepository;

    constructor(userRepo: UserRepository = userRepository) {
        this.userRepo = userRepo;
    }

    /**
     * Mengambil daftar seluruh pengguna dari database.
     *
     * @param transaction - Transaksi database opsional.
     * @returns Daftar seluruh entitas pengguna.
     */
    async getAllUsers(transaction?: Transaction): Promise<User[]> {
        return await this.userRepo.findAll(transaction);
    }

    /**
     * Mengambil data satu pengguna berdasarkan ID.
     *
     * @param userId - ID pengguna yang dicari.
     * @param transaction - Transaksi database opsional.
     * @returns Entitas pengguna yang ditemukan.
     * @throws Error jika pengguna tidak ditemukan.
     */
    async getUserById(userId: number, transaction?: Transaction): Promise<User> {
        const user = await this.userRepo.findById(userId, transaction);
        if (!user) {
            throw new Error("Data pengguna tidak ditemukan");
        }
        return user;
    }

    /**
     * Memperbarui data pengguna, termasuk melakukan hash ulang jika password diubah.
     * Field `password` dihapus dari objek hasil sebelum dikembalikan.
     *
     * @param userId - ID pengguna yang akan diperbarui.
     * @param data - Data atribut pengguna yang ingin diubah.
     * @param transaction - Transaksi database opsional.
     * @returns Data pengguna terbaru tanpa field `password`.
     * @throws Error jika pengguna tidak ditemukan sebelum atau sesudah pembaruan.
     */
    async updateUser(userId: number, data: Partial<UserAttributes>, transaction?: Transaction): Promise<any> {
        const user = await this.userRepo.findByPk(userId, transaction);
        if (!user) {
            throw new Error("User tidak ditemukan");
        }

        const updateData = { ...data };
        if (updateData.password) {
            updateData.password = await hashPassword(updateData.password);
        }

        await this.userRepo.update(userId, updateData as any, transaction);

        const updatedUser = await this.userRepo.findByPk(userId, transaction);
        if (!updatedUser) {
            throw new Error("User tidak ditemukan setelah diupdate");
        }

        const rawData = typeof updatedUser.toJSON === "function" ? updatedUser.toJSON() : updatedUser;
        const userJSON = { ...(rawData || {}) };
        delete (userJSON as any).password;
        return userJSON;
    }

    /**
     * Menghapus data pengguna berdasarkan ID.
     *
     * @param userId - ID pengguna yang akan dihapus.
     * @param transaction - Transaksi database opsional.
     * @returns `true` jika pengguna berhasil dihapus.
     * @throws Error jika pengguna tidak ditemukan.
     */
    async deleteUser(userId: number, transaction?: Transaction): Promise<boolean> {
        const isDeleted = await this.userRepo.destroy(userId, transaction);
        if (!isDeleted) {
            throw new Error("User tidak ditemukan");
        }
        return true;
    }

    /**
     * Menaikkan atau mengubah paket langganan pengguna ke plan tertentu.
     *
     * @param userId - ID pengguna.
     * @param planId - ID paket langganan tujuan.
     * @param transaction - Transaksi database opsional.
     * @returns Hasil penetapan paket langganan baru.
     */
    async upgradeUserTier(userId: number, planId: number, transaction?: Transaction): Promise<any> {
        return await UserPlanLifecycleService.assignPlan(userId, planId, { transaction });
    }

    /**
     * Menurunkan paket pengguna yang masa langganannya sudah kedaluwarsa.
     *
     * @param today - Tanggal acuan pengecekan kedaluwarsa (default: waktu saat ini).
     * @returns Jumlah pengguna dan langganan yang diturunkan.
     */
    async downgradeExpiredUsers(today: Date = new Date()): Promise<{ updatedUsersCount: number; updatedSubsCount: number }> {
        const downgradedCount = await UserPlanLifecycleService.downgradeExpiredUsers(today);
        return { updatedUsersCount: downgradedCount, updatedSubsCount: downgradedCount };
    }
}

export const userService = new UserService();
