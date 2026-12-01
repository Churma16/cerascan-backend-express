import crypto from 'crypto';
import { Request, Response } from 'express';
import { sseClient } from '../../config/sse';
import { verifyToken } from '../../utils/jwt.util';

/**
 * Handles incoming Server-Sent Events (SSE) connections, sets stream headers, and registers the client.
 *
 * @param req - Express request object.
 * @param res - Express response object.
 */
export const handleSSEConnection = (req: Request, res: Response) => {
    // Setup headers untuk Server-Sent Events
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    // Nonaktifkan buffering Nginx agar event langsung diteruskan ke client
    res.setHeader('X-Accel-Buffering', 'no');
    // Flush headers agar koneksi langsung terbangun
    res.flushHeaders();

    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : undefined;
    const token = (typeof req.query.token === 'string' ? req.query.token : undefined) || bearerToken;
    const decoded = token ? (verifyToken(token) as { id?: number } | null) : null;
    const clientId = decoded?.id ? String(decoded.id) : `guest_${crypto.randomUUID()}`;

    // Daftarkan koneksi client ke manager
    sseClient.addClient(clientId, res);

    // Hapus koneksi dari manager saat client memutus koneksi
    req.on('close', () => {
        sseClient.removeClient(clientId, res);
    });

    // Kirim pesan koneksi berhasil (opsional, untuk memastikan stream bekerja)
    try {
        res.write(`event: connected\ndata: ${JSON.stringify({ status: 'success', clientId })}\n\n`);
    } catch {
        sseClient.removeClient(clientId, res);
    }
};
