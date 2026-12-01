export interface ParsedOrder {
    userId: number;
    planId: number;
}

/**
 * Memecah Order ID berformat `ORDER-userId-planId-timestamp` menjadi `userId` dan `planId`.
 * @param orderId String Order ID dari transaksi.
 * @returns Objek berisi `userId` dan `planId` dalam bentuk angka.
 */
export const parseOrderId = (orderId: string): ParsedOrder => {
    const segments = orderId.split("-");
    return {
        userId: Number(segments[1]),
        planId: Number(segments[2])
    };
};
