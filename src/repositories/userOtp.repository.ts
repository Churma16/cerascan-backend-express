import { Transaction, CreationAttributes } from "sequelize";
import { UserOtpModel } from "../models";

export class UserOtpRepository {
    /**
     * Finds the latest active (unused) OTP code for a user.
     *
     * @param userId - User ID who owns the OTP
     * @param otp - OTP code to match
     * @param transaction - Optional database transaction
     * @returns UserOtpModel instance if found, or null
     */
    async findActiveOtp(userId: number, otp: string, transaction?: Transaction): Promise<UserOtpModel | null> {
        return await UserOtpModel.findOne({
            where: {
                user_id: userId,
                otp,
                is_used: false
            },
            order: [["created_at", "DESC"]],
            transaction
        });
    }

    /**
     * Creates a new OTP record for a user.
     *
     * @param payload - OTP attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created UserOtpModel instance
     */
    async create(payload: CreationAttributes<UserOtpModel>, transaction?: Transaction): Promise<UserOtpModel> {
        return await UserOtpModel.create(payload as any, { transaction });
    }

    /**
     * Saves changes to a UserOtpModel instance.
     *
     * @param otp - UserOtpModel instance to save
     * @param transaction - Optional database transaction
     * @returns Saved UserOtpModel instance
     */
    async save(otp: UserOtpModel, transaction?: Transaction): Promise<UserOtpModel> {
        return await otp.save({ transaction });
    }
}

export const userOtpRepository = new UserOtpRepository();
