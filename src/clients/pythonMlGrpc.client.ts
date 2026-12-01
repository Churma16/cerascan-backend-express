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
     * Mengirim gambar ke layanan Python ML melalui gRPC untuk mendapatkan prediksi cacat keramik.
     * @param imageBuffer Buffer data gambar yang akan diprediksi.
     * @param originalName Nama file asli gambar.
     * @returns Hasil prediksi dan skor kepercayaan dari model ML.
     * @throws Error jika layanan gRPC tidak tersedia atau permintaan gagal.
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
