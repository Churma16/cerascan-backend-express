import express from "express";
import request from "supertest";
import healthRoutes from "./health.routes";

const testApp = express();
testApp.use("/api/health", healthRoutes);

describe("GET /api/health", () => {
    it("should return 200 with an ok status payload", async () => {
        const response = await request(testApp).get("/api/health");

        expect(response.status).toBe(200);
        expect(response.body.status).toBe("ok");
        expect(response.body.service).toBe("cerascan-backend-express");
        expect(typeof response.body.uptime).toBe("number");
    });
});
