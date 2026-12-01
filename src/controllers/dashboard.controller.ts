import { Request, Response } from "express";
import { sendResponse, sendResponseMulti } from "../utils/response.util";
import { scanService } from "../services/scan.service";
import { AuthRequest } from "../middleware/auth.middleware";
import { DashboardService } from "../services/dashboard.service";

export class DashboardController {
    /**
     * Mengambil data KPI dashboard sesuai id dan role pengguna.
     *
     * @param req - Request terautentikasi berisi data user.
     * @param res - Response Express.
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
     * Mengambil 5 data riwayat scan terbaru.
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async getLatestScanData(req: Request, res: Response) {
        try {
            const scanData = await scanService.getScanHistory({ limit: 5 });
            return sendResponseMulti(res, 200, "Data scan terbaru berhasil diambil", scanData as any[]);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil tren data scan dalam 7 hari terakhir.
     *
     * @param req - Request terautentikasi berisi data user.
     * @param res - Response Express.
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
