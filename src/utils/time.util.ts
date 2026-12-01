/**
 * Returns the current time in the Indonesia timezone (Asia/Jakarta, UTC+7).
 * @returns `Date` object in WIB.
 */
export function getNowIndonesiaTime(): Date {
    return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
}

/**
 * Returns the start of the current day (00:00:00.000) in the Indonesia timezone (UTC+7).
 * @returns `Date` object for the start of the day in WIB.
 */
export function getStartOfDayIndonesiaTime(): Date {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    now.setHours(0, 0, 0, 0);
    return now;
}

/**
 * Returns the end of the current day (23:59:59.999) in the Indonesia timezone (UTC+7).
 * @returns `Date` object for the end of the day in WIB.
 */
export function getEndOfDayIndonesiaTime(): Date {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    now.setHours(23, 59, 59, 999);
    return now;
}

/**
 * Converts a `Date` object to the Indonesia timezone (UTC+7).
 * @param date `Date` object to convert.
 * @returns `Date` object in WIB.
 */
export function convertToIndonesiaTime(date: Date): Date {
    return new Date(date.toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
}

/**
 * Formats a date as an Indonesian locale (`id-ID`) date-time string.
 * @param date Optional `Date` object (defaults to current Indonesia time).
 * @returns Formatted date-time string.
 */
export function getFormattedIndonesiaTime(date?: Date): string {
    const targetDate = date ? convertToIndonesiaTime(date) : getNowIndonesiaTime();
    return targetDate.toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}

/**
 * Returns the current month identifier in `YYYY-MM` format using Indonesia time.
 * @returns Month string formatted as `YYYY-MM`.
 */
export function getCurrentMonthIdIndonesia(): string {
    const now = getNowIndonesiaTime();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
}
