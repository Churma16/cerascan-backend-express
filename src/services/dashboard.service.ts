import { GetAdminDashboardKpiQueryHandler } from "../queries/dashboard/GetAdminDashboardKpiQuery";
import { GetUserDashboardKpiQueryHandler } from "../queries/dashboard/GetUserDashboardKpiQuery";
import { GetScanTrendQueryHandler, ScanTrendItemDto } from "../queries/dashboard/GetScanTrendQuery";
import { DashboardKpiResponseDto } from "../queries/dashboard/dashboardKpi.types";

export class DashboardService {
    private static adminKpiHandler = new GetAdminDashboardKpiQueryHandler();
    private static userKpiHandler = new GetUserDashboardKpiQueryHandler();
    private static scanTrendHandler = new GetScanTrendQueryHandler();

    /**
     * Mengambil data KPI dashboard sesuai peran pengguna (admin atau user biasa).
     * Jika `userId` tidak tersedia untuk non-admin, fallback ke KPI admin.
     *
     * @param userId - ID pengguna (opsional).
     * @param userRole - Peran pengguna, misalnya `"admin"` (opsional).
     * @returns Data ringkasan KPI dashboard.
     */
    static async getDashboardKPI(userId?: number, userRole?: string): Promise<DashboardKpiResponseDto> {
        if (userRole === "admin") {
            return await this.adminKpiHandler.execute();
        }

        if (userId) {
            return await this.userKpiHandler.execute(userId);
        }

        // Fallback jika tidak ada userId
        return await this.adminKpiHandler.execute();
    }

    /**
     * Mengambil tren jumlah pemindaian harian dalam rentang hari tertentu.
     *
     * @param limitDays - Jumlah hari ke belakang yang ditampilkan (default: 7).
     * @param userId - ID pengguna untuk filter data milik user (opsional).
     * @param userRole - Peran pengguna untuk menentukan cakupan data (opsional).
     * @returns Daftar item tren pemindaian harian.
     */
    static async getScanTrend(
        limitDays: number = 7,
        userId?: number,
        userRole?: string
    ): Promise<ScanTrendItemDto[]> {
        return await this.scanTrendHandler.execute(limitDays, userId, userRole);
    }
}
