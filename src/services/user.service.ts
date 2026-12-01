import { Transaction } from "sequelize";
import type { User } from "../models";
import { userRepository, UserRepository } from "../repositories/user.repository";
import type { UserAttributes } from "../models/user.model";
import { hashPassword } from "../utils/auth.util";
import { UserPlanLifecycleService } from "./userPlanLifecycle.service";

export class UserService {
    private userRepo: UserRepository;

    constructor(userRepo: UserRepository = userRepository) {
        this.userRepo = userRepo;
    }

    /**
     * Fetches all users from the database.
     *
     * @param transaction - Optional database transaction.
     * @returns List of all user entities.
     */
    async getAllUsers(transaction?: Transaction): Promise<User[]> {
        return await this.userRepo.findAll(transaction);
    }

    /**
     * Fetches a single user by ID.
     *
     * @param userId - ID of the user to look up.
     * @param transaction - Optional database transaction.
     * @returns The matching user entity.
     * @throws Error if the user is not found.
     */
    async getUserById(userId: number, transaction?: Transaction): Promise<User> {
        const user = await this.userRepo.findById(userId, transaction);
        if (!user) {
            throw new Error("Data pengguna tidak ditemukan");
        }
        return user;
    }

    /**
     * Updates user fields in the database, re-hashing the password if provided.
     * Strips the `password` field from the returned object.
     *
     * @param userId - ID of the user to update.
     * @param data - User attributes to update.
     * @param transaction - Optional database transaction.
     * @returns Updated user object without the `password` field.
     * @throws Error if the user is not found before or after the update.
     */
    async updateUser(userId: number, data: Partial<UserAttributes>, transaction?: Transaction): Promise<any> {
        const user = await this.userRepo.findByPk(userId, transaction);
        if (!user) {
            throw new Error("User tidak ditemukan");
        }

        const updateData = { ...data };
        if (updateData.password) {
            updateData.password = await hashPassword(updateData.password);
        }

        await this.userRepo.update(userId, updateData as any, transaction);

        const updatedUser = await this.userRepo.findByPk(userId, transaction);
        if (!updatedUser) {
            throw new Error("User tidak ditemukan setelah diupdate");
        }

        const rawData = typeof updatedUser.toJSON === "function" ? updatedUser.toJSON() : updatedUser;
        const userJSON = { ...(rawData || {}) };
        delete (userJSON as any).password;
        return userJSON;
    }

    /**
     * Deletes a user by ID from the database.
     *
     * @param userId - ID of the user to delete.
     * @param transaction - Optional database transaction.
     * @returns `true` if the user was deleted.
     * @throws Error if the user is not found.
     */
    async deleteUser(userId: number, transaction?: Transaction): Promise<boolean> {
        const isDeleted = await this.userRepo.destroy(userId, transaction);
        if (!isDeleted) {
            throw new Error("User tidak ditemukan");
        }
        return true;
    }

    /**
     * Assigns or upgrades a user's subscription to the specified plan.
     *
     * @param userId - User ID.
     * @param planId - Target subscription plan ID.
     * @param transaction - Optional database transaction.
     * @returns Result of the plan assignment.
     */
    async upgradeUserTier(userId: number, planId: number, transaction?: Transaction): Promise<any> {
        return await UserPlanLifecycleService.assignPlan(userId, planId, { transaction });
    }

    /**
     * Downgrades users whose subscriptions have expired.
     *
     * @param today - Reference date for checking expiration (default: current time).
     * @returns Counts of downgraded users and subscriptions.
     */
    async downgradeExpiredUsers(today: Date = new Date()): Promise<{ updatedUsersCount: number; updatedSubsCount: number }> {
        const downgradedCount = await UserPlanLifecycleService.downgradeExpiredUsers(today);
        return { updatedUsersCount: downgradedCount, updatedSubsCount: downgradedCount };
    }
}

export const userService = new UserService();
