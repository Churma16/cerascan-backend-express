import rateLimit from 'express-rate-limit';

/**
 * Rate limiter untuk endpoint lupa kata sandi (maksimal 3 permintaan per 15 menit).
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