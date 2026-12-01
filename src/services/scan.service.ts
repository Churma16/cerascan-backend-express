import * as fs from "fs";
import { scanRepository, ScanRepository } from "../repositories/scan.repository";
import { generateId } from "../utils/idGenerator.util";
import { storageService } from "../clients/storage.client";
import { RabbitmqPublisher } from "../transport/rabbitmq/infrastructure/rabbitmq.publisher";
import { quotaService } from "./quota.service";
import { analyticsService } from "./analytics.service";
import type { Scan } from "../models";

export const QUOTA_INSUFFICIENT_CODE = "QUOTA_INSUFFICIENT";

export interface InitiateSingleScanInput {
    userId: number | undefined;
    file: Express.Multer.File;
    folderName?: string;
    isPublic?: boolean;
}

export interface PaginatedResult<T> {
    rows: T[];
    count: number;
    page: number;
    limit: number;
}

export interface GetScanHistoryOptions {
    limit?: number;
    userId?: number | null;
    page?: number;
}

export class ScanService {
    private repository: ScanRepository;

    constructor(customRepository: ScanRepository = scanRepository) {
        this.repository = customRepository;
    }

    /**
     * Generates a unique identifier for a new scan.
     *
     * @returns Scan ID string formatted as `#SCN-<id>`.
     */
    private generateScanIdentifier(): string {
        return `#SCN-${generateId()}`;
    }

    /**
     * Extracts the file buffer from a Multer upload object.
     *
     * @param file - Uploaded Multer file.
     * @returns File contents buffer.
     * @throws Error if the file buffer is not available.
     */
    private extractFileBuffer(file: Express.Multer.File): Buffer {
        if (file.buffer) {
            return file.buffer;
        }
        throw new Error("File buffer or path not accessible.");
    }

    /**
     * Starts a single scan: checks and deducts quota, uploads the image to R2 storage,
     * saves a scan record with `processing` status, and publishes a `scan.process` event to RabbitMQ.
     *
     * @param input - Single scan input (`userId`, `file`, `folderName`).
     * @returns Newly created scan entity.
     * @throws Error if the user's scan quota is exhausted or the file buffer is unavailable.
     */
    async initiateSingleScan(input: InitiateSingleScanInput): Promise<Scan> {
        if (!input.isPublic && !input.userId) {
            throw new Error("User ID wajib diisi untuk scan terautentikasi");
        }

        if (input.userId) {
            const hasQuota = await quotaService.checkAndDecrementQuota(input.userId, 1);
            if (!hasQuota) {
                if (input.file?.path && fs.existsSync(input.file.path)) {
                    try {
                        fs.unlinkSync(input.file.path);
                    } catch (_) {}
                }
                throw Object.assign(new Error("Kuota scan Anda telah habis"), { code: QUOTA_INSUFFICIENT_CODE });
            }
        }

        const folderName = input.folderName || (process.env.NODE_ENV === "production" ? "scans-prod/" : "scans-dev/");
        const scanIdentifier = this.generateScanIdentifier();

        try {
            const fileBuffer = this.extractFileBuffer(input.file);
            const r2ObjectKey = await storageService.uploadFile(fileBuffer, input.file.mimetype, folderName);

            const createdScan = await this.repository.create({
                scan_id: scanIdentifier,
                file_name: input.file.originalname,
                saved_file_name: r2ObjectKey,
                prediction: "processing",
                confidence: 0,
                inference_time: "0ms",
                user_id: input.userId
            });

            await RabbitmqPublisher.publishEvent("scan.process", {
                db_id: createdScan.id,
                user_id: input.userId,
                scan_id: scanIdentifier,
                r2_object_key: r2ObjectKey,
                original_name: input.file.originalname
            });

            return createdScan;
        } catch (error) {
            if (input.userId) {
                await quotaService.refundUserQuota(input.userId, 1);
            }
            throw error;
        }
    }

    /**
     * Starts a batch scan for multiple files at once.
     * If quota is insufficient for all files, cleans up temporary files and returns `quotaExceeded: true`.
     *
     * @param userId - User ID (optional).
     * @param files - List of image files to scan.
     * @returns Created scan records and whether quota was exceeded.
     */
    async initiateBatchScans(
        userId: number | undefined,
        files: Express.Multer.File[]
    ): Promise<{ pendingScans: Scan[]; quotaExceeded: boolean }> {
        const totalImages = files.length;
        const hasAvailableQuota = await quotaService.checkAndDecrementQuota(userId, totalImages);

        if (!hasAvailableQuota) {
            for (const file of files) {
                if (!file.path || !fs.existsSync(file.path)) {
                    continue;
                }
                try {
                    fs.unlinkSync(file.path);
                } catch (_) {}
            }
            return { pendingScans: [], quotaExceeded: true };
        }

        const pendingScans: Scan[] = [];
        const folderName = process.env.NODE_ENV === "production" ? "scans-prod/" : "scans-dev/";

        try {
            for (const file of files) {
                const fileBuffer = this.extractFileBuffer(file);
                const scanIdentifier = this.generateScanIdentifier();
                const r2ObjectKey = await storageService.uploadFile(fileBuffer, file.mimetype, folderName);

                const createdScan = await this.repository.create({
                    scan_id: scanIdentifier,
                    file_name: file.originalname,
                    saved_file_name: r2ObjectKey,
                    prediction: "processing",
                    confidence: 0,
                    inference_time: "0ms",
                    user_id: userId
                });

                await RabbitmqPublisher.publishEvent("scan.process", {
                    db_id: createdScan.id,
                    user_id: userId,
                    scan_id: scanIdentifier,
                    r2_object_key: r2ObjectKey,
                    original_name: file.originalname
                });

                pendingScans.push(createdScan);
            }
        } catch (error) {
            const unqueuedCount = totalImages - pendingScans.length;
            if (userId && unqueuedCount > 0) {
                await quotaService.refundUserQuota(userId, unqueuedCount);
            }
            throw error;
        }

        return { pendingScans, quotaExceeded: false };
    }

    /**
     * Fetches scan history with optional user filtering and pagination,
     * attaching accessible file URLs to each record.
     *
     * @param options - Filter and pagination options (`limit`, `userId`, `page`).
     * @returns List of scan history items or a paginated result object.
     */
    async getScanHistory(options: GetScanHistoryOptions = {}): Promise<any[] | PaginatedResult<any>> {
        const { limit = 50, userId, page } = options;
        const whereClause: any = {};
        if (userId !== undefined && userId !== null) {
            whereClause.user_id = userId;
        }

        if (page !== undefined && !isNaN(page)) {
            const offset = (page - 1) * limit;
            const paginatedResults = await this.repository.findAndCountAll({
                where: whereClause,
                order: [["createdAt", "DESC"]],
                limit,
                offset
            });

            const enrichedRows = await Promise.all(
                paginatedResults.rows.map(scan => this.attachFileUrl(scan))
            );

            return {
                rows: enrichedRows,
                count: paginatedResults.count,
                page,
                limit
            };
        }

        const scans = await this.repository.findAll({
            where: whereClause,
            order: [["createdAt", "DESC"]],
            limit
        });

        return await Promise.all(scans.map(scan => this.attachFileUrl(scan)));
    }

    /**
     * Attaches an accessible file URL (R2 presigned URL or local URL) to a scan JSON object.
     *
     * @param scan - Scan entity from the database.
     * @returns Scan JSON object with `file_url` populated.
     */
    private async attachFileUrl(scan: Scan): Promise<any> {
        const scanJson: any = typeof scan.toJSON === "function" ? scan.toJSON() : { ...scan };
        if (scanJson.saved_file_name && scanJson.saved_file_name.includes("scans-")) {
            scanJson.file_url = await storageService.getPresignedUrl(scanJson.saved_file_name);
        } else if (scanJson.saved_file_name) {
            scanJson.file_url = `${process.env.BACKEND_URL || "http://localhost:3000"}/uploads/${scanJson.saved_file_name}`;
        }
        return scanJson;
    }

    /**
     * Fetches daily scan count trends via AnalyticsService.
     *
     * @param limitDays - Number of past days to include (default: 7).
     * @param userId - User ID to filter data (optional).
     * @param userRole - User role (optional).
     * @returns List of daily scan trend items.
     */
    async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<Array<{ date: string; total_scan: number; defect_count: number }>> {
        return await analyticsService.getScanTrend(limitDays, userId, userRole);
    }

    /**
     * Deletes a scan record by ID along with its image file in storage if present.
     *
     * @param scanId - Scan ID in the database.
     * @returns `true` if deleted, or `false` if the scan is not found.
     */
    async deleteScanById(scanId: number): Promise<boolean> {
        const scan = await this.repository.findById(scanId);
        if (!scan) {
            return false;
        }

        if (scan.saved_file_name) {
            try {
                await storageService.deleteFile(scan.saved_file_name);
            } catch (storageError) {
                console.error("[warn] Failed to delete file from storage during scan deletion:", storageError);
            }
        }

        return await this.repository.destroy(scanId);
    }

    /**
     * Updates a scan record with its prediction result and inference metrics.
     *
     * @param dbId - Scan record ID in the database.
     * @param prediction - Model prediction label.
     * @param confidenceScore - Prediction confidence score.
     * @param inferenceTime - Inference duration string (e.g. `"120ms"`).
     * @returns Number of updated database rows.
     */
    async markScanAsSuccess(
        dbId: number,
        prediction: string,
        confidenceScore: number,
        inferenceTime: string
    ): Promise<number> {
        return await this.repository.update(dbId, {
            prediction,
            confidence: confidenceScore,
            inference_time: inferenceTime
        });
    }

    /**
     * Marks a scan record as `failed` in the database.
     *
     * @param dbId - Scan record ID in the database.
     * @returns Number of updated database rows.
     */
    async markScanAsFailed(dbId: number): Promise<number> {
        return await this.repository.update(dbId, {
            prediction: "failed"
        });
    }

    /**
     * Records scan analytics data and increments the user's KPI aggregates.
     *
     * @param payload - Scan result metrics.
     */
    async recordScanAnalytics(payload: {
        scan_id: string;
        user_id: number;
        prediction: string;
        confidence_score: number;
        inference_time: number;
    }): Promise<void> {
        await this.repository.recordAnalytics(payload);

        const isDefect = ["crack", "scratch", "stain"].includes((payload.prediction || "").toLowerCase());
        await this.repository.incrementScanKpi(payload.user_id || 0, payload.confidence_score, isDefect);
    }
}

export const scanService = new ScanService();
