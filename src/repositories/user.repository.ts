import { Transaction, FindOptions, CreationAttributes, Op } from "sequelize";
import { User, Plan } from "../models";

export class UserRepository {
    /**
     * Finds a user by ID with their active_plan relation, excluding the password.
     *
     * @param id - User ID to look up
     * @param transaction - Optional database transaction
     * @returns User instance if found, or null
     */
    async findById(id: number, transaction?: Transaction): Promise<User | null> {
        return await User.findOne({
            where: { id },
            attributes: { exclude: ["password"] },
            include: [{
                model: Plan,
                as: "active_plan"
            }],
            transaction
        });
    }

    /**
     * Finds a user by primary key.
     *
     * @param id - User primary key
     * @param transaction - Optional database transaction
     * @returns User instance if found, or null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<User | null> {
        return await User.findByPk(id, { transaction });
    }

    /**
     * Finds a user by email address.
     *
     * @param email - User email address
     * @param transaction - Optional database transaction
     * @returns User instance if found, or null
     */
    async findByEmail(email: string, transaction?: Transaction): Promise<User | null> {
        return await User.findOne({
            where: { email },
            transaction
        });
    }

    /**
     * Fetches all users with their active_plan relation, excluding passwords.
     *
     * @param transaction - Optional database transaction
     * @returns List of all User instances
     */
    async findAll(transaction?: Transaction): Promise<User[]> {
        return await User.findAll({
            attributes: { exclude: ["password"] },
            include: [{
                model: Plan,
                as: "active_plan"
            }],
            transaction
        });
    }

    /**
     * Fetches summary data (id, full_name, email) for multiple users by their IDs.
     *
     * @param ids - List of user IDs to look up
     * @param transaction - Optional database transaction
     * @returns List of User instances with limited attributes
     */
    async findByIds(ids: number[], transaction?: Transaction): Promise<User[]> {
        return await User.findAll({
            where: { id: { [Op.in]: ids } },
            attributes: ["id", "full_name", "email"],
            transaction
        });
    }

    /**
     * Creates a new user record.
     *
     * @param payload - User attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created User instance
     */
    async create(payload: CreationAttributes<User>, transaction?: Transaction): Promise<User> {
        return await User.create(payload as any, { transaction });
    }

    /**
     * Saves changes to a User instance.
     *
     * @param user - User instance to save
     * @param transaction - Optional database transaction
     * @returns Saved User instance
     */
    async save(user: User, transaction?: Transaction): Promise<User> {
        return await user.save({ transaction });
    }

    /**
     * Updates a user record by ID.
     *
     * @param id - ID of the user to update
     * @param payload - User attributes to update
     * @param transaction - Optional database transaction
     * @returns Number of affected rows
     */
    async update(id: number, payload: Partial<CreationAttributes<User>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await User.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Deletes a user by ID if found.
     *
     * @param id - ID of the user to delete
     * @param transaction - Optional database transaction
     * @returns True if the user was found and deleted, false otherwise
     */
    async destroy(id: number, transaction?: Transaction): Promise<boolean> {
        const targetUser = await User.findByPk(id, { transaction });
        if (targetUser) {
            await targetUser.destroy({ transaction });
            return true;
        }
        return false;
    }

    /**
     * Counts users matching Sequelize filter options.
     *
     * @param options - Optional Sequelize count filter options
     * @returns Number of matching users
     */
    async count(options?: any): Promise<number> {
        return (await (User as any).count(options)) as number;
    }
}

export const userRepository = new UserRepository();
