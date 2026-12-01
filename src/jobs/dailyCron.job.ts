import cron from "node-cron";
import { getRedisClient } from "../config/redis";
import { quotaService } from "../services/quota.service";
import { userService } from "../services/user.service";
import { leaderboardService } from "../services/leaderboard.service";
import { log } from "../utils/logger.util";

/**
 * Daily scheduled job that syncs quota usage, expired users, and leaderboard rankings from Redis to the database.
 */
export class DailyCronJob {
    /**
     * Starts the cron job to run the nightly sync every day at 23:59.
     */
    static start(): void {
        cron.schedule("59 23 * * *", async () => {
            log.info("Cron", "Memulai sinkronisasi pembukuan kuota...");
            const redis = getRedisClient();

            try {
                const today = new Date();

                await quotaService.syncQuotasToDatabase(redis);

                await userService.downgradeExpiredUsers(today);

                await leaderboardService.syncLeaderboardToDb(redis);

                log.success("Cron", "Tugas malam selesai. Database dan Redis berhasil disinkronkan!");
            } catch (error) {
                console.error("[Cron] Terjadi kesalahan saat menjalankan tugas malam:", error);
            }
        });
    }
}
