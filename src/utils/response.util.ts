import { Response } from "express";

/**
 * Sends a standard JSON response with status code, message, optional data, and data source.
 * @param res Express response object.
 * @param code HTTP status code.
 * @param message Response message.
 * @param data Optional response payload (defaults to `null`).
 * @param source Data source such as `"db"` or `"cache"` (defaults to `"db"`).
 * @returns Sent Express response object.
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
 * Sends a JSON response for multiple items with the item count in `meta.count`.
 * @param res Express response object.
 * @param code HTTP status code.
 * @param message Response message.
 * @param data Optional array or payload (defaults to `null`).
 * @param source Data source such as `"db"` or `"cache"` (defaults to `"db"`).
 * @returns Sent Express response object.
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
 * Sends a paginated JSON response with page metadata and total item count.
 * @param res Express response object.
 * @param message Response message.
 * @param rows Items on the current page.
 * @param count Total number of items.
 * @param page Current page number.
 * @param limit Number of items per page.
 * @param source Data source such as `"db"` or `"cache"` (defaults to `"db"`).
 * @returns Express response object with status 200.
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
