import { Request, Response } from "express";
import { authService } from "../services/auth.service";
import { sendResponse } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import {
    RegisterDto,
    LoginDto,
    ChangePasswordDto,
    ForgotPasswordDto,
    VerifyOtpDto,
    ResetPasswordDto,
    VerifyEmailQueryDto
} from "../schemas/auth.schema";

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

export class AuthController {
    /**
     * Mendaftarkan akun pengguna baru.
     *
     * @param req - Request Express berisi data registrasi pada body.
     * @param res - Response Express.
     */
    static async register(req: Request, res: Response) {
        try {
            const payload = req.body as RegisterDto;
            const registeredUser = await authService.register(payload);
            return sendResponse(res, 201, "Registrasi berhasil", registeredUser);
        } catch (error: any) {
            const status = error.message === "Email sudah terdaftar" ? 400 : 500;
            return sendResponse(res, status, error.message);
        }
    }

    /**
     * Memverifikasi email pengguna menggunakan token dari query string.
     *
     * @param req - Request Express berisi token verifikasi di query.
     * @param res - Response Express.
     */
    static async verifyEmail(req: Request, res: Response) {
        try {
            const { token } = req.query as unknown as VerifyEmailQueryDto;
            await authService.verifyEmail(token);
            return sendResponse(res, 200, "Email Anda berhasil diverifikasi");
        } catch (error: any) {
            return sendResponse(res, 400, error.message);
        }
    }

    /**
     * Mengautentikasi pengguna dengan email dan password.
     *
     * @param req - Request Express berisi email dan password pada body.
     * @param res - Response Express.
     */
    static async login(req: Request, res: Response) {
        try {
            const { email, password } = req.body as LoginDto;
            const loginResult = await authService.login(email, password);
            return sendResponse(res, 201, "Login Berhasil", loginResult);
        } catch (error: any) {
            return sendResponse(res, 401, error.message);
        }
    }

    /**
     * Menangani callback OAuth Google lalu mengarahkan ke frontend dengan token auth.
     *
     * @param req - Request Express berisi data user hasil autentikasi Google.
     * @param res - Response Express untuk redirect ke frontend.
     */
    static async googleCallback(req: Request, res: Response) {
        const authenticatedUser = req.user as { id?: number; role?: string; plan_id?: number } | undefined;
        if (!authenticatedUser) {
            return res.redirect(`${FRONTEND_URL}/login?error=auth_failed`);
        }

        const authToken = authService.buildAuthToken(authenticatedUser);
        return res.redirect(`${FRONTEND_URL}/auth/callback?token=${authToken}`);
    }

    /**
     * Mengganti password pengguna yang sedang login.
     *
     * @param req - Request terautentikasi berisi password lama dan baru pada body.
     * @param res - Response Express.
     */
    static async changePassword(req: AuthRequest, res: Response) {
        try {
            const { old_password, new_password } = req.body as ChangePasswordDto;
            const authenticatedUserId = req.user?.id;

            if (!authenticatedUserId) {
                return sendResponse(res, 401, "Sesi tidak valid");
            }

            await authService.changePassword(authenticatedUserId, old_password, new_password);
            return sendResponse(res, 200, "Password berhasil diganti", true);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengirimkan kode OTP reset password ke email pengguna.
     *
     * @param req - Request Express berisi email pengguna pada body.
     * @param res - Response Express.
     */
    static async forgotPassword(req: Request, res: Response) {
        try {
            const { email } = req.body as ForgotPasswordDto;
            await authService.forgotPassword(email);
            return sendResponse(res, 200, "Kode OTP berhasil dikirim ke email Anda");
        } catch (error: any) {
            return sendResponse(res, 400, error.message);
        }
    }

    /**
     * Memverifikasi kode OTP untuk proses reset password.
     *
     * @param req - Request Express berisi email dan kode OTP pada body.
     * @param res - Response Express.
     */
    static async verifyOtp(req: Request, res: Response) {
        try {
            const { email, otp } = req.body as VerifyOtpDto;
            const result = await authService.verifyOtp(email, otp);
            return sendResponse(res, 200, "OTP valid, silakan lanjutkan untuk reset password", result);
        } catch (error: any) {
            return sendResponse(res, 400, error.message);
        }
    }

    /**
     * Memperbarui password pengguna menggunakan reset token yang valid.
     *
     * @param req - Request Express berisi reset_token dan new_password pada body.
     * @param res - Response Express.
     */
    static async resetPassword(req: Request, res: Response) {
        try {
            const { reset_token, new_password } = req.body as ResetPasswordDto;
            await authService.resetPassword(reset_token, new_password);
            return sendResponse(res, 200, "Password Anda berhasil diperbarui. Silakan login kembali.");
        } catch (error: any) {
            return sendResponse(res, 400, error.message);
        }
    }
}
