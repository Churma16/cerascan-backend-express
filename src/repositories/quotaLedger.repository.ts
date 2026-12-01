import { Transaction, CreationAttributes } from "sequelize";
import { QuotaLedger } from "../models";

export class QuotaLedgerRepository {
    /**
     * Records a new quota mutation entry in the quota ledger.
     *
     * @param payload - QuotaLedger entry attributes
     * @param transaction - Optional database transaction
     * @returns Newly created QuotaLedger instance
     */
    async create(payload: CreationAttributes<QuotaLedger>, transaction?: Transaction): Promise<QuotaLedger> {
        return await QuotaLedger.create(payload as any, { transaction });
    }
}

export const quotaLedgerRepository = new QuotaLedgerRepository();
