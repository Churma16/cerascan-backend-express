import {NextFunction, Request, Response} from 'express';
import {getRedisClient} from '../config/redis';
import { sendResponse, sendResponseMulti } from '../utils/response.util';

export class CacheMiddleware {
    /**
     * Express middleware that serves cached responses from Redis when available.
     * @param keyPrefix Redis key prefix.
     * @param isMulti Set to true when the cached value is an array (`sendResponseMulti`).
     * @returns Express middleware that returns cached data or calls `next()`.
     */
    static checkCache(keyPrefix: string, isMulti: boolean = false) {
        return async (req: Request, res: Response, next: NextFunction) => {
            const userId = req.user?.id;
            const userRole = req.user?.role;
            let cacheKey = keyPrefix;

            if (keyPrefix === 'dashboard:kpi') {
                cacheKey = userRole === 'admin'
                    ? 'dashboard:kpi:admin'
                    : (userId ? `dashboard:kpi:${userId}` : keyPrefix);
            } else if (keyPrefix === 'dashboard:trend') {
                cacheKey = (userRole !== 'admin' && userId)
                    ? `dashboard:trend:${userId}`
                    : 'dashboard:trend';
            }

            try {
                const cachedData = await getRedisClient().get(cacheKey);

                if (!cachedData) {
                    return next();
                }

                console.log(`Hit Cache: ${cacheKey}`);
                const parsedData = JSON.parse(cachedData);

                if (isMulti) {
                    return sendResponseMulti(res, 200, "Data berhasil diambil dari cache", parsedData, 'cache');
                }
                return sendResponse(res, 200, "Data berhasil diambil dari cache", parsedData, 'cache');
            } catch (error) {
                console.error('Redis Cache Error:', error);
                next();
            }
        };
    }
}