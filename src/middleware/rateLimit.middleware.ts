import rateLimit from 'express-rate-limit';

/**
 * Rate limiter for the forgot-password endpoint (max 3 requests per 15 minutes).
 */
export const forgotPasswordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 3,
    message: {
        status: 'error',
        message: 'Terlalu banyak permintaan OTP. Silakan coba lagi setelah 15 menit.'
    },
    standardHeaders: true,
    legacyHeaders: false,
});