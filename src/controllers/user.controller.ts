import { Request, Response } from "express";
import { AuthRequest } from "../middleware/auth.middleware";
import { sendResponse, sendResponseMulti } from "../utils/response.util";
import { userService } from "../services/user.service";

export class UserController {
    /**
     * Mengambil seluruh daftar pengguna.
     *
     * @param req - Request Express.
     * @param res - Response Express.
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
     * Mengambil detail pengguna berdasarkan id.
     *
     * @param req - Request Express berisi id pengguna di params.
     * @param res - Response Express.
     */
    static async getById(req: Request, res: Response) {
        try {
            const { id } = req.params;
            const userId = parseInt(id as string);
            if (isNaN(userId)) {
                return sendResponse(res, 400, "ID tidak valid");
            }

            const user = await userService.getUserById(userId);
            return sendResponse(res, 200, "Pengguna berhasil diambil", user);
        } catch (error: any) {
            return sendResponse(res, 404, error.message || "Terjadi kesalahan pada server");
        }
    }

    /**
     * Mengambil profil pengguna yang sedang login.
     *
     * @param req - Request terautentikasi berisi data user.
     * @param res - Response Express.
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
     * Memperbarui data pengguna berdasarkan id.
     *
     * @param req - Request Express berisi id di params dan data pembaruan pada body.
     * @param res - Response Express.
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
     * Menghapus data pengguna berdasarkan id.
     *
     * @param req - Request Express berisi id pengguna di params.
     * @param res - Response Express.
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
