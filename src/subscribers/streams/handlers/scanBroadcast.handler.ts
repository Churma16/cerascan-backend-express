import { NotificationService } from "../../../clients/notification.client";

/**
 * Payload interface for broadcasting WebSocket and SSE events.
 */
export interface ScanBroadcastPayload {
    db_id?: number | string;
    scan_id?: string;
    prediction?: string;
    confidence_score?: number;
    inference_time?: string | number;
    user_id?: number;
}

/**
 * Sends real-time scan completion notifications over WebSocket and SSE.
 *
 * @param payload - Scan result data to broadcast to clients.
 * @returns Promise that resolves after notifications are sent or skipped if `db_id` is invalid.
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
        inference_time: String(payload.inference_time || ''),
        user_id: payload.user_id
    };
    await NotificationService.emitScanCompleted(scanData);
};

export type SocketPayload = ScanBroadcastPayload;
export const handleSocketMessage = handleScanBroadcastMessage;
