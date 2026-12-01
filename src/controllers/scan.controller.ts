import { Request, Response } from "express";
import { scanService, QUOTA_INSUFFICIENT_CODE } from "../services/scan.service";
import { sendResponse, sendResponseMulti, sendResponsePaginated } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import { PaginationQueryDto, ScanIdParamDto } from "../schemas/scan.schema";

export class ScanController {
    /**
     * Handles single image scan execution for both authenticated and public endpoints.
     */
    private static async handleSingleScan(req: AuthRequest, res: Response, isPublic: boolean) {
        try {
            if (!isPublic && !req.user?.id) {
                return sendResponse(res, 401, "Akses ditolak. Token kredensial tidak ditemukan.");
            }

            if (!req.file) {
                return sendResponse(res, 404, "Tidak ada file gambar yang diunggah");
            }

            const scanResult = await scanService.initiateSingleScan({
                userId: isPublic ? undefined : req.user!.id,
                file: req.file,
                isPublic
            });

            return sendResponse(res, 202, "Gambar diterima dan sedang diproses oleh AI", scanResult);
        } catch (error: any) {
            if (error?.code === QUOTA_INSUFFICIENT_CODE) {
                return sendResponse(res, 403, error.message);
            }
            console.error(`[Scan Error - ${isPublic ? "Public" : "Single"}]:`, error);
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Starts an asynchronous scan for a single uploaded image (authenticated user).
     *
     * @param req - Authenticated request containing the uploaded image file.
     * @param res - Express response.
     */
    static async scanImage(req: AuthRequest, res: Response) {
        return ScanController.handleSingleScan(req, res, false);
    }

    /**
     * Starts an asynchronous scan for a single uploaded image on the public guest endpoint.
     *
     * @param req - Public request containing the uploaded image file.
     * @param res - Express response.
     */
    static async publicScanImage(req: AuthRequest, res: Response) {
        return ScanController.handleSingleScan(req, res, true);
    }

    /**
     * Starts an asynchronous batch scan for multiple images after checking quota.
     *
     * @param req - Authenticated request containing the uploaded image files.
     * @param res - Express response.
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
     * Fetches paginated scan history for the current user, or all users if admin.
     *
     * @param req - Authenticated request with optional page and limit query params.
     * @param res - Express response.
     */
    static async getScanHistory(req: AuthRequest, res: Response) {
        try {
            if (!req.user?.id) {
                return sendResponse(res, 401, "Pengguna tidak terautentikasi");
            }
            const userId = req.user.role === "admin" ? undefined : req.user.id;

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
     * Fetches paginated public scan history.
     *
     * @param req - Express request with optional page and limit query params.
     * @param res - Express response.
     */
    static async getPublicScanHistory(req: Request, res: Response) {
        try {
            const { page, limit } = (req.query as unknown as PaginationQueryDto) || { limit: 50 };
            const result = await scanService.getScanHistory({ limit, userId: null, page });

            if (page !== undefined && !isNaN(page) && "rows" in result) {
                return sendResponsePaginated(res, "Scan berhasil", result.rows, result.count, page, limit);
            }

            return sendResponseMulti(res, 200, "Scan berhasil", result as any[]);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Deletes a scan record by ID.
     *
     * @param req - Express request with scan ID in params.
     * @param res - Express response.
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
