import { Router, Request, Response } from "express";

const router = Router();

router.get("/", (_req: Request, res: Response) => {
    return res.status(200).json({
        status: "ok",
        service: "cerascan-backend-express",
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

export default router;
