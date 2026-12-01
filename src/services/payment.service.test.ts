import { PaymentService } from "./payment.service";
import { PaymentRepository } from "../repositories/payment.repository";
import { UserRepository } from "../repositories/user.repository";
import { PlanRepository } from "../repositories/plan.repository";
import { snap } from "../config/midtrans";
import { RabbitmqPublisher } from "../transport/rabbitmq/infrastructure/rabbitmq.publisher";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import { EmailService } from "../clients/email.client";
import { Payment } from "../models";
import sequelize from "../config/database";

jest.mock("../config/database", () => ({
    transaction: jest.fn()
}));

jest.mock("../config/midtrans", () => ({
    snap: {
        createTransaction: jest.fn(),
        transaction: {
            notification: jest.fn()
        }
    }
}));

jest.mock("../transport/rabbitmq/infrastructure/rabbitmq.publisher", () => ({
    RabbitmqPublisher: {
        publishEvent: jest.fn()
    }
}));

jest.mock("./userPlanLifecycle.service", () => ({
    UserPlanLifecycleService: {
        assignPlan: jest.fn()
    }
}));

jest.mock("../clients/email.client", () => ({
    EmailService: {
        sendPaymentEmail: jest.fn()
    }
}));

jest.mock("../models", () => ({
    Payment: {
        findOrCreate: jest.fn()
    }
}));

jest.mock("../utils/logger.util", () => ({
    log: {
        info: jest.fn(),
        error: jest.fn(),
        success: jest.fn(),
        warn: jest.fn()
    }
}));

describe("PaymentService", () => {
    let paymentService: PaymentService;
    let mockPaymentRepo: jest.Mocked<PaymentRepository>;
    let mockUserRepo: jest.Mocked<UserRepository>;
    let mockPlanRepo: jest.Mocked<PlanRepository>;

    let mockDbTransaction: {
        commit: jest.Mock;
        rollback: jest.Mock;
    };

    beforeEach(() => {
        jest.clearAllMocks();

        mockDbTransaction = {
            commit: jest.fn().mockResolvedValue(true),
            rollback: jest.fn().mockResolvedValue(true),
            afterCommit: jest.fn().mockImplementation((cb: Function) => cb()),
            LOCK: { UPDATE: "UPDATE" }
        } as any;

        (sequelize.transaction as jest.Mock).mockResolvedValue(mockDbTransaction);

        mockPaymentRepo = {
            findOne: jest.fn(),
            findByOrderId: jest.fn(),
            findByUserId: jest.fn(),
            findAll: jest.fn(),
            findById: jest.fn(),
            create: jest.fn(),
            findOrCreate: jest.fn(),
            save: jest.fn(),
            update: jest.fn(),
            destroy: jest.fn(),
            getMonthlyRevenueStats: jest.fn(),
        } as unknown as jest.Mocked<PaymentRepository>;

        mockUserRepo = {
            findById: jest.fn(),
            findByPk: jest.fn()
        } as unknown as jest.Mocked<UserRepository>;

        mockPlanRepo = {
            findByPk: jest.fn()
        } as unknown as jest.Mocked<PlanRepository>;

        paymentService = new PaymentService(mockPaymentRepo, mockUserRepo, mockPlanRepo);
    });

    describe("createCheckoutTransaction", () => {
        it("should throw an error when target user does not exist", async () => {
            mockUserRepo.findById.mockResolvedValue(null);

            await expect(paymentService.createCheckoutTransaction(999, 1)).rejects.toThrow(
                "User tidak ditemukan"
            );
        });

        it("should throw an error when selected plan does not exist", async () => {
            mockUserRepo.findById.mockResolvedValue({ id: 101, email: "user@example.com" } as any);
            mockPlanRepo.findByPk.mockResolvedValue(null);

            await expect(paymentService.createCheckoutTransaction(101, 999)).rejects.toThrow(
                "Plan dengan ID 999 tidak ditemukan"
            );
        });

        it("should successfully generate checkout token and redirect url from Midtrans Snap", async () => {
            const sampleUser = { id: 101, email: "tester@example.com" } as any;
            const samplePlan = { id: 2, name: "Pro Plan", price: 50000 } as any;

            mockUserRepo.findById.mockResolvedValue(sampleUser);
            mockPlanRepo.findByPk.mockResolvedValue(samplePlan);

            const mockSnapResponse = {
                token: "snap_token_123456",
                redirect_url: "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap_token_123456"
            };
            (snap.createTransaction as jest.Mock).mockResolvedValue(mockSnapResponse);

            const checkoutResult = await paymentService.createCheckoutTransaction(101, 2);

            expect(mockPaymentRepo.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    user_id: 101,
                    plan_id: 2,
                    order_id: expect.stringMatching(/^ORDER-101-2-/),
                    amount: 50000,
                    status: "pending"
                })
            );
            expect(checkoutResult).toEqual(mockSnapResponse);
            expect(snap.createTransaction).toHaveBeenCalledWith(
                expect.objectContaining({
                    transaction_details: expect.objectContaining({
                        gross_amount: 50000
                    }),
                    item_details: [
                        {
                            id: 2,
                            price: 50000,
                            quantity: 1,
                            name: "Pro Plan"
                        }
                    ],
                    customer_details: {
                        first_name: "User ID: 101",
                        email: "tester@example.com"
                    }
                })
            );
        });
    });

    describe("handleMidtransWebhook", () => {
        it("should publish payment.success event to RabbitMQ when transaction is settled and fraud status is accepted", async () => {
            const mockNotificationResponse = {
                order_id: "ORDER-101-2-1718000000",
                transaction_status: "settlement",
                fraud_status: "accept",
                transaction_id: "trx_midtrans_999",
                gross_amount: "50000.00",
                payment_type: "qris"
            };

            (snap.transaction.notification as jest.Mock).mockResolvedValue(mockNotificationResponse);

            await paymentService.handleMidtransWebhook({ signature_key: "valid_signature" });

            expect(RabbitmqPublisher.publishEvent).toHaveBeenCalledWith(
                "payment.success",
                expect.objectContaining({
                    orderId: "ORDER-101-2-1718000000",
                    transactionId: "trx_midtrans_999",
                    status: "settlement",
                    amount: "50000.00",
                    payment_type: "qris"
                })
            );
        });

        it("should publish payment.failed event when transaction status is deny, cancel, or expire", async () => {
            const mockNotificationResponse = {
                order_id: "ORDER-101-2-1718000000",
                transaction_status: "expire",
                transaction_id: "trx_midtrans_999"
            };

            (snap.transaction.notification as jest.Mock).mockResolvedValue(mockNotificationResponse);

            await paymentService.handleMidtransWebhook({ signature_key: "valid_signature" });

            expect(RabbitmqPublisher.publishEvent).toHaveBeenCalledWith(
                "payment.failed",
                expect.objectContaining({
                    orderId: "ORDER-101-2-1718000000",
                    transactionId: "trx_midtrans_999",
                    status: "expire"
                })
            );
        });

        it("should not publish events when transaction status is pending", async () => {
            const mockNotificationResponse = {
                order_id: "ORDER-101-2-1718000000",
                transaction_status: "pending",
                transaction_id: "trx_midtrans_999"
            };

            (snap.transaction.notification as jest.Mock).mockResolvedValue(mockNotificationResponse);

            await paymentService.handleMidtransWebhook({ signature_key: "valid_signature" });

            expect(RabbitmqPublisher.publishEvent).not.toHaveBeenCalled();
        });
    });

    describe("processPaymentWebhookEvent", () => {
        const validEventData = {
            orderId: "ORDER-101-2-1718000000",
            transactionId: "trx_midtrans_999",
            amount: 50000,
            payment_type: "qris",
            status: "settlement"
        };

        it("should return early when event payload is empty or missing orderId", async () => {
            await paymentService.processPaymentWebhookEvent(null);
            await paymentService.processPaymentWebhookEvent({ amount: 50000 });

            expect(mockPaymentRepo.findByOrderId).not.toHaveBeenCalled();
            expect(sequelize.transaction).not.toHaveBeenCalled();
        });

        it("should throw an error when orderId format cannot be parsed into userId and planId", async () => {
            const invalidFormatEvent = {
                orderId: "MALFORMED_ORDER_IDENTIFIER"
            };

            await expect(paymentService.processPaymentWebhookEvent(invalidFormatEvent)).rejects.toThrow(
                "Format order ID tidak valid: MALFORMED_ORDER_IDENTIFIER"
            );
        });

        it("should prevent double processing inside transaction when payment is already settled (Idempotency)", async () => {
            mockPaymentRepo.findByOrderId.mockResolvedValue({
                id: 1,
                order_id: validEventData.orderId,
                status: "settlement"
            } as any);

            await paymentService.processPaymentWebhookEvent(validEventData);

            expect(sequelize.transaction).toHaveBeenCalled();
            expect(mockPaymentRepo.findByOrderId).toHaveBeenCalledWith(validEventData.orderId, {
                transaction: mockDbTransaction,
                lock: "UPDATE"
            });
            expect(mockDbTransaction.commit).toHaveBeenCalled();
            expect(UserPlanLifecycleService.assignPlan).not.toHaveBeenCalled();
        });

        it("should prevent double processing when payment is already captured (Idempotency for capture)", async () => {
            mockPaymentRepo.findByOrderId.mockResolvedValue({
                id: 1,
                order_id: validEventData.orderId,
                status: "capture"
            } as any);

            await paymentService.processPaymentWebhookEvent({
                ...validEventData,
                status: "settlement"
            });

            expect(sequelize.transaction).toHaveBeenCalled();
            expect(mockPaymentRepo.findByOrderId).toHaveBeenCalledWith(validEventData.orderId, {
                transaction: mockDbTransaction,
                lock: "UPDATE"
            });
            expect(mockDbTransaction.commit).toHaveBeenCalled();
            expect(UserPlanLifecycleService.assignPlan).not.toHaveBeenCalled();
        });

        it("should update pending payment, assign plan to user, and commit transaction on successful payment", async () => {
            const mockExistingPendingPayment = {
                id: 10,
                order_id: validEventData.orderId,
                status: "pending",
                transaction_id: undefined,
                payment_type: undefined,
                amount: 50000,
                save: jest.fn().mockResolvedValue(true)
            };
            mockPaymentRepo.findByOrderId.mockResolvedValue(mockExistingPendingPayment as any);
            (UserPlanLifecycleService.assignPlan as jest.Mock).mockResolvedValue(true);

            await paymentService.processPaymentWebhookEvent(validEventData);

            expect(sequelize.transaction).toHaveBeenCalled();
            expect(mockExistingPendingPayment.status).toBe("settlement");
            expect(mockPaymentRepo.save).toHaveBeenCalledWith(mockExistingPendingPayment, mockDbTransaction);
            expect(UserPlanLifecycleService.assignPlan).toHaveBeenCalledWith(
                101,
                2,
                expect.objectContaining({
                    acquisitionMethod: "qris",
                    transaction: mockDbTransaction,
                    orderId: validEventData.orderId
                })
            );
            expect(mockDbTransaction.commit).toHaveBeenCalled();
            expect(mockDbTransaction.rollback).not.toHaveBeenCalled();
        });

        it("should create payment if not pre-persisted, assign plan, and commit transaction", async () => {
            mockPaymentRepo.findByOrderId.mockResolvedValue(null);
            mockPaymentRepo.create.mockResolvedValue({
                id: 11,
                order_id: validEventData.orderId,
                status: "settlement"
            } as any);
            (UserPlanLifecycleService.assignPlan as jest.Mock).mockResolvedValue(true);

            await paymentService.processPaymentWebhookEvent(validEventData);

            expect(mockPaymentRepo.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    user_id: 101,
                    plan_id: 2,
                    order_id: validEventData.orderId,
                    status: "settlement"
                }),
                mockDbTransaction
            );
            expect(UserPlanLifecycleService.assignPlan).toHaveBeenCalled();
            expect(mockDbTransaction.commit).toHaveBeenCalled();
        });

        it("should rollback transaction and propagate error when plan assignment fails", async () => {
            mockPaymentRepo.findByOrderId.mockResolvedValue({
                id: 10,
                order_id: validEventData.orderId,
                status: "pending",
                save: jest.fn().mockResolvedValue(true)
            } as any);
            (UserPlanLifecycleService.assignPlan as jest.Mock).mockRejectedValue(
                new Error("Database write lock timeout")
            );

            await expect(paymentService.processPaymentWebhookEvent(validEventData)).rejects.toThrow(
                "Database write lock timeout"
            );

            expect(mockDbTransaction.rollback).toHaveBeenCalled();
            expect(mockDbTransaction.commit).not.toHaveBeenCalled();
        });

        it("should reject and rollback when paid amount is less than expected paymentRecord.amount", async () => {
            mockPaymentRepo.findByOrderId.mockResolvedValue({
                id: 10,
                order_id: validEventData.orderId,
                amount: 100000,
                status: "pending"
            } as any);

            await expect(
                paymentService.processPaymentWebhookEvent({
                    ...validEventData,
                    amount: 50000
                })
            ).rejects.toThrow("Nominal pembayaran tidak sesuai");

            expect(mockPaymentRepo.save).not.toHaveBeenCalled();
            expect(UserPlanLifecycleService.assignPlan).not.toHaveBeenCalled();
            expect(mockDbTransaction.rollback).toHaveBeenCalled();
            expect(mockDbTransaction.commit).not.toHaveBeenCalled();
        });
    });

    describe("CRUD operations", () => {
        it("should fetch all payments ordered by created_at descending", async () => {
            mockPaymentRepo.findAll.mockResolvedValue([{ id: 1 }, { id: 2 }] as any);

            const paymentRecords = await paymentService.getAllPayments();

            expect(paymentRecords).toHaveLength(2);
            expect(mockPaymentRepo.findAll).toHaveBeenCalledWith({
                order: [["created_at", "DESC"]]
            });
        });

        it("should fetch payments by specific user id", async () => {
            mockPaymentRepo.findByUserId.mockResolvedValue([{ id: 1, user_id: 101 }] as any);

            const userPaymentRecords = await paymentService.getPaymentsByUserId(101);

            expect(userPaymentRecords).toHaveLength(1);
            expect(mockPaymentRepo.findByUserId).toHaveBeenCalledWith(101);
        });

        it("should retrieve payment by primary key id", async () => {
            mockPaymentRepo.findById.mockResolvedValue({ id: 5 } as any);

            const paymentRecord = await paymentService.getPaymentById(5);

            expect(paymentRecord).toEqual({ id: 5 });
            expect(mockPaymentRepo.findById).toHaveBeenCalledWith(5);
        });

        it("should retrieve payment by order id string", async () => {
            mockPaymentRepo.findByOrderId.mockResolvedValue({ id: 5, order_id: "ORDER-1" } as any);

            const paymentRecord = await paymentService.getPaymentByOrderId("ORDER-1");

            expect(paymentRecord).toEqual({ id: 5, order_id: "ORDER-1" });
            expect(mockPaymentRepo.findByOrderId).toHaveBeenCalledWith("ORDER-1");
        });

        it("should create payment through repository", async () => {
            const creationPayload = { order_id: "ORDER-100", amount: 25000 } as any;
            mockPaymentRepo.create.mockResolvedValue(creationPayload);

            const createdRecord = await paymentService.createPayment(creationPayload);

            expect(createdRecord).toEqual(creationPayload);
            expect(mockPaymentRepo.create).toHaveBeenCalledWith(creationPayload);
        });

        it("should update payment status and return true when rows are affected", async () => {
            mockPaymentRepo.update.mockResolvedValue(1);

            const isUpdated = await paymentService.updatePaymentStatus(5, "settlement");

            expect(isUpdated).toBe(true);
            expect(mockPaymentRepo.update).toHaveBeenCalledWith(5, { status: "settlement" });
        });

        it("should delete payment and return true when deleted successfully", async () => {
            mockPaymentRepo.destroy.mockResolvedValue(true);

            const isDeleted = await paymentService.deletePayment(5);

            expect(isDeleted).toBe(true);
            expect(mockPaymentRepo.destroy).toHaveBeenCalledWith(5);
        });
    });

    describe("getPaymentKpi", () => {
        it("should calculate revenue growth correctly when previous month has revenue", async () => {
            mockPaymentRepo.getMonthlyRevenueStats
                .mockResolvedValueOnce({ total_revenue: 150000, successful_trx: 3, pending_trx: 1 })
                .mockResolvedValueOnce({ total_revenue: 100000, successful_trx: 2, pending_trx: 0 });

            const kpiResult = await paymentService.getPaymentKpi();

            expect(kpiResult.revenue.total).toBe(150000);
            expect(kpiResult.revenue.growth_percentage).toBe(50);
            expect(kpiResult.revenue.is_positive).toBe(true);
            expect(kpiResult.payments.successful).toBe(3);
            expect(kpiResult.payments.pending).toBe(1);
        });

        it("should handle 100% growth when previous month revenue was zero", async () => {
            mockPaymentRepo.getMonthlyRevenueStats
                .mockResolvedValueOnce({ total_revenue: 50000, successful_trx: 1, pending_trx: 0 })
                .mockResolvedValueOnce({ total_revenue: 0, successful_trx: 0, pending_trx: 0 });

            const kpiResult = await paymentService.getPaymentKpi();

            expect(kpiResult.revenue.total).toBe(50000);
            expect(kpiResult.revenue.growth_percentage).toBe(100);
            expect(kpiResult.revenue.is_positive).toBe(true);
        });
    });

    describe("sendPaymentConfirmationEmail", () => {
        it("should fetch user and plan and delegate to EmailService.sendPaymentEmail", async () => {
            mockUserRepo.findByPk.mockResolvedValue({
                id: 10,
                email: "budi@example.com",
                full_name: "Budi"
            } as any);
            mockPlanRepo.findByPk.mockResolvedValue({
                id: 2,
                name: "Pro",
                price: 25000
            } as any);

            await paymentService.sendPaymentConfirmationEmail("CSCN-10-2-1700000000");

            expect(mockUserRepo.findByPk).toHaveBeenCalledWith(10);
            expect(mockPlanRepo.findByPk).toHaveBeenCalledWith(2);
            expect(EmailService.sendPaymentEmail).toHaveBeenCalledWith({
                toEmail: "budi@example.com",
                fullName: "Budi",
                orderId: "CSCN-10-2-1700000000",
                planName: "Pro",
                planPrice: 25000
            });
        });

        it("should return early without querying DB when orderId format is invalid", async () => {
            await paymentService.sendPaymentConfirmationEmail("INVALID");

            expect(mockUserRepo.findByPk).not.toHaveBeenCalled();
            expect(EmailService.sendPaymentEmail).not.toHaveBeenCalled();
        });

        it("should not call EmailService when user is not found", async () => {
            mockUserRepo.findByPk.mockResolvedValue(null);

            await paymentService.sendPaymentConfirmationEmail("CSCN-999-2-1700000000");

            expect(mockUserRepo.findByPk).toHaveBeenCalledWith(999);
            expect(EmailService.sendPaymentEmail).not.toHaveBeenCalled();
        });
    });
});
