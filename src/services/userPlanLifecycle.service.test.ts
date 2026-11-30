import { UserPlanLifecycleService } from "./userPlanLifecycle.service";
import { planRepository } from "../repositories/plan.repository";
import { userRepository } from "../repositories/user.repository";
import { subscriptionRepository } from "../repositories/subscription.repository";
import { quotaLedgerRepository } from "../repositories/quotaLedger.repository";
import { quotaService } from "./quota.service";
import sequelize from "../config/databaseClient";

jest.mock("../config/databaseClient", () => ({
    transaction: jest.fn()
}));

jest.mock("../repositories/plan.repository", () => ({
    planRepository: {
        findByPk: jest.fn()
    }
}));

jest.mock("../repositories/user.repository", () => ({
    userRepository: {
        findByPk: jest.fn(),
        save: jest.fn()
    }
}));

jest.mock("../repositories/subscription.repository", () => ({
    subscriptionRepository: {
        cancelActiveSubscriptionsByUserId: jest.fn(),
        create: jest.fn()
    }
}));

jest.mock("../repositories/quotaLedger.repository", () => ({
    quotaLedgerRepository: {
        create: jest.fn()
    }
}));

jest.mock("./quota.service", () => ({
    quotaService: {
        initializeUserQuota: jest.fn()
    }
}));

jest.mock("../utils/logger.util", () => ({
    log: {
        info: jest.fn(),
        error: jest.fn(),
        success: jest.fn(),
        warn: jest.fn()
    }
}));

describe("UserPlanLifecycleService", () => {
    let mockTx: {
        commit: jest.Mock;
        rollback: jest.Mock;
    };

    beforeEach(() => {
        jest.clearAllMocks();

        mockTx = {
            commit: jest.fn().mockResolvedValue(true),
            rollback: jest.fn().mockResolvedValue(true)
        };

        (sequelize.transaction as jest.Mock).mockResolvedValue(mockTx);
    });

    describe("assignPlan", () => {
        const samplePlan = {
            id: 2,
            name: "Pro Plan",
            scan_quota: 100,
            duration_days: 30,
            price: 50000
        };

        const sampleUser = {
            id: 10,
            plan_id: 1,
            sub_tier: "free"
        };

        it("should append a GRANT entry to quota_ledger and update user_quotas within the same transaction", async () => {
            (planRepository.findByPk as jest.Mock).mockResolvedValue(samplePlan);
            (userRepository.findByPk as jest.Mock).mockResolvedValue(sampleUser);
            (userRepository.save as jest.Mock).mockResolvedValue(sampleUser);
            (subscriptionRepository.cancelActiveSubscriptionsByUserId as jest.Mock).mockResolvedValue(true);
            (subscriptionRepository.create as jest.Mock).mockResolvedValue({ id: 100 });
            (quotaLedgerRepository.create as jest.Mock).mockResolvedValue({ id: 1 });
            (quotaService.initializeUserQuota as jest.Mock).mockResolvedValue({ id: 5, total_quota: 100 });

            const result = await UserPlanLifecycleService.assignPlan(10, 2, {
                orderId: "ORDER-10-2-1718000000",
                acquisitionMethod: "midtrans_payment",
                note: "Test subscription"
            });

            expect(quotaLedgerRepository.create).toHaveBeenCalledWith(
                {
                    transaction_id: "ORDER-10-2-1718000000",
                    user_id: 10,
                    type: "GRANT",
                    amount: 100,
                    reference_id: "ORDER-10-2-1718000000"
                },
                mockTx
            );

            expect(quotaService.initializeUserQuota).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: 10,
                    totalQuota: 100,
                    transaction: mockTx
                })
            );

            expect(mockTx.commit).toHaveBeenCalled();
            expect(result.remainingQuota).toBe(100);
        });

        it("should generate a fallback ledger transaction_id when orderId is not provided", async () => {
            (planRepository.findByPk as jest.Mock).mockResolvedValue(samplePlan);
            (userRepository.findByPk as jest.Mock).mockResolvedValue(sampleUser);
            (userRepository.save as jest.Mock).mockResolvedValue(sampleUser);
            (subscriptionRepository.cancelActiveSubscriptionsByUserId as jest.Mock).mockResolvedValue(true);
            (subscriptionRepository.create as jest.Mock).mockResolvedValue({ id: 101 });
            (quotaLedgerRepository.create as jest.Mock).mockResolvedValue({ id: 2 });
            (quotaService.initializeUserQuota as jest.Mock).mockResolvedValue({ id: 6, total_quota: 100 });

            await UserPlanLifecycleService.assignPlan(10, 2);

            expect(quotaLedgerRepository.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    transaction_id: expect.stringMatching(/^SUB-10-2-\d+$/),
                    user_id: 10,
                    type: "GRANT",
                    amount: 100,
                    reference_id: null
                }),
                mockTx
            );
        });

        it("should rollback transaction if quota_ledger creation fails", async () => {
            (planRepository.findByPk as jest.Mock).mockResolvedValue(samplePlan);
            (userRepository.findByPk as jest.Mock).mockResolvedValue(sampleUser);
            (subscriptionRepository.create as jest.Mock).mockResolvedValue({ id: 100 });
            (quotaLedgerRepository.create as jest.Mock).mockRejectedValue(new Error("Unique constraint violation: duplicate orderId"));

            await expect(
                UserPlanLifecycleService.assignPlan(10, 2, {
                    orderId: "ORDER-DUPLICATE",
                    acquisitionMethod: "midtrans_payment"
                })
            ).rejects.toThrow("Unique constraint violation");

            expect(mockTx.rollback).toHaveBeenCalled();
            expect(mockTx.commit).not.toHaveBeenCalled();
            expect(quotaService.initializeUserQuota).not.toHaveBeenCalled();
        });
    });
});
