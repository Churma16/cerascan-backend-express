import { Request, Response, NextFunction } from "express";
import { httpRequestDurationSeconds, httpRequestsTotal } from "../config/metrics";

/**
 * Normalizes an Express route path for Prometheus labels to keep cardinality bounded.
 * @param req Express request object.
 * @returns Normalized route path (such as `/uploads/:file` or `unmatched`).
 */
export function normalizeRoute(req: Request): string {
    if (req.route && req.route.path) {
        return `${req.baseUrl || ""}${req.route.path}`;
    }

    const path = req.originalUrl?.split("?")[0] || req.path || "";
    if (path.startsWith("/uploads")) {
        return "/uploads/:file";
    }

    return "unmatched";
}

/**
 * Express middleware that records HTTP request duration and count to Prometheus metrics.
 * @param req Express request object.
 * @param res Express response object.
 * @param next Express next middleware function.
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
    const url = req.originalUrl || req.url || "";
    if (url.startsWith("/metrics") || url.startsWith("/api/sse")) {
        return next();
    }

    const start = process.hrtime();

    res.on("finish", () => {
        const diff = process.hrtime(start);
        const durationSeconds = diff[0] + diff[1] / 1e9;
        const route = normalizeRoute(req);

        const labels = {
            method: req.method,
            route,
            status_code: String(res.statusCode),
        };

        httpRequestDurationSeconds.observe(labels, durationSeconds);
        httpRequestsTotal.inc(labels);
    });

    next();
}
