import { Response } from "express";

/**
 * Mengirim respons JSON standar dengan kode status, pesan, data opsional, dan sumber data.
 * @param res Objek response Express.
 * @param code Kode status HTTP.
 * @param message Pesan respons.
 * @param data Payload data opsional (default `null`).
 * @param source Sumber data seperti `"db"` atau `"cache"` (default `"db"`).
 * @returns Objek response Express yang telah dikirim.
 */
export const sendResponse = (
    res: Response,
    code: number,
    message: string,
    data: any = null,
    source: string = "db"
) => {
    return res.status(code).json({
        meta: {
            code,
            status: code < 400 ? "success" : "error",
            source,
            message
        },
        data
    });
};

/**
 * Mengirim respons JSON untuk banyak data sekaligus dengan jumlah item di `meta.count`.
 * @param res Objek response Express.
 * @param code Kode status HTTP.
 * @param message Pesan respons.
 * @param data Array atau payload data opsional (default `null`).
 * @param source Sumber data seperti `"db"` atau `"cache"` (default `"db"`).
 * @returns Objek response Express yang telah dikirim.
 */
export const sendResponseMulti = (
    res: Response,
    code: number,
    message: string,
    data: any = null,
    source: string = "db"
) => {
    return res.status(code).json({
        meta: {
            code,
            status: code < 400 ? "success" : "error",
            source,
            message,
            count: data ? data.length : 0
        },
        data
    });
};

/**
 * Mengirim respons JSON terpaginasi beserta metadata halaman dan total item.
 * @param res Objek response Express.
 * @param message Pesan respons.
 * @param rows Daftar item pada halaman saat ini.
 * @param count Total seluruh item.
 * @param page Nomor halaman saat ini.
 * @param limit Jumlah item per halaman.
 * @param source Sumber data seperti `"db"` atau `"cache"` (default `"db"`).
 * @returns Objek response Express dengan status 200.
 */
export const sendResponsePaginated = (
    res: Response,
    message: string,
    rows: any[],
    count: number,
    page: number,
    limit: number,
    source: string = "db"
) => {
    return res.status(200).json({
        meta: {
            code: 200,
            status: "success",
            source,
            message,
            totalItems: count,
            totalPages: Math.ceil(count / limit),
            currentPage: page,
            limit
        },
        data: rows
    });
};
