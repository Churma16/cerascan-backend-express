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
     * Creates a Midtrans checkout transaction for the selected plan.
     *
     * @param req - Authenticated request with plan_id in body.
     * @param res - Express response.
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
     * Processes incoming webhook notifications from Midtrans.
     *
     * @param req - Express request containing the Midtrans webhook payload.
     * @param res - Express response.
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
     * Fetches all payment records.
     *
     * @param req - Express request.
     * @param res - Express response.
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
     * Fetches payment details by ID, verifying ownership or admin role.
     *
     * @param req - Authenticated request with payment ID in params.
     * @param res - Express response.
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
     * Fetches payment details by order_id, verifying ownership or admin role.
     *
     * @param req - Authenticated request with order_id in params.
     * @param res - Express response.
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
     * Fetches payments for a specific user by user_id.
     *
     * @param req - Express request with user_id in params.
     * @param res - Express response.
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
     * Fetches the logged-in user's payment history.
     *
     * @param req - Authenticated request containing user data.
     * @param res - Express response.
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
     * Records a new payment directly.
     *
     * @param req - Express request with payment data in body.
     * @param res - Express response.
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
     * Updates a payment's status by ID.
     *
     * @param req - Express request with ID in params and new status in body.
     * @param res - Express response.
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
     * Deletes a payment record by ID.
     *
     * @param req - Express request with payment ID in params.
     * @param res - Express response.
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
     * Fetches the payment KPI summary.
     *
     * @param req - Express request.
     * @param res - Express response.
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
