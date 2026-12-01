import { Request, Response } from "express";
import { quotaService } from "../services/quota.service";
import { sendResponse } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import {
    CreateQuotaDto,
    UpdateQuotaDto,
    IncrementQuotaDto,
    UserIdParamDto
} from "../schemas/quota.schema";

export class QuotaController {
    /**
     * Creates a new quota record for a user.
     *
     * @param req - Express request with user_id, total_quota, and next_reset_date in body.
     * @param res - Express response.
     */
    static async create(req: Request, res: Response) {
        try {
            const { user_id, total_quota, next_reset_date } = req.body as CreateQuotaDto;
            const payload = { user_id, total_quota, used_quota: 0, next_reset_date };
            const newQuota = await quotaService.createQuota(payload);
            return sendResponse(res, 201, "User quota berhasil dibuat", newQuota);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches a user's quota by user_id, verifying ownership or admin role.
     *
     * @param req - Authenticated request with user_id in params.
     * @param res - Express response.
     */
    static async getByUserId(req: AuthRequest, res: Response) {
        try {
            const { user_id } = req.params as unknown as UserIdParamDto;
            const currentUser = req.user;
            if (!currentUser || (currentUser.role !== "admin" && Number(currentUser.id) !== Number(user_id))) {
                return sendResponse(res, 403, "Akses ditolak");
            }

            const quota = await quotaService.getQuotaByUserId(user_id);
            return sendResponse(res, 200, "User quota berhasil diambil", quota);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Updates a user's quota by user_id.
     *
     * @param req - Express request with user_id in params and update payload in body.
     * @param res - Express response.
     */
    static async updateQuota(req: Request, res: Response) {
        try {
            const { user_id } = req.params as unknown as UserIdParamDto;
            const payload = req.body as UpdateQuotaDto;

            const updatedQuota = await quotaService.updateQuota(user_id, payload);
            return sendResponse(res, 200, "User quota berhasil diupdate", updatedQuota);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Increments the user's used quota count.
     *
     * @param req - Express request with user_id in params and amount in body.
     * @param res - Express response.
     */
    static async incrementUsedQuota(req: Request, res: Response) {
        try {
            const { user_id } = req.params as unknown as UserIdParamDto;
            const { amount } = req.body as IncrementQuotaDto;

            const updatedQuota = await quotaService.incrementUsedQuota(user_id, amount);
            return sendResponse(res, 200, "Used quota berhasil ditambah", updatedQuota);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Resets a user's used quota back to zero.
     *
     * @param req - Express request with user_id in params.
     * @param res - Express response.
     */
    static async resetQuota(req: Request, res: Response) {
        try {
            const { user_id } = req.params as unknown as UserIdParamDto;
            const updatedQuota = await quotaService.resetQuota(user_id);
            return sendResponse(res, 200, "Quota berhasil direset", updatedQuota);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }
}
