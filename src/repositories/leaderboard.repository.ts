import { Transaction } from "sequelize";
import LeaderboardArchive, { LeaderboardArchiveAttributes } from "../models/leaderboardArchive.model";

export class LeaderboardRepository {
    /**
     * Inserts or updates multiple leaderboard archive records in bulk.
     *
     * @param records - Leaderboard archive records to upsert
     * @param transaction - Optional database transaction
     * @returns Upserted LeaderboardArchive instances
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
