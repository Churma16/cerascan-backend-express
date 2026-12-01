import { BaseRabbitSubscriber } from "../base.subscriber";
import { paymentService } from "../../services/payment.service";

export class PaymentFulfillmentSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = 'cerascan_events';
    protected readonly queueName = 'payment_fulfillment_queue';
    protected readonly routingKeys = ['payment.success'];

    /**
     * Mengambil ID unik pesan berdasarkan `orderId`.
     *
     * @param eventData - Data payload event pembayaran.
     * @param routingKey - Routing key pesan.
     * @returns String `orderId` atau `'unknown'` jika tidak tersedia.
     */
    protected getMessageId(eventData: any, routingKey: string): string {
        return `${eventData?.orderId || 'unknown'}`;
    }

    /**
     * Memproses webhook event pembayaran untuk menyelesaikan fulfillment pesanan.
     *
     * @param eventData - Data payload event pembayaran.
     * @param routingKey - Routing key pesan.
     * @returns Promise yang selesai setelah fulfillment diproses.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        await paymentService.processPaymentWebhookEvent(eventData);
    }
}
