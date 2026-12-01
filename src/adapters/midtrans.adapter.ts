import { snap } from "../config/midtransClient";

/** Outbound adapter for Midtrans Snap payment gateway API calls. */
export class MidtransAdapter {
    static async createTransaction(parameter: Record<string, any>): Promise<{ token: string; redirect_url: string }> {
        return snap.createTransaction(parameter);
    }

    static async verifyNotification(notificationPayload: any): Promise<any> {
        return snap.transaction.notification(notificationPayload);
    }
}
