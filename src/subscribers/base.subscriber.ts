import {getRabbitChannel} from "../config/rabbitmq";
import {RabbitmqPublisher} from "../transport/rabbitmq/infrastructure/rabbitmq.publisher";
import { log } from "../utils/logger.util";
import { NotificationService } from "../clients/notification.client";
import { DeadLetterMessage } from "../models";

export abstract class BaseRabbitSubscriber {
    protected abstract readonly exchangeName: string;
    protected abstract readonly queueName: string;
    protected abstract readonly routingKeys: string[];
    protected prefetchCount?: number;

    protected readonly maxRetries: number = 3;
    private retryMap = new Map<string, number>();

    /**
     * Memproses pesan yang diterima dari queue RabbitMQ.
     *
     * @param eventData - Data payload hasil parsing JSON dari pesan.
     * @param routingKey - Routing key pesan yang diterima.
     * @returns Promise yang selesai ketika pemrosesan pesan berakhir.
     */
    protected abstract processMessage(eventData: any, routingKey: string): Promise<void>;

    /**
     * Menghasilkan ID unik pesan untuk pelacakan retry.
     *
     * @param eventData - Data payload pesan.
     * @param routingKey - Routing key pesan.
     * @returns ID unik pesan sebagai string.
     */
    protected abstract getMessageId(eventData: any, routingKey: string): string;

    /**
     * Hook opsional yang dijalankan ketika batas maksimum retry terlampaui sebelum pesan masuk ke DLX.
     *
     * @param eventData - Data payload pesan yang gagal diproses.
     * @param routingKey - Routing key pesan.
     * @param error - Error terakhir yang menyebabkan kegagalan.
     * @returns Promise yang selesai setelah penanganan DLQ selesai.
     */
    protected async onMaxRetriesExhausted(eventData: any, routingKey: string, error: unknown): Promise<void> {
    }

    /**
     * Menginisialisasi queue, melakukan binding routing key, dan mulai mengonsumsi pesan dari RabbitMQ.
     *
     * @returns Promise yang selesai saat consumer aktif.
     */
    async start(): Promise<void> {
        try {
            const channel = getRabbitChannel();

            if (this.prefetchCount) {
                channel.prefetch(this.prefetchCount);
            }

            if (process.env.NODE_ENV !== 'production') {
                try {
                    await channel.deleteQueue(this.queueName);
                    log.info('Worker', `Queue lama '${this.queueName}' dihapus`);
                } catch (err) {
                    // Abaikan jika queue tidak ada
                }
            }

            await channel.assertQueue(this.queueName, {
                durable: true,
                arguments: {
                    'x-dead-letter-exchange': RabbitmqPublisher.getDLXExchangeName()
                }
            });

            for (const key of this.routingKeys) {
                await channel.bindQueue(this.queueName, this.exchangeName, key);
            }

            log.info('Worker', `Mendengarkan event '${this.routingKeys.join(', ')}' di antrean '${this.queueName}'...`);

            await channel.consume(this.queueName, async (msg: any) => {
                if (!msg) return;

                const routingKey = msg.fields.routingKey;
                let eventData: any = null;
                let messageId = 'unknown';

                try {
                    eventData = JSON.parse(msg.content.toString());
                    messageId = this.getMessageId(eventData, routingKey);
                } catch (e) {
                    log.error(`Worker ${this.queueName}`, `Gagal mem-parsing payload pesan: ${e instanceof Error ? e.message : String(e)}`);
                }

                try {
                    log.info(`Worker ${this.queueName}`, 'Menerima tugas:', eventData || 'Payload tidak valid');

                    await this.processMessage(eventData, routingKey);

                    channel.ack(msg);
                    log.success(`Worker ${this.queueName}`, `Tugas berhasil diproses untuk ID: ${messageId}`);
                    this.retryMap.delete(messageId);

                } catch (error: unknown) {
                    const retryCount = this.retryMap.get(messageId) || 0;
                    const errorMsg = error instanceof Error ? error.message : String(error);
                    log.error(
                        `Worker ${this.queueName}`, 
                        `Gagal memproses (Retry ${retryCount}/${this.maxRetries}): ${errorMsg}`
                    );

                    if (retryCount < this.maxRetries) {
                        this.retryMap.set(messageId, retryCount + 1);
                        channel.nack(msg, false, true);
                        return;
                    }

                    try {
                        const rawUserId = eventData?.user_id;
                        const parsedUserId = (typeof rawUserId === 'number' && !isNaN(rawUserId)) ? rawUserId : null;
                        const trackingMessageId = String(eventData?.orderId || eventData?.db_id || eventData?.scan_id || messageId || 'unknown');

                        await DeadLetterMessage.create({
                            message_id: trackingMessageId,
                            routing_key: routingKey,
                            queue_name: this.queueName,
                            user_id: parsedUserId,
                            payload: eventData || {},
                            error_message: errorMsg,
                            retry_count: this.maxRetries,
                            status: 'dead',
                        });
                    } catch (dbPersistenceError) {
                        log.error(
                            `Worker ${this.queueName}`,
                            `Gagal mencatat DLQ ke database: ${dbPersistenceError instanceof Error ? dbPersistenceError.message : String(dbPersistenceError)}`
                        );
                    }

                    try {
                        await this.onMaxRetriesExhausted(eventData, routingKey, error);
                    } catch (hookError) {
                        log.error(
                            `Worker ${this.queueName}`, 
                            `Error saat menjalankan onMaxRetriesExhausted: ${hookError instanceof Error ? hookError.message : String(hookError)}`
                        );
                    }

                    channel.nack(msg, false, false);
                    log.error(`Worker ${this.queueName}`, `Gagal setelah ${this.maxRetries} retry, masuk ke DLX`);
                    this.retryMap.delete(messageId);

                    await NotificationService.emitDlqUpdated({ action: 'add', data: { messageId, routingKey } });
                }
            }, {noAck: false});

        } catch (error: unknown) {
            log.error(`Worker ${this.queueName}`, `Gagal menyalakan subscriber: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}
