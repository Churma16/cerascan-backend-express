import { Request, Response } from "express";
import { sendResponse, sendResponseMulti } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import { dlqService } from "../services/dlq.service";

export class DLQController {
    /**
     * Mengambil daftar pesan di antrean gagal (DLQ) milik pengguna atau semua jika admin.
     *
     * @param req - Request terautentikasi berisi data user.
     * @param res - Response Express.
     */
    static async getDLQMessages(req: AuthRequest, res: Response) {
        try {
            const requestUserId = req.user?.id;
            const requestUserRole = req.user?.role || "user";

            if (!requestUserId) {
                return sendResponse(res, 400, "ID pengguna tidak ditemukan");
            }

            const messages = await dlqService.getDlqMessages(requestUserId, requestUserRole === "admin", 100);
            return sendResponseMulti(res, 200, "Daftar antrean gagal berhasil diambil", messages);
        } catch (error: any) {
            if (error.message?.includes("403") || error.statusCode === 403) {
                return sendResponse(res, 403, error.message);
            }
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengirim ulang satu pesan dari antrean gagal (DLQ) ke RabbitMQ.
     *
     * @param req - Request terautentikasi berisi id pesan pada body.
     * @param res - Response Express.
     */
    static async retryDLQMessage(req: AuthRequest, res: Response) {
        try {
            const { id } = req.body;
            if (!id) {
                return sendResponse(res, 400, "Payload ID wajib disertakan");
            }

            const requestUserId = req.user?.id;
            const requestUserRole = req.user?.role || "user";

            if (!requestUserId) {
                return sendResponse(res, 400, "ID pengguna tidak ditemukan");
            }

            const success = await dlqService.retryDlqMessage(String(id), requestUserId, requestUserRole === "admin");
            if (success) {
                return sendResponse(res, 200, `Pesan dengan ID ${id} berhasil dikirim ulang ke RabbitMQ`);
            } else {
                return sendResponse(res, 404, `Pesan dengan ID ${id} tidak ditemukan di antrean gagal atau Anda tidak memiliki akses.`);
            }
        } catch (error: any) {
            if (error.message?.includes("403") || error.statusCode === 403) {
                return sendResponse(res, 403, error.message);
            }
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengirim ulang seluruh pesan di antrean gagal (DLQ) yang dapat diakses pengguna.
     *
     * @param req - Request terautentikasi berisi data user.
     * @param res - Response Express.
     */
    static async retryAllDLQMessages(req: AuthRequest, res: Response) {
        try {
            const requestUserId = req.user?.id;
            const requestUserRole = req.user?.role || "user";

            if (!requestUserId) {
                return sendResponse(res, 400, "ID pengguna tidak ditemukan");
            }

            const result = await dlqService.retryAllDlqMessages(requestUserId, requestUserRole === "admin");
            return sendResponse(res, 200, `${result.successCount} pesan berhasil dikirim ulang. ${result.skippedCount} pesan dilewati.`);
        } catch (error: any) {
            if (error.message?.includes("403") || error.statusCode === 403) {
                return sendResponse(res, 403, error.message);
            }
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Menghapus seluruh pesan yang ada di antrean gagal (DLQ).
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async purgeDLQ(req: Request, res: Response) {
        try {
            await dlqService.purgeDlq();
            return sendResponse(res, 200, "Seluruh antrean gagal berhasil dibersihkan");
        } catch (error: any) {
            if (error.message?.includes("403") || error.statusCode === 403) {
                return sendResponse(res, 403, error.message);
            }
            return sendResponse(res, 500, error.message);
        }
    }
}
