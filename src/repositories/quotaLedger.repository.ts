import { Transaction, CreationAttributes } from "sequelize";
import { QuotaLedger } from "../models";

export class QuotaLedgerRepository {
    /**
     * Mencatat entri mutasi kuota baru di buku besar kuota.
     *
     * @param payload - Data atribut entri QuotaLedger
     * @param transaction - Transaksi database opsional
     * @returns Instance QuotaLedger yang baru dibuat
     */
    async create(payload: CreationAttributes<QuotaLedger>, transaction?: Transaction): Promise<QuotaLedger> {
        return await QuotaLedger.create(payload as any, { transaction });
    }
}

export const quotaLedgerRepository = new QuotaLedgerRepository();
