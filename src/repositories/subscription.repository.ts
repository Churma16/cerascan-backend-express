import { Transaction, FindOptions, CreationAttributes, Op } from "sequelize";
import { Subscription } from "../models";
import { SubscriptionAttributes } from "../models/subscription.model";

export class SubscriptionRepository {
    /**
     * Mencari satu langganan berdasarkan ID.
     *
     * @param id - ID langganan yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Instance Subscription jika ditemukan, atau null
     */
    async findById(id: number, transaction?: Transaction): Promise<Subscription | null> {
        return await Subscription.findByPk(id, { transaction });
    }

    /**
     * Mencari satu langganan berdasarkan primary key.
     *
     * @param id - Primary key langganan
     * @param transaction - Transaksi database opsional
     * @returns Instance Subscription jika ditemukan, atau null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<Subscription | null> {
        return await Subscription.findByPk(id, { transaction });
    }

    /**
     * Mencari satu langganan sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize
     * @returns Instance Subscription jika ditemukan, atau null
     */
    async findOne(options: FindOptions<SubscriptionAttributes>): Promise<Subscription | null> {
        return await Subscription.findOne(options);
    }

    /**
     * Mengambil daftar langganan sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize opsional
     * @returns Daftar instance Subscription
     */
    async findAll(options?: FindOptions<SubscriptionAttributes>): Promise<Subscription[]> {
        return await Subscription.findAll(options);
    }

    /**
     * Mengambil semua langganan yang berstatus "active".
     *
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance Subscription yang aktif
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
     * Mengambil langganan aktif yang sudah melewati tanggal berakhirnya.
     *
     * @param referenceDate - Tanggal acuan pengecekan kedaluwarsa (default waktu sekarang)
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance Subscription aktif yang sudah kedaluwarsa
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
     * Mencari langganan aktif milik pengguna tertentu beserta relasi plan-nya.
     *
     * @param userId - ID pengguna pemilik langganan
     * @param transaction - Transaksi database opsional
     * @returns Instance Subscription aktif jika ada, atau null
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
     * Mengambil seluruh riwayat langganan pengguna beserta relasi plan-nya, diurutkan dari yang terbaru.
     *
     * @param userId - ID pengguna pemilik langganan
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance Subscription milik pengguna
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
     * Membatalkan semua langganan aktif milik pengguna tertentu.
     *
     * @param userId - ID pengguna yang langganannya akan dibatalkan
     * @param transaction - Transaksi database opsional
     * @returns Jumlah langganan yang berubah status menjadi "canceled"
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
     * Membuat data langganan baru.
     *
     * @param payload - Data atribut langganan yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance Subscription yang baru dibuat
     */
    async create(payload: CreationAttributes<Subscription>, transaction?: Transaction): Promise<Subscription> {
        return await Subscription.create(payload as any, { transaction });
    }

    /**
     * Memperbarui data langganan berdasarkan kondisi where yang diberikan.
     *
     * @param payload - Atribut langganan yang diubah
     * @param options - Kondisi where dan transaksi opsional
     * @returns Jumlah baris yang terpengaruh
     */
    async update(payload: Partial<CreationAttributes<Subscription>>, options: { where: any; transaction?: Transaction }): Promise<number> {
        const [affectedCount] = await Subscription.update(payload, options);
        return affectedCount;
    }

    /**
     * Menyimpan perubahan pada instance Subscription.
     *
     * @param subscription - Instance Subscription yang akan disimpan
     * @param transaction - Transaksi database opsional
     * @returns Instance Subscription yang sudah tersimpan
     */
    async save(subscription: Subscription, transaction?: Transaction): Promise<Subscription> {
        return await subscription.save({ transaction });
    }

    /**
     * Menghapus data langganan berdasarkan ID jika ditemukan.
     *
     * @param id - ID langganan yang akan dihapus
     * @param transaction - Transaksi database opsional
     * @returns True jika langganan ditemukan dan dihapus, false jika tidak ditemukan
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
