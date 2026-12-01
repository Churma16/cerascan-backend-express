import { GetAdminDashboardKpiQueryHandler } from "../queries/dashboard/GetAdminDashboardKpiQuery";
import { GetUserDashboardKpiQueryHandler } from "../queries/dashboard/GetUserDashboardKpiQuery";
import { GetScanTrendQueryHandler, ScanTrendItemDto } from "../queries/dashboard/GetScanTrendQuery";
import { DashboardKpiResponseDto } from "../queries/dashboard/dashboardKpi.types";

export class DashboardService {
    private static adminKpiHandler = new GetAdminDashboardKpiQueryHandler();
    private static userKpiHandler = new GetUserDashboardKpiQueryHandler();
    private static scanTrendHandler = new GetScanTrendQueryHandler();

    /**
     * Fetches dashboard KPI data based on the user's role (admin or regular user).
     * Falls back to admin KPIs if `userId` is missing for a non-admin user.
     *
     * @param userId - User ID (optional).
     * @param userRole - User role, e.g. `"admin"` (optional).
     * @returns Dashboard KPI summary data.
     */
    static async getDashboardKPI(userId?: number, userRole?: string): Promise<DashboardKpiResponseDto> {
        if (userRole === "admin") {
            return await this.adminKpiHandler.execute();
        }

        if (userId) {
            return await this.userKpiHandler.execute(userId);
        }

        // Fallback when userId is not provided
        return await this.adminKpiHandler.execute();
    }

    /**
     * Fetches daily scan count trends over the given number of days.
     *
     * @param limitDays - Number of past days to include (default: 7).
     * @param userId - User ID to filter user-owned data (optional).
     * @param userRole - User role to determine data scope (optional).
     * @returns List of daily scan trend items.
     */
    static async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<ScanTrendItemDto[]> {
        return await this.scanTrendHandler.execute(limitDays, userId, userRole);
    }
}
