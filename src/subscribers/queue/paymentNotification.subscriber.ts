import { NotificationService } from "../../clients/notification.client";
import { BaseRabbitSubscriber } from "../base.subscriber";

export class PaymentNotificationSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = 'cerascan_events';
    protected readonly queueName = 'payment_notification_queue';
    protected readonly routingKeys = ['payment.success', 'payment.failed'];

    /**
     * Mengambil ID unik pesan dari kombinasi `orderId` dan `routingKey`.
     *
     * @param eventData - Data payload event pembayaran.
     * @param routingKey - Routing key pesan.
     * @returns String gabungan `orderId` dan `routingKey`.
     */
    protected getMessageId(eventData: any, routingKey: string): string {
        return `${eventData?.orderId || 'unknown'}-${routingKey}`;
    }

    /**
     * Mengirim notifikasi real-time sesuai status pembayaran (`payment.success` atau `payment.failed`).
     *
     * @param eventData - Data payload event pembayaran.
     * @param routingKey - Routing key pesan.
     * @returns Promise yang selesai setelah notifikasi dikirim.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        if (routingKey === 'payment.success') {
            await NotificationService.emitPaymentSuccess(eventData);
        } else if (routingKey === 'payment.failed') {
            await NotificationService.emitPaymentFailed(eventData);
        }
    }
}
