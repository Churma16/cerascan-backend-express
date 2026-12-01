import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import quotaRoutes from "./quota.routes";
import { quotaService } from "../services/quota.service";

jest.mock("../services/quota.service", () => ({
    quotaService: {
        createQuota: jest.fn(),
        getQuotaByUserId: jest.fn(),
        updateQuota: jest.fn(),
        incrementUsedQuota: jest.fn(),
        resetQuota: jest.fn()
    }
}));

const SECRET_KEY = process.env.JWT_SECRET || "fallback_secret_key";

const makeToken = (payload: { id: number; role: string; plan_id: number }) =>
    jwt.sign(payload, SECRET_KEY, { expiresIn: "1h" });

const testApp = express();
testApp.use(express.json());
testApp.use("/api/user-quotas", quotaRoutes);

describe("Quota Routes Auth & Authorization", () => {
    const userToken = makeToken({ id: 1, role: "user", plan_id: 1 });
    const adminToken = makeToken({ id: 99, role: "admin", plan_id: 3 });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("rejects unauthenticated requests on all quota endpoints with 401", async () => {
        const responses = await Promise.all([
            request(testApp).post("/api/user-quotas").send({ user_id: 1, total_quota: 100 }),
            request(testApp).get("/api/user-quotas/1"),
            request(testApp).put("/api/user-quotas/1").send({ total_quota: 999 }),
            request(testApp).post("/api/user-quotas/1/increment").send({ amount: 5 }),
            request(testApp).post("/api/user-quotas/1/reset")
        ]);

        for (const res of responses) {
            expect(res.status).toBe(401);
        }
        expect(quotaService.getQuotaByUserId).not.toHaveBeenCalled();
    });

    it("rejects non-admin users on mutating quota endpoints with 403", async () => {
        const responses = await Promise.all([
            request(testApp)
                .post("/api/user-quotas")
                .set("Authorization", `Bearer ${userToken}`)
                .send({ user_id: 1, total_quota: 100 }),
            request(testApp)
                .put("/api/user-quotas/1")
                .set("Authorization", `Bearer ${userToken}`)
                .send({ total_quota: 999 }),
            request(testApp)
                .post("/api/user-quotas/1/increment")
                .set("Authorization", `Bearer ${userToken}`)
                .send({ amount: 5 }),
            request(testApp)
                .post("/api/user-quotas/1/reset")
                .set("Authorization", `Bearer ${userToken}`)
        ]);

        for (const res of responses) {
            expect(res.status).toBe(403);
        }
        expect(quotaService.createQuota).not.toHaveBeenCalled();
        expect(quotaService.updateQuota).not.toHaveBeenCalled();
        expect(quotaService.incrementUsedQuota).not.toHaveBeenCalled();
        expect(quotaService.resetQuota).not.toHaveBeenCalled();
    });

    it("rejects non-admin user reading another user's quota with 403", async () => {
        const res = await request(testApp)
            .get("/api/user-quotas/2")
            .set("Authorization", `Bearer ${userToken}`);

        expect(res.status).toBe(403);
        expect(quotaService.getQuotaByUserId).not.toHaveBeenCalled();
    });

    it("allows a user to read their own quota", async () => {
        (quotaService.getQuotaByUserId as jest.Mock).mockResolvedValue({
            user_id: 1,
            total_quota: 50,
            used_quota: 10
        });

        const res = await request(testApp)
            .get("/api/user-quotas/1")
            .set("Authorization", `Bearer ${userToken}`);

        expect(res.status).toBe(200);
        expect(quotaService.getQuotaByUserId).toHaveBeenCalledWith(1);
    });

    it("allows admin to read any user's quota and mutate quotas", async () => {
        (quotaService.getQuotaByUserId as jest.Mock).mockResolvedValue({ user_id: 2, total_quota: 50, used_quota: 0 });
        (quotaService.resetQuota as jest.Mock).mockResolvedValue({ user_id: 2, total_quota: 50, used_quota: 0 });

        const getRes = await request(testApp)
            .get("/api/user-quotas/2")
            .set("Authorization", `Bearer ${adminToken}`);
        expect(getRes.status).toBe(200);
        expect(quotaService.getQuotaByUserId).toHaveBeenCalledWith(2);

        const resetRes = await request(testApp)
            .post("/api/user-quotas/2/reset")
            .set("Authorization", `Bearer ${adminToken}`);
        expect(resetRes.status).toBe(200);
        expect(quotaService.resetQuota).toHaveBeenCalledWith(2);
    });
});
