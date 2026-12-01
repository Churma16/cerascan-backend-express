import * as fs from "fs";
import { scanRepository, ScanRepository } from "../repositories/scan.repository";
import { generateId } from "../utils/idGenerator.util";
import { storageService } from "../clients/storage.client";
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

    /**
     * Membuat pengenal unik untuk setiap pemindaian baru.
     *
     * @returns String ID scan dengan format `#SCN-<id>`.
     */
    private generateScanIdentifier(): string {
        return `#SCN-${generateId()}`;
    }

    /**
     * Mengambil buffer file dari objek upload Multer.
     *
     * @param file - File hasil upload Multer.
     * @returns Buffer isi file.
     * @throws Error jika buffer file tidak tersedia.
     */
    private extractFileBuffer(file: Express.Multer.File): Buffer {
        if (file.buffer) {
            return file.buffer;
        }
        throw new Error("File buffer or path not accessible.");
    }

    /**
     * Memulai proses pemindaian tunggal: memeriksa dan mengurangi kuota,
     * mengunggah gambar ke storage R2, menyimpan record scan berstatus `processing`,
     * dan mengirim event ke RabbitMQ.
     *
     * @param input - Data input pemindaian tunggal (`userId`, `file`, `folderName`).
     * @returns Entitas scan yang baru dibuat.
     * @throws Error jika kuota scan pengguna telah habis atau buffer file tidak tersedia.
     */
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

    /**
     * Memulai proses pemindaian massal (batch) untuk beberapa file sekaligus.
     * Jika kuota tidak mencukupi untuk seluruh file, file sementara dibersihkan dan mengembalikan `quotaExceeded: true`.
     *
     * @param userId - ID pengguna (opsional).
     * @param files - Daftar file gambar yang akan dipindai.
     * @returns Daftar scan yang dibuat beserta status apakah kuota terlampaui.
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

    /**
     * Mengambil riwayat pemindaian dengan dukungan filter pengguna dan paginasi opsional,
     * serta melampirkan URL file yang dapat diakses.
     *
     * @param options - Opsi filter dan paginasi (`limit`, `userId`, `page`).
     * @returns Daftar riwayat scan atau objek hasil paginasi.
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
     * Melampirkan URL akses file (presigned URL R2 atau URL lokal) ke objek JSON scan.
     *
     * @param scan - Entitas scan dari database.
     * @returns Objek JSON scan yang sudah dilengkapi properti `file_url`.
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
     * Mengambil tren jumlah pemindaian harian melalui AnalyticsService.
     *
     * @param limitDays - Jumlah hari ke belakang yang ditampilkan (default: 7).
     * @param userId - ID pengguna untuk filter data (opsional).
     * @param userRole - Peran pengguna (opsional).
     * @returns Daftar tren pemindaian harian.
     */
    async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<Array<{ date: string; total_scan: number; defect_count: number }>> {
        return await analyticsService.getScanTrend(limitDays, userId, userRole);
    }

    /**
     * Menghapus data scan berdasarkan ID beserta file gambarnya di storage jika ada.
     *
     * @param scanId - ID scan di database.
     * @returns `true` jika berhasil dihapus, atau `false` jika scan tidak ditemukan.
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
     * Memperbarui status scan menjadi berhasil beserta hasil prediksi dan metrik inferensi.
     *
     * @param dbId - ID record scan di database.
     * @param prediction - Label hasil prediksi model.
     * @param confidenceScore - Skor kepercayaan prediksi.
     * @param inferenceTime - Durasi waktu inferensi (misalnya `"120ms"`).
     * @returns Jumlah baris yang diperbarui di database.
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
     * Menandai status scan sebagai `failed` di database.
     *
     * @param dbId - ID record scan di database.
     * @returns Jumlah baris yang diperbarui di database.
     */
    async markScanAsFailed(dbId: number): Promise<number> {
        return await this.repository.update(dbId, {
            prediction: "failed"
        });
    }

    /**
     * Mencatat data analitik hasil scan dan memperbarui agregasi KPI pengguna.
     *
     * @param payload - Data metrik hasil pemindaian.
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
