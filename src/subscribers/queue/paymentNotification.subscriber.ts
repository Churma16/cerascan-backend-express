import { NotificationService } from "../../clients/notification.client";
import { BaseRabbitSubscriber } from "../base.subscriber";

export class PaymentNotificationSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = 'cerascan_events';
    protected readonly queueName = 'payment_notification_queue';
    protected readonly routingKeys = ['payment.success', 'payment.failed'];

    /**
     * Returns a unique message ID combining `orderId` and `routingKey`.
     *
     * @param eventData - Payment event payload data.
     * @param routingKey - Routing key of the message.
     * @returns Combined `orderId` and `routingKey` string.
     */
    protected getMessageId(eventData: any, routingKey: string): string {
        return `${eventData?.orderId || 'unknown'}-${routingKey}`;
    }

    /**
     * Sends a real-time notification based on the payment status (`payment.success` or `payment.failed`).
     *
     * @param eventData - Payment event payload data.
     * @param routingKey - Routing key of the message.
     * @returns Promise that resolves after the notification is sent.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        if (routingKey === 'payment.success') {
            await NotificationService.emitPaymentSuccess(eventData);
        } else if (routingKey === 'payment.failed') {
            await NotificationService.emitPaymentFailed(eventData);
        }
    }
}
