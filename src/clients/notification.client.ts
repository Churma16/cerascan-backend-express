import { getSocket } from "../config/websocket";
import { sseClient } from "../config/sse";
import { parseOrderId } from "../utils/order.util";

export interface ScanCompletedData {
    db_id: number;
    scan_id: string;
    prediction: string;
    confidence: number;
    inference_time: string;
    user_id?: number;
}

export interface ScanFailedData {
    db_id: number;
    scan_id: string;
    error_message?: string;
    error?: string;
    user_id?: number;
}

export interface PaymentSuccessData {
    orderId: string;
    transactionId?: string;
    amount?: string;
    payment_type?: string;
    status: string;
    timestamp: string;
}

export interface PaymentFailedData {
    orderId: string;
    transactionId?: string;
    amount?: string;
    payment_type?: string;
    status: string;
    timestamp: string;
    error_message?: string;
}

export class NotificationService {
    private static emitScanEvent(event: "scan_completed" | "scan_failed", data: ScanCompletedData | ScanFailedData) {
        const { user_id, ...payload } = data;
        const io = getSocket();

        if (user_id) {
            io.to(`user_${user_id}_quota_left`).emit(event, payload);
            sseClient.emitToUser(String(user_id), event, payload);
            return;
        }

        io.emit(event, payload);
        sseClient.broadcast(event, payload);
    }

    /**
     * Sends a scan completion notification to the owning user, or broadcasts for public guest scans.
     * @param data Completed scan result data.
     */
    static async emitScanCompleted(data: ScanCompletedData) {
        this.emitScanEvent("scan_completed", data);
    }

    /**
     * Sends a scan failure notification to the owning user, or broadcasts for public guest scans.
     * @param data Failed scan details.
     */
    static async emitScanFailed(data: ScanFailedData) {
        this.emitScanEvent("scan_failed", data);
    }

    /**
     * Sends a payment success notification to the owning user via SSE.
     * @param data Successful payment transaction data.
     */
    static async emitPaymentSuccess(data: PaymentSuccessData) {
        try {
            const { userId } = parseOrderId(data.orderId);
            if (!Number.isFinite(userId)) {
                console.warn(`[SSE] Invalid orderId for payment_success: ${data.orderId}`);
                return;
            }
            sseClient.emitToUser(String(userId), 'payment_success', data);
            console.log(`[SSE] Event payment_success dipancarkan untuk order: ${data.orderId}`);
        } catch (error) {
            console.error('[SSE] Gagal memancarkan event payment_success:', error);
        }
    }

    /**
     * Sends a payment failure notification to the owning user via SSE.
     * @param data Failed payment transaction data.
     */
    static async emitPaymentFailed(data: PaymentFailedData) {
        try {
            const { userId } = parseOrderId(data.orderId);
            if (!Number.isFinite(userId)) {
                console.warn(`[SSE] Invalid orderId for payment_failed: ${data.orderId}`);
                return;
            }
            sseClient.emitToUser(String(userId), 'payment_failed', data);
            console.log(`[SSE] Event payment_failed dipancarkan untuk order: ${data.orderId}`);
        } catch (error) {
            console.error('[SSE] Gagal memancarkan event payment_failed:', error);
        }
    }

    /**
     * Broadcasts a Dead Letter Queue (DLQ) update event to all SSE clients.
     * @param payload Optional DLQ update payload.
     */
    static async emitDlqUpdated(payload?: any) {
        try {
            sseClient.broadcast('dlq_updated', payload || { timestamp: new Date() });
            console.log('[SSE] Event dlq_updated dipancarkan.');
        } catch (error) {
            console.error('[SSE] Gagal memancarkan event dlq_updated:', error);
        }
    }
}
