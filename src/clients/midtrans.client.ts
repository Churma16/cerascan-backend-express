import { snap } from "../config/midtrans";

/** Outbound client for Midtrans Snap payment gateway API calls. */
export class MidtransClient {
    /**
     * Membuat transaksi baru di Midtrans Snap.
     * @param parameter Payload parameter transaksi Midtrans.
     * @returns Token Snap dan URL redirect pembayaran.
     */
    static async createTransaction(parameter: Record<string, any>): Promise<{ token: string; redirect_url: string }> {
        return snap.createTransaction(parameter);
    }

    /**
     * Memverifikasi payload notifikasi webhook dari Midtrans.
     * @param notificationPayload Payload notifikasi yang diterima dari Midtrans.
     * @returns Hasil verifikasi status transaksi dari Midtrans.
     */
    static async verifyNotification(notificationPayload: any): Promise<any> {
        return snap.transaction.notification(notificationPayload);
    }
}
