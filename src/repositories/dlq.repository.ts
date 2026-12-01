import { Op, Transaction } from "sequelize";
import { DeadLetterMessage } from "../models";

export interface FindDeadMessagesOptions {
    userId?: number;
    limit?: number;
    order?: "ASC" | "DESC";
}

export class DlqRepository {
    /**
     * Fetches dead-letter messages with status "dead".
     *
     * @param options - Optional userId filter, limit, and sort order
     * @returns Matching DeadLetterMessage records
     */
    async findDeadMessages(options: FindDeadMessagesOptions = {}): Promise<DeadLetterMessage[]> {
        const { userId, limit, order = "DESC" } = options;
        const where: any = {
            status: "dead"
        };

        if (userId !== undefined) {
            where.user_id = userId;
        }

        return await DeadLetterMessage.findAll({
            where,
            order: [["createdAt", order]],
            ...(limit !== undefined ? { limit } : {})
        });
    }

    /**
     * Finds a single dead-letter message with status "dead" by message_id or numeric id.
     *
     * @param targetId - The message_id or record id to look up
     * @returns Latest matching DeadLetterMessage record, or null if not found
     */
    async findDeadMessageByIdOrMessageId(targetId: string): Promise<DeadLetterMessage | null> {
        const numericId = Number(targetId);
        return await DeadLetterMessage.findOne({
            where: {
                status: "dead",
                [Op.or]: [
                    { message_id: targetId },
                    ...(!isNaN(numericId) ? [{ id: numericId }] : [])
                ]
            },
            order: [["createdAt", "DESC"]]
        });
    }

    /**
     * Updates all dead-letter messages from "dead" to "purged".
     *
     * @param transaction - Optional database transaction
     * @returns Number of updated records
     */
    async purgeAllDead(transaction?: Transaction): Promise<number> {
        const [affectedCount] = await DeadLetterMessage.update(
            { status: "purged" },
            {
                where: { status: "dead" },
                transaction
            }
        );
        return affectedCount;
    }

    /**
     * Saves changes to a DeadLetterMessage record.
     *
     * @param record - DeadLetterMessage instance to save
     * @param transaction - Optional database transaction
     * @returns Saved DeadLetterMessage instance
     */
    async save(record: DeadLetterMessage, transaction?: Transaction): Promise<DeadLetterMessage> {
        return await record.save({ transaction });
    }
}

export const dlqRepository = new DlqRepository();
