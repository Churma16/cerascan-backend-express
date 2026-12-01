import { AuthService } from "./auth.service";
import { UserRepository } from "../repositories/user.repository";
import { UserOtpRepository } from "../repositories/userOtp.repository";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import { EmailService } from "../clients/email.client";
import sequelize from "../config/database";
import * as authUtil from "../utils/auth.util";
import { verifyToken } from "../utils/jwt.util";

jest.mock("./userPlanLifecycle.service");
jest.mock("../clients/email.client");
jest.mock("../utils/auth.util");

describe("AuthService.register", () => {
    let authService: AuthService;
    let mockUserRepo: jest.Mocked<UserRepository>;
    let mockOtpRepo: jest.Mocked<UserOtpRepository>;
    let mockTransaction: { commit: jest.Mock; rollback: jest.Mock };

    const payload = {
        full_name: "Budi Santoso",
        email: "budi@example.com",
        password: "password123"
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockTransaction = { commit: jest.fn(), rollback: jest.fn() };
        jest.spyOn(sequelize, "transaction").mockResolvedValue(mockTransaction as any);
        mockUserRepo = {
            findByEmail: jest.fn(),
            create: jest.fn()
        } as unknown as jest.Mocked<UserRepository>;
        mockOtpRepo = {} as unknown as jest.Mocked<UserOtpRepository>;
        authService = new AuthService(mockUserRepo, mockOtpRepo);
    });

    it("should create user, assign free plan, send verification email, and strip password", async () => {
        mockUserRepo.findByEmail.mockResolvedValue(null);
        (authUtil.hashPassword as jest.Mock).mockResolvedValue("hashed_pw");
        mockUserRepo.create.mockResolvedValue({
            id: 42,
            full_name: payload.full_name,
            email: payload.email,
            toJSON: () => ({
                id: 42,
                full_name: payload.full_name,
                email: payload.email,
                password: "hashed_pw",
                role: "user",
                plan_id: 1
            })
        } as any);
        (UserPlanLifecycleService.assignPlan as jest.Mock).mockResolvedValue(undefined);
        (EmailService.sendVerificationEmail as jest.Mock).mockResolvedValue(undefined);

        const result = await authService.register(payload);

        expect(mockUserRepo.create).toHaveBeenCalledWith({
            full_name: payload.full_name,
            email: payload.email,
            password: "hashed_pw",
            role: "user",
            plan_id: 1
        }, mockTransaction);
        expect(UserPlanLifecycleService.assignPlan).toHaveBeenCalledWith(42, 1, {
            acquisitionMethod: "registration",
            note: "Free plan otomatis saat registrasi",
            transaction: mockTransaction
        });
        expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
        expect(mockTransaction.rollback).not.toHaveBeenCalled();
        expect(EmailService.sendVerificationEmail).toHaveBeenCalledWith(
            payload.email,
            payload.full_name,
            expect.stringContaining("/verify-email?token=")
        );
        expect(result).not.toHaveProperty("password");
        expect(result).toMatchObject({ id: 42, email: payload.email, role: "user", plan_id: 1 });
    });

    it("should throw error when email is already registered", async () => {
        mockUserRepo.findByEmail.mockResolvedValue({ id: 1 } as any);

        await expect(authService.register(payload)).rejects.toThrow("Email sudah terdaftar");
        expect(mockUserRepo.create).not.toHaveBeenCalled();
        expect(UserPlanLifecycleService.assignPlan).not.toHaveBeenCalled();
        expect(EmailService.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it("should rollback transaction when assignPlan fails", async () => {
        mockUserRepo.findByEmail.mockResolvedValue(null);
        (authUtil.hashPassword as jest.Mock).mockResolvedValue("hashed_pw");
        mockUserRepo.create.mockResolvedValue({ id: 42 } as any);
        (UserPlanLifecycleService.assignPlan as jest.Mock).mockRejectedValue(new Error("Plan missing"));

        await expect(authService.register(payload)).rejects.toThrow("Plan missing");
        expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
        expect(mockTransaction.commit).not.toHaveBeenCalled();
        expect(EmailService.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it("should rollback and map SequelizeUniqueConstraintError to duplicate email error", async () => {
        mockUserRepo.findByEmail.mockResolvedValue(null);
        (authUtil.hashPassword as jest.Mock).mockResolvedValue("hashed_pw");
        const uniqueError = Object.assign(new Error("Validation error"), { name: "SequelizeUniqueConstraintError" });
        mockUserRepo.create.mockRejectedValue(uniqueError);

        await expect(authService.register(payload)).rejects.toThrow("Email sudah terdaftar");
        expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
        expect(mockTransaction.commit).not.toHaveBeenCalled();
    });
});

describe("AuthService.login & buildAuthToken", () => {
    let authService: AuthService;
    let mockUserRepo: jest.Mocked<UserRepository>;

    beforeEach(() => {
        jest.clearAllMocks();
        mockUserRepo = {
            findByEmail: jest.fn(),
        } as unknown as jest.Mocked<UserRepository>;
        authService = new AuthService(mockUserRepo, {} as jest.Mocked<UserOtpRepository>);
    });

    it("should return user payload and valid JWT with id, role, plan_id on valid credentials", async () => {
        mockUserRepo.findByEmail.mockResolvedValue({
            id: 7,
            full_name: "Budi Santoso",
            email: "budi@example.com",
            password: "hashed_password",
            role: "admin",
            plan_id: 2
        } as any);
        (authUtil.comparePassword as jest.Mock).mockResolvedValue(true);

        const result = await authService.login("budi@example.com", "secret123");

        expect(result.user).toEqual({
            id: 7,
            full_name: "Budi Santoso",
            email: "budi@example.com",
            role: "admin",
            plan_id: 2
        });
        const decoded = verifyToken(result.token) as Record<string, any>;
        expect(decoded).toMatchObject({ id: 7, role: "admin", plan_id: 2 });
    });

    it("should throw error when user is not found or has no password", async () => {
        mockUserRepo.findByEmail.mockResolvedValue(null);
        await expect(authService.login("missing@example.com", "secret123")).rejects.toThrow("Email atau password salah");

        mockUserRepo.findByEmail.mockResolvedValue({ id: 8, email: "oauth@example.com", password: null } as any);
        await expect(authService.login("oauth@example.com", "secret123")).rejects.toThrow("Email atau password salah");
    });

    it("should throw error when password does not match", async () => {
        mockUserRepo.findByEmail.mockResolvedValue({
            id: 7,
            email: "budi@example.com",
            password: "hashed_password"
        } as any);
        (authUtil.comparePassword as jest.Mock).mockResolvedValue(false);

        await expect(authService.login("budi@example.com", "wrong")).rejects.toThrow("Email atau password salah");
    });

    it("should default missing user fields in buildAuthToken", () => {
        const token = authService.buildAuthToken({});
        const decoded = verifyToken(token) as Record<string, any>;
        expect(decoded).toMatchObject({ id: 0, role: "user", plan_id: 1 });
    });
});
