import { scanService } from "../../../services/scan.service";
import { leaderboardService } from "../../../services/leaderboard.service";

/**
 * Antarmuka payload data untuk pembaruan database SQL dan leaderboard.
 */
export interface ScanPersistencePayload {
    db_id?: number | string;
    prediction?: string;
    confidence_score?: number;
    inference_time?: string | number;
    user_id?: number;
}

/**
 * Memperbarui status scan menjadi sukses di database SQL berdasarkan `db_id`.
 *
 * @param payload - Data hasil scan yang akan disimpan.
 * @returns Promise yang selesai setelah pembaruan database selesai atau dilewati jika `db_id` tidak valid.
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
 * Menyimpan hasil scan ke database SQL dan memperbarui leaderboard pengguna jika `user_id` dan `prediction` tersedia.
 *
 * @param payload - Data hasil scan yang akan diproses.
 * @returns Promise yang selesai setelah penyimpanan dan pembaruan leaderboard selesai.
 */
export const handleScanPersistenceMessage = async (payload: ScanPersistencePayload): Promise<void> => {
    await persistScanSuccess(payload);

    if (payload.user_id && payload.prediction) {
        await leaderboardService.recordCompletedScan(payload.user_id, payload.prediction);
    }
};

export type SqlPayload = ScanPersistencePayload;
export const handleSqlMessage = handleScanPersistenceMessage;
