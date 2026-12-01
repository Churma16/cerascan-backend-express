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
     * Finds a scan record by ID.
     *
     * @param id - Scan ID to look up
     * @param transaction - Optional database transaction
     * @returns Scan instance if found, or null
     */
    async findById(id: number, transaction?: Transaction): Promise<Scan | null> {
        return await Scan.findByPk(id, { transaction });
    }

    /**
     * Finds a scan record by its unique scan_id.
     *
     * @param scanId - Unique scan_id string to look up
     * @param transaction - Optional database transaction
     * @returns Scan instance if found, or null
     */
    async findByScanId(scanId: string, transaction?: Transaction): Promise<Scan | null> {
        return await Scan.findOne({
            where: { scan_id: scanId },
            transaction
        });
    }

    /**
     * Fetches a paginated list of scans along with the total count.
     *
     * @param options - Optional where filter, order, limit, offset, and transaction
     * @returns Object containing total count and rows array of Scan instances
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
     * Fetches all scan records matching Sequelize query options.
     *
     * @param options - Optional Sequelize find options
     * @returns List of Scan instances
     */
    async findAll(options?: FindOptions): Promise<Scan[]> {
        return await Scan.findAll(options);
    }

    /**
     * Counts scan records matching Sequelize query options.
     *
     * @param options - Optional Sequelize count filter options
     * @returns Number of matching scans
     */
    async count(options?: any): Promise<number> {
        return (await (Scan as any).count(options)) as number;
    }

    /**
     * Runs a Sequelize aggregate function on the scan table.
     *
     * @param field - Column name to aggregate
     * @param aggregateFunction - Aggregate function name (e.g., "avg", "sum", "max")
     * @param options - Optional additional query options
     * @returns Aggregation result from Sequelize
     */
    async aggregate(field: string, aggregateFunction: string, options?: any): Promise<any> {
        return await (Scan as any).aggregate(field, aggregateFunction, options);
    }

    /**
     * Creates a new scan record.
     *
     * @param payload - Scan attributes to create
     * @param transaction - Optional database transaction
     * @returns Newly created Scan instance
     */
    async create(payload: CreationAttributes<Scan>, transaction?: Transaction): Promise<Scan> {
        return await Scan.create(payload as any, { transaction });
    }

    /**
     * Updates a scan record by ID.
     *
     * @param id - ID of the scan to update
     * @param payload - Scan attributes to update
     * @param transaction - Optional database transaction
     * @returns Number of affected rows
     */
    async update(id: number, payload: Partial<CreationAttributes<Scan>>, transaction?: Transaction): Promise<number> {
        const [affectedCount] = await Scan.update(payload, {
            where: { id },
            transaction
        });
        return affectedCount;
    }

    /**
     * Deletes a scan record by ID if found.
     *
     * @param id - ID of the scan to delete
     * @param transaction - Optional database transaction
     * @returns True if the scan was found and deleted, false otherwise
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
     * Fetches user-owned scans (where user_id is not null) within a date range.
     *
     * @param startDate - Start date (inclusive)
     * @param endDate - End date (exclusive)
     * @param transaction - Optional database transaction
     * @returns List of objects containing user_id and prediction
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
     * Counts scans since a given date, optionally filtered by user.
     *
     * @param userId - Optional user ID (undefined for all users)
     * @param sinceDate - Start date for counting
     * @returns Number of scans recorded since sinceDate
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
     * Saves a scan analytics log entry to the MongoDB ScanAnalytics collection.
     *
     * @param payload - Scan analytics data to save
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
     * Increments a user's daily scan statistics in the MongoDB UserDailyKpi collection.
     *
     * @param userId - User ID who owns the scan
     * @param confidenceScore - Prediction confidence score
     * @param isDefect - Whether the prediction detected a defect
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
     * Aggregates scan KPI statistics from MongoDB for the current and previous months.
     *
     * @param userId - Optional user ID (undefined to aggregate across all users)
     * @param startOfCurrentMonth - Start date of the current month
     * @param startOfLastMonth - Start date of the previous month
     * @param endOfLastMonth - End date of the previous month
     * @returns Complete scan KPI statistics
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
