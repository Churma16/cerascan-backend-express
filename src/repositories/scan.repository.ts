import { Transaction, FindOptions, Order, CreationAttributes, Op } from "sequelize";
import dayjs from "dayjs";
import { Scan } from "../models";
import { ScanAttributes } from "../models/scan.model";
import { UserDailyKpiModel } from "../models/userDailyKpi.model";
import { ScanAnalyticsModel } from "../models/scanAnalytics.model";

export interface ScanKpiStatistics {
    totalScans: number;
    averageScanAccuracy: number;
    unNormalScanCount: number;
    totalScansThisMonth: number;
    totalScansLastMonth: number;
    defectCountThisMonth: number;
    activeUsersThisMonth: number;
}

export interface ScanAnalyticsPayload {
    scan_id: string;
    user_id: number;
    prediction: string;
    confidence_score: number;
    inference_time: number;
}

export class ScanRepository {
    /**
     * Mencari satu data scan berdasarkan ID.
     *
     * @param id - ID scan yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Instance Scan jika ditemukan, atau null
     */
    async findById(id: number, transaction?: Transaction): Promise<Scan | null> {
        return await Scan.findByPk(id, { transaction });
    }

    /**
     * Mencari satu data scan berdasarkan scan_id unik.
     *
     * @param scanId - String scan_id yang dicari
     * @param transaction - Transaksi database opsional
     * @returns Instance Scan jika ditemukan, atau null
     */
    async findByScanId(scanId: string, transaction?: Transaction): Promise<Scan | null> {
        return await Scan.findOne({
            where: { scan_id: scanId },
            transaction
        });
    }

    /**
     * Mengambil daftar scan beserta total jumlahnya untuk paginasi.
     *
     * @param options - Opsi filter where, urutan, limit, offset, dan transaksi opsional
     * @returns Objek berisi total count dan array rows Scan
     */
    async findAndCountAll(options: {
        where?: any;
        order?: Order;
        limit?: number;
        offset?: number;
        transaction?: Transaction;
    }): Promise<{ count: number; rows: Scan[] }> {
        return await Scan.findAndCountAll(options);
    }

    /**
     * Mengambil daftar data scan sesuai opsi query Sequelize.
     *
     * @param options - Opsi pencarian Sequelize opsional
     * @returns Daftar instance Scan
     */
    async findAll(options?: FindOptions): Promise<Scan[]> {
        return await Scan.findAll(options);
    }

    /**
     * Menghitung jumlah record scan sesuai opsi query.
     *
     * @param options - Opsi filter count Sequelize opsional
     * @returns Jumlah scan yang cocok
     */
    async count(options?: any): Promise<number> {
        return (await (Scan as any).count(options)) as number;
    }

    /**
     * Menjalankan fungsi agregasi Sequelize pada tabel scan.
     *
     * @param field - Nama kolom yang diagregasi
     * @param aggregateFunction - Nama fungsi agregasi (misalnya "avg", "sum", "max")
     * @param options - Opsi query tambahan opsional
     * @returns Hasil agregasi dari Sequelize
     */
    async aggregate(field: string, aggregateFunction: string, options?: any): Promise<any> {
        return await (Scan as any).aggregate(field, aggregateFunction, options);
    }

    /**
     * Membuat data scan baru.
     *
     * @param payload - Data atribut scan yang akan dibuat
     * @param transaction - Transaksi database opsional
     * @returns Instance Scan yang baru dibuat
     */
    async create(payload: CreationAttributes<Scan>, transaction?: Transaction): Promise<Scan> {
        return await Scan.create(payload as any, { transaction });
    }

    /**
     * Memperbarui data scan berdasarkan ID.
     *
     * @param id - ID scan yang akan diperbarui
     * @param payload - Atribut scan yang diubah
     * @param transaction - Transaksi database opsional
     * @returns Jumlah baris yang terpengaruh
     */
    async update(id: number, payload: Partial<CreationAttributes<Scan>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Scan.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Menghapus data scan berdasarkan ID jika ditemukan.
     *
     * @param id - ID scan yang akan dihapus
     * @param transaction - Transaksi database opsional
     * @returns True jika scan ditemukan dan dihapus, false jika tidak ditemukan
     */
    async destroy(id: number, transaction?: Transaction): Promise<boolean> {
        const targetScan = await Scan.findByPk(id, { transaction });
        if (targetScan) {
            await targetScan.destroy({ transaction });
            return true;
        }
        return false;
    }

    /**
     * Mengambil daftar scan milik pengguna (user_id tidak null) dalam rentang tanggal tertentu.
     *
     * @param startDate - Batas waktu awal (inklusif)
     * @param endDate - Batas waktu akhir (eksklusif)
     * @param transaction - Transaksi database opsional
     * @returns Daftar objek berisi user_id dan prediction
     */
    async findUserScansBetween(startDate: Date, endDate: Date, transaction?: Transaction): Promise<Array<{ user_id: number; prediction: string }>> {
        const scans: any = await Scan.findAll({
            where: {
                createdAt: {
                    [Op.gte]: startDate,
                    [Op.lt]: endDate,
                },
                user_id: {
                    [Op.ne]: null as any,
                },
            },
            attributes: ["user_id", "prediction"],
            raw: true,
            transaction,
        });
        return scans;
    }

    /**
     * Menghitung jumlah scan sejak tanggal tertentu, opsional difilter per pengguna.
     *
     * @param userId - ID pengguna opsional (undefined untuk semua pengguna)
     * @param sinceDate - Batas waktu awal perhitungan
     * @returns Jumlah scan yang tercatat sejak sinceDate
     */
    async countSince(userId: number | undefined, sinceDate: Date): Promise<number> {
        const whereClause: any = {
            createdAt: {
                [dayjs().isValid() ? "$gte" : ">="]: sinceDate
            }
        };
        if (userId !== undefined) {
            whereClause.user_id = userId;
        }
        return await Scan.count({ where: whereClause });
    }

    // --- MongoDB Operations ---

    /**
     * Menyimpan log analitik hasil scan ke koleksi MongoDB ScanAnalytics.
     *
     * @param payload - Data analitik scan yang akan disimpan
     */
    async recordAnalytics(payload: ScanAnalyticsPayload): Promise<void> {
        const analyticsEntry = new ScanAnalyticsModel({
            scan_id: payload.scan_id,
            user_id: payload.user_id,
            prediction: payload.prediction,
            confidence_score: payload.confidence_score,
            inference_time: payload.inference_time
        });
        await analyticsEntry.save();
    }

    /**
     * Menambahkan statistik scan harian pengguna ke koleksi MongoDB UserDailyKpi.
     *
     * @param userId - ID pengguna pemilik scan
     * @param confidenceScore - Skor confidence hasil prediksi
     * @param isDefect - Penanda apakah hasil prediksi terdeteksi cacat
     */
    async incrementScanKpi(
        userId: number,
        confidenceScore: number,
        isDefect: boolean
    ): Promise<void> {
        const currentDateString = dayjs().format("YYYY-MM-DD");

        await UserDailyKpiModel.findOneAndUpdate(
            {
                user_id: userId,
                date: currentDateString
            },
            {
                $inc: {
                    total_scans: 1,
                    total_confidence: confidenceScore,
                    defect_scans: isDefect ? 1 : 0,
                    normal_scans: isDefect ? 0 : 1
                }
            },
            {
                upsert: true,
                new: true
            }
        );
    }

    /**
     * Mengagregasi statistik KPI scan dari MongoDB untuk bulan berjalan dan bulan sebelumnya.
     *
     * @param userId - ID pengguna opsional (undefined untuk agregasi seluruh pengguna)
     * @param startOfCurrentMonth - Tanggal awal bulan berjalan
     * @param startOfLastMonth - Tanggal awal bulan sebelumnya
     * @param endOfLastMonth - Tanggal akhir bulan sebelumnya
     * @returns Statistik KPI scan lengkap
     */
    async getScanKpiStatistics(
        userId: number | undefined,
        startOfCurrentMonth: Date,
        startOfLastMonth: Date,
        endOfLastMonth: Date
    ): Promise<ScanKpiStatistics> {
        const matchFilter: any = {};
        if (userId !== undefined) {
            matchFilter.user_id = userId;
        }

        const startOfCurrentMonthString = dayjs(startOfCurrentMonth).format("YYYY-MM-DD");
        const startOfLastMonthString = dayjs(startOfLastMonth).format("YYYY-MM-DD");
        const endOfLastMonthString = dayjs(endOfLastMonth).format("YYYY-MM-DD");

        const aggregationResults = await UserDailyKpiModel.aggregate([
            { $match: matchFilter },
            {
                $group: {
                    _id: null,
                    totalScans: { $sum: "$total_scans" },
                    accumulatedConfidence: { $sum: "$total_confidence" },
                    unNormalScanCount: { $sum: "$defect_scans" },
                    totalScansThisMonth: {
                        $sum: {
                            $cond: [{ $gte: ["$date", startOfCurrentMonthString] }, "$total_scans", 0]
                        }
                    },
                    totalScansLastMonth: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $gte: ["$date", startOfLastMonthString] },
                                        { $lte: ["$date", endOfLastMonthString] }
                                    ]
                                },
                                "$total_scans",
                                0
                            ]
                        }
                    },
                    defectCountThisMonth: {
                        $sum: {
                            $cond: [{ $gte: ["$date", startOfCurrentMonthString] }, "$defect_scans", 0]
                        }
                    },
                    activeUsersArray: {
                        $addToSet: {
                            $cond: [
                                {
                                    $and: [
                                        { $ne: ["$user_id", 0] },
                                        { $gte: ["$date", startOfCurrentMonthString] }
                                    ]
                                },
                                "$user_id",
                                "$$REMOVE"
                            ]
                        }
                    }
                }
            }
        ]);

        if (aggregationResults.length === 0) {
            return {
                totalScans: 0,
                averageScanAccuracy: 0,
                unNormalScanCount: 0,
                totalScansThisMonth: 0,
                totalScansLastMonth: 0,
                defectCountThisMonth: 0,
                activeUsersThisMonth: 0
            };
        }

        const aggregatedData = aggregationResults[0];
        const averageAccuracy = aggregatedData.totalScans > 0
            ? aggregatedData.accumulatedConfidence / aggregatedData.totalScans
            : 0;

        return {
            totalScans: aggregatedData.totalScans || 0,
            averageScanAccuracy: Number(averageAccuracy.toFixed(2)) || 0,
            unNormalScanCount: aggregatedData.unNormalScanCount || 0,
            totalScansThisMonth: aggregatedData.totalScansThisMonth || 0,
            totalScansLastMonth: aggregatedData.totalScansLastMonth || 0,
            defectCountThisMonth: aggregatedData.defectCountThisMonth || 0,
            activeUsersThisMonth: aggregatedData.activeUsersArray ? aggregatedData.activeUsersArray.length : 0
        };
    }
}

export const scanRepository = new ScanRepository();
