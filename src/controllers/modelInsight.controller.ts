import { Request, Response } from "express";
import { sendResponse } from "../utils/response.util";
import { ModelInsightService } from "../services/modelInsight.service";

export class ModelInsightController {
    /**
     * Mengambil data KPI performa model ML.
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async getModelInsightKPI(req: Request, res: Response) {
        try {
            const kpiData = await ModelInsightService.getModelInsightKPI();
            return sendResponse(res, 200, "KPI model insight berhasil diambil", kpiData);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil distribusi hasil prediksi model.
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async getPredictionDistribution(req: Request, res: Response) {
        try {
            const finalDistribution = await ModelInsightService.getPredictionDistribution();
            return sendResponse(res, 200, "Distribusi prediksi berhasil diambil", finalDistribution);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil distribusi tingkat kepercayaan (confidence) prediksi model.
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async getConfidenceDistribution(req: Request, res: Response) {
        try {
            const confidenceDistribution = await ModelInsightService.getConfidenceDistribution();
            return sendResponse(res, 200, "Distribusi tingkat kepercayaan berhasil diambil", confidenceDistribution);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }
}
