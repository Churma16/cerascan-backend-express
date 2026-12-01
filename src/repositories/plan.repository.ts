import { Transaction, FindOptions, CreationAttributes } from "sequelize";
import { Plan } from "../models";

export class PlanRepository {
    /**
     * Mencari satu plan berdasarkan ID.
     *
     * @param id - ID plan yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Instance Plan jika ditemukan, atau null
     */
    async findById(id: number, transaction?: Transaction): Promise<Plan | null> {
        return await Plan.findByPk(id, { transaction });
    }

    /**
     * Mencari satu plan berdasarkan primary key.
     *
     * @param id - Primary key plan
     * @param transaction - Transaksi database opsional
     * @returns Instance Plan jika ditemukan, atau null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<Plan | null> {
        return await Plan.findByPk(id, { transaction });
    }

    /**
     * Mengambil seluruh data plan.
     *
     * @param transaction - Transaksi database opsional
     * @returns Daftar seluruh instance Plan
     */
    async findAll(transaction?: Transaction): Promise<Plan[]> {
        return await Plan.findAll({ transaction });
    }

    /**
     * Membuat data plan baru.
     *
     * @param payload - Data atribut plan yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance Plan yang baru dibuat
     */
    async create(payload: CreationAttributes<Plan>, transaction?: Transaction): Promise<Plan> {
        return await Plan.create(payload as any, { transaction });
    }

    /**
     * Memperbarui data plan berdasarkan ID.
     *
     * @param id - ID plan yang akan diperbarui
     * @param payload - Atribut plan yang diubah
     * @param transaction - Transaksi database opsional
     * @returns Jumlah baris yang terpengaruh
     */
    async update(id: number, payload: Partial<CreationAttributes<Plan>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Plan.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Menghapus plan berdasarkan ID jika ditemukan.
     *
     * @param id - ID plan yang akan dihapus
     * @param transaction - Transaksi database opsional
     * @returns True jika plan ditemukan dan dihapus, false jika tidak ditemukan
     */
    async destroy(id: number, transaction?: Transaction): Promise<boolean> {
        const targetPlan = await Plan.findByPk(id, { transaction });
        if (targetPlan) {
            await targetPlan.destroy({ transaction });
            return true;
        }
        return false;
    }
}

export const planRepository = new PlanRepository();
