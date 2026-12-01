import express from "express";
import request from "supertest";
import authRoutes from "./auth.routes";
import { authService } from "../services/auth.service";

jest.mock("../services/auth.service", () => ({
    authService: {
        register: jest.fn()
    }
}));

jest.mock("../middleware/rateLimit.middleware", () => ({
    forgotPasswordLimiter: (_req: any, _res: any, next: any) => next()
}));

const testApp = express();
testApp.use(express.json());
testApp.use("/auth", authRoutes);

describe("Auth Register Routes (Unified)", () => {
    const validPayload = {
        full_name: "Budi Santoso",
        email: "budi@example.com",
        password: "password123"
    };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it.each(["/auth/register", "/auth/v2/register"])(
        "POST %s should register via unified handler and return 201",
        async (endpoint) => {
            const mockUser = { id: 1, full_name: "Budi Santoso", email: "budi@example.com", role: "user", plan_id: 1 };
            (authService.register as jest.Mock).mockResolvedValue(mockUser);

            const res = await request(testApp).post(endpoint).send(validPayload);

            expect(res.status).toBe(201);
            expect(res.body.meta).toMatchObject({ code: 201, status: "success", message: "Registrasi berhasil" });
            expect(res.body.data).toEqual(mockUser);
            expect(authService.register).toHaveBeenCalledWith(validPayload);
        }
    );

    it("should return 400 when email is already registered", async () => {
        (authService.register as jest.Mock).mockRejectedValue(new Error("Email sudah terdaftar"));

        const res = await request(testApp).post("/auth/register").send(validPayload);

        expect(res.status).toBe(400);
        expect(res.body.meta).toMatchObject({ code: 400, status: "error", message: "Email sudah terdaftar" });
    });

    it("should return 500 on unexpected registration errors", async () => {
        (authService.register as jest.Mock).mockRejectedValue(new Error("SMTP unavailable"));

        const res = await request(testApp).post("/auth/register").send(validPayload);

        expect(res.status).toBe(500);
        expect(res.body.meta).toMatchObject({ code: 500, status: "error", message: "SMTP unavailable" });
    });
});
