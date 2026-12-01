/**
 * Mengambil waktu saat ini dalam zona waktu Indonesia (Asia/Jakarta, UTC+7).
 * @returns Objek `Date` pada zona waktu WIB.
 */
export function getNowIndonesiaTime(): Date {
    return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
}

/**
 * Mengambil awal hari (00:00:00.000) pada zona waktu Indonesia (UTC+7).
 * @returns Objek `Date` awal hari WIB.
 */
export function getStartOfDayIndonesiaTime(): Date {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    now.setHours(0, 0, 0, 0);
    return now;
}

/**
 * Mengambil akhir hari (23:59:59.999) pada zona waktu Indonesia (UTC+7).
 * @returns Objek `Date` akhir hari WIB.
 */
export function getEndOfDayIndonesiaTime(): Date {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    now.setHours(23, 59, 59, 999);
    return now;
}

/**
 * Mengonversi objek `Date` ke zona waktu Indonesia (UTC+7).
 * @param date Objek `Date` yang akan dikonversi.
 * @returns Objek `Date` dalam zona waktu WIB.
 */
export function convertToIndonesiaTime(date: Date): Date {
    return new Date(date.toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
}

/**
 * Memformat waktu menjadi string tanggal-jam lokal Indonesia (`id-ID`).
 * @param date Objek `Date` opsional (default waktu Indonesia saat ini).
 * @returns String tanggal dan waktu terformat.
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
 * Mengambil identifier bulan berjalan dalam format `YYYY-MM` berdasarkan waktu Indonesia.
 * @returns String bulan dengan format `YYYY-MM`.
 */
export function getCurrentMonthIdIndonesia(): string {
    const now = getNowIndonesiaTime();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
}
