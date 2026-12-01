import { Transaction, FindOptions, CreationAttributes, Op } from "sequelize";
import { User, Plan } from "../models";

export class UserRepository {
    /**
     * Mencari satu pengguna berdasarkan ID beserta relasi active_plan, tanpa menyertakan password.
     *
     * @param id - ID pengguna yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Instance User jika ditemukan, atau null
     */
    async findById(id: number, transaction?: Transaction): Promise<User | null> {
        return await User.findOne({
            where: { id },
            attributes: { exclude: ["password"] },
            include: [{
                model: Plan,
                as: "active_plan"
            }],
            transaction
        });
    }

    /**
     * Mencari satu pengguna berdasarkan primary key.
     *
     * @param id - Primary key pengguna
     * @param transaction - Transaksi database opsional
     * @returns Instance User jika ditemukan, atau null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<User | null> {
        return await User.findByPk(id, { transaction });
    }

    /**
     * Mencari satu pengguna berdasarkan alamat email.
     *
     * @param email - Alamat email pengguna
     * @param transaction - Transaksi database opsional
     * @returns Instance User jika ditemukan, atau null
     */
    async findByEmail(email: string, transaction?: Transaction): Promise<User | null> {
        return await User.findOne({
            where: { email },
            transaction
        });
    }

    /**
     * Mengambil seluruh pengguna beserta relasi active_plan, tanpa menyertakan password.
     *
     * @param transaction - Transaksi database opsional
     * @returns Daftar seluruh instance User
     */
    async findAll(transaction?: Transaction): Promise<User[]> {
        return await User.findAll({
            attributes: { exclude: ["password"] },
            include: [{
                model: Plan,
                as: "active_plan"
            }],
            transaction
        });
    }

    /**
     * Mengambil data ringkas (id, full_name, email) untuk beberapa pengguna berdasarkan daftar ID.
     *
     * @param ids - Daftar ID pengguna yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance User dengan atribut terbatas
     */
    async findByIds(ids: number[], transaction?: Transaction): Promise<User[]> {
        return await User.findAll({
            where: { id: { [Op.in]: ids } },
            attributes: ["id", "full_name", "email"],
            transaction
        });
    }

    /**
     * Membuat data pengguna baru.
     *
     * @param payload - Data atribut pengguna yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance User yang baru dibuat
     */
    async create(payload: CreationAttributes<User>, transaction?: Transaction): Promise<User> {
        return await User.create(payload as any, { transaction });
    }

    /**
     * Menyimpan perubahan pada instance User.
     *
     * @param user - Instance User yang akan disimpan
     * @param transaction - Transaksi database opsional
     * @returns Instance User yang sudah tersimpan
     */
    async save(user: User, transaction?: Transaction): Promise<User> {
        return await user.save({ transaction });
    }

    /**
     * Memperbarui data pengguna berdasarkan ID.
     *
     * @param id - ID pengguna yang akan diperbarui
     * @param payload - Atribut pengguna yang diubah
     * @param transaction - Transaksi database opsional
     * @returns Jumlah baris yang terpengaruh
     */
    async update(id: number, payload: Partial<CreationAttributes<User>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await User.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Menghapus pengguna berdasarkan ID jika ditemukan.
     *
     * @param id - ID pengguna yang akan dihapus
     * @param transaction - Transaksi database opsional
     * @returns True jika pengguna ditemukan dan dihapus, false jika tidak ditemukan
     */
    async destroy(id: number, transaction?: Transaction): Promise<boolean> {
        const targetUser = await User.findByPk(id, { transaction });
        if (targetUser) {
            await targetUser.destroy({ transaction });
            return true;
        }
        return false;
    }

    /**
     * Menghitung jumlah pengguna sesuai opsi filter Sequelize.
     *
     * @param options - Opsi filter count Sequelize opsional
     * @returns Jumlah pengguna yang cocok
     */
    async count(options?: any): Promise<number> {
        return (await (User as any).count(options)) as number;
    }
}

export const userRepository = new UserRepository();
