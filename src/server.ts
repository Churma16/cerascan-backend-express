import app from "./app";
import http from "http";
import sequelize from "./config/database";
import dotenv from "dotenv";

import "./models/scan.model";
import "./models/user.model";
import { connectRabbitMQ } from "./config/rabbitmq";
import { connectRedis } from "./config/redis";
import { initSocket } from "./realtime/socket.server";
import { RabbitmqPublisher } from "./messaging/publishers/rabbitmq.publisher";
import { startAllSubscribers } from "./messaging/subscribers";
import { DailyCronJob } from "./jobs/dailyCron.job";
import { initPassport } from "./config/passport";
import { connectMongoDB } from "./config/mongodb";
import { log } from "./utils/logger.util";

dotenv.config({ quiet: true } as any);

// SET GLOBAL TIMEZONE
process.env.TZ = "Asia/Jakarta";

// Nonaktifkan console.log di environment Production untuk keamanan dan performa
if (process.env.NODE_ENV === "production") {
    console.log = () => {};
    console.info = () => {};
    console.debug = () => {};
}

const PORT = process.env.PORT || 3000;

const server = http.createServer(app);

initSocket(server);

const startServer = async () => {
    try {
        await sequelize.authenticate();
        log.success("MySql", "Koneksi ke MySQL berhasil.");
        log.success("MySql", "Semua model telah disinkronisasi dengan database.");

        await connectRedis();
        await connectRabbitMQ();
        await connectMongoDB();
        await RabbitmqPublisher.setupExchange();

        // Inisialisasi seluruh event subscriber dan stream worker
        await startAllSubscribers();

        initPassport();

        DailyCronJob.start();

        log.info("FRONTEND_URL", `Frontend URL is ${process.env.FRONTEND_URL}`);

        server.listen(PORT, () => {
            log.system(`API Gateway & WebSocket berjalan di http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error("Tidak dapat terhubung ke database:", error);
    }
};

startServer();
