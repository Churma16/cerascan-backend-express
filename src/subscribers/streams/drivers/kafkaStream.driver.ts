import { kafka, connectKafkaProducer } from "../../../config/kafka";
import { log } from "../../../utils/logger.util";
import { IStreamConsumerDriver, StreamConsumerItem } from "./streamDriver.interface";

/**
 * Driver stream consumer berbasis Apache Kafka (digunakan untuk lingkungan lokal/development).
 */
export class KafkaStreamDriver implements IStreamConsumerDriver {
    /**
     * Menghubungkan producer Kafka dan mendaftarkan seluruh consumer pada topik target.
     *
     * @param streamTarget - Nama topik Kafka yang akan didengarkan.
     * @param consumers - Daftar consumer beserta handler masing-masing.
     * @returns Promise yang selesai setelah semua consumer terdaftar atau dilewati jika Kafka tidak terhubung.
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
     * Mendaftarkan satu consumer Kafka, melakukan subscribe ke topik, dan mulai membaca pesan.
     *
     * @param streamTarget - Nama topik Kafka.
     * @param consumerDef - Definisi consumer yang berisi `name`, `groupId`, dan `handler`.
     * @returns Promise yang selesai setelah consumer aktif.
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
     * Mem-parsing pesan Kafka menjadi JSON lalu meneruskannya ke handler consumer.
     *
     * @param message - Objek pesan mentah dari Kafka.
     * @param consumerDef - Definisi consumer yang menangani pesan.
     * @returns Promise yang selesai setelah pesan selesai diproses.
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
