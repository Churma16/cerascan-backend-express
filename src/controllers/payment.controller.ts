import { Request, Response } from "express";
import { paymentService } from "../services/payment.service";
import { sendResponse } from "../utils/response.util";
import { AuthRequest } from "../middleware/auth.middleware";
import {
    CreatePaymentDto,
    OrderIdParamDto,
    PaymentIdParamDto
} from "../schemas/payment.schema";
import { UserIdParamDto } from "../schemas/quota.schema";

export class PaymentController {
    /**
     * Membuat transaksi checkout Midtrans untuk plan yang dipilih pengguna.
     *
     * @param req - Request terautentikasi berisi plan_id pada body.
     * @param res - Response Express.
     */
    static async createTransaction(req: AuthRequest, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return sendResponse(res, 401, "Pengguna tidak terautentikasi");
            }

            const { plan_id } = req.body as CreatePaymentDto;
            const checkoutResult = await paymentService.createCheckoutTransaction(userId, plan_id);

            return sendResponse(res, 200, "Token transaksi berhasil dibuat", checkoutResult);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Memproses notifikasi webhook dari Midtrans.
     *
     * @param req - Request Express berisi payload webhook Midtrans.
     * @param res - Response Express.
     */
    static async handleWebhook(req: Request, res: Response) {
        try {
            await paymentService.handleMidtransWebhook(req.body);
            return sendResponse(res, 200, "Webhook berhasil diproses");
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil seluruh data pembayaran.
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async getAll(req: Request, res: Response) {
        try {
            const payments = await paymentService.getAllPayments();
            return sendResponse(res, 200, "Data pembayaran berhasil diambil", payments);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil detail pembayaran berdasarkan id dengan validasi kepemilikan atau admin.
     *
     * @param req - Request terautentikasi berisi id pembayaran di params.
     * @param res - Response Express.
     */
    static async getById(req: AuthRequest, res: Response) {
        try {
            const { id } = req.params as unknown as PaymentIdParamDto;
            const payment = await paymentService.getPaymentById(id);
            if (!payment) {
                return sendResponse(res, 404, "Pembayaran tidak ditemukan");
            }

            const currentUser = req.user;
            if (currentUser?.role !== "admin" && payment.user_id !== currentUser?.id) {
                return sendResponse(res, 403, "Akses ditolak");
            }

            return sendResponse(res, 200, "Data pembayaran berhasil diambil", payment);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil detail pembayaran berdasarkan order_id dengan validasi kepemilikan atau admin.
     *
     * @param req - Request terautentikasi berisi order_id di params.
     * @param res - Response Express.
     */
    static async getByOrderId(req: AuthRequest, res: Response) {
        try {
            const { order_id } = req.params as unknown as OrderIdParamDto;
            const payment = await paymentService.getPaymentByOrderId(order_id);
            if (!payment) {
                return sendResponse(res, 404, "Pembayaran tidak ditemukan");
            }

            const currentUser = req.user;
            if (currentUser?.role !== "admin" && payment.user_id !== currentUser?.id) {
                return sendResponse(res, 403, "Akses ditolak");
            }

            return sendResponse(res, 200, "Data pembayaran berhasil diambil", payment);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil daftar pembayaran milik pengguna tertentu berdasarkan user_id.
     *
     * @param req - Request Express berisi user_id di params.
     * @param res - Response Express.
     */
    static async getByUserId(req: Request, res: Response) {
        try {
            const { user_id } = req.params as unknown as UserIdParamDto;
            const payments = await paymentService.getPaymentsByUserId(user_id);
            return sendResponse(res, 200, "Data pembayaran pengguna berhasil diambil", payments);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil riwayat pembayaran milik pengguna yang sedang login.
     *
     * @param req - Request terautentikasi berisi data user.
     * @param res - Response Express.
     */
    static async getCurrentUserPaymentHistories(req: AuthRequest, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return sendResponse(res, 401, "Pengguna tidak terautentikasi");
            }

            const payments = await paymentService.getPaymentsByUserId(userId);
            return sendResponse(res, 200, "Riwayat pembayaran Anda berhasil diambil", payments);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mencatat data pembayaran baru secara langsung.
     *
     * @param req - Request Express berisi data pembayaran pada body.
     * @param res - Response Express.
     */
    static async create(req: Request, res: Response) {
        try {
            const newPayment = await paymentService.createPayment(req.body);
            return sendResponse(res, 201, "Pembayaran berhasil dicatat", newPayment);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Memperbarui status pembayaran berdasarkan id.
     *
     * @param req - Request Express berisi id di params dan status baru pada body.
     * @param res - Response Express.
     */
    static async updateStatus(req: Request, res: Response) {
        try {
            const { id } = req.params as unknown as PaymentIdParamDto;
            const { status } = req.body;

            if (!status) {
                return sendResponse(res, 400, "Status harus diisi");
            }

            const success = await paymentService.updatePaymentStatus(id, status);
            if (!success) {
                return sendResponse(res, 404, "Pembayaran tidak ditemukan");
            }

            return sendResponse(res, 200, "Status pembayaran berhasil diperbarui");
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Menghapus data pembayaran berdasarkan id.
     *
     * @param req - Request Express berisi id pembayaran di params.
     * @param res - Response Express.
     */
    static async delete(req: Request, res: Response) {
        try {
            const { id } = req.params as unknown as PaymentIdParamDto;
            const success = await paymentService.deletePayment(id);
            if (!success) {
                return sendResponse(res, 404, "Pembayaran tidak ditemukan");
            }

            return sendResponse(res, 200, "Data pembayaran berhasil dihapus");
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }

    /**
     * Mengambil ringkasan KPI pembayaran.
     *
     * @param req - Request Express.
     * @param res - Response Express.
     */
    static async getPaymentKpi(req: Request, res: Response) {
        try {
            const kpi = await paymentService.getPaymentKpi();
            return sendResponse(res, 200, "KPI pembayaran berhasil diambil", kpi);
        } catch (error: any) {
            return sendResponse(res, 500, error.message);
        }
    }
}
