import { getRabbitChannel } from "../../config/rabbitmq";
import { getKafkaProducer } from "../../config/kafka";
import { handleScanPersistenceMessage } from "../../subscribers/streams/handlers/scanPersistence.handler";
import { handleAnalyticsMessage } from "../../subscribers/streams/handlers/scanAnalytics.handler";
import { handleScanBroadcastMessage } from "../../subscribers/streams/handlers/scanBroadcast.handler";
import { log } from "../../utils/logger.util";

export interface ScanCompletedPayload {
    scan_id: string;
    user_id?: number;
    db_id?: number | string;
    prediction: string;
    confidence_score: number;
    inference_time: number | string;
}

export class StreamPublisher {
    private static readonly KAFKA_TOPIC = "ceramic-scan-completed";
    private static readonly RABBIT_STREAM_NAME = "ceramic-scan-completed-stream";

    /**
     * Publishes an AI scan completion event to the stream broker.
     * Uses RabbitMQ Streams in production and Kafka in local/development mode.
     *
     * @param payload - AI scan inference result data.
     * @returns Promise that resolves after the event is published or fallback runs.
     */
    static async publishScanCompleted(payload: ScanCompletedPayload): Promise<void> {
        const isProduction = process.env.NODE_ENV === "production";

        if (isProduction) {
            await this.publishToRabbitStream(payload);
        } else {
            await this.publishToKafka(payload);
        }
    }

    /**
     * Sends a scan completion event to the RabbitMQ Stream exchange, or runs local fallback on failure.
     *
     * @param payload - AI scan inference result data.
     * @returns Promise that resolves after publishing or fallback completes.
     */
    private static async publishToRabbitStream(payload: ScanCompletedPayload): Promise<void> {
        try {
            const channel = getRabbitChannel();
            if (!channel) {
                log.error("StreamPublisher", "RabbitMQ Channel belum terhubung, fallback eksekusi lokal.");
                await this.executeFallback(payload);
                return;
            }

            const exchangeName = `${this.RABBIT_STREAM_NAME}-exchange`;
            await channel.assertExchange(exchangeName, "fanout", { durable: true });

            const messagePayload = {
                ...payload,
                timestamp: new Date().toISOString()
            };

            const success = channel.publish(
                exchangeName,
                "",
                Buffer.from(JSON.stringify(messagePayload)),
                { persistent: true }
            );

            if (success) {
                log.success("StreamPublisher", `Event scan_id ${payload.scan_id} berhasil dikirim ke RabbitMQ Stream exchange '${exchangeName}'`);
            } else {
                log.warn("StreamPublisher", `Buffer stream penuh, event scan_id ${payload.scan_id} mungkin tertunda`);
            }
        } catch (error: any) {
            log.error("StreamPublisher", `Gagal mengirim ke RabbitMQ Stream: ${error.message}`);
            await this.executeFallback(payload);
        }
    }

    /**
     * Sends a scan completion event to the Kafka topic, or runs local fallback if the producer is inactive.
     *
     * @param payload - AI scan inference result data.
     * @returns Promise that resolves after publishing or fallback completes.
     */
    private static async publishToKafka(payload: ScanCompletedPayload): Promise<void> {
        try {
            const producer = getKafkaProducer();

            if (!producer) {
                log.warn(
                    "StreamPublisher",
                    "[Kafka] Producer tidak aktif di dev mode. Menjalankan handler secara langsung (local fallback)."
                );
                await this.executeFallback(payload);
                return;
            }

            await producer.send({
                topic: this.KAFKA_TOPIC,
                messages: [
                    {
                        key: payload.scan_id,
                        value: JSON.stringify({
                            ...payload,
                            timestamp: new Date().toISOString()
                        })
                    }
                ]
            });

            log.success("StreamPublisher", `Event scan_id ${payload.scan_id} berhasil dikirim ke Kafka topic '${this.KAFKA_TOPIC}'`);
        } catch (error: any) {
            log.error("StreamPublisher", `Gagal mengirim ke Kafka: ${error.message}. Menjalankan fallback lokal.`);
            await this.executeFallback(payload);
        }
    }

    /**
     * Runs persistence, analytics, and broadcast handlers directly when the stream broker is unreachable.
     *
     * @param payload - AI scan inference result data.
     * @returns Promise that resolves after all fallback handlers finish.
     */
    private static async executeFallback(payload: ScanCompletedPayload): Promise<void> {
        try {
            await Promise.all([
                handleScanPersistenceMessage(payload),
                handleAnalyticsMessage({
                    scan_id: payload.scan_id,
                    user_id: payload.user_id || 0,
                    prediction: payload.prediction,
                    confidence_score: payload.confidence_score,
                    inference_time: payload.inference_time
                }),
                handleScanBroadcastMessage(payload)
            ]);
            log.info("StreamPublisher", `Fallback lokal selesai diproses untuk scan_id: ${payload.scan_id}`);
        } catch (fallbackError: any) {
            log.error("StreamPublisher", `Gagal mengeksekusi fallback lokal: ${fallbackError.message}`);
        }
    }
}
