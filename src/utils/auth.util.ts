import bcrypt from "bcryptjs";
import crypto from "crypto";

/**
 * Meng-hash kata sandi menggunakan bcrypt dengan 10 putaran salt.
 * @param password Kata sandi teks biasa.
 * @returns String hash kata sandi.
 */
export const hashPassword = async (password: string): Promise<string> => {
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
};

/**
 * Membandingkan kata sandi input dengan hash yang tersimpan.
 * @param passwordInput Kata sandi teks biasa dari pengguna.
 * @param passwordHash Hash kata sandi yang tersimpan.
 * @returns True jika cocok, false jika tidak.
 */
export const comparePassword = async (passwordInput: string, passwordHash: string): Promise<boolean> => {
    return await bcrypt.compare(passwordInput, passwordHash);
};

/**
 * Membuat kode OTP numerik 6 digit dengan masa berlaku 10 menit.
 * @returns Objek berisi kode `otp` dan waktu kedaluwarsa `expiredAt`.
 */
export const generateOtp = (): { otp: string; expiredAt: Date } => {
    const otp = crypto.randomInt(100000, 999999).toString();
    const expiredAt = new Date(Date.now() + 10 * 60 * 1000);
    return { otp, expiredAt };
};
