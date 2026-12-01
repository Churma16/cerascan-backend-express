import express from "express";
import request from "supertest";
import scanRoutes from "./scan.routes";
import dashboardRoutes from "./dashboard.routes";
import { scanService, QUOTA_INSUFFICIENT_CODE } from "../services/scan.service";
import { generateToken } from "../utils/jwt.util";

jest.mock("../middleware/cacheInvalidation.middleware", () => ({
    invalidateTrendCache: (_req: any, _res: any, next: any) => next(),
}));

jest.mock("../services/scan.service", () => ({
    scanService: {
        initiateSingleScan: jest.fn(),
        initiateBatchScans: jest.fn(),
        getScanHistory: jest.fn(),
        deleteScanById: jest.fn(),
    },
}));

const makeToken = (payload: { id: number; role: string; plan_id: number }) =>
    generateToken(payload, "1h");

const testApp = express();
testApp.set("trust proxy", 1);
testApp.use(express.json());
testApp.use("/api/scans", scanRoutes);
testApp.use("/api/dashboard", dashboardRoutes);

describe("Scan Routes Auth & Public Scan", () => {
    const userToken = makeToken({ id: 7, role: "user", plan_id: 1 });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("rejects unauthenticated POST /api/scans with 401", async () => {
        const res = await request(testApp)
            .post("/api/scans")
            .attach("image", Buffer.from("img"), { filename: "tile.jpg", contentType: "image/jpeg" });

        expect(res.status).toBe(401);
        expect(scanService.initiateSingleScan).not.toHaveBeenCalled();
    });

    it("allows authenticated POST /api/scans and passes userId with isPublic=false", async () => {
        (scanService.initiateSingleScan as jest.Mock).mockResolvedValue({ id: 10, scan_id: "#SCN-10" });

        const res = await request(testApp)
            .post("/api/scans")
            .set("Authorization", `Bearer ${userToken}`)
            .attach("image", Buffer.from("img"), { filename: "tile.jpg", contentType: "image/jpeg" });

        expect(res.status).toBe(202);
        expect(scanService.initiateSingleScan).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: 7,
                isPublic: false,
            })
        );
    });

    it("returns 403 on POST /api/scans when user quota is exhausted", async () => {
        (scanService.initiateSingleScan as jest.Mock).mockRejectedValue(
            Object.assign(new Error("Kuota scan Anda telah habis"), { code: QUOTA_INSUFFICIENT_CODE })
        );

        const res = await request(testApp)
            .post("/api/scans")
            .set("Authorization", `Bearer ${userToken}`)
            .attach("image", Buffer.from("img"), { filename: "tile.jpg", contentType: "image/jpeg" });

        expect(res.status).toBe(403);
    });

    it("allows unauthenticated POST /api/scans/public and passes userId=undefined with isPublic=true", async () => {
        (scanService.initiateSingleScan as jest.Mock).mockResolvedValue({ id: 11, scan_id: "#SCN-11" });

        const res = await request(testApp)
            .post("/api/scans/public")
            .attach("image", Buffer.from("img"), { filename: "tile.jpg", contentType: "image/jpeg" });

        expect(res.status).toBe(202);
        expect(scanService.initiateSingleScan).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: undefined,
                isPublic: true,
            })
        );
    });

    it("enforces publicScanLimiter on POST /api/scans/public after 10 requests per IP", async () => {
        (scanService.initiateSingleScan as jest.Mock).mockResolvedValue({ id: 12, scan_id: "#SCN-12" });

        let limitedStatus = 0;
        for (let i = 0; i < 11; i++) {
            const res = await request(testApp)
                .post("/api/scans/public")
                .set("X-Forwarded-For", "203.0.113.10")
                .attach("image", Buffer.from("img"), { filename: "tile.jpg", contentType: "image/jpeg" });
            if (res.status === 429) {
                limitedStatus = res.status;
                break;
            }
        }

        expect(limitedStatus).toBe(429);

        // Different client IP should still be allowed
        const otherIpRes = await request(testApp)
            .post("/api/scans/public")
            .set("X-Forwarded-For", "203.0.113.11")
            .attach("image", Buffer.from("img"), { filename: "tile.jpg", contentType: "image/jpeg" });
        expect(otherIpRes.status).toBe(202);
    });

    it("scopes GET /api/scans/history/public to public guest scans only (userId: null)", async () => {
        (scanService.getScanHistory as jest.Mock).mockResolvedValue([]);

        const res = await request(testApp).get("/api/scans/history/public");

        expect(res.status).toBe(200);
        expect(scanService.getScanHistory).toHaveBeenCalledWith(
            expect.objectContaining({ userId: null })
        );
    });

    it("scopes GET /api/scans/history to current user for non-admin and all for admin", async () => {
        (scanService.getScanHistory as jest.Mock).mockResolvedValue([]);
        const adminToken = makeToken({ id: 99, role: "admin", plan_id: 3 });

        const userRes = await request(testApp)
            .get("/api/scans/history")
            .set("Authorization", `Bearer ${userToken}`);
        expect(userRes.status).toBe(200);
        expect(scanService.getScanHistory).toHaveBeenCalledWith(
            expect.objectContaining({ userId: 7 })
        );

        jest.clearAllMocks();

        const adminRes = await request(testApp)
            .get("/api/scans/history")
            .set("Authorization", `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
        expect(scanService.getScanHistory).toHaveBeenCalledWith(
            expect.objectContaining({ userId: undefined })
        );
    });

    it("scopes GET /api/dashboard/scan-history to current user for non-admin and all for admin", async () => {
        (scanService.getScanHistory as jest.Mock).mockResolvedValue([]);
        const adminToken = makeToken({ id: 99, role: "admin", plan_id: 3 });

        const userRes = await request(testApp)
            .get("/api/dashboard/scan-history")
            .set("Authorization", `Bearer ${userToken}`);
        expect(userRes.status).toBe(200);
        expect(scanService.getScanHistory).toHaveBeenCalledWith({ limit: 5, userId: 7 });

        jest.clearAllMocks();

        const adminRes = await request(testApp)
            .get("/api/dashboard/scan-history")
            .set("Authorization", `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
        expect(scanService.getScanHistory).toHaveBeenCalledWith({ limit: 5, userId: undefined });
    });
});
