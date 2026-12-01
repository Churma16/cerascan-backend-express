import bcrypt from "bcryptjs";
import crypto from "crypto";

/**
 * Hashes a plain-text password using bcrypt with 10 salt rounds.
 * @param password Plain-text password.
 * @returns Hashed password string.
 */
export const hashPassword = async (password: string): Promise<string> => {
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
};

/**
 * Compares a plain-text password against a stored bcrypt hash.
 * @param passwordInput Plain-text password from the user.
 * @param passwordHash Stored password hash.
 * @returns True if they match, false otherwise.
 */
export const comparePassword = async (passwordInput: string, passwordHash: string): Promise<boolean> => {
    return await bcrypt.compare(passwordInput, passwordHash);
};

/**
 * Generates a 6-digit numeric OTP code that expires in 10 minutes.
 * @returns Object containing the `otp` code and `expiredAt` timestamp.
 */
export const generateOtp = (): { otp: string; expiredAt: Date } => {
    const otp = crypto.randomInt(100000, 999999).toString();
    const expiredAt = new Date(Date.now() + 10 * 60 * 1000);
    return { otp, expiredAt };
};
