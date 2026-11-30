import { Transaction, CreationAttributes } from "sequelize";
import { quotaRepository, QuotaRepository } from "../repositories/quota.repository";
import { getRedisClient } from "../config/redisClient";
import { getSocket } from "../config/websocketClient";
import { sseClient } from "../config/sseClient";
import type { UserQuotaModel } from "../models";
import type { UserQuotaAttributes } from "../models/userQuota.model";
import { log } from "../utils/logger.util";

export interface InitializeUserQuotaOptions {
    userId: number;
    totalQuota: number;
    nextResetDate?: Date;
    transaction?: Transaction;
}

export class QuotaService {
    private repository: QuotaRepository;

    constructor(customRepository: QuotaRepository = quotaRepository) {
        this.repository = customRepository;
    }

    async createQuota(payload: CreationAttributes<UserQuotaModel>): Promise<UserQuotaModel> {
        return await this.repository.create(payload);
    }

    async getQuotaByUserId(userId: number, transaction?: Transaction): Promise<UserQuotaModel> {
        const quota = await this.repository.findByUserId(userId, transaction);
        if (!quota) {
            throw new Error(`User quota tidak ditemukan untuk user ID ${userId}`);
        }
        return quota;
    }

    async updateQuota(userId: number, payload: Partial<UserQuotaAttributes>, transaction?: Transaction): Promise<UserQuotaModel> {
        await this.getQuotaByUserId(userId, transaction);
        await this.repository.update(userId, payload, transaction);
        return await this.getQuotaByUserId(userId, transaction);
    }

    async incrementUsedQuota(userId: number, amount: number, transaction?: Transaction): Promise<UserQuotaModel> {
        const quota = await this.getQuotaByUserId(userId, transaction);
        const newUsedQuota = quota.used_quota + amount;
        await this.repository.update(userId, { used_quota: newUsedQuota }, transaction);
        return await this.getQuotaByUserId(userId, transaction);
    }

    /**
     * Menginisialisasi atau memperbarui kuota pengguna (biasanya saat registrasi atau upgrade paket).
     * Mengelola tabel user_quotas dan sinkronisasi ke Redis & live WebSocket.
     */
    async initializeUserQuota(options: InitializeUserQuotaOptions): Promise<UserQuotaModel> {
        const { userId, totalQuota, nextResetDate, transaction } = options;

        const [userQuota] = await this.repository.upsert(
            {
                user_id: userId,
                total_quota: totalQuota,
                used_quota: 0,
                next_reset_date: nextResetDate
            },
            {
                transaction,
                returning: true
            }
        );

        const syncSideEffects = async () => {
            try {
                const redis = getRedisClient();
                const quotaKey = `user:${userId}:remaining_quota`;
                await redis.set(quotaKey, totalQuota.toString(), "EX", 86400 * 30);
            } catch (redisError) {
                log.error("QuotaService", `Gagal mengupdate Redis cache kuota untuk user ${userId}:`, redisError);
            }

            this.broadcastLiveQuota(userId).catch(error => {
                log.error("QuotaService", `Gagal memancarkan live quota untuk user ${userId}:`, error);
            });
        };

        if (transaction && typeof transaction.afterCommit === "function") {
            transaction.afterCommit(syncSideEffects);
        } else if (!transaction) {
            await syncSideEffects();
        }

        return userQuota;
    }

    /**
     * Mereset pemakaian kuota user menjadi 0 di database, menyinkronkan ke Redis, dan memancarkan live socket.
     */
    async resetQuota(userId: number, transaction?: Transaction): Promise<UserQuotaModel> {
        const userQuota = await this.getQuotaByUserId(userId, transaction);
        userQuota.used_quota = 0;
        await userQuota.save({ transaction });

        const syncSideEffects = async () => {
            try {
                const redis = getRedisClient();
                const quotaKey = `user:${userId}:remaining_quota`;
                await redis.set(quotaKey, userQuota.total_quota.toString(), "EX", 86400);
            } catch (redisError) {
                log.error("QuotaService", `Gagal sinkronisasi reset kuota ke Redis untuk user ${userId}:`, redisError);
            }

            this.broadcastLiveQuota(userId).catch(() => {});
            log.info("QuotaService", `Kuota user ID ${userId} berhasil direset (Used: 0 / Total: ${userQuota.total_quota}).`);
        };

        if (transaction && typeof transaction.afterCommit === "function") {
            transaction.afterCommit(syncSideEffects);
        } else if (!transaction) {
            await syncSideEffects();
        }

        return userQuota;
    }

    /**
     * Menyesuaikan total kuota user secara kustom dan menyinkronkan sisa kuota ke Redis.
     */
    async updateCustomQuota(
        userId: number,
        newTotalQuota: number,
        newNextResetDate?: Date,
        transaction?: Transaction
    ): Promise<UserQuotaModel> {
        const userQuota = await this.getQuotaByUserId(userId, transaction);
        userQuota.total_quota = newTotalQuota;
        if (newNextResetDate) {
            userQuota.next_reset_date = newNextResetDate;
        }
        await userQuota.save({ transaction });

        const calculatedRemaining = Math.max(userQuota.total_quota - userQuota.used_quota, 0);

        try {
            const redis = getRedisClient();
            const quotaKey = `user:${userId}:remaining_quota`;
            await redis.set(quotaKey, calculatedRemaining.toString(), "EX", 86400);
        } catch (redisError) {
            log.error("QuotaService", `Gagal sinkronisasi update custom kuota ke Redis untuk user ${userId}:`, redisError);
        }

        this.broadcastLiveQuota(userId).catch(() => {});
        log.info("QuotaService", `Total kuota user ID ${userId} diperbarui menjadi ${newTotalQuota} (Sisa: ${calculatedRemaining}).`);

        return userQuota;
    }

    async checkAndDecrementQuota(userId: number | undefined, totalImages: number = 1): Promise<boolean> {
        if (!userId) {
            return true;
        }

        const redis = getRedisClient();
        const quotaKey = `user:${userId}:remaining_quota`;

        let currentQuota = await redis.get(quotaKey);

        if (currentQuota === null) {
            const userQuotaRecord = await this.repository.findByUserId(userId);
            if (!userQuotaRecord) {
                console.error(`[Quota] Record kuota tidak ditemukan untuk user ${userId}`);
                return false;
            }

            const remaining = userQuotaRecord.total_quota - userQuotaRecord.used_quota;
            currentQuota = remaining.toString();
            await redis.set(quotaKey, currentQuota, "EX", 86400);
        }

        if (parseInt(currentQuota) < totalImages) {
            return false;
        }

        const newRemaining = await redis.decrBy(quotaKey, totalImages);
        if (newRemaining < 0) {
            await redis.incrBy(quotaKey, totalImages);
            return false;
        }

        this.broadcastLiveQuota(userId).catch(error => {
            console.error("[Quota] Gagal memancarkan update kuota live:", error);
        });

        return true;
    }

    async refundUserQuota(userId: number | undefined, amount: number = 1): Promise<void> {
        if (!userId) {
            return;
        }

        try {
            const redis = getRedisClient();
            const quotaKey = `user:${userId}:remaining_quota`;
            const currentQuota = await redis.get(quotaKey);

            if (currentQuota !== null) {
                await redis.incrBy(quotaKey, amount);
            }

            await this.broadcastLiveQuota(userId);
        } catch (error) {
            console.error(`[Refund Quota] Gagal mengembalikan kuota untuk user ${userId}:`, error);
        }
    }

    async broadcastLiveQuota(userId: number | undefined): Promise<string | null> {
        if (!userId) {
            return null;
        }

        const redis = getRedisClient();
        const quotaKey = `user:${userId}:remaining_quota`;
        let currentQuota = await redis.get(quotaKey);

        if (currentQuota === null) {
            const userQuotaRecord = await this.repository.findByUserId(userId);
            if (userQuotaRecord) {
                const remaining = userQuotaRecord.total_quota - userQuotaRecord.used_quota;
                currentQuota = remaining >= 0 ? remaining.toString() : "0";
                await redis.set(quotaKey, currentQuota, "EX", 86400);
            } else {
                currentQuota = "0";
            }
        }

        const socketIo = getSocket();
        socketIo.to(`user_${userId}_quota_left`).emit("quota_update", currentQuota);
        sseClient.emitToUser(userId.toString(), "quota_update", currentQuota);

        return currentQuota;
    }

    async upsertQuotaToRedis(userId: number, quota: number): Promise<void> {
        const redis = getRedisClient();
        const quotaKey = `user:${userId}:remaining_quota`;
        await redis.set(quotaKey, quota.toString(), "EX", 86400);
    }

    async syncQuotasToDatabase(redisClient: any): Promise<void> {
        const keys: string[] = [];

        if (typeof redisClient.scanIterator === "function") {
            for await (const key of redisClient.scanIterator({
                MATCH: "user:*:remaining_quota",
                COUNT: 100
            })) {
                keys.push(typeof key === "string" ? key : key.toString());
            }
        } else if (typeof redisClient.scan === "function") {
            let cursor = "0";
            do {
                const reply = await redisClient.scan(cursor, "MATCH", "user:*:remaining_quota", "COUNT", "100");
                cursor = Array.isArray(reply) ? String(reply[0]) : String(reply.cursor);
                const batchKeys = Array.isArray(reply) ? reply[1] : reply.keys;
                if (Array.isArray(batchKeys)) {
                    keys.push(...batchKeys);
                }
            } while (cursor !== "0");
        } else {
            const fallbackKeys = await redisClient.keys("user:*:remaining_quota");
            if (Array.isArray(fallbackKeys)) {
                keys.push(...fallbackKeys);
            }
        }

        if (!keys || keys.length === 0) {
            return;
        }

        const redisValues = await redisClient.mGet(keys);
        const quotaMap = new Map<number, number>();
        const userIds: number[] = [];

        keys.forEach((key: string, index: number) => {
            const value = redisValues[index];
            if (value !== null && value !== undefined) {
                const userId = parseInt(key.split(":")[1]);
                quotaMap.set(userId, parseInt(value as string));
                userIds.push(userId);
            }
        });

        if (userIds.length === 0) {
            return;
        }

        const userQuotas = await this.repository.findByUserIds(userIds);

        const quotasToUpdate: Array<CreationAttributes<UserQuotaModel>> = [];

        for (const userQuota of userQuotas) {
            const remainingQuota = quotaMap.get(userQuota.user_id);
            if (remainingQuota !== undefined) {
                const used = userQuota.total_quota - remainingQuota;
                quotasToUpdate.push({
                    id: userQuota.id,
                    user_id: userQuota.user_id,
                    total_quota: userQuota.total_quota,
                    used_quota: used >= 0 ? used : 0
                });
            }
        }

        if (quotasToUpdate.length > 0) {
            await this.repository.bulkCreate(quotasToUpdate, {
                updateOnDuplicate: ["used_quota"]
            });
        }
    }

    async getUserQuotaDetails(userId: number) {
        const userQuota = await this.repository.findByUserId(userId);
        if (!userQuota) return null;

        const redis = getRedisClient();
        const quotaKey = `user:${userId}:remaining_quota`;
        let remainingQuotaStr = await redis.get(quotaKey);

        if (remainingQuotaStr === null) {
            const calculatedRemaining = userQuota.total_quota - userQuota.used_quota;
            remainingQuotaStr = calculatedRemaining >= 0 ? calculatedRemaining.toString() : "0";
            await redis.set(quotaKey, remainingQuotaStr, "EX", 86400);
        }

        const remainingQuota = parseInt(remainingQuotaStr, 10);
        const usedQuota = Math.max(0, userQuota.total_quota - remainingQuota);
        const isQuotaLow = userQuota.total_quota > 0 && (remainingQuota / userQuota.total_quota <= 0.2 || remainingQuota <= 200);

        return {
            total_quota: userQuota.total_quota,
            used_quota: usedQuota,
            remaining_quota: remainingQuota,
            is_quota_low: isQuotaLow,
            next_reset_date: userQuota.next_reset_date
        };
    }
}

export const quotaService = new QuotaService();
