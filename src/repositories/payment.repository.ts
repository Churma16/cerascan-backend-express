import { Transaction, FindOptions, CreationAttributes, Op, literal } from "sequelize";
import { Payment } from "../models";

export interface MonthlyRevenueAggregate {
    total_revenue: number;
    successful_trx: number;
    pending_trx: number;
}

export class PaymentRepository {
    /**
     * Mencari satu data pembayaran berdasarkan ID.
     *
     * @param id - ID pembayaran yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Instance Payment jika ditemukan, atau null
     */
    async findById(id: number, transaction?: Transaction): Promise<Payment | null> {
        return await this.findByPk(id, transaction);
    }

    /**
     * Mencari satu data pembayaran berdasarkan primary key.
     *
     * @param id - Primary key pembayaran
     * @param transaction - Transaksi database opsional
     * @returns Instance Payment jika ditemukan, atau null
     */
    async findByPk(id: number, transaction?: Transaction): Promise<Payment | null> {
        return await Payment.findByPk(id, { transaction });
    }

    /**
     * Mencari satu data pembayaran berdasarkan order ID.
     *
     * @param orderId - Order ID transaksi pembayaran
     * @param options - Opsi transaksi dan row lock opsional
     * @returns Instance Payment jika ditemukan, atau null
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
     * Mengambil riwayat pembayaran milik pengguna tertentu, diurutkan dari yang terbaru.
     *
     * @param userId - ID pengguna pemilik pembayaran
     * @param transaction - Transaksi database opsional
     * @returns Daftar instance Payment milik pengguna
     */
    async findByUserId(userId: number, transaction?: Transaction): Promise<Payment[]> {
        return await Payment.findAll({
            where: { user_id: userId },
            order: [["created_at", "DESC"]],
            transaction
        });
    }

    /**
     * Mencari satu data pembayaran sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize
     * @returns Instance Payment jika ditemukan, atau null
     */
    async findOne(options: FindOptions): Promise<Payment | null> {
        return await Payment.findOne(options);
    }

    /**
     * Mengambil daftar data pembayaran sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize opsional
     * @returns Daftar instance Payment
     */
    async findAll(options?: FindOptions): Promise<Payment[]> {
        return await Payment.findAll(options);
    }

    /**
     * Membuat data pembayaran baru.
     *
     * @param payload - Data atribut pembayaran yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance Payment yang baru dibuat
     */
    async create(payload: CreationAttributes<Payment>, transaction?: Transaction): Promise<Payment> {
        return await Payment.create(payload as any, { transaction });
    }

    /**
     * Mencari pembayaran berdasarkan order ID, atau membuatnya jika belum ada.
     *
     * @param orderId - Order ID yang dicari
     * @param defaults - Data bawaan jika record baru perlu dibuat
     * @param transaction - Transaksi database opsional
     * @returns Tuple berisi instance Payment dan boolean penanda apakah record baru dibuat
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
     * Menyimpan perubahan pada instance Payment.
     *
     * @param payment - Instance Payment yang akan disimpan
     * @param transaction - Transaksi database opsional
     * @returns Instance Payment yang sudah tersimpan
     */
    async save(payment: Payment, transaction?: Transaction): Promise<Payment> {
        return await payment.save({ transaction });
    }

    /**
     * Memperbarui data pembayaran berdasarkan ID.
     *
     * @param id - ID pembayaran yang akan diperbarui
     * @param payload - Atribut pembayaran yang diubah
     * @param transaction - Transaksi database opsional
     * @returns Jumlah baris yang terpengaruh
     */
    async update(id: number, payload: Partial<CreationAttributes<Payment>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Payment.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Menghapus data pembayaran berdasarkan ID jika ditemukan.
     *
     * @param id - ID pembayaran yang akan dihapus
     * @param transaction - Transaksi database opsional
     * @returns True jika pembayaran ditemukan dan dihapus, false jika tidak ditemukan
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
     * Menghitung agregasi pendapatan dan jumlah transaksi dalam rentang waktu tertentu.
     *
     * @param startDate - Batas waktu awal perhitungan
     * @param endDate - Batas waktu akhir opsional (eksklusif)
     * @returns Total pendapatan, jumlah transaksi sukses, dan jumlah transaksi pending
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
