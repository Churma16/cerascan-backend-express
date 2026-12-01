import {NextFunction, Request, Response} from 'express';
import { sendResponse } from '../utils/response.util';
import { verifyToken } from '../utils/jwt.util';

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
 * Verifies the JWT in the Authorization header and attaches the decoded user to `req.user`.
 * @param req Express request object.
 * @param res Express response object.
 * @param next Express next middleware function.
 * @returns 401 response if the token is missing or invalid, otherwise calls `next()`.
 */
export const requireAuth = (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return sendResponse(res, 401, "Akses ditolak. Token kredensial tidak ditemukan.");
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token) as { id: number; role: string; plan_id: number } | null;

    if (!decoded) {
        return sendResponse(res, 401, "Sesi Anda telah kedaluwarsa atau token tidak valid.");
    }

    req.user = decoded;
    next();
};

/**
 * Creates middleware that restricts access to users with one of the allowed roles.
 * @param roles List of roles allowed to access the endpoint.
 * @returns Express middleware that checks `req.user.role`.
 */
export const requireRole = (roles: string[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return sendResponse(res, 403, "Akses ditolak. Anda tidak memiliki izin (bukan admin).");
        }
        next();
    };
};