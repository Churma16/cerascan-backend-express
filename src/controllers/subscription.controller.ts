import { Request, Response } from "express";
import { subscriptionService } from "../services/subscription.service";
import { sendResponse } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import {
    CreateSubscriptionDto,
    UpdateSubscriptionDto,
    SubscriptionIdParamDto,
    GiveSubscriptionDto
} from "../schemas/subscription.schema";
import { UserIdParamDto } from "../schemas/quota.schema";

export class SubscriptionController {
    /**
     * Creates a new subscription for a user.
     *
     * @param req - Express request with user_id, plan_id, status, acquisition_method, and note in body.
     * @param res - Express response.
     */
    static async create(req: Request, res: Response) {
        try {
            const { user_id, plan_id, status, acquisition_method, note } = req.body as CreateSubscriptionDto;
            const newSubscription = await subscriptionService.createSubscription({
                userId: user_id,
                planId: plan_id,
                status,
                acquisitionMethod: acquisition_method,
                note
            });
            return sendResponse(res, 201, "Subscription berhasil dibuat", newSubscription);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches all active subscriptions.
     *
     * @param req - Express request.
     * @param res - Express response.
     */
    static async getAll(req: Request, res: Response) {
        try {
            const subscriptions = await subscriptionService.getAllSubscriptions();
            return sendResponse(res, 200, "Daftar subscription aktif berhasil diambil", subscriptions);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches subscription details by ID.
     *
     * @param req - Express request with subscription ID in params.
     * @param res - Express response.
     */
    static async getById(req: AuthRequest, res: Response) {
        try {
            const { id } = req.params as unknown as SubscriptionIdParamDto;
            const subscription = await subscriptionService.getSubscriptionById(id);

            const currentUser = req.user;
            if (!currentUser || (currentUser.role !== "admin" && Number(currentUser.id) !== Number(subscription.user_id))) {
                return sendResponse(res, 403, "Akses ditolak");
            }

            return sendResponse(res, 200, "Subscription berhasil diambil", subscription);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches subscriptions for a specific user by user_id.
     *
     * @param req - Express request with user_id in params.
     * @param res - Express response.
     */
    static async getByUserId(req: AuthRequest, res: Response) {
        try {
            const { user_id } = req.params as unknown as UserIdParamDto;
            const currentUser = req.user;
            if (!currentUser || (currentUser.role !== "admin" && Number(currentUser.id) !== Number(user_id))) {
                return sendResponse(res, 403, "Akses ditolak");
            }

            const subscriptions = await subscriptionService.getSubscriptionsByUserId(user_id);
            return sendResponse(res, 200, "Daftar subscription user berhasil diambil", subscriptions);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Updates a subscription by ID.
     *
     * @param req - Express request with ID in params and update payload in body.
     * @param res - Express response.
     */
    static async update(req: Request, res: Response) {
        try {
            const { id } = req.params as unknown as SubscriptionIdParamDto;
            const payload = req.body as UpdateSubscriptionDto;
            const updatedSubscription = await subscriptionService.updateSubscription(id, payload);
            return sendResponse(res, 200, "Subscription berhasil diupdate", updatedSubscription);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Deletes a subscription by ID.
     *
     * @param req - Express request with subscription ID in params.
     * @param res - Express response.
     */
    static async delete(req: Request, res: Response) {
        try {
            const { id } = req.params as unknown as SubscriptionIdParamDto;
            const result = await subscriptionService.deleteSubscription(id);
            return sendResponse(res, 200, result.message, null);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches the logged-in user's currently active subscription plan.
     *
     * @param req - Authenticated request containing user data.
     * @param res - Express response.
     */
    static async getCurrentUserActivePlan(req: AuthRequest, res: Response) {
        try {
            const authenticatedUserId = req.user?.id;
            if (!authenticatedUserId) {
                return sendResponse(res, 401, "Pengguna tidak terautentikasi");
            }

            const activeSubscription = await subscriptionService.getActiveSubscriptionByUserId(authenticatedUserId);
            return sendResponse(res, 200, "Subscription aktif berhasil diambil", activeSubscription);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches the logged-in user's subscription history.
     *
     * @param req - Authenticated request containing user data.
     * @param res - Express response.
     */
    static async getCurrentUserSubscriptionHistory(req: AuthRequest, res: Response) {
        try {
            const authenticatedUserId = req.user?.id;
            if (!authenticatedUserId) {
                return sendResponse(res, 401, "Pengguna tidak terautentikasi");
            }

            const subscriptionHistory = await subscriptionService.getSubscriptionsByUserId(authenticatedUserId);
            return sendResponse(res, 200, "Riwayat subscription berhasil diambil", subscriptionHistory);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Grants a subscription directly to a user (e.g., by an admin).
     *
     * @param req - Express request with user_id, plan_id, acquisition_method, and note in body.
     * @param res - Express response.
     */
    static async giveSubscription(req: Request, res: Response) {
        try {
            const { user_id, plan_id, acquisition_method, note } = req.body as GiveSubscriptionDto;
            const result = await subscriptionService.giveSubscription({
                userId: user_id,
                planId: plan_id,
                acquisitionMethod: acquisition_method,
                note
            });
            return sendResponse(res, 200, "Subscription berhasil diberikan", result);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }
}
