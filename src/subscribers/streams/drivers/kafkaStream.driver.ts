import { kafka, connectKafkaProducer } from "../../../config/kafka";
import { log } from "../../../utils/logger.util";
import { IStreamConsumerDriver, StreamConsumerItem } from "./streamDriver.interface";

/**
 * Apache Kafka stream consumer driver (used for local/development environments).
 */
export class KafkaStreamDriver implements IStreamConsumerDriver {
    /**
     * Connects the Kafka producer and registers all consumers on the target topic.
     *
     * @param streamTarget - Kafka topic name to listen to.
     * @param consumers - List of consumers and their handlers.
     * @returns Promise that resolves after all consumers are registered or skipped if Kafka is disconnected.
     */
    async start(streamTarget: string, consumers: StreamConsumerItem[]): Promise<void> {
        const isKafkaConnected = await connectKafkaProducer();
        if (!isKafkaConnected) {
            log.warn(
                "Kafka Stream Driver",
                "Kafka tidak terhubung. Stream worker dilewati; in-memory fallback akan digunakan jika ada event."
            );
            return;
        }

        for (const consumerDef of consumers) {
            await this.registerConsumer(streamTarget, consumerDef);
        }
    }

    /**
     * Registers a single Kafka consumer, subscribes to the topic, and starts reading messages.
     *
     * @param streamTarget - Kafka topic name.
     * @param consumerDef - Consumer definition containing `name`, `groupId`, and `handler`.
     * @returns Promise that resolves when the consumer is active.
     */
    private async registerConsumer(streamTarget: string, consumerDef: StreamConsumerItem): Promise<void> {
        try {
            const consumer = kafka.consumer({ groupId: consumerDef.groupId });
            await consumer.connect();
            await consumer.subscribe({ topic: streamTarget, fromBeginning: false });

            await consumer.run({
                eachMessage: async ({ message }) => {
                    await this.processMessage(message, consumerDef);
                }
            });

            log.info("Kafka Stream Driver", `Consumer aktif: [${consumerDef.name}] di topik '${streamTarget}'`);
        } catch (error: any) {
            log.error("Kafka Stream Driver", `Gagal mendaftarkan consumer [${consumerDef.name}]: ${error.message}`);
        }
    }

    /**
     * Parses a Kafka message as JSON and passes it to the consumer handler.
     *
     * @param message - Raw message object from Kafka.
     * @param consumerDef - Consumer definition handling the message.
     * @returns Promise that resolves after the message is processed.
     */
    private async processMessage(message: any, consumerDef: StreamConsumerItem): Promise<void> {
        const messageString = message.value?.toString();
        if (!messageString) {
            return;
        }

        try {
            const payload = JSON.parse(messageString);
            await consumerDef.handler(payload);
        } catch (err: any) {
            log.error(`Kafka Stream [${consumerDef.name}]`, `Gagal memproses pesan: ${err.message}`);
        }
    }
}
