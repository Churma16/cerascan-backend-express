import { NotificationService } from "../../../clients/notification.client";

/**
 * Antarmuka payload data untuk pemancaran event WebSocket dan SSE.
 */
export interface ScanBroadcastPayload {
    db_id?: number | string;
    scan_id?: string;
    prediction?: string;
    confidence_score?: number;
    inference_time?: string | number;
}

/**
 * Mengirim notifikasi hasil scan selesai secara real-time melalui WebSocket dan SSE.
 *
 * @param payload - Data hasil scan yang akan disiarkan ke klien.
 * @returns Promise yang selesai setelah notifikasi dikirim atau dilewati jika `db_id` tidak valid.
 */
export const handleScanBroadcastMessage = async (payload: ScanBroadcastPayload): Promise<void> => {
    if (!payload.db_id) {
        return;
    }

    const dbIdNum = typeof payload.db_id === 'number' 
        ? payload.db_id 
        : parseInt(String(payload.db_id), 10);

    if (isNaN(dbIdNum)) {
        return;
    }

    const scanData = {
        db_id: dbIdNum,
        scan_id: payload.scan_id || '',
        prediction: payload.prediction || '',
        confidence: payload.confidence_score || 0,
        inference_time: String(payload.inference_time || '')
    };
    await NotificationService.emitScanCompleted(scanData);
};

export type SocketPayload = ScanBroadcastPayload;
export const handleSocketMessage = handleScanBroadcastMessage;
