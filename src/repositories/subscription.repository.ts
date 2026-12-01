import { Transaction, FindOptions, CreationAttributes, Op } from "sequelize";
import { Subscription } from "../models";
import { SubscriptionAttributes } from "../models/subscription.model";

export class SubscriptionRepository {
    /**
     * Finds a subscription by ID.
     *
     * @param id - Subscription ID to look up
     * @param transaction - Optional database transaction
     * @returns Subscription instance if found, or null
     */
    async findById(id: number, transaction?: Transaction): Promise<Subscription | null> {
        return await Subscription.findByPk(id, { transaction });
    }

    /**
     * Finds a subscription by primary key.
     *
     * @param id - Subscription primary key
     * @param transaction - Optional database transaction
     * @returns Subscription instance if found, or null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<Subscription | null> {
        return await Subscription.findByPk(id, { transaction });
    }

    /**
     * Finds a single subscription matching Sequelize query options.
     *
     * @param options - Sequelize find options
     * @returns Subscription instance if found, or null
     */
    async findOne(options: FindOptions<SubscriptionAttributes>): Promise<Subscription | null> {
        return await Subscription.findOne(options);
    }

    /**
     * Fetches all subscriptions matching Sequelize query options.
     *
     * @param options - Optional Sequelize find options
     * @returns List of Subscription instances
     */
    async findAll(options?: FindOptions<SubscriptionAttributes>): Promise<Subscription[]> {
        return await Subscription.findAll(options);
    }

    /**
     * Fetches all subscriptions with status "active".
     *
     * @param transaction - Optional database transaction
     * @returns List of active Subscription instances
     */
    async findAllActive(transaction?: Transaction): Promise<Subscription[]> {
        return await Subscription.findAll({
            where: {
                status: "active"
            },
            transaction
        });
    }

    /**
     * Fetches active subscriptions that have passed their end date.
     *
     * @param referenceDate - Reference date for expiration check (defaults to now)
     * @param transaction - Optional database transaction
     * @returns List of expired active Subscription instances
     */
    async findExpiredActive(referenceDate: Date = new Date(), transaction?: Transaction): Promise<Subscription[]> {
        return await Subscription.findAll({
            where: {
                status: "active",
                end_date: {
                    [Op.lte]: referenceDate
                }
            },
            transaction
        });
    }

    /**
     * Finds a user's active subscription along with its associated plan.
     *
     * @param userId - User ID who owns the subscription
     * @param transaction - Optional database transaction
     * @returns Active Subscription instance if found, or null
     */
    async findActiveByUserId(userId: number, transaction?: Transaction): Promise<Subscription | null> {
        return await Subscription.findOne({
            where: {
                user_id: userId,
                status: "active"
            },
            include: ["plan"],
            transaction
        });
    }

    /**
     * Fetches a user's subscription history with associated plans, sorted newest first.
     *
     * @param userId - User ID who owns the subscriptions
     * @param transaction - Optional database transaction
     * @returns List of Subscription instances for the user
     */
    async findByUserId(userId: number, transaction?: Transaction): Promise<Subscription[]> {
        return await Subscription.findAll({
            where: { user_id: userId },
            include: ["plan"],
            order: [["created_at", "DESC"]],
            transaction
        });
    }

    /**
     * Cancels all active subscriptions for a user.
     *
     * @param userId - ID of the user whose subscriptions will be canceled
     * @param transaction - Optional database transaction
     * @returns Number of subscriptions updated to "canceled"
     */
    async cancelActiveSubscriptionsByUserId(userId: number, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Subscription.update(
            { status: "canceled" },
            {
                where: {
                    user_id: userId,
                    status: "active"
                },
                transaction
            }
        );
        return affectedCount;
    }

    /**
     * Creates a new subscription record.
     *
     * @param payload - Subscription attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created Subscription instance
     */
    async create(payload: CreationAttributes<Subscription>, transaction?: Transaction): Promise<Subscription> {
        return await Subscription.create(payload as any, { transaction });
    }

    /**
     * Updates subscription records matching the given where condition.
     *
     * @param payload - Subscription attributes to update
     * @param options - Where condition and optional transaction
     * @returns Number of affected rows
     */
    async update(payload: Partial<CreationAttributes<Subscription>>, options: { where: any; transaction?: Transaction }): Promise<number> {
        const [affectedCount] = await Subscription.update(payload, options);
        return affectedCount;
    }

    /**
     * Saves changes to a Subscription instance.
     *
     * @param subscription - Subscription instance to save
     * @param transaction - Optional database transaction
     * @returns Saved Subscription instance
     */
    async save(subscription: Subscription, transaction?: Transaction): Promise<Subscription> {
        return await subscription.save({ transaction });
    }

    /**
     * Deletes a subscription record by ID if found.
     *
     * @param id - ID of the subscription to delete
     * @param transaction - Optional database transaction
     * @returns True if the subscription was found and deleted, false otherwise
     */
    async destroy(id: number, transaction?: Transaction): Promise<boolean> {
        const subscription = await Subscription.findByPk(id, { transaction });
        if (subscription) {
            await subscription.destroy({ transaction });
            return true;
        }
        return false;
    }
}

export const subscriptionRepository = new SubscriptionRepository();
