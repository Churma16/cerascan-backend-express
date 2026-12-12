import { Transaction, CreationAttributes } from "sequelize";
import { quotaRepository, QuotaRepository } from "../repositories/quota.repository";
import { getRedisClient } from "../config/redis";
import { getSocket } from "../config/websocket";
import { sseClient } from "../config/sse";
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

    /**
     * Creates a new user quota record in the database.
     *
     * @param payload - User quota attributes.
     * @returns Newly created quota entity.
     */
    async createQuota(payload: CreationAttributes<UserQuotaModel>): Promise<UserQuotaModel> {
        return await this.repository.create(payload);
    }

    /**
     * Fetches a user's quota record by `userId`.
     *
     * @param userId - User ID.
     * @param transaction - Optional database transaction.
     * @returns User quota entity.
     * @throws Error if the user quota record is not found.
     */
    async getQuotaByUserId(userId: number, transaction?: Transaction): Promise<UserQuotaModel> {
        const quota = await this.repository.findByUserId(userId, transaction);
        if (!quota) {
            throw new Error(`User quota tidak ditemukan untuk user ID ${userId}`);
        }
        return quota;
    }

    /**
     * Updates user quota attributes in the database.
     *
     * @param userId - User ID.
     * @param payload - Quota attributes to update.
     * @param transaction - Optional database transaction.
     * @returns Updated user quota entity.
     */
    async updateQuota(userId: number, payload: Partial<UserQuotaAttributes>, transaction?: Transaction): Promise<UserQuotaModel> {
        await this.getQuotaByUserId(userId, transaction);
        await this.repository.update(userId, payload, transaction);
        return await this.getQuotaByUserId(userId, transaction);
    }

    /**
     * Increments `used_quota` by `amount` in the database.
     *
     * @param userId - User ID.
     * @param amount - Amount to add to used quota.
     * @param transaction - Optional database transaction.
     * @returns Updated user quota entity.
     */
    async incrementUsedQuota(userId: number, amount: number, transaction?: Transaction): Promise<UserQuotaModel> {
        const quota = await this.getQuotaByUserId(userId, transaction);
        const newUsedQuota = quota.used_quota + amount;
        await this.repository.update(userId, { used_quota: newUsedQuota }, transaction);
        return await this.getQuotaByUserId(userId, transaction);
    }

    /**
     * Initializes or resets a user's quota (typically on registration or plan upgrade).
     * Updates `user_quotas` in the database and syncs to Redis and live WebSocket/SSE.
     *
     * @param options - Initialization options (`userId`, `totalQuota`, `nextResetDate`, `transaction`).
     * @returns Saved user quota entity.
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
                await redis.set(quotaKey, totalQuota.toString(), { EX: 86400 * 30 });
            } catch (redisError) {
                log.error("QuotaService", `Gagal mengupdate Redis cache kuota untuk user ${userId}:`, redisError);
            }

            this.broadcastLiveQuota(userId).catch(error => {
                log.error("QuotaService", `Gagal memancarkan live quota untuk user ${userId}:`, error);
            });
        };

        if (transaction?.afterCommit) {
            transaction.afterCommit(syncSideEffects);
        } else {
            await syncSideEffects();
        }

        return userQuota;
    }

    /**
     * Resets `used_quota` to 0 in the database, syncs to Redis, and broadcasts live quota updates.
     *
     * @param userId - User ID.
     * @param transaction - Optional database transaction.
     * @returns Reset user quota entity.
     */
    async resetQuota(userId: number, transaction?: Transaction): Promise<UserQuotaModel> {
        const userQuota = await this.getQuotaByUserId(userId, transaction);
        userQuota.used_quota = 0;
        await userQuota.save({ transaction });

        const syncSideEffects = async () => {
            try {
                const redis = getRedisClient();
                const quotaKey = `user:${userId}:remaining_quota`;
                await redis.set(quotaKey, userQuota.total_quota.toString(), { EX: 86400 });
            } catch (redisError) {
                log.error("QuotaService", `Gagal sinkronisasi reset kuota ke Redis untuk user ${userId}:`, redisError);
            }

            this.broadcastLiveQuota(userId).catch(() => {});
            log.info("QuotaService", `Kuota user ID ${userId} berhasil direset (Used: 0 / Total: ${userQuota.total_quota}).`);
        };

        if (transaction?.afterCommit) {
            transaction.afterCommit(syncSideEffects);
        } else {
            await syncSideEffects();
        }

        return userQuota;
    }

    /**
     * Sets a custom total quota for a user and syncs the remaining quota to Redis and live socket.
     *
     * @param userId - User ID.
     * @param newTotalQuota - New total quota value.
     * @param newNextResetDate - Next quota reset date (optional).
     * @param transaction - Optional database transaction.
     * @returns Updated user quota entity.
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
            await redis.set(quotaKey, calculatedRemaining.toString(), { EX: 86400 });
        } catch (redisError) {
            log.error("QuotaService", `Gagal sinkronisasi update custom kuota ke Redis untuk user ${userId}:`, redisError);
        }

        this.broadcastLiveQuota(userId).catch(() => {});
        log.info("QuotaService", `Total kuota user ID ${userId} diperbarui menjadi ${newTotalQuota} (Sisa: ${calculatedRemaining}).`);

        return userQuota;
    }

    /**
     * Checks quota availability in Redis (falling back to DB if not cached),
     * atomically decrements remaining quota, and broadcasts a live quota update.
     *
     * @param userId - User ID (if omitted, treated as having quota).
     * @param totalImages - Number of quota units required (default: 1).
     * @returns `true` if quota was sufficient and decremented, `false` otherwise.
     */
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
            await redis.set(quotaKey, currentQuota, { EX: 86400, NX: true });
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

    /**
     * Refunds `amount` to a user's remaining quota in Redis and broadcasts a live update.
     *
     * @param userId - User ID (optional).
     * @param amount - Quota units to refund (default: 1).
     */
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

    /**
     * Reads a user's remaining quota from Redis (or DB if not cached)
     * and emits it in real time over WebSocket and SSE.
     *
     * @param userId - User ID (optional).
     * @returns Remaining quota string, or `null` if `userId` is omitted.
     */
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
                await redis.set(quotaKey, currentQuota, { EX: 86400, NX: true });
            } else {
                currentQuota = "0";
            }
        }

        const socketIo = getSocket();
        socketIo.to(`user_${userId}_quota_left`).emit("quota_update", currentQuota);
        sseClient.emitToUser(userId.toString(), "quota_update", currentQuota);

        return currentQuota;
    }

    /**
     * Stores or updates a user's remaining quota in Redis with a 24-hour TTL.
     *
     * @param userId - User ID.
     * @param quota - Remaining quota value.
     */
    async upsertQuotaToRedis(userId: number, quota: number): Promise<void> {
        const redis = getRedisClient();
        const quotaKey = `user:${userId}:remaining_quota`;
        await redis.set(quotaKey, quota.toString(), { EX: 86400 });
    }

    /**
     * Syncs all remaining quota values from Redis to the `used_quota` column in the database.
     *
     * @param redisClient - Redis client instance used to scan quota keys.
     */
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

    /**
     * Fetches a user's quota summary (total, used, remaining, low-quota flag, and reset date).
     *
     * @param userId - User ID.
     * @returns Quota summary object, or `null` if no quota record exists.
     */
    async getUserQuotaDetails(userId: number) {
        const userQuota = await this.repository.findByUserId(userId);
        if (!userQuota) return null;

        const redis = getRedisClient();
        const quotaKey = `user:${userId}:remaining_quota`;
        let remainingQuotaStr = await redis.get(quotaKey);

        if (remainingQuotaStr === null) {
            const calculatedRemaining = userQuota.total_quota - userQuota.used_quota;
            remainingQuotaStr = calculatedRemaining >= 0 ? calculatedRemaining.toString() : "0";
            await redis.set(quotaKey, remainingQuotaStr, { EX: 86400 });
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
