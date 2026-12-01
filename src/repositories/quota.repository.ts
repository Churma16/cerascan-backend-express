import { Transaction, FindOptions, CreationAttributes, Op } from "sequelize";
import { UserQuotaModel } from "../models";

export class QuotaRepository {
    /**
     * Finds quota data for a user by user ID.
     *
     * @param userId - User ID to look up
     * @param transaction - Optional database transaction
     * @returns UserQuotaModel instance if found, or null
     */
    async findByUserId(userId: number, transaction?: Transaction): Promise<UserQuotaModel | null> {
        return await UserQuotaModel.findOne({
            where: { user_id: userId },
            transaction
        });
    }

    /**
     * Fetches quota data for multiple users at once.
     *
     * @param userIds - List of user IDs to look up
     * @param transaction - Optional database transaction
     * @returns Matching UserQuotaModel instances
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
     * Finds a single quota record matching Sequelize query options.
     *
     * @param options - Sequelize find options
     * @returns UserQuotaModel instance if found, or null
     */
    async findOne(options: FindOptions): Promise<UserQuotaModel | null> {
        return await UserQuotaModel.findOne(options);
    }

    /**
     * Fetches all quota records matching Sequelize query options.
     *
     * @param options - Optional Sequelize find options
     * @returns List of UserQuotaModel instances
     */
    async findAll(options?: FindOptions): Promise<UserQuotaModel[]> {
        return await UserQuotaModel.findAll(options);
    }

    /**
     * Creates a new quota record for a user.
     *
     * @param payload - Quota attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created UserQuotaModel instance
     */
    async create(payload: CreationAttributes<UserQuotaModel>, transaction?: Transaction): Promise<UserQuotaModel> {
        return await UserQuotaModel.create(payload as any, { transaction });
    }

    /**
     * Inserts or updates a user quota record.
     *
     * @param payload - Quota attributes to upsert
     * @param options - Optional transaction and returning flags
     * @returns Tuple of the UserQuotaModel instance and a boolean indicating whether a new record was created
     */
    async upsert(payload: CreationAttributes<UserQuotaModel>, options?: { transaction?: Transaction; returning?: boolean }): Promise<[UserQuotaModel, boolean | null]> {
        return await UserQuotaModel.upsert(payload as any, options);
    }

    /**
     * Updates a user's quota record by user ID.
     *
     * @param userId - User ID who owns the quota
     * @param payload - Quota attributes to update
     * @param transaction - Optional database transaction
     * @returns Number of affected rows
     */
    async update(userId: number, payload: Partial<CreationAttributes<UserQuotaModel>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await UserQuotaModel.update(payload, {
            where: { user_id: userId },
            transaction
        });
        return affectedCount;
    }

    /**
     * Inserts or updates multiple quota records in bulk.
     *
     * @param records - Quota records to process
     * @param options - Optional updateOnDuplicate fields and transaction
     * @returns Resulting UserQuotaModel instances
     */
    async bulkCreate(records: Array<CreationAttributes<UserQuotaModel>>, options?: { updateOnDuplicate?: string[]; transaction?: Transaction }): Promise<UserQuotaModel[]> {
        return await UserQuotaModel.bulkCreate(records as any[], options as any);
    }
}

export const quotaRepository = new QuotaRepository();
