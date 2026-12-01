import express from "express";
import request from "supertest";
import paymentRoutes from "./payment.routes";
import { paymentService } from "../services/payment.service";
import { generateToken } from "../utils/jwt.util";

jest.mock("../services/payment.service", () => ({
    paymentService: {
        getPaymentKpi: jest.fn()
    }
}));

const makeToken = (payload: { id: number; role: string; plan_id: number }) =>
    generateToken(payload, "1h");

const testApp = express();
testApp.use(express.json());
testApp.use("/api/payment", paymentRoutes);

describe("Payment Routes - GET /api/payment/kpi", () => {
    const userToken = makeToken({ id: 1, role: "user", plan_id: 1 });
    const adminToken = makeToken({ id: 99, role: "admin", plan_id: 3 });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("rejects unauthenticated requests with 401", async () => {
        const res = await request(testApp).get("/api/payment/kpi");
        expect(res.status).toBe(401);
        expect(paymentService.getPaymentKpi).not.toHaveBeenCalled();
    });

    it("rejects non-admin users with 403", async () => {
        const res = await request(testApp)
            .get("/api/payment/kpi")
            .set("Authorization", `Bearer ${userToken}`);

        expect(res.status).toBe(403);
        expect(paymentService.getPaymentKpi).not.toHaveBeenCalled();
    });

    it("allows admin to fetch payment KPI", async () => {
        (paymentService.getPaymentKpi as jest.Mock).mockResolvedValue({
            revenue: { total: 100000, growth_percentage: 10, is_positive: true },
            payments: { successful: 5, pending: 1 }
        });

        const res = await request(testApp)
            .get("/api/payment/kpi")
            .set("Authorization", `Bearer ${adminToken}`);

        expect(res.status).toBe(200);
        expect(paymentService.getPaymentKpi).toHaveBeenCalledTimes(1);
    });
});
