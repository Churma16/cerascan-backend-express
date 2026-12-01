export interface ParsedOrder {
    userId: number;
    planId: number;
}

/**
 * Splits an order ID formatted as `ORDER-userId-planId-timestamp` into numeric `userId` and `planId`.
 * @param orderId Transaction order ID string.
 * @returns Object containing numeric `userId` and `planId`.
 */
export const parseOrderId = (orderId: string): ParsedOrder => {
    const segments = orderId.split("-");
    return {
        userId: Number(segments[1]),
        planId: Number(segments[2])
    };
};
