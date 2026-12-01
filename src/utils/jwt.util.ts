import jwt from "jsonwebtoken";

const SECRET_KEY = process.env.JWT_SECRET || "fallback_secret_key";

/**
 * Signs a JWT with the given payload and expiration time.
 * @param payload Data payload embedded in the token.
 * @param expiresIn Token lifetime (defaults to `"1d"`).
 * @returns Signed JWT string.
 */
export const generateToken = (payload: object, expiresIn: string = "1d") => {
    return jwt.sign(payload, SECRET_KEY, { expiresIn: expiresIn as any });
};

/**
 * Verifies a JWT and returns its decoded payload if valid.
 * @param token JWT string to verify.
 * @returns Decoded payload if valid, or `null` if invalid or expired.
 */
export const verifyToken = (token: string) => {
    try {
        return jwt.verify(token, SECRET_KEY);
    } catch {
        return null;
    }
};
