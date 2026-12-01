import { scanService } from "../../../services/scan.service";
import { leaderboardService } from "../../../services/leaderboard.service";

/**
 * Payload interface for SQL database and leaderboard updates.
 */
export interface ScanPersistencePayload {
    db_id?: number | string;
    prediction?: string;
    confidence_score?: number;
    inference_time?: string | number;
    user_id?: number;
}

/**
 * Updates the scan status to success in the SQL database by `db_id`.
 *
 * @param payload - Scan result data to save.
 * @returns Promise that resolves after the database update finishes or is skipped if `db_id` is invalid.
 */
const persistScanSuccess = async (payload: ScanPersistencePayload): Promise<void> => {
    if (!payload.db_id) {
        return;
    }

    const dbIdNum = typeof payload.db_id === 'number' 
        ? payload.db_id 
        : parseInt(String(payload.db_id), 10);

    if (isNaN(dbIdNum)) {
        return;
    }

    await scanService.markScanAsSuccess(
        dbIdNum,
        payload.prediction || '',
        payload.confidence_score || 0,
        String(payload.inference_time || '')
    );
};

/**
 * Saves scan results to the SQL database and updates the user leaderboard if `user_id` and `prediction` are present.
 *
 * @param payload - Scan result data to process.
 * @returns Promise that resolves after saving and leaderboard updates finish.
 */
export const handleScanPersistenceMessage = async (payload: ScanPersistencePayload): Promise<void> => {
    await persistScanSuccess(payload);

    if (payload.user_id && payload.prediction) {
        await leaderboardService.recordCompletedScan(payload.user_id, payload.prediction);
    }
};

export type SqlPayload = ScanPersistencePayload;
export const handleSqlMessage = handleScanPersistenceMessage;
