import { customAlphabet } from "nanoid";

const alphanumericAlphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Menghasilkan ID alfanumerik acak sepanjang 8 karakter (huruf kapital dan angka).
 * @returns String ID acak 8 karakter.
 */
export const generateId = customAlphabet(alphanumericAlphabet, 8);
