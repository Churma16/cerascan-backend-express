import { getSocket } from "../config/websocket";
import { sseClient } from "../config/sse";
import { parseOrderId } from "../utils/order.util";

export interface ScanCompletedData {
    db_id: number;
    scan_id: string;
    prediction: string;
    confidence: number;
    inference_time: string;
}

export interface ScanFailedData {
    db_id: number;
    scan_id: string;
    error_message?: string;
    error?: string;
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
    /**
     * Broadcasts a scan completion notification to all clients via WebSocket and SSE.
     * @param data Completed scan result data.
     */
    static async emitScanCompleted(data: ScanCompletedData) {
        const io = getSocket();
        io.emit('scan_completed', data);
        sseClient.broadcast('scan_completed', data);
    }

    /**
     * Broadcasts a scan failure notification to all clients via WebSocket and SSE.
     * @param data Failed scan details.
     */
    static async emitScanFailed(data: ScanFailedData) {
        const io = getSocket();
        io.emit('scan_failed', data);
        sseClient.broadcast('scan_failed', data);
    }

    /**
     * Sends a payment success notification to the user and order channel via SSE.
     * @param data Successful payment transaction data.
     */
    static async emitPaymentSuccess(data: PaymentSuccessData) {
        try {
            const { userId } = parseOrderId(data.orderId);
            sseClient.emitToUser(userId.toString(), 'payment_success', data);
            sseClient.broadcast(`payment_success_${data.orderId}`, data);
            console.log(`[SSE] Event payment_success dipancarkan untuk order: ${data.orderId}`);
        } catch (error) {
            console.error('[SSE] Gagal memancarkan event payment_success:', error);
        }
    }

    /**
     * Sends a payment failure notification to the user and order channel via SSE.
     * @param data Failed payment transaction data.
     */
    static async emitPaymentFailed(data: PaymentFailedData) {
        try {
            const { userId } = parseOrderId(data.orderId);
            sseClient.emitToUser(userId.toString(), 'payment_failed', data);
            sseClient.broadcast(`payment_failed_${data.orderId}`, data);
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
