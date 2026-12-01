import jwt from "jsonwebtoken";

/**
 * Returns the JWT signing secret from `process.env.JWT_SECRET`.
 * Falls back to a deterministic key only when `NODE_ENV === "test"`.
 * @throws Error if `JWT_SECRET` is missing outside test environments.
 */
export const getJwtSecret = (): string => {
    const secret = process.env.JWT_SECRET;
    if (secret) {
        return secret;
    }
    if (process.env.NODE_ENV === "test") {
        return "test_secret_key";
    }
    throw new Error("JWT_SECRET environment variable is required");
};

/**
 * Signs a JWT with the given payload and expiration time.
 * @param payload Data payload embedded in the token.
 * @param expiresIn Token lifetime (defaults to `"1d"`).
 * @returns Signed JWT string.
 */
export const generateToken = (payload: object, expiresIn: string = "1d") => {
    return jwt.sign(payload, getJwtSecret(), { expiresIn: expiresIn as any });
};

/**
 * Verifies a JWT and returns its decoded payload if valid.
 * @param token JWT string to verify.
 * @returns Decoded payload if valid, or `null` if invalid or expired.
 */
export const verifyToken = (token: string) => {
    try {
        return jwt.verify(token, getJwtSecret());
    } catch {
        return null;
    }
};
