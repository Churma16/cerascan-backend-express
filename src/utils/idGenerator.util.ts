import { customAlphabet } from "nanoid";

const alphanumericAlphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Generates an 8-character random alphanumeric ID (uppercase letters and digits).
 * @returns 8-character random ID string.
 */
export const generateId = customAlphabet(alphanumericAlphabet, 8);
