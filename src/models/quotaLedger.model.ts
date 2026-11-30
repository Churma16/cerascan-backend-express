import { DataTypes, Model } from "sequelize";
import sequelize from "../config/databaseClient";
import type User from "./user.model";

export type QuotaMutationType = "GRANT" | "RESET" | "ADJUSTMENT" | "REFUND";

export interface QuotaLedgerAttributes {
    id?: number;
    transaction_id: string;
    user_id: number;
    type: QuotaMutationType;
    amount: number;
    reference_id?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
}

class QuotaLedger extends Model<QuotaLedgerAttributes> implements QuotaLedgerAttributes {
    declare id: number;
    declare transaction_id: string;
    declare user_id: number;
    declare type: QuotaMutationType;
    declare amount: number;
    declare reference_id: string | null;

    declare user?: User;

    declare readonly createdAt: Date;
    declare readonly updatedAt: Date;
}

QuotaLedger.init(
    {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
        },
        transaction_id: {
            type: DataTypes.STRING(100),
            allowNull: false,
            unique: true,
        },
        user_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
        },
        type: {
            type: DataTypes.ENUM("GRANT", "RESET", "ADJUSTMENT", "REFUND"),
            allowNull: false,
        },
        amount: {
            type: DataTypes.INTEGER,
            allowNull: false,
        },
        reference_id: {
            type: DataTypes.STRING(100),
            allowNull: true,
        },
    },
    {
        sequelize,
        tableName: "quota_ledger",
        timestamps: true,
    }
);

export default QuotaLedger;
