import { Request, Response } from "express";
import { sendResponse, sendResponseMulti } from "../utils/response.util";
import { scanService } from "../services/scan.service";
import { AuthRequest } from "../middleware/auth.middleware";
import { DashboardService } from "../services/dashboard.service";

export class DashboardController {
    /**
     * Fetches dashboard KPI data for the user's ID and role.
     *
     * @param req - Authenticated request containing user data.
     * @param res - Express response.
     */
    static async getDashboardKpi(req: AuthRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const userRole = req.user?.role;
            const dashboardKpiData = await DashboardService.getDashboardKPI(userId, userRole);
            return sendResponse(res, 200, "KPI dashboard berhasil diambil", dashboardKpiData);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Fetches the 5 most recent scan history records.
     *
     * @param req - Express request.
     * @param res - Express response.
     */
    static async getLatestScanData(req: AuthRequest, res: Response) {
        try {
            if (!req.user?.id) {
                return sendResponse(res, 401, "Pengguna tidak terautentikasi");
            }
            const userId = req.user.role === "admin" ? undefined : req.user.id;
            const scanData = await scanService.getScanHistory({ limit: 5, userId });
            return sendResponseMulti(res, 200, "Data scan terbaru berhasil diambil", scanData as any[]);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Fetches scan trend data for the last 7 days.
     *
     * @param req - Authenticated request containing user data.
     * @param res - Express response.
     */
    static async getLatestScanDataTrend(req: AuthRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const userRole = req.user?.role;
            const scanTrends = await DashboardService.getScanTrend(7, userId, userRole);
            return sendResponseMulti(res, 200, "Trend scan berhasil diambil", scanTrends);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }
}
