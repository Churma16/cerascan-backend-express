import { Transaction } from "sequelize";
import LeaderboardArchive, { LeaderboardArchiveAttributes } from "../models/leaderboardArchive.model";

export class LeaderboardRepository {
    /**
     * Menyimpan atau memperbarui banyak data arsip leaderboard sekaligus.
     *
     * @param records - Daftar data arsip leaderboard yang akan di-upsert
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance LeaderboardArchive hasil operasi
     */
    async bulkUpsert(
        records: Partial<LeaderboardArchiveAttributes>[],
        transaction?: Transaction
    ): Promise<LeaderboardArchive[]> {
        return await LeaderboardArchive.bulkCreate(records as any[], {
            updateOnDuplicate: ["total_scans", "defect_scans", "updatedAt"] as any[],
            transaction
        });
    }
}

export const leaderboardRepository = new LeaderboardRepository();
