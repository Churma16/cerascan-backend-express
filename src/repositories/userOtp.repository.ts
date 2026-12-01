import { Transaction, CreationAttributes } from "sequelize";
import { UserOtpModel } from "../models";

export class UserOtpRepository {
    /**
     * Mencari kode OTP aktif (belum terpakai) terbaru milik pengguna tertentu.
     *
     * @param userId - ID pengguna pemilik OTP
     * @param otp - Kode OTP yang dicocokkan
     * @param transaction - Transaksi database opsional
     * @returns Instance UserOtpModel jika ditemukan, atau null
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
     * Membuat record OTP baru untuk pengguna.
     *
     * @param payload - Data atribut OTP yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance UserOtpModel yang baru dibuat
     */
    async create(payload: CreationAttributes<UserOtpModel>, transaction?: Transaction): Promise<UserOtpModel> {
        return await UserOtpModel.create(payload as any, { transaction });
    }

    /**
     * Menyimpan perubahan pada instance UserOtpModel.
     *
     * @param otp - Instance UserOtpModel yang akan disimpan
     * @param transaction - Transaksi database opsional
     * @returns Instance UserOtpModel yang sudah tersimpan
     */
    async save(otp: UserOtpModel, transaction?: Transaction): Promise<UserOtpModel> {
        return await otp.save({ transaction });
    }
}

export const userOtpRepository = new UserOtpRepository();
