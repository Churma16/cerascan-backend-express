import { BaseRabbitSubscriber } from "../base.subscriber";
import { paymentService } from "../../services/payment.service";

export class PaymentFulfillmentSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = 'cerascan_events';
    protected readonly queueName = 'payment_fulfillment_queue';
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
     * Processes a payment webhook event to complete order fulfillment.
     *
     * @param eventData - Payment event payload data.
     * @param routingKey - Routing key of the message.
     * @returns Promise that resolves after fulfillment finishes.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        await paymentService.processPaymentWebhookEvent(eventData);
    }
}
