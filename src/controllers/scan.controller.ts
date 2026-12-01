import { Request, Response } from "express";
import { scanService } from "../services/scan.service";
import { sendResponse, sendResponseMulti, sendResponsePaginated } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import { PaginationQueryDto, ScanIdParamDto } from "../schemas/scan.schema";

export class ScanController {
    /**
     * Memulai proses scan satu gambar secara asinkron.
     *
     * @param req - Request terautentikasi berisi file gambar unggahan.
     * @param res - Response Express.
     */
    static async scanImage(req: AuthRequest, res: Response) {
        try {
            const userId = req.user?.id;

            if (!req.file) {
                return sendResponse(res, 404, "Tidak ada file gambar yang diunggah");
            }

            const scanResult = await scanService.initiateSingleScan({
                userId,
                file: req.file
            });

            return sendResponse(res, 202, "Gambar diterima dan sedang diproses oleh AI", scanResult);
        } catch (error: any) {
            console.error("[Scan Error - Single]:", error);
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Memulai proses scan banyak gambar sekaligus secara asinkron dengan pengecekan kuota.
     *
     * @param req - Request terautentikasi berisi daftar file gambar unggahan.
     * @param res - Response Express.
     */
    static async batchScanImages(req: AuthRequest, res: Response) {
        try {
            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                return sendResponse(res, 400, "Tidak ada gambar yang diunggah");
            }

            const userId = req.user?.id;
            const batchResult = await scanService.initiateBatchScans(userId, files);

            if (batchResult.quotaExceeded) {
                return sendResponse(
                    res,
                    403,
                    `Sisa kuota harian Anda tidak cukup untuk memindai ${files.length} gambar sekaligus. Silakan upgrade paket Anda.`
                );
            }

            return sendResponse(
                res,
                202,
                `${files.length} gambar diterima dan sedang antre diproses AI`,
                batchResult.pendingScans
            );
        } catch (error: any) {
            console.error("[Scan Error - Batch]:", error);
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil riwayat scan milik pengguna (atau semua jika admin) dengan dukungan pagination.
     *
     * @param req - Request terautentikasi berisi query page dan limit opsional.
     * @param res - Response Express.
     */
    static async getScanHistory(req: AuthRequest, res: Response) {
        try {
            let userId = req.user?.id;
            if (req.user?.role === "admin") {
                userId = undefined;
            }

            const { page, limit } = (req.query as unknown as PaginationQueryDto) || { limit: 50 };
            const result = await scanService.getScanHistory({ limit, userId, page });

            if (page !== undefined && !isNaN(page) && "rows" in result) {
                return sendResponsePaginated(res, "Scan berhasil", result.rows, result.count, page, limit);
            }

            return sendResponseMulti(res, 200, "Scan berhasil", result as any[]);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil riwayat scan publik dengan dukungan pagination.
     *
     * @param req - Request Express berisi query page dan limit opsional.
     * @param res - Response Express.
     */
    static async getPublicScanHistory(req: Request, res: Response) {
        try {
            const { page, limit } = (req.query as unknown as PaginationQueryDto) || { limit: 50 };
            const result = await scanService.getScanHistory({ limit, page });

            if (page !== undefined && !isNaN(page) && "rows" in result) {
                return sendResponsePaginated(res, "Scan berhasil", result.rows, result.count, page, limit);
            }

            return sendResponseMulti(res, 200, "Scan berhasil", result as any[]);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Menghapus data scan berdasarkan id.
     *
     * @param req - Request Express berisi id scan di params.
     * @param res - Response Express.
     */
    static async deleteScan(req: Request, res: Response) {
        try {
            const { id } = req.params as unknown as ScanIdParamDto;
            const isDeleted = await scanService.deleteScanById(id);

            if (!isDeleted) {
                return sendResponse(res, 404, "Data scan tidak ditemukan");
            }

            return sendResponse(res, 200, "Data scan berhasil dihapus");
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }
}
