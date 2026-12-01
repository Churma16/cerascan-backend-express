import { Profile } from "passport-google-oauth20";
import jwt from "jsonwebtoken";
import sequelize from "../config/database";
import { userRepository, UserRepository } from "../repositories/user.repository";
import { userOtpRepository, UserOtpRepository } from "../repositories/userOtp.repository";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import { EmailService } from "../clients/email.client";
import { hashPassword, comparePassword, generateOtp } from "../utils/auth.util";
import { generateToken } from "../utils/jwt.util";
import type { User } from "../models";
import type { UserAttributes } from "../models/user.model";
import { log } from "../utils/logger.util";

const JWT_SECRET = process.env.JWT_SECRET || "fallback_secret_key";
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

export interface AuthSuccessPayload {
    user: {
        id: number;
        full_name: string;
        email: string;
        role: string;
        plan_id?: number;
    };
    token: string;
}

export class AuthService {
    private userRepo: UserRepository;
    private otpRepo: UserOtpRepository;

    constructor(
        userRepo: UserRepository = userRepository,
        otpRepo: UserOtpRepository = userOtpRepository
    ) {
        this.userRepo = userRepo;
        this.otpRepo = otpRepo;
    }

    /**
     * Registers a new user, assigns the Free Plan atomically,
     * and sends a verification email to the user's address.
     *
     * @param data - User registration data (`full_name`, `email`, `password`).
     * @returns New user object without the `password` field.
     * @throws Error if the email is already registered.
     */
    async register(data: Partial<UserAttributes>): Promise<any> {
        const existingUser = await this.userRepo.findByEmail(data.email!);
        if (existingUser) {
            throw new Error("Email sudah terdaftar");
        }

        const hashedPassword = await hashPassword(data.password as string);
        const dbTransaction = await sequelize.transaction();
        let newUser: User;

        try {
            newUser = await this.userRepo.create({
                full_name: data.full_name!,
                email: data.email!,
                password: hashedPassword,
                role: "user",
                plan_id: 1
            }, dbTransaction);

            await UserPlanLifecycleService.assignPlan(newUser.id, 1, {
                acquisitionMethod: "registration",
                note: "Free plan otomatis saat registrasi",
                transaction: dbTransaction
            });

            await dbTransaction.commit();
        } catch (error: any) {
            await dbTransaction.rollback();
            if (error?.name === "SequelizeUniqueConstraintError") {
                throw new Error("Email sudah terdaftar");
            }
            throw error;
        }

        const verificationToken = jwt.sign(
            { id: newUser.id, email: newUser.email },
            JWT_SECRET,
            { expiresIn: "1d" }
        );

        const verificationLink = `${FRONTEND_URL}/verify-email?token=${verificationToken}`;
        await EmailService.sendVerificationEmail(newUser.email, newUser.full_name, verificationLink);

        const userJson = newUser.toJSON();
        delete (userJson as any).password;
        return userJson;
    }

    /**
     * Validates a user's email and password credentials and returns a JWT token.
     *
     * @param email - User's email address.
     * @param passwordInput - Plaintext password entered by the user.
     * @returns Payload containing user summary data and the JWT auth token.
     * @throws Error if the email is not found or the password is incorrect.
     */
    async login(email: string, passwordInput: string): Promise<AuthSuccessPayload> {
        const user = await this.userRepo.findByEmail(email);
        if (!user || !user.password) {
            throw new Error("Email atau password salah");
        }

        const isPasswordMatch = await comparePassword(passwordInput, user.password);
        if (!isPasswordMatch) {
            throw new Error("Email atau password salah");
        }

        return {
            user: {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                role: user.role,
                plan_id: user.plan_id
            },
            token: this.buildAuthToken(user)
        };
    }

    /**
     * Handles login or automatic registration via a Google OAuth profile.
     * Creates an account and assigns the Free Plan if the user does not exist yet.
     *
     * @param profile - User profile from Google OAuth.
     * @returns Authenticated user entity.
     * @throws Error if no email is available on the Google profile.
     */
    async handleGoogleAuth(profile: Profile): Promise<User> {
        const userEmail = profile.emails && profile.emails.length > 0 ? profile.emails[0].value : "";
        if (!userEmail) {
            throw new Error("Email tidak ditemukan dari profil Google");
        }

        let user = await this.userRepo.findByEmail(userEmail);

        if (user) {
            if (user.googleId) {
                return user;
            }

            user.googleId = profile.id;
            if (!user.avatar && profile.photos && profile.photos.length > 0) {
                user.avatar = profile.photos[0].value;
            }
            if (!user.verified_at) {
                user.verified_at = new Date();
            }
            await user.save();
            return user;
        }

        const dbTransaction = await sequelize.transaction();

        try {
            user = await this.userRepo.create({
                full_name: profile.displayName,
                email: userEmail,
                googleId: profile.id,
                avatar: profile.photos && profile.photos.length > 0 ? profile.photos[0].value : undefined,
                role: "user",
                plan_id: 1,
                verified_at: new Date()
            }, dbTransaction);

            await UserPlanLifecycleService.assignPlan(user.id, 1, {
                acquisitionMethod: "google_oauth",
                note: "Free plan otomatis saat pendaftaran Google OAuth",
                transaction: dbTransaction
            });

            await dbTransaction.commit();
            return user;
        } catch (authError) {
            await dbTransaction.rollback();
            throw authError;
        }
    }

    /**
     * Builds an authentication JWT from summary user fields.
     *
     * @param user - Object containing `id`, `role`, and `plan_id`.
     * @returns JWT token string.
     */
    buildAuthToken(user: { id?: number; role?: string; plan_id?: number }): string {
        return generateToken({
            id: user.id || 0,
            role: user.role || "user",
            plan_id: user.plan_id || 1
        });
    }

    /**
     * Verifies a user's OTP code, marks it as used, verifies the account if not yet verified,
     * and issues a password reset token.
     *
     * @param email - User's email address.
     * @param otp - OTP code entered by the user.
     * @returns Object containing `user_id` and a `reset_token` valid for 15 minutes.
     * @throws Error if the email is not registered, or the OTP is invalid or expired.
     */
    async verifyOtp(email: string, otp: string): Promise<{ user_id: number; reset_token: string }> {
        const user = await this.userRepo.findByEmail(email);
        if (!user) {
            throw new Error("Email tidak terdaftar");
        }

        const activeOtp = await this.otpRepo.findActiveOtp(user.id, otp);
        if (!activeOtp) {
            throw new Error("Kode OTP tidak valid atau sudah digunakan");
        }

        if (new Date() > activeOtp.expired_at) {
            throw new Error("Kode OTP telah kadaluarsa, silakan minta kode baru");
        }

        activeOtp.is_used = true;
        await this.otpRepo.save(activeOtp);

        if (!user.verified_at) {
            user.verified_at = new Date();
            await user.save();
        }

        const resetToken = jwt.sign(
            { id: user.id, email: user.email, purpose: "reset_password" },
            JWT_SECRET,
            { expiresIn: "15m" }
        );

        return {
            user_id: user.id,
            reset_token: resetToken
        };
    }

    /**
     * Changes a user's password after verifying their current password.
     *
     * @param userId - User ID.
     * @param oldPasswordInput - Current password entered by the user.
     * @param newPasswordInput - New password to save.
     * @throws Error if the user is not found or the current password is incorrect.
     */
    async changePassword(userId: number, oldPasswordInput: string, newPasswordInput: string): Promise<void> {
        const user = await this.userRepo.findByPk(userId);
        if (!user || !user.password) {
            throw new Error("User tidak ditemukan");
        }

        const isPasswordMatch = await comparePassword(oldPasswordInput, user.password);
        if (!isPasswordMatch) {
            throw new Error("Password lama salah");
        }

        user.password = await hashPassword(newPasswordInput);
        await user.save();
    }

    /**
     * Generates a new OTP code for a forgot-password request and sends it via email asynchronously.
     *
     * @param email - User's email address.
     * @throws Error if the email is not registered.
     */
    async forgotPassword(email: string): Promise<void> {
        const user = await this.userRepo.findByEmail(email);
        if (!user) {
            throw new Error("Email tidak terdaftar di sistem kami");
        }

        const { otp, expiredAt } = generateOtp();
        await this.otpRepo.create({
            user_id: user.id,
            otp,
            expired_at: expiredAt,
            is_used: false
        });

        EmailService.sendOtpEmail(user.email, user.full_name, otp).catch((error) => {
            log.error("AuthService", `Background email delivery failed for ${user.email}`, error);
        });
    }

    /**
     * Resets a user's password using a valid password reset token.
     *
     * @param resetToken - Password reset JWT token.
     * @param newPasswordInput - New password to save.
     * @throws Error if the token is invalid or expired, or the user is not found.
     */
    async resetPassword(resetToken: string, newPasswordInput: string): Promise<void> {
        let decoded: { id: number; email: string; purpose?: string };
        try {
            decoded = jwt.verify(resetToken, JWT_SECRET) as { id: number; email: string; purpose?: string };
        } catch {
            throw new Error("Token reset password tidak valid atau telah kadaluarsa");
        }

        if (decoded.purpose !== "reset_password") {
            throw new Error("Token reset password tidak valid");
        }

        const user = await this.userRepo.findByPk(decoded.id);
        if (!user) {
            throw new Error("ID pengguna tidak valid");
        }

        user.password = await hashPassword(newPasswordInput);
        await user.save();
    }

    /**
     * Verifies a user's email address using a verification JWT token.
     *
     * @param token - Email verification JWT token.
     * @throws Error if the token is invalid or expired, or the user is not found.
     */
    async verifyEmail(token: string): Promise<void> {
        try {
            const decoded = jwt.verify(token, JWT_SECRET) as { id: number; email: string };
            const user = await this.userRepo.findByPk(decoded.id);

            if (!user) {
                throw new Error("Pengguna tidak ditemukan");
            }

            if (user.verified_at) {
                return;
            }

            user.verified_at = new Date();
            await user.save();
        } catch {
            throw new Error("Token verifikasi tidak valid atau telah kadaluarsa");
        }
    }
}

export const authService = new AuthService();
