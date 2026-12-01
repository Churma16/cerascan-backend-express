import { handleScanAnalyticsMessage } from "./scanAnalytics.handler";
import { scanService } from "../../../services/scan.service";
import { getRedisClient } from "../../../config/redis";

jest.mock("../../../services/scan.service", () => ({
    scanService: {
        recordScanAnalytics: jest.fn()
    }
}));

jest.mock("../../../config/redis", () => ({
    getRedisClient: jest.fn()
}));

describe("handleScanAnalyticsMessage - Dashboard Cache Invalidation", () => {
    const mockRedis = { del: jest.fn() };

    beforeEach(() => {
        jest.clearAllMocks();
        (scanService.recordScanAnalytics as jest.Mock).mockResolvedValue(undefined);
        (getRedisClient as jest.Mock).mockReturnValue(mockRedis);
    });

    it("invalidates both user and admin dashboard cache keys when user_id is present", async () => {
        await handleScanAnalyticsMessage({
            scan_id: "#SCN-1",
            user_id: 7,
            prediction: "Normal",
            confidence_score: 98,
            inference_time: 100
        });

        expect(mockRedis.del).toHaveBeenCalledWith([
            "dashboard:kpi:admin",
            "dashboard:trend",
            "dashboard:kpi:7",
            "dashboard:trend:7"
        ]);
    });

    it("invalidates admin dashboard cache keys for guest scans (user_id = 0)", async () => {
        await handleScanAnalyticsMessage({
            scan_id: "#SCN-2",
            user_id: 0,
            prediction: "Crack",
            confidence_score: 92,
            inference_time: "120ms"
        });

        expect(mockRedis.del).toHaveBeenCalledWith([
            "dashboard:kpi:admin",
            "dashboard:trend"
        ]);
    });
});
