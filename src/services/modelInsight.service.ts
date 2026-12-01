import { GetModelInsightKpiQueryHandler } from "../queries/model-insight/GetModelInsightKpiQuery";

export class ModelInsightService {
    private static modelInsightHandler = new GetModelInsightKpiQueryHandler();

    /**
     * Mengambil ringkasan metrik KPI performa model AI dalam rentang hari tertentu.
     *
     * @param days - Jumlah hari terakhir yang dihitung (default: 30).
     * @returns Data metrik KPI model insight.
     */
    static async getModelInsightKPI(days: number = 30) {
        return await this.modelInsightHandler.getModelInsightMetrics(days);
    }

    /**
     * Mengambil distribusi hasil prediksi model dalam rentang hari tertentu.
     *
     * @param days - Jumlah hari terakhir yang dihitung (default: 30).
     * @returns Daftar distribusi kategori prediksi beserta totalnya.
     */
    static async getPredictionDistribution(days: number = 30) {
        return await this.modelInsightHandler.getPredictionDistribution(days);
    }

    /**
     * Mengambil distribusi tingkat kepercayaan (confidence) prediksi model.
     *
     * @param days - Jumlah hari terakhir yang dihitung (default: 30).
     * @returns Daftar rentang confidence beserta jumlah masing-masing.
     */
    static async getConfidenceDistribution(days: number = 30) {
        return await this.modelInsightHandler.getConfidenceDistribution(days);
    }
}
