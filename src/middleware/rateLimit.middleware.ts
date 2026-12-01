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

/**
 * Rate limiter for the public single-scan endpoint (max 10 requests per 15 minutes per IP).
 */
export const publicScanLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        status: 'error',
        message: 'Terlalu banyak permintaan scan publik. Silakan coba lagi setelah 15 menit atau login untuk kuota lebih besar.'
    },
    standardHeaders: true,
    legacyHeaders: false,
});