import express from "express";
import request from "supertest";
import dashboardRoutes from "../routes/dashboard.routes";
import { DashboardController } from "../controllers/dashboard.controller";
import { getRedisClient } from "../config/redis";
import { generateToken } from "../utils/jwt.util";

jest.mock("../config/redis", () => ({
    getRedisClient: jest.fn()
}));

jest.mock("../controllers/dashboard.controller", () => ({
    DashboardController: {
        getDashboardKpi: jest.fn((_req, res) => res.status(200).json({ from: "controller" })),
        getLatestScanDataTrend: jest.fn((_req, res) => res.status(200).json({ from: "controller" })),
        getLatestScanData: jest.fn((_req, res) => res.status(200).json({ from: "controller" }))
    }
}));

const testApp = express();
testApp.use(express.json());
testApp.use("/api/dashboard", dashboardRoutes);

describe("CacheMiddleware & Dashboard Cache Keys", () => {
    const mockRedis = { get: jest.fn() };
    const userToken = generateToken({ id: 7, role: "user", plan_id: 1 }, "1h");
    const adminToken = generateToken({ id: 99, role: "admin", plan_id: 3 }, "1h");

    beforeEach(() => {
        jest.clearAllMocks();
        (getRedisClient as jest.Mock).mockReturnValue(mockRedis);
    });

    it("looks up dashboard:kpi:admin for admin and dashboard:kpi:<userId> for regular user", async () => {
        mockRedis.get.mockResolvedValue(JSON.stringify({ total_scans: 10 }));

        const adminRes = await request(testApp)
            .get("/api/dashboard/kpi")
            .set("Authorization", `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
        expect(mockRedis.get).toHaveBeenCalledWith("dashboard:kpi:admin");
        expect(DashboardController.getDashboardKpi).not.toHaveBeenCalled();

        jest.clearAllMocks();
        (getRedisClient as jest.Mock).mockReturnValue(mockRedis);
        mockRedis.get.mockResolvedValue(JSON.stringify({ total_scans: 2 }));

        const userRes = await request(testApp)
            .get("/api/dashboard/kpi")
            .set("Authorization", `Bearer ${userToken}`);
        expect(userRes.status).toBe(200);
        expect(mockRedis.get).toHaveBeenCalledWith("dashboard:kpi:7");
    });

    it("looks up dashboard:trend for admin and returns sendResponseMulti with meta.count", async () => {
        mockRedis.get.mockResolvedValue(JSON.stringify([{ date: "12/01", total_scan: 3, defect_count: 1 }]));

        const adminRes = await request(testApp)
            .get("/api/dashboard/scan-trends")
            .set("Authorization", `Bearer ${adminToken}`);

        expect(adminRes.status).toBe(200);
        expect(mockRedis.get).toHaveBeenCalledWith("dashboard:trend");
        expect(adminRes.body.meta.count).toBe(1);
        expect(adminRes.body.meta.source).toBe("cache");
        expect(DashboardController.getLatestScanDataTrend).not.toHaveBeenCalled();
    });

    it("looks up dashboard:trend:<userId> for regular user and returns sendResponseMulti", async () => {
        mockRedis.get.mockResolvedValue(JSON.stringify([
            { date: "11/30", total_scan: 1, defect_count: 0 },
            { date: "12/01", total_scan: 2, defect_count: 1 }
        ]));

        const userRes = await request(testApp)
            .get("/api/dashboard/scan-trends")
            .set("Authorization", `Bearer ${userToken}`);

        expect(userRes.status).toBe(200);
        expect(mockRedis.get).toHaveBeenCalledWith("dashboard:trend:7");
        expect(userRes.body.meta.count).toBe(2);
    });
});
