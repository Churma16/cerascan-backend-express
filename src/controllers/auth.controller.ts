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
     * Registers a new user account.
     *
     * @param req - Express request with registration data in body.
     * @param res - Express response.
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
     * Verifies a user's email using the token from the query string.
     *
     * @param req - Express request with verification token in query.
     * @param res - Express response.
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
     * Authenticates a user with email and password.
     *
     * @param req - Express request with email and password in body.
     * @param res - Express response.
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
     * Handles the Google OAuth callback and redirects to the frontend with an auth token.
     *
     * @param req - Express request containing the authenticated Google user.
     * @param res - Express response used to redirect to the frontend.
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
     * Changes the logged-in user's password.
     *
     * @param req - Authenticated request with old and new passwords in body.
     * @param res - Express response.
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
     * Sends a password reset OTP code to the user's email.
     *
     * @param req - Express request with the user's email in body.
     * @param res - Express response.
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
     * Verifies an OTP code for the password reset flow.
     *
     * @param req - Express request with email and OTP code in body.
     * @param res - Express response.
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
     * Updates the user's password using a valid reset token.
     *
     * @param req - Express request with reset_token and new_password in body.
     * @param res - Express response.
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
