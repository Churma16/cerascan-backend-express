import { snap } from "../config/midtrans";

/** Outbound client for Midtrans Snap payment gateway API calls. */
export class MidtransClient {
    /**
     * Creates a new transaction in Midtrans Snap.
     * @param parameter Midtrans transaction payload.
     * @returns Snap token and payment redirect URL.
     */
    static async createTransaction(parameter: Record<string, any>): Promise<{ token: string; redirect_url: string }> {
        return snap.createTransaction(parameter);
    }

    /**
     * Verifies a webhook notification payload from Midtrans.
     * @param notificationPayload Notification payload received from Midtrans.
     * @returns Verified transaction status from Midtrans.
     */
    static async verifyNotification(notificationPayload: any): Promise<any> {
        return snap.transaction.notification(notificationPayload);
    }
}
