import {NextFunction, Request, Response} from "express";
import {getRedisClient} from "../config/redis";

/**
 * Menghapus semua cache tren dashboard (`dashboard:trend*`) di Redis sebelum melanjutkan request.
 * @param req Objek request Express.
 * @param res Objek response Express.
 * @param next Fungsi next middleware.
 * @returns Promise yang memanggil `next()` setelah cache dibersihkan atau jika terjadi error.
 */
export const invalidateTrendCache = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const redis = getRedisClient();
        const keys = await redis.keys('dashboard:trend*');
        if (keys.length > 0) {
            await redis.del(keys);
            console.log(`Cache invalidated: ${keys.join(', ')}`);
        }
        next();
    } catch (error) {
        console.error('Cache invalidation error:', error);
        next();
    }
};

/**
 * Membuat middleware untuk menghapus key cache tertentu di Redis.
 * @param keyPattern Nama key atau pola key Redis yang akan dihapus.
 * @returns Middleware Express yang menghapus key lalu memanggil `next()`.
 */
export const invalidateKey = (keyPattern: any) => async (req: Request, res: Response, next: NextFunction) => {
    try {
        const redis = getRedisClient();
        await redis.del(keyPattern);
        next();
    } catch (error) {
        next();
    }
};