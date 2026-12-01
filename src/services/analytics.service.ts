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
     * Mengambil ringkasan metrik KPI performa model AI dalam rentang hari tertentu.
     *
     * @param days - Jumlah hari terakhir yang dihitung (default: 30).
     * @returns Data metrik KPI model insight.
     */
    async getModelInsightKPI(days: number = 30): Promise<ModelInsightMetrics> {
        return await this.modelInsightHandler.getModelInsightMetrics(days);
    }

    /**
     * Mengambil distribusi hasil prediksi model dalam rentang hari tertentu.
     *
     * @param days - Jumlah hari terakhir yang dihitung (default: 30).
     * @returns Daftar kategori prediksi beserta jumlahnya.
     */
    async getPredictionDistribution(days: number = 30): Promise<Array<{ prediction: string; total: number }>> {
        return await this.modelInsightHandler.getPredictionDistribution(days);
    }

    /**
     * Mengambil distribusi tingkat kepercayaan (confidence) prediksi model.
     *
     * @param days - Jumlah hari terakhir yang dihitung (default: 30).
     * @returns Daftar rentang confidence beserta jumlahnya.
     */
    async getConfidenceDistribution(days: number = 30): Promise<Array<{ confidenceRanges: string; total: number }>> {
        return await this.modelInsightHandler.getConfidenceDistribution(days);
    }

    /**
     * Mengambil tren jumlah pemindaian harian dalam rentang hari tertentu.
     *
     * @param limitDays - Jumlah hari ke belakang yang ditampilkan (default: 7).
     * @param userId - ID pengguna untuk filter data milik user (opsional).
     * @param userRole - Peran pengguna untuk menentukan cakupan data (opsional).
     * @returns Daftar item tren pemindaian harian.
     */
    async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<ScanTrendItemDto[]> {
        return await this.scanTrendHandler.execute(limitDays, userId, userRole);
    }

    /**
     * Mengambil data KPI dashboard sesuai peran pengguna (admin atau user biasa).
     * Jika `userId` tidak tersedia untuk non-admin, fallback ke KPI admin.
     *
     * @param userId - ID pengguna (opsional).
     * @param userRole - Peran pengguna, misalnya `"admin"` (opsional).
     * @returns Data ringkasan KPI dashboard.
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
