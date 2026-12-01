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
     * Mengirim notifikasi pemindaian selesai ke semua klien via WebSocket dan SSE.
     * @param data Data hasil pemindaian yang selesai.
     * @returns Promise yang selesai setelah event dipancarkan.
     */
    static async emitScanCompleted(data: ScanCompletedData) {
        const io = getSocket();
        io.emit('scan_completed', data);
        sseClient.broadcast('scan_completed', data);
    }

    /**
     * Mengirim notifikasi pemindaian gagal ke semua klien via WebSocket dan SSE.
     * @param data Data kegagalan pemindaian.
     * @returns Promise yang selesai setelah event dipancarkan.
     */
    static async emitScanFailed(data: ScanFailedData) {
        const io = getSocket();
        io.emit('scan_failed', data);
        sseClient.broadcast('scan_failed', data);
    }

    /**
     * Mengirim notifikasi pembayaran berhasil ke pengguna terkait dan saluran order via SSE.
     * @param data Data transaksi pembayaran yang berhasil.
     * @returns Promise yang selesai setelah event dipancarkan.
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
     * Mengirim notifikasi pembayaran gagal ke pengguna terkait dan saluran order via SSE.
     * @param data Data transaksi pembayaran yang gagal.
     * @returns Promise yang selesai setelah event dipancarkan.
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
     * Memancarkan event pembaruan Dead Letter Queue (DLQ) ke semua klien SSE.
     * @param payload Data opsional terkait pembaruan DLQ.
     * @returns Promise yang selesai setelah event dipancarkan.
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
