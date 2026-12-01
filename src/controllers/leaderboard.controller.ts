import { Request, Response } from "express";
import { sendResponse } from "../utils/response.util";
import { leaderboardService } from "../services/leaderboard.service";

export class LeaderboardController {
    /**
     * Mengambil daftar peringkat pengguna bulanan berdasarkan jumlah scan.
     *
     * @param req - Request Express berisi query limit opsional.
     * @param res - Response Express.
     */
    static async getMonthlyLeaderboard(req: Request, res: Response) {
        try {
            const limit = parseInt(req.query.limit as string) || 10;
            const leaderboard = await leaderboardService.getMonthlyLeaderboard(limit);

            return sendResponse(res, 200, "Berhasil mengambil leaderboard", leaderboard);
        } catch (error: any) {
            console.error("[LeaderboardController] Error:", error);
            return sendResponse(res, 500, error.message || "Terjadi kesalahan saat mengambil leaderboard");
        }
    }
}
