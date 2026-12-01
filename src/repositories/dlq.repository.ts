import { Op, Transaction } from "sequelize";
import { DeadLetterMessage } from "../models";

export interface FindDeadMessagesOptions {
    userId?: number;
    limit?: number;
    order?: "ASC" | "DESC";
}

export class DlqRepository {
    /**
     * Mengambil daftar pesan dead-letter yang berstatus "dead".
     *
     * @param options - Opsi filter userId, batas jumlah, dan urutan waktu
     * @returns Daftar record DeadLetterMessage yang sesuai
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
     * Mencari satu pesan dead-letter berstatus "dead" berdasarkan message_id atau id numerik.
     *
     * @param targetId - Nilai message_id atau id record yang dicari
     * @returns Record DeadLetterMessage terbaru yang cocok, atau null jika tidak ditemukan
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
     * Mengubah status semua pesan dead-letter dari "dead" menjadi "purged".
     *
     * @param transaction - Transaksi database opsional
     * @returns Jumlah record yang diperbarui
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
     * Menyimpan perubahan pada instance record DeadLetterMessage.
     *
     * @param record - Instance DeadLetterMessage yang akan disimpan
     * @param transaction - Transaksi database opsional
     * @returns Instance DeadLetterMessage yang sudah tersimpan
     */
    async save(record: DeadLetterMessage, transaction?: Transaction): Promise<DeadLetterMessage> {
        return await record.save({ transaction });
    }
}

export const dlqRepository = new DlqRepository();
