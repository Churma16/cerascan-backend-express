import { paymentService } from "../../services/payment.service";
import { BaseRabbitSubscriber } from "../base.subscriber";

export class PaymentEmailSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = 'cerascan_events';
    protected readonly queueName = 'payment_email_notifier_queue';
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
     * Mengirim email konfirmasi pembayaran untuk pesanan terkait.
     *
     * @param eventData - Data payload event pembayaran yang berisi `orderId`.
     * @param routingKey - Routing key pesan.
     * @returns Promise yang selesai setelah email dikirim.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        await paymentService.sendPaymentConfirmationEmail(eventData.orderId);
    }
}
