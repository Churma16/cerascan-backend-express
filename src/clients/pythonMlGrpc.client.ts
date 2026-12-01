import { grpcCeramicClient } from "../config/grpc";
import { log } from "../utils/logger.util";

export interface GrpcPredictionResult {
    status: string;
    file_name: string;
    prediction: string;
    confidence_score: number;
}

export class PythonMlGrpcClient {
    /**
     * Sends an image to the Python ML service over gRPC to get a ceramic defect prediction.
     * @param imageBuffer Raw image buffer to predict.
     * @param originalName Original image filename.
     * @returns Prediction label and confidence score from the ML model.
     * @throws When the gRPC service is unavailable or the request fails.
     */
    static async predictImage(imageBuffer: Buffer, originalName: string): Promise<GrpcPredictionResult> {
        return new Promise((resolve, reject) => {
            try {
                const grpcDeadline = new Date(Date.now() + (Number(process.env.GRPC_TIMEOUT_MS) || 10000));
                grpcCeramicClient.Predict(
                    {
                        image_data: imageBuffer,
                        file_name: originalName
                    },
                    { deadline: grpcDeadline },
                    (error: any, response: GrpcPredictionResult) => {
                        if (error) {
                            if (error.code === 14) {
                                const customMessage = "Gagal terhubung ke Python ML Service (UNAVAILABLE). Pastikan service gRPC berjalan.";
                                log.error("gRPC Client", customMessage);
                                return reject(new Error(customMessage));
                            }
                            log.error("gRPC Client", `Error calling python service: ${error.message}`);
                            return reject(error);
                        }
                        resolve(response);
                    }
                );
            } catch (exception) {
                log.error("gRPC Client", `Error sending gRPC request: ${exception instanceof Error ? exception.message : String(exception)}`);
                reject(exception);
            }
        });
    }
}
