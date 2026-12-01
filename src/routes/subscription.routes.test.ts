import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import subscriptionRoutes from "./subscription.routes";
import { subscriptionService } from "../services/subscription.service";

jest.mock("../services/subscription.service", () => ({
    subscriptionService: {
        giveSubscription: jest.fn()
    }
}));

const SECRET_KEY = process.env.JWT_SECRET || "fallback_secret_key";

const makeToken = (payload: { id: number; role: string; plan_id: number }) =>
    jwt.sign(payload, SECRET_KEY, { expiresIn: "1h" });

const testApp = express();
testApp.use(express.json());
testApp.use("/api/subscriptions", subscriptionRoutes);

describe("Subscription Routes - POST /api/subscriptions/gift", () => {
    const userToken = makeToken({ id: 1, role: "user", plan_id: 1 });
    const adminToken = makeToken({ id: 99, role: "admin", plan_id: 3 });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("rejects unauthenticated requests with 401", async () => {
        const res = await request(testApp)
            .post("/api/subscriptions/gift")
            .send({ user_id: 1, plan_id: 2 });

        expect(res.status).toBe(401);
        expect(subscriptionService.giveSubscription).not.toHaveBeenCalled();
    });

    it("rejects non-admin users with 403", async () => {
        const res = await request(testApp)
            .post("/api/subscriptions/gift")
            .set("Authorization", `Bearer ${userToken}`)
            .send({ user_id: 1, plan_id: 2 });

        expect(res.status).toBe(403);
        expect(subscriptionService.giveSubscription).not.toHaveBeenCalled();
    });

    it("allows admin to gift a subscription", async () => {
        (subscriptionService.giveSubscription as jest.Mock).mockResolvedValue({
            user_id: 1,
            plan_id: 2,
            status: "active"
        });

        const res = await request(testApp)
            .post("/api/subscriptions/gift")
            .set("Authorization", `Bearer ${adminToken}`)
            .send({ user_id: 1, plan_id: 2, acquisition_method: "manual_admin", note: "Promo" });

        expect(res.status).toBe(200);
        expect(subscriptionService.giveSubscription).toHaveBeenCalledWith({
            userId: 1,
            planId: 2,
            acquisitionMethod: "manual_admin",
            note: "Promo"
        });
    });
});
