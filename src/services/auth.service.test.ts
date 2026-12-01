import { AuthService } from "./auth.service";
import { UserRepository } from "../repositories/user.repository";
import { UserOtpRepository } from "../repositories/userOtp.repository";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import { EmailService } from "./email.service";
import * as authUtil from "../utils/auth.util";

jest.mock("./userPlanLifecycle.service");
jest.mock("./email.service");
jest.mock("../utils/auth.util");

describe("AuthService.register", () => {
    let authService: AuthService;
    let mockUserRepo: jest.Mocked<UserRepository>;
    let mockOtpRepo: jest.Mocked<UserOtpRepository>;

    const payload = {
        full_name: "Budi Santoso",
        email: "budi@example.com",
        password: "password123"
    };

    beforeEach(() => {
        jest.clearAllMocks();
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
        });
        expect(UserPlanLifecycleService.assignPlan).toHaveBeenCalledWith(42, 1, {
            acquisitionMethod: "registration",
            note: "Free plan otomatis saat registrasi"
        });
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
});
