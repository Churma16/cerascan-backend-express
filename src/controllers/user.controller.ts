import { Request, Response } from "express";
import { AuthRequest } from "../middleware/auth.middleware";
import { sendResponse, sendResponseMulti } from "../utils/response.util";
import { userService } from "../services/user.service";

export class UserController {
    /**
     * Fetches all users.
     *
     * @param req - Express request.
     * @param res - Express response.
     */
    static async getAll(req: Request, res: Response) {
        try {
            const users = await userService.getAllUsers();
            return sendResponseMulti(res, 200, "Daftar pengguna berhasil diambil", users);
        } catch (error: any) {
            return sendResponse(res, 401, error.message || "Unauthorized");
        }
    }

    /**
     * Fetches user details by ID.
     *
     * @param req - Express request with user ID in params.
     * @param res - Express response.
     */
    static async getById(req: AuthRequest, res: Response) {
        try {
            const { id } = req.params;
            const userId = parseInt(id as string);
            if (isNaN(userId)) {
                return sendResponse(res, 400, "ID tidak valid");
            }

            const currentUser = req.user;
            if (!currentUser || (currentUser.role !== "admin" && Number(currentUser.id) !== userId)) {
                return sendResponse(res, 403, "Akses ditolak");
            }

            const user = await userService.getUserById(userId);
            return sendResponse(res, 200, "Pengguna berhasil diambil", user);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Fetches the currently logged-in user's profile.
     *
     * @param req - Authenticated request containing user data.
     * @param res - Express response.
     */
    static async getMe(req: AuthRequest, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return sendResponse(res, 401, "Sesi tidak valid atau pengguna tidak dikenali");
            }

            const user = await userService.getUserById(userId);
            return sendResponse(res, 200, "Profil berhasil diambil", user);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Updates user data by ID.
     *
     * @param req - Express request with ID in params and update payload in body.
     * @param res - Express response.
     */
    static async update(req: Request, res: Response) {
        try {
            const { id } = req.params;
            const userId = parseInt(id as string);
            if (isNaN(userId)) {
                return sendResponse(res, 400, "ID tidak valid");
            }

            const user = await userService.updateUser(userId, req.body);
            return sendResponse(res, 200, "Pengguna berhasil diperbarui", user);
        } catch (error: any) {
            return sendResponse(res, 500, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Deletes a user by ID.
     *
     * @param req - Express request with user ID in params.
     * @param res - Express response.
     */
    static async delete(req: Request, res: Response) {
        try {
            const { id } = req.params;
            const userId = parseInt(id as string);
            if (isNaN(userId)) {
                return sendResponse(res, 400, "ID tidak valid");
            }

            await userService.deleteUser(userId);
            return sendResponse(res, 200, "Pengguna berhasil dihapus");
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }
}
