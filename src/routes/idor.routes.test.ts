import express from "express";
import request from "supertest";
import userRoutes from "./user.routes";
import subscriptionRoutes from "./subscription.routes";
import { handleSSEConnection } from "../transport/sse/sse.controller";
import { userService } from "../services/user.service";
import { subscriptionService } from "../services/subscription.service";
import { sseClient } from "../config/sse";
import { generateToken } from "../utils/jwt.util";

jest.mock("../services/user.service", () => ({
    userService: {
        getUserById: jest.fn()
    }
}));

jest.mock("../services/subscription.service", () => ({
    subscriptionService: {
        getAllSubscriptions: jest.fn(),
        getSubscriptionById: jest.fn(),
        getSubscriptionsByUserId: jest.fn()
    }
}));

jest.mock("../config/sse", () => ({
    sseClient: {
        addClient: jest.fn(),
        removeClient: jest.fn()
    }
}));

const makeToken = (payload: { id: number; role: string; plan_id: number }) =>
    generateToken(payload, "1h");

const testApp = express();
testApp.use(express.json());
testApp.use("/api/users", userRoutes);
testApp.use("/api/subscriptions", subscriptionRoutes);
testApp.get("/api/sse/events", handleSSEConnection);

describe("IDOR Authorization Checks", () => {
    const userToken = makeToken({ id: 1, role: "user", plan_id: 1 });
    const adminToken = makeToken({ id: 99, role: "admin", plan_id: 3 });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("blocks non-admin user from reading another user's profile", async () => {
        const res = await request(testApp)
            .get("/api/users/2")
            .set("Authorization", `Bearer ${userToken}`);

        expect(res.status).toBe(403);
        expect(userService.getUserById).not.toHaveBeenCalled();
    });

    it("allows user to read own profile and admin to read any profile", async () => {
        (userService.getUserById as jest.Mock).mockResolvedValue({ id: 1, email: "a@b.com" });

        const selfRes = await request(testApp)
            .get("/api/users/1")
            .set("Authorization", `Bearer ${userToken}`);
        expect(selfRes.status).toBe(200);

        const adminRes = await request(testApp)
            .get("/api/users/2")
            .set("Authorization", `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
    });

    it("blocks non-admin from listing all subscriptions", async () => {
        const res = await request(testApp)
            .get("/api/subscriptions")
            .set("Authorization", `Bearer ${userToken}`);

        expect(res.status).toBe(403);
        expect(subscriptionService.getAllSubscriptions).not.toHaveBeenCalled();
    });

    it("blocks non-admin from reading another user's subscriptions by user_id or id", async () => {
        const byUserRes = await request(testApp)
            .get("/api/subscriptions/user/2")
            .set("Authorization", `Bearer ${userToken}`);
        expect(byUserRes.status).toBe(403);
        expect(subscriptionService.getSubscriptionsByUserId).not.toHaveBeenCalled();

        (subscriptionService.getSubscriptionById as jest.Mock).mockResolvedValue({ id: 10, user_id: 2 });
        const byIdRes = await request(testApp)
            .get("/api/subscriptions/10")
            .set("Authorization", `Bearer ${userToken}`);
        expect(byIdRes.status).toBe(403);
    });

    it("ignores spoofed userId query on SSE and only trusts verified JWT", async () => {
        await request(testApp)
            .get("/api/sse/events?userId=2")
            .buffer(false)
            .parse((res, cb) => {
                res.on("data", () => (res as any).destroy());
                cb(null, null);
            });

        expect(sseClient.addClient).toHaveBeenCalledWith(expect.stringMatching(/^guest_/), expect.anything());

        jest.clearAllMocks();

        await request(testApp)
            .get(`/api/sse/events?token=${userToken}&userId=2`)
            .buffer(false)
            .parse((res, cb) => {
                res.on("data", () => (res as any).destroy());
                cb(null, null);
            });

        expect(sseClient.addClient).toHaveBeenCalledWith("1", expect.anything());
    });
});
