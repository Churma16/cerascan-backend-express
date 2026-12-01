import { Transaction, FindOptions, CreationAttributes, Op, literal } from "sequelize";
import { Payment } from "../models";

export interface MonthlyRevenueAggregate {
    total_revenue: number;
    successful_trx: number;
    pending_trx: number;
}

export class PaymentRepository {
    /**
     * Finds a payment by ID.
     *
     * @param id - Payment ID to look up
     * @param transaction - Optional database transaction
     * @returns Payment instance if found, or null
     */
    async findById(id: number, transaction?: Transaction): Promise<Payment | null> {
        return await this.findByPk(id, transaction);
    }

    /**
     * Finds a payment by primary key.
     *
     * @param id - Payment primary key
     * @param transaction - Optional database transaction
     * @returns Payment instance if found, or null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<Payment | null> {
        return await Payment.findByPk(id, { transaction });
    }

    /**
     * Finds a payment by order ID.
     *
     * @param orderId - Payment transaction order ID
     * @param options - Optional transaction and row lock options
     * @returns Payment instance if found, or null
     */
    async findByOrderId(
        orderId: string,
        options?: { transaction?: Transaction; lock?: boolean | string }
    ): Promise<Payment | null> {
        return await Payment.findOne({
            where: { order_id: orderId },
            transaction: options?.transaction,
            lock: options?.lock as any
        });
    }

    /**
     * Fetches payment history for a user, sorted newest first.
     *
     * @param userId - User ID who owns the payments
     * @param transaction - Optional database transaction
     * @returns List of Payment instances for the user
     */
    async findByUserId(userId: number, transaction?: Transaction): Promise<Payment[]> {
        return await Payment.findAll({
            where: { user_id: userId },
            order: [["created_at", "DESC"]],
            transaction
        });
    }

    /**
     * Finds a single payment matching Sequelize query options.
     *
     * @param options - Sequelize find options
     * @returns Payment instance if found, or null
     */
    async findOne(options: FindOptions): Promise<Payment | null> {
        return await Payment.findOne(options);
    }

    /**
     * Fetches all payments matching Sequelize query options.
     *
     * @param options - Optional Sequelize find options
     * @returns List of Payment instances
     */
    async findAll(options?: FindOptions): Promise<Payment[]> {
        return await Payment.findAll(options);
    }

    /**
     * Creates a new payment record.
     *
     * @param payload - Payment attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created Payment instance
     */
    async create(payload: CreationAttributes<Payment>, transaction?: Transaction): Promise<Payment> {
        return await Payment.create(payload as any, { transaction });
    }

    /**
     * Finds a payment by order ID, or creates it if it does not exist.
     *
     * @param orderId - Order ID to look up
     * @param defaults - Default attributes if a new record needs to be created
     * @param transaction - Optional database transaction
     * @returns Tuple of the Payment instance and a boolean indicating whether it was created
     */
    async findOrCreate(
        orderId: string,
        defaults: CreationAttributes<Payment>,
        transaction?: Transaction
    ): Promise<[Payment, boolean]> {
        return await Payment.findOrCreate({
            where: { order_id: orderId },
            defaults: defaults as any,
            transaction
        });
    }

    /**
     * Saves changes to a Payment instance.
     *
     * @param payment - Payment instance to save
     * @param transaction - Optional database transaction
     * @returns Saved Payment instance
     */
    async save(payment: Payment, transaction?: Transaction): Promise<Payment> {
        return await payment.save({ transaction });
    }

    /**
     * Updates a payment record by ID.
     *
     * @param id - ID of the payment to update
     * @param payload - Payment attributes to update
     * @param transaction - Optional database transaction
     * @returns Number of affected rows
     */
    async update(id: number, payload: Partial<CreationAttributes<Payment>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Payment.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Deletes a payment record by ID if found.
     *
     * @param id - ID of the payment to delete
     * @param transaction - Optional database transaction
     * @returns True if the payment was found and deleted, false otherwise
     */
    async destroy(id: number, transaction?: Transaction): Promise<boolean> {
        const targetPayment = await Payment.findByPk(id, { transaction });
        if (targetPayment) {
            await targetPayment.destroy({ transaction });
            return true;
        }
        return false;
    }

    /**
     * Aggregates revenue and transaction counts within a time range.
     *
     * @param startDate - Start date (inclusive)
     * @param endDate - Optional end date (exclusive)
     * @returns Total revenue, successful transaction count, and pending transaction count
     */
    async getMonthlyRevenueStats(startDate: Date, endDate?: Date): Promise<MonthlyRevenueAggregate> {
        const where: any = {
            createdAt: endDate ? { [Op.gte]: startDate, [Op.lt]: endDate } : { [Op.gte]: startDate }
        };

        const result: any = await Payment.findAll({
            attributes: [
                [
                    literal(`SUM(CASE WHEN status IN ('settlement', 'capture', 'success') THEN amount ELSE 0 END)`),
                    "total_revenue"
                ],
                [
                    literal(`SUM(CASE WHEN status IN ('settlement', 'capture', 'success') THEN 1 ELSE 0 END)`),
                    "successful_trx"
                ],
                [
                    literal(`SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END)`),
                    "pending_trx"
                ]
            ],
            where,
            raw: true
        });

        return {
            total_revenue: Number(result[0]?.total_revenue || 0),
            successful_trx: Number(result[0]?.successful_trx || 0),
            pending_trx: Number(result[0]?.pending_trx || 0),
        };
    }
}

export const paymentRepository = new PaymentRepository();
