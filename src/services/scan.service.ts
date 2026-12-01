import * as fs from "fs";
import { scanRepository, ScanRepository } from "../repositories/scan.repository";
import { generateId } from "../utils/idGenerator.util";
import { storageService } from "../adapters/storage.adapter";
import { RabbitmqPublisher } from "../transport/rabbitmq/infrastructure/rabbitmq.publisher";
import { quotaService } from "./quota.service";
import { analyticsService } from "./analytics.service";
import type { Scan } from "../models";

export interface InitiateSingleScanInput {
    userId: number | undefined;
    file: Express.Multer.File;
    folderName?: string;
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

    private generateScanIdentifier(): string {
        return `#SCN-${generateId()}`;
    }

    private extractFileBuffer(file: Express.Multer.File): Buffer {
        if (file.buffer) {
            return file.buffer;
        }
        throw new Error("File buffer or path not accessible.");
    }

    async initiateSingleScan(input: InitiateSingleScanInput): Promise<Scan> {
        if (input.userId) {
            const hasQuota = await quotaService.checkAndDecrementQuota(input.userId, 1);
            if (!hasQuota) {
                if (input.file?.path && fs.existsSync(input.file.path)) {
                    try {
                        fs.unlinkSync(input.file.path);
                    } catch (_) {}
                }
                throw new Error("Kuota scan Anda telah habis");
            }
        }

        const folderName = input.folderName || (process.env.NODE_ENV === "production" ? "scans-prod/" : "scans-dev/");
        const fileBuffer = this.extractFileBuffer(input.file);
        const r2ObjectKey = await storageService.uploadFile(fileBuffer, input.file.mimetype, folderName);
        const scanIdentifier = this.generateScanIdentifier();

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
    }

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

        return { pendingScans, quotaExceeded: false };
    }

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

    private async attachFileUrl(scan: Scan): Promise<any> {
        const scanJson: any = typeof scan.toJSON === "function" ? scan.toJSON() : { ...scan };
        if (scanJson.saved_file_name && scanJson.saved_file_name.includes("scans-")) {
            scanJson.file_url = await storageService.getPresignedUrl(scanJson.saved_file_name);
        } else if (scanJson.saved_file_name) {
            scanJson.file_url = `${process.env.BACKEND_URL || "http://localhost:3000"}/uploads/${scanJson.saved_file_name}`;
        }
        return scanJson;
    }

    async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<Array<{ date: string; total_scan: number; defect_count: number }>> {
        return await analyticsService.getScanTrend(limitDays, userId, userRole);
    }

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

    async markScanAsFailed(dbId: number): Promise<number> {
        return await this.repository.update(dbId, {
            prediction: "failed"
        });
    }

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
