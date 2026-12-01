import {NextFunction, Request, Response} from "express";
import {getRedisClient} from "../config/redis";

/**
 * Deletes all dashboard trend cache keys (`dashboard:trend*`) in Redis before continuing.
 * @param req Express request object.
 * @param res Express response object.
 * @param next Express next middleware function.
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
 * Creates middleware that deletes a specific cache key in Redis.
 * @param keyPattern Redis key or pattern to delete.
 * @returns Express middleware that deletes the key and calls `next()`.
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