import { ModelInsightMetrics } from "../repositories/analytics.repository";
import { GetModelInsightKpiQueryHandler } from "../queries/model-insight/GetModelInsightKpiQuery";
import { GetScanTrendQueryHandler, ScanTrendItemDto } from "../queries/dashboard/GetScanTrendQuery";
import { GetAdminDashboardKpiQueryHandler } from "../queries/dashboard/GetAdminDashboardKpiQuery";
import { GetUserDashboardKpiQueryHandler } from "../queries/dashboard/GetUserDashboardKpiQuery";
import { DashboardKpiResponseDto } from "../queries/dashboard/dashboardKpi.types";

export class AnalyticsService {
    private modelInsightHandler: GetModelInsightKpiQueryHandler;
    private scanTrendHandler: GetScanTrendQueryHandler;
    private adminKpiHandler: GetAdminDashboardKpiQueryHandler;
    private userKpiHandler: GetUserDashboardKpiQueryHandler;

    constructor() {
        this.modelInsightHandler = new GetModelInsightKpiQueryHandler();
        this.scanTrendHandler = new GetScanTrendQueryHandler();
        this.adminKpiHandler = new GetAdminDashboardKpiQueryHandler();
        this.userKpiHandler = new GetUserDashboardKpiQueryHandler();
    }

    /**
     * Fetches AI model performance KPI metrics for the given number of days.
     *
     * @param days - Number of recent days to include (default: 30).
     * @returns Model insight KPI metrics.
     */
    async getModelInsightKPI(days: number = 30): Promise<ModelInsightMetrics> {
        return await this.modelInsightHandler.getModelInsightMetrics(days);
    }

    /**
     * Fetches the distribution of model prediction outcomes for the given number of days.
     *
     * @param days - Number of recent days to include (default: 30).
     * @returns List of prediction categories with their counts.
     */
    async getPredictionDistribution(days: number = 30): Promise<Array<{ prediction: string; total: number }>> {
        return await this.modelInsightHandler.getPredictionDistribution(days);
    }

    /**
     * Fetches the distribution of model prediction confidence scores.
     *
     * @param days - Number of recent days to include (default: 30).
     * @returns List of confidence ranges with their counts.
     */
    async getConfidenceDistribution(days: number = 30): Promise<Array<{ confidenceRanges: string; total: number }>> {
        return await this.modelInsightHandler.getConfidenceDistribution(days);
    }

    /**
     * Fetches daily scan count trends over the given number of days.
     *
     * @param limitDays - Number of past days to include (default: 7).
     * @param userId - User ID to filter user-owned data (optional).
     * @param userRole - User role to determine data scope (optional).
     * @returns List of daily scan trend items.
     */
    async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<ScanTrendItemDto[]> {
        return await this.scanTrendHandler.execute(limitDays, userId, userRole);
    }

    /**
     * Fetches dashboard KPI data based on the user's role (admin or regular user).
     * Falls back to admin KPIs if `userId` is missing for a non-admin user.
     *
     * @param userId - User ID (optional).
     * @param userRole - User role, e.g. `"admin"` (optional).
     * @returns Dashboard KPI summary data.
     */
    async getDashboardKPI(userId?: number, userRole?: string): Promise<DashboardKpiResponseDto> {
        if (userRole === "admin") {
            return await this.adminKpiHandler.execute();
        }
        if (userId) {
            return await this.userKpiHandler.execute(userId);
        }
        return await this.adminKpiHandler.execute();
    }
}

export const analyticsService = new AnalyticsService();
