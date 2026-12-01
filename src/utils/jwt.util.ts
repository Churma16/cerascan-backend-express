import jwt from "jsonwebtoken";

const SECRET_KEY = process.env.JWT_SECRET || "fallback_secret_key";

/**
 * Membuat token JWT berdasarkan payload dan masa berlaku yang diberikan.
 * @param payload Data payload yang disematkan ke dalam token.
 * @param expiresIn Masa berlaku token (default `"1d"`).
 * @returns String token JWT yang telah ditandatangani.
 */
export const generateToken = (payload: object, expiresIn: string = "1d") => {
    return jwt.sign(payload, SECRET_KEY, { expiresIn: expiresIn as any });
};

/**
 * Memverifikasi keabsahan token JWT dan mengembalikan payload-nya jika valid.
 * @param token String token JWT yang akan diperiksa.
 * @returns Payload hasil dekode jika valid, atau `null` jika tidak valid/kedaluwarsa.
 */
export const verifyToken = (token: string) => {
    try {
        return jwt.verify(token, SECRET_KEY);
    } catch {
        return null;
    }
};
