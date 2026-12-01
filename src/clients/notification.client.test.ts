import { NotificationService } from "./notification.client";
import { getSocket } from "../config/websocket";
import { sseClient } from "../config/sse";

const mockRoomEmit = jest.fn();
const mockIo = {
    emit: jest.fn(),
    to: jest.fn(() => ({ emit: mockRoomEmit }))
};

jest.mock("../config/websocket", () => ({
    getSocket: jest.fn()
}));

jest.mock("../config/sse", () => ({
    sseClient: {
        broadcast: jest.fn(),
        emitToUser: jest.fn()
    }
}));

describe("NotificationService - User Isolation", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (mockIo.to as jest.Mock).mockReturnValue({ emit: mockRoomEmit });
        (getSocket as jest.Mock).mockReturnValue(mockIo);
    });

    it("emits scan_completed only to the owning user's room and SSE stream", async () => {
        await NotificationService.emitScanCompleted({
            db_id: 1,
            scan_id: "#SCN-1",
            prediction: "Crack",
            confidence: 95,
            inference_time: "120ms",
            user_id: 7
        });

        expect(mockIo.to).toHaveBeenCalledWith("user_7_quota_left");
        expect(mockRoomEmit).toHaveBeenCalledWith("scan_completed", {
            db_id: 1,
            scan_id: "#SCN-1",
            prediction: "Crack",
            confidence: 95,
            inference_time: "120ms"
        });
        expect(sseClient.emitToUser).toHaveBeenCalledWith("7", "scan_completed", {
            db_id: 1,
            scan_id: "#SCN-1",
            prediction: "Crack",
            confidence: 95,
            inference_time: "120ms"
        });
        expect(mockIo.emit).not.toHaveBeenCalled();
        expect(sseClient.broadcast).not.toHaveBeenCalled();
    });

    it("broadcasts scan_completed only when user_id is absent (public guest scan)", async () => {
        await NotificationService.emitScanCompleted({
            db_id: 2,
            scan_id: "#SCN-2",
            prediction: "Normal",
            confidence: 99,
            inference_time: "80ms"
        });

        expect(mockIo.emit).toHaveBeenCalledWith("scan_completed", {
            db_id: 2,
            scan_id: "#SCN-2",
            prediction: "Normal",
            confidence: 99,
            inference_time: "80ms"
        });
        expect(sseClient.broadcast).toHaveBeenCalledWith("scan_completed", {
            db_id: 2,
            scan_id: "#SCN-2",
            prediction: "Normal",
            confidence: 99,
            inference_time: "80ms"
        });
        expect(mockIo.to).not.toHaveBeenCalled();
        expect(sseClient.emitToUser).not.toHaveBeenCalled();
    });

    it("emits scan_failed only to the owning user when user_id is set", async () => {
        await NotificationService.emitScanFailed({
            db_id: 3,
            scan_id: "#SCN-3",
            error: "Inference timeout",
            user_id: 11
        });

        expect(mockIo.to).toHaveBeenCalledWith("user_11_quota_left");
        expect(mockRoomEmit).toHaveBeenCalledWith("scan_failed", {
            db_id: 3,
            scan_id: "#SCN-3",
            error: "Inference timeout"
        });
        expect(sseClient.emitToUser).toHaveBeenCalledWith("11", "scan_failed", {
            db_id: 3,
            scan_id: "#SCN-3",
            error: "Inference timeout"
        });
        expect(mockIo.emit).not.toHaveBeenCalled();
        expect(sseClient.broadcast).not.toHaveBeenCalled();
    });

    it("sends payment_success and payment_failed only to the owning user without broadcasting", async () => {
        await NotificationService.emitPaymentSuccess({
            orderId: "ORDER-42-2-1700000000",
            status: "settlement",
            timestamp: "2026-12-01T00:00:00Z"
        });
        expect(sseClient.emitToUser).toHaveBeenCalledWith(
            "42",
            "payment_success",
            expect.objectContaining({ orderId: "ORDER-42-2-1700000000" })
        );
        expect(sseClient.broadcast).not.toHaveBeenCalled();

        jest.clearAllMocks();

        await NotificationService.emitPaymentFailed({
            orderId: "ORDER-42-2-1700000000",
            status: "expire",
            timestamp: "2026-12-01T00:00:00Z"
        });
        expect(sseClient.emitToUser).toHaveBeenCalledWith(
            "42",
            "payment_failed",
            expect.objectContaining({ orderId: "ORDER-42-2-1700000000" })
        );
        expect(sseClient.broadcast).not.toHaveBeenCalled();
    });

    it("ignores payment events with malformed orderId instead of emitting to NaN", async () => {
        await NotificationService.emitPaymentSuccess({
            orderId: "INVALID",
            status: "settlement",
            timestamp: "2026-12-01T00:00:00Z"
        });

        expect(sseClient.emitToUser).not.toHaveBeenCalled();
        expect(sseClient.broadcast).not.toHaveBeenCalled();
    });
});
