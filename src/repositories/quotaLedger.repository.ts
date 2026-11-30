import { Transaction, FindOptions, CreationAttributes } from "sequelize";
import { QuotaLedger } from "../models";

export class QuotaLedgerRepository {
    async create(payload: CreationAttributes<QuotaLedger>, transaction?: Transaction): Promise<QuotaLedger> {
        return await QuotaLedger.create(payload as any, { transaction });
    }

    async findByTransactionId(transactionId: string, transaction?: Transaction): Promise<QuotaLedger | null> {
        return await QuotaLedger.findOne({
            where: { transaction_id: transactionId },
            transaction
        });
    }

    async findByUserId(userId: number, transaction?: Transaction): Promise<QuotaLedger[]> {
        return await QuotaLedger.findAll({
            where: { user_id: userId },
            order: [["createdAt", "DESC"]],
            transaction
        });
    }

    async findAll(options?: FindOptions): Promise<QuotaLedger[]> {
        return await QuotaLedger.findAll(options);
    }
}

export const quotaLedgerRepository = new QuotaLedgerRepository();
