import { ScanService } from "./scan.service";
import { scanRepository } from "../repositories/scan.repository";
import { storageService } from "../clients/storage.client";
import { RabbitmqPublisher } from "../transport/rabbitmq/infrastructure/rabbitmq.publisher";
import { quotaService } from "./quota.service";

jest.mock("../repositories/scan.repository", () => ({
    scanRepository: {
        create: jest.fn(),
        destroy: jest.fn(),
        findByPk: jest.fn(),
        findById: jest.fn(),
        findAndCountAll: jest.fn(),
        findAll: jest.fn(),
        update: jest.fn(),
        recordAnalytics: jest.fn(),
        incrementScanKpi: jest.fn(),
    },
}));
jest.mock("../clients/storage.client", () => ({
    storageService: {
        uploadFile: jest.fn(),
        downloadFile: jest.fn(),
        getPresignedUrl: jest.fn(),
        deleteFile: jest.fn(),
    },
}));
jest.mock("../transport/rabbitmq/infrastructure/rabbitmq.publisher", () => ({
    RabbitmqPublisher: {
        publishEvent: jest.fn(),
    },
}));
jest.mock("./quota.service", () => ({
    quotaService: {
        checkAndDecrementQuota: jest.fn(),
        refundUserQuota: jest.fn(),
    },
}));

describe("ScanService - Quota Deduction in initiateSingleScan", () => {
    let scanService: ScanService;

    beforeEach(() => {
        jest.clearAllMocks();
        scanService = new ScanService(scanRepository as any);
    });

    it("should check and decrement quota, then upload and publish scan when user has quota", async () => {
        (quotaService.checkAndDecrementQuota as jest.Mock).mockResolvedValue(true);
        (storageService.uploadFile as jest.Mock).mockResolvedValue("scans-dev/test-key.jpg");
        (scanRepository.create as jest.Mock).mockResolvedValue({
            id: 1,
            scan_id: "#SCN-12345",
            file_name: "test.jpg",
            saved_file_name: "scans-dev/test-key.jpg",
            user_id: 10,
        });

        const mockFile = {
            buffer: Buffer.from("test-content"),
            originalname: "test.jpg",
            mimetype: "image/jpeg",
        } as Express.Multer.File;

        const result = await scanService.initiateSingleScan({
            userId: 10,
            file: mockFile,
        });

        expect(quotaService.checkAndDecrementQuota).toHaveBeenCalledWith(10, 1);
        expect(storageService.uploadFile).toHaveBeenCalled();
        expect(scanRepository.create).toHaveBeenCalled();
        expect(RabbitmqPublisher.publishEvent).toHaveBeenCalledWith(
            "scan.process",
            expect.objectContaining({
                db_id: 1,
                user_id: 10,
            })
        );
        expect(result.id).toBe(1);
    });

    it("should throw error Kuota scan Anda telah habis when checkAndDecrementQuota returns false", async () => {
        (quotaService.checkAndDecrementQuota as jest.Mock).mockResolvedValue(false);

        const mockFile = {
            buffer: Buffer.from("test-content"),
            originalname: "test.jpg",
            mimetype: "image/jpeg",
        } as Express.Multer.File;

        await expect(
            scanService.initiateSingleScan({
                userId: 10,
                file: mockFile,
            })
        ).rejects.toThrow("Kuota scan Anda telah habis");

        expect(quotaService.checkAndDecrementQuota).toHaveBeenCalledWith(10, 1);
        expect(storageService.uploadFile).not.toHaveBeenCalled();
        expect(scanRepository.create).not.toHaveBeenCalled();
        expect(RabbitmqPublisher.publishEvent).not.toHaveBeenCalled();
    });

    it("should reject missing userId when isPublic is not true", async () => {
        const mockFile = {
            buffer: Buffer.from("test-content"),
            originalname: "test.jpg",
            mimetype: "image/jpeg",
        } as Express.Multer.File;

        await expect(
            scanService.initiateSingleScan({
                userId: undefined,
                file: mockFile,
            })
        ).rejects.toThrow("User ID wajib diisi untuk scan terautentikasi");

        expect(quotaService.checkAndDecrementQuota).not.toHaveBeenCalled();
        expect(storageService.uploadFile).not.toHaveBeenCalled();
        expect(scanRepository.create).not.toHaveBeenCalled();
    });

    it("should skip quota deduction if isPublic is true (public guest scan)", async () => {
        (storageService.uploadFile as jest.Mock).mockResolvedValue("scans-dev/test-key.jpg");
        (scanRepository.create as jest.Mock).mockResolvedValue({
            id: 2,
            scan_id: "#SCN-guest",
            file_name: "guest.jpg",
            saved_file_name: "scans-dev/test-key.jpg",
            user_id: undefined,
        });

        const mockFile = {
            buffer: Buffer.from("guest-content"),
            originalname: "guest.jpg",
            mimetype: "image/jpeg",
        } as Express.Multer.File;

        const result = await scanService.initiateSingleScan({
            userId: undefined,
            file: mockFile,
            isPublic: true,
        });

        expect(quotaService.checkAndDecrementQuota).not.toHaveBeenCalled();
        expect(storageService.uploadFile).toHaveBeenCalled();
        expect(result.id).toBe(2);
    });
});

describe("ScanService - deleteScanById (Issue #23)", () => {
    let scanService: ScanService;

    beforeEach(() => {
        jest.clearAllMocks();
        scanService = new ScanService(scanRepository as any);
    });

    it("should return false if scan record does not exist", async () => {
        (scanRepository.findById as jest.Mock).mockResolvedValue(null);

        const result = await scanService.deleteScanById(999);

        expect(result).toBe(false);
        expect(scanRepository.findById).toHaveBeenCalledWith(999);
        expect(storageService.deleteFile).not.toHaveBeenCalled();
        expect(scanRepository.destroy).not.toHaveBeenCalled();
    });

    it("should delete file from storage before destroying DB record when saved_file_name exists", async () => {
        (scanRepository.findById as jest.Mock).mockResolvedValue({
            id: 123,
            saved_file_name: "scans-dev/test-image.jpg",
        });
        (storageService.deleteFile as jest.Mock).mockResolvedValue(undefined);
        (scanRepository.destroy as jest.Mock).mockResolvedValue(true);

        const result = await scanService.deleteScanById(123);

        expect(result).toBe(true);
        expect(scanRepository.findById).toHaveBeenCalledWith(123);
        expect(storageService.deleteFile).toHaveBeenCalledWith("scans-dev/test-image.jpg");
        expect(scanRepository.destroy).toHaveBeenCalledWith(123);
    });

    it("should still destroy DB record even if storage deletion fails", async () => {
        (scanRepository.findById as jest.Mock).mockResolvedValue({
            id: 124,
            saved_file_name: "scans-dev/missing-image.jpg",
        });
        (storageService.deleteFile as jest.Mock).mockRejectedValue(new Error("R2 error"));
        (scanRepository.destroy as jest.Mock).mockResolvedValue(true);

        const result = await scanService.deleteScanById(124);

        expect(result).toBe(true);
        expect(scanRepository.destroy).toHaveBeenCalledWith(124);
    });

    it("refunds 1 quota when initiateSingleScan fails after deducting quota", async () => {
        (quotaService.checkAndDecrementQuota as jest.Mock).mockResolvedValue(true);
        (storageService.uploadFile as jest.Mock).mockRejectedValue(new Error("R2 down"));

        const file = {
            originalname: "tile.jpg",
            mimetype: "image/jpeg",
            buffer: Buffer.from("img")
        } as Express.Multer.File;

        await expect(scanService.initiateSingleScan({ userId: 7, file })).rejects.toThrow("R2 down");
        expect(quotaService.refundUserQuota).toHaveBeenCalledWith(7, 1);
    });

    it("refunds only unqueued quota when initiateBatchScans fails mid-batch", async () => {
        (quotaService.checkAndDecrementQuota as jest.Mock).mockResolvedValue(true);
        (storageService.uploadFile as jest.Mock)
            .mockResolvedValueOnce("scans-dev/1.jpg")
            .mockRejectedValueOnce(new Error("R2 timeout"));
        (scanRepository.create as jest.Mock).mockResolvedValue({ id: 10 });
        (RabbitmqPublisher.publishEvent as jest.Mock).mockResolvedValue(undefined);

        const files = [
            { originalname: "1.jpg", mimetype: "image/jpeg", buffer: Buffer.from("1") },
            { originalname: "2.jpg", mimetype: "image/jpeg", buffer: Buffer.from("2") },
            { originalname: "3.jpg", mimetype: "image/jpeg", buffer: Buffer.from("3") }
        ] as Express.Multer.File[];

        await expect(scanService.initiateBatchScans(7, files)).rejects.toThrow("R2 timeout");
        expect(quotaService.refundUserQuota).toHaveBeenCalledWith(7, 2);
    });
});

describe("ScanService - getScanHistory isolation", () => {
    let scanService: ScanService;

    beforeEach(() => {
        jest.clearAllMocks();
        scanService = new ScanService(scanRepository as any);
    });

    it("filters by user_id = null when userId is null (public guest history)", async () => {
        (scanRepository.findAll as jest.Mock).mockResolvedValue([]);

        await scanService.getScanHistory({ limit: 10, userId: null });

        expect(scanRepository.findAll).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { user_id: null },
                limit: 10,
            })
        );
    });

    it("filters by user_id when userId is a number", async () => {
        (scanRepository.findAndCountAll as jest.Mock).mockResolvedValue({ rows: [], count: 0 });

        await scanService.getScanHistory({ limit: 5, userId: 7, page: 1 });

        expect(scanRepository.findAndCountAll).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { user_id: 7 },
                limit: 5,
                offset: 0,
            })
        );
    });

    it("leaves where empty only when userId is undefined (admin)", async () => {
        (scanRepository.findAll as jest.Mock).mockResolvedValue([]);

        await scanService.getScanHistory({ limit: 5 });

        expect(scanRepository.findAll).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {},
                limit: 5,
            })
        );
    });
});
