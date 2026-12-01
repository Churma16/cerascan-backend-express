import { Payment, Subscription, UserOtpModel } from "../models";
import { paymentRepository } from "./payment.repository";
import { subscriptionRepository } from "./subscription.repository";
import { userOtpRepository } from "./userOtp.repository";

describe("Repository createdAt ordering matches Sequelize model columns", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("defines createdAt (not created_at) on Payment, Subscription, and UserOtpModel", () => {
        const models: Array<{ getAttributes: () => Record<string, any> }> = [Payment, Subscription, UserOtpModel];
        for (const model of models) {
            const attrs = model.getAttributes();
            expect(attrs.createdAt).toBeDefined();
            expect(attrs.created_at).toBeUndefined();
        }
    });

    it("orders PaymentRepository.findByUserId by createdAt DESC", async () => {
        const spy = jest.spyOn(Payment, "findAll").mockResolvedValue([]);
        await paymentRepository.findByUserId(10);
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ order: [["createdAt", "DESC"]] }));
    });

    it("orders SubscriptionRepository.findByUserId by createdAt DESC", async () => {
        const spy = jest.spyOn(Subscription, "findAll").mockResolvedValue([]);
        await subscriptionRepository.findByUserId(10);
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ order: [["createdAt", "DESC"]] }));
    });

    it("orders UserOtpRepository.findActiveOtp by createdAt DESC", async () => {
        const spy = jest.spyOn(UserOtpModel, "findOne").mockResolvedValue(null);
        await userOtpRepository.findActiveOtp(10, "123456");
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ order: [["createdAt", "DESC"]] }));
    });
});
