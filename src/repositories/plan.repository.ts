import { Transaction, FindOptions, CreationAttributes } from "sequelize";
import { Plan } from "../models";

export class PlanRepository {
    /**
     * Finds a plan by ID.
     *
     * @param id - Plan ID to look up
     * @param transaction - Optional database transaction
     * @returns Plan instance if found, or null
     */
    async findById(id: number, transaction?: Transaction): Promise<Plan | null> {
        return await Plan.findByPk(id, { transaction });
    }

    /**
     * Finds a plan by primary key.
     *
     * @param id - Plan primary key
     * @param transaction - Optional database transaction
     * @returns Plan instance if found, or null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<Plan | null> {
        return await Plan.findByPk(id, { transaction });
    }

    /**
     * Fetches all plans.
     *
     * @param transaction - Optional database transaction
     * @returns List of all Plan instances
     */
    async findAll(transaction?: Transaction): Promise<Plan[]> {
        return await Plan.findAll({ transaction });
    }

    /**
     * Creates a new plan record.
     *
     * @param payload - Plan attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created Plan instance
     */
    async create(payload: CreationAttributes<Plan>, transaction?: Transaction): Promise<Plan> {
        return await Plan.create(payload as any, { transaction });
    }

    /**
     * Updates a plan record by ID.
     *
     * @param id - ID of the plan to update
     * @param payload - Plan attributes to update
     * @param transaction - Optional database transaction
     * @returns Number of affected rows
     */
    async update(id: number, payload: Partial<CreationAttributes<Plan>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Plan.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Deletes a plan by ID if found.
     *
     * @param id - ID of the plan to delete
     * @param transaction - Optional database transaction
     * @returns True if the plan was found and deleted, false otherwise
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
