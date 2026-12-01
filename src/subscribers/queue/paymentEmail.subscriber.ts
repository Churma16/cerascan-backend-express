import { paymentService } from "../../services/payment.service";
import { BaseRabbitSubscriber } from "../base.subscriber";

export class PaymentEmailSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = 'cerascan_events';
    protected readonly queueName = 'payment_email_notifier_queue';
    protected readonly routingKeys = ['payment.success'];

    /**
     * Returns a unique message ID based on `orderId`.
     *
     * @param eventData - Payment event payload data.
     * @param routingKey - Routing key of the message.
     * @returns String `orderId`, or `'unknown'` if unavailable.
     */
    protected getMessageId(eventData: any, routingKey: string): string {
        return `${eventData?.orderId || 'unknown'}`;
    }

    /**
     * Sends a payment confirmation email for the order.
     *
     * @param eventData - Payment event payload containing `orderId`.
     * @param routingKey - Routing key of the message.
     * @returns Promise that resolves after the email is sent.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        await paymentService.sendPaymentConfirmationEmail(eventData.orderId);
    }
}
