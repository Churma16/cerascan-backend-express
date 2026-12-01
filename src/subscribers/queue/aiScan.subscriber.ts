import { NotificationService } from "../../clients/notification.client";
import { BaseRabbitSubscriber } from "../base.subscriber";
import { PythonMlGrpcClient } from "../../clients/pythonMlGrpc.client";
import { scanService } from "../../services/scan.service";
import { quotaService } from "../../services/quota.service";
import { storageService } from "../../clients/storage.client";
import { StreamPublisher } from "../../transport/stream/stream.publisher";
import { log } from "../../utils/logger.util";

export class AiScanSubscriber extends BaseRabbitSubscriber {
    protected readonly exchangeName = "cerascan_events";
    protected readonly queueName = "ai_scan_worker_queue";
    protected readonly routingKeys = ["scan.process"];
    protected prefetchCount = 1;

    constructor() {
        super();
    }

    /**
     * Returns a unique message ID based on `db_id` from the scan payload.
     *
     * @param eventData - Scan task payload data.
     * @param routingKey - Routing key of the message.
     * @returns String `db_id`, or `"unknown"` if unavailable.
     */
    protected getMessageId(eventData: any, routingKey: string): string {
        return `${eventData?.db_id || "unknown"}`;
    }

    /**
     * Downloads the image from storage, runs ML inference via gRPC, and publishes the scan result to the stream.
     *
     * @param eventData - Scan task payload containing `r2_object_key`, `original_name`, `scan_id`, `user_id`, and `db_id`.
     * @param routingKey - Routing key of the message.
     * @returns Promise that resolves after the scan result is published.
     */
    protected async processMessage(eventData: any, routingKey: string): Promise<void> {
        const startTime = Date.now();

        const imageBuffer = await storageService.downloadFile(eventData.r2_object_key);
        const predictionResult = await PythonMlGrpcClient.predictImage(imageBuffer, eventData.original_name);
        const inferenceDurationMs = Date.now() - startTime;

        await StreamPublisher.publishScanCompleted({
            scan_id: eventData.scan_id,
            user_id: eventData.user_id,
            db_id: eventData.db_id,
            prediction: predictionResult.prediction,
            confidence_score: predictionResult.confidence_score,
            inference_time: inferenceDurationMs
        });

        log.success("AI Worker", `Selesai Scan ${eventData.scan_id}. Hasil: ${predictionResult.prediction} (${predictionResult.confidence_score}%)`);
    }

    /**
     * Marks the scan as failed in the database, sends a failure notification, and refunds the user's quota if deducted.
     *
     * @param eventData - Failed scan task payload.
     * @param routingKey - Routing key of the message.
     * @param error - Last error from the inference process.
     * @returns Promise that resolves after all recovery steps finish.
     */
    protected async onMaxRetriesExhausted(eventData: any, routingKey: string, error: unknown): Promise<void> {
        if (!eventData) return;

        try {
            if (eventData.db_id) {
                await scanService.markScanAsFailed(eventData.db_id);
                log.info("AI Worker", `Status DB diubah ke 'failed' untuk ID: ${eventData.db_id}`);
            }
        } catch (dbError) {
            console.error("[AI Worker] Gagal mengupdate status database ke failed:", dbError);
        }

        try {
            if (eventData.scan_id) {
                await NotificationService.emitScanFailed({
                    scan_id: eventData.scan_id,
                    db_id: eventData.db_id,
                    user_id: eventData.user_id,
                    error: error instanceof Error ? error.message : "Unknown error"
                });
            }
        } catch (socketError) {
            console.error("[AI Worker] Gagal memancarkan event socket scan_failed:", socketError);
        }

        try {
            if (eventData.user_id && eventData.quota_deducted !== false) {
                await quotaService.refundUserQuota(eventData.user_id);
                log.info("AI Worker", `Kuota user ${eventData.user_id} berhasil dikembalikan (+1) karena gagal scan.`);
            }
        } catch (refundError) {
            console.error("[AI Worker] Gagal mengembalikan kuota user:", refundError);
        }
    }
}
