import { Transaction, FindOptions, CreationAttributes, Op } from "sequelize";
import { UserQuotaModel } from "../models";

export class QuotaRepository {
    /**
     * Mencari data kuota milik satu pengguna berdasarkan user ID.
     *
     * @param userId - ID pengguna yang dicari kuotanya
     * @param transaction - Transaksi database opsional
     * @returns Instance UserQuotaModel jika ditemukan, atau null
     */
    async findByUserId(userId: number, transaction?: Transaction): Promise<UserQuotaModel | null> {
        return await UserQuotaModel.findOne({
            where: { user_id: userId },
            transaction
        });
    }

    /**
     * Mengambil data kuota untuk beberapa pengguna sekaligus.
     *
     * @param userIds - Daftar ID pengguna yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance UserQuotaModel yang cocok
     */
    async findByUserIds(userIds: number[], transaction?: Transaction): Promise<UserQuotaModel[]> {
        return await UserQuotaModel.findAll({
            where: {
                user_id: {
                    [Op.in]: userIds
                }
            },
            transaction
        });
    }

    /**
     * Mencari satu data kuota sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize
     * @returns Instance UserQuotaModel jika ditemukan, atau null
     */
    async findOne(options: FindOptions): Promise<UserQuotaModel | null> {
        return await UserQuotaModel.findOne(options);
    }

    /**
     * Mengambil daftar data kuota sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize opsional
     * @returns Daftar instance UserQuotaModel
     */
    async findAll(options?: FindOptions): Promise<UserQuotaModel[]> {
        return await UserQuotaModel.findAll(options);
    }

    /**
     * Membuat data kuota baru untuk pengguna.
     *
     * @param payload - Data atribut kuota yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance UserQuotaModel yang baru dibuat
     */
    async create(payload: CreationAttributes<UserQuotaModel>, transaction?: Transaction): Promise<UserQuotaModel> {
        return await UserQuotaModel.create(payload as any, { transaction });
    }

    /**
     * Menyimpan atau memperbarui data kuota pengguna.
     *
     * @param payload - Data atribut kuota yang akan di-upsert
     * @param options - Opsi transaksi dan returning opsional
     * @returns Tuple berisi instance UserQuotaModel dan penanda apakah record baru dibuat
     */
    async upsert(payload: CreationAttributes<UserQuotaModel>, options?: { transaction?: Transaction; returning?: boolean }): Promise<[UserQuotaModel, boolean | null]> {
        return await UserQuotaModel.upsert(payload as any, options);
    }

    /**
     * Memperbarui data kuota pengguna berdasarkan user ID.
     *
     * @param userId - ID pengguna pemilik kuota
     * @param payload - Atribut kuota yang diubah
     * @param transaction - Transaksi database opsional
     * @returns Jumlah baris yang terpengaruh
     */
    async update(userId: number, payload: Partial<CreationAttributes<UserQuotaModel>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await UserQuotaModel.update(payload, {
            where: { user_id: userId },
            transaction
        });
        return affectedCount;
    }

    /**
     * Membuat atau memperbarui banyak data kuota sekaligus.
     *
     * @param records - Daftar data kuota yang akan diproses
     * @param options - Opsi updateOnDuplicate dan transaksi opsional
     * @returns Daftar instance UserQuotaModel hasil operasi
     */
    async bulkCreate(records: Array<CreationAttributes<UserQuotaModel>>, options?: { updateOnDuplicate?: string[]; transaction?: Transaction }): Promise<UserQuotaModel[]> {
        return await UserQuotaModel.bulkCreate(records as any[], options as any);
    }
}

export const quotaRepository = new QuotaRepository();
