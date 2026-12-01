import { GetModelInsightKpiQueryHandler } from "../queries/model-insight/GetModelInsightKpiQuery";

export class ModelInsightService {
    private static modelInsightHandler = new GetModelInsightKpiQueryHandler();

    /**
     * Fetches AI model performance KPI metrics for the given number of days.
     *
     * @param days - Number of recent days to include (default: 30).
     * @returns Model insight KPI metrics.
     */
    static async getModelInsightKPI(days: number = 30) {
        return await this.modelInsightHandler.getModelInsightMetrics(days);
    }

    /**
     * Fetches the distribution of model prediction outcomes for the given number of days.
     *
     * @param days - Number of recent days to include (default: 30).
     * @returns List of prediction categories with their totals.
     */
    static async getPredictionDistribution(days: number = 30) {
        return await this.modelInsightHandler.getPredictionDistribution(days);
    }

    /**
     * Fetches the distribution of model prediction confidence scores.
     *
     * @param days - Number of recent days to include (default: 30).
     * @returns List of confidence ranges with their counts.
     */
    static async getConfidenceDistribution(days: number = 30) {
        return await this.modelInsightHandler.getConfidenceDistribution(days);
    }
}
