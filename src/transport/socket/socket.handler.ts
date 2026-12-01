import { Server, Socket } from "socket.io";
import { quotaService } from "../../services/quota.service";
import { verifyToken } from "../../utils/jwt.util";
import { log } from "../../utils/logger.util";

/**
 * Registers Socket.IO event listeners for new client connections and disconnections.
 *
 * @param io - Socket.IO server instance.
 */
export const setupSocketHandlers = (io: Server) => {
    io.on("connection", (socket: Socket) => {
        log.info("Socket", `Klien terhubung: ${socket.id}`);

        handleUserAuthentication(socket);

        socket.on("disconnect", () => {
            log.info("Socket", `Klien terputus: ${socket.id}`);
        });
    });
};

/**
 * Joins the client to their quota room by `userId` and sends the initial quota status.
 *
 * @param socket - Connected client socket instance.
 */
const handleUserAuthentication = (socket: Socket) => {
    const authHeader = socket.handshake.headers?.authorization;
    const bearerToken = typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : undefined;
    const token = socket.handshake.auth?.token || bearerToken;
    const decoded = typeof token === "string" ? (verifyToken(token) as { id?: number } | null) : null;
    const userId = decoded?.id;

    if (userId) {
        const roomName = `user_${userId}_quota_left`;

        socket.join(roomName);
        log.info("Socket", `User ${userId} berhasil masuk ke room: ${roomName}`);

        quotaService.broadcastLiveQuota(Number(userId)).catch((err: any) => {
            log.error("Socket", "Gagal mengirim kuota awal:", err);
        });
    } else {
        log.info("Socket", "Klien terhubung tanpa userId (Guest)");
    }
};
