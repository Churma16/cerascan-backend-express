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
     * Mendaftarkan pengguna baru, menetapkan Free Plan secara atomik,
     * dan mengirim email verifikasi ke alamat email pengguna.
     *
     * @param data - Data registrasi pengguna (`full_name`, `email`, `password`).
     * @returns Data pengguna baru tanpa field `password`.
     * @throws Error jika email sudah terdaftar.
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
     * Memvalidasi kredensial email dan password pengguna lalu membuat token JWT.
     *
     * @param email - Alamat email pengguna.
     * @param passwordInput - Password plaintext yang dimasukkan pengguna.
     * @returns Payload berisi ringkasan data pengguna dan token autentikasi JWT.
     * @throws Error jika email tidak ditemukan atau password salah.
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
     * Menangani login atau registrasi otomatis melalui profil Google OAuth.
     * Jika pengguna baru, akun dibuat dan langsung diberikan Free Plan.
     *
     * @param profile - Profil pengguna dari Google OAuth.
     * @returns Entitas pengguna yang terautentikasi.
     * @throws Error jika email tidak tersedia pada profil Google.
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
     * Membuat token JWT autentikasi dari data ringkas pengguna.
     *
     * @param user - Objek berisi `id`, `role`, dan `plan_id` pengguna.
     * @returns String token JWT.
     */
    buildAuthToken(user: { id?: number; role?: string; plan_id?: number }): string {
        return generateToken({
            id: user.id || 0,
            role: user.role || "user",
            plan_id: user.plan_id || 1
        });
    }

    /**
     * Memverifikasi kode OTP milik pengguna, menandai OTP sebagai terpakai,
     * memverifikasi akun jika belum terverifikasi, dan menerbitkan token reset password.
     *
     * @param email - Alamat email pengguna.
     * @param otp - Kode OTP yang dimasukkan pengguna.
     * @returns Objek berisi `user_id` dan `reset_token` yang berlaku 15 menit.
     * @throws Error jika email tidak terdaftar, OTP tidak valid, atau OTP kedaluwarsa.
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
     * Mengubah password pengguna setelah memverifikasi password lama.
     *
     * @param userId - ID pengguna.
     * @param oldPasswordInput - Password lama yang dimasukkan pengguna.
     * @param newPasswordInput - Password baru yang akan disimpan.
     * @throws Error jika pengguna tidak ditemukan atau password lama salah.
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
     * Membuat kode OTP baru untuk permintaan lupa password dan mengirimkannya
     * melalui email secara asynchronous.
     *
     * @param email - Alamat email pengguna.
     * @throws Error jika email tidak terdaftar.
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
     * Mengatur ulang password pengguna menggunakan token reset password yang valid.
     *
     * @param resetToken - Token JWT reset password.
     * @param newPasswordInput - Password baru yang akan disimpan.
     * @throws Error jika token tidak valid, kedaluwarsa, atau pengguna tidak ditemukan.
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
     * Memverifikasi alamat email pengguna menggunakan token verifikasi JWT.
     *
     * @param token - Token JWT verifikasi email.
     * @throws Error jika token tidak valid, kedaluwarsa, atau pengguna tidak ditemukan.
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
