import { snap } from "../config/midtransClient";

/** Outbound client for Midtrans Snap payment gateway API calls. */
export class MidtransClient {
    static async createTransaction(parameter: Record<string, any>): Promise<{ token: string; redirect_url: string }> {
        return snap.createTransaction(parameter);
    }

    static async verifyNotification(notificationPayload: any): Promise<any> {
        return snap.transaction.notification(notificationPayload);
    }
}
