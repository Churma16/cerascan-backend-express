import { Transaction, CreationAttributes } from "sequelize";
import { QuotaLedger } from "../models";

export class QuotaLedgerRepository {
    async create(payload: CreationAttributes<QuotaLedger>, transaction?: Transaction): Promise<QuotaLedger> {
        return await QuotaLedger.create(payload as any, { transaction });
    }
}

export const quotaLedgerRepository = new QuotaLedgerRepository();
