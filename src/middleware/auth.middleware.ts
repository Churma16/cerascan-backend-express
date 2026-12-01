import {NextFunction, Request, Response} from 'express';
import jwt from 'jsonwebtoken';
import { sendResponse } from '../utils/response.util';

const SECRET_KEY = process.env.JWT_SECRET || 'fallback_secret_key';

declare global {
    namespace Express {
        interface User {
            id: number;
            role: string;
            plan_id: number;
        }
    }
}

export interface AuthRequest extends Request {
}

/**
 * Memverifikasi token JWT pada header Authorization dan menempelkan data pengguna ke `req.user`.
 * @param req Objek request Express.
 * @param res Objek response Express.
 * @param next Fungsi next middleware.
 * @returns Response 401 jika token tidak ada atau tidak valid, atau lanjut ke middleware berikutnya.
 */
export const requireAuth = (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return sendResponse(res, 401, "Akses ditolak. Token kredensial tidak ditemukan.");
    }

    const token = authHeader.split(' ')[1];

    try {
        const decoded = jwt.verify(token, SECRET_KEY) as { id: number; role: string, plan_id: number };
        req.user = decoded;
        next();
    } catch (error) {
        return sendResponse(res, 401, "Sesi Anda telah kedaluwarsa atau token tidak valid.");
    }
};

/**
 * Membuat middleware untuk membatasi akses berdasarkan daftar role yang diizinkan.
 * @param roles Daftar role yang diizinkan mengakses endpoint.
 * @returns Middleware Express yang memeriksa `req.user.role`.
 */
export const requireRole = (roles: string[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return sendResponse(res, 403, "Akses ditolak. Anda tidak memiliki izin (bukan admin).");
        }
        next();
    };
};