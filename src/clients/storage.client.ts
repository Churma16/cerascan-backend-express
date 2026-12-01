import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2Client } from "../config/r2";
import { getRedisClient } from "../config/redis";
import { nanoid } from "nanoid";
import { log } from "../utils/logger.util";

const BUCKET_NAME = process.env.R2_BUCKET_NAME || "vgg-storage";

export class StorageService {
    /**
     * Mengunggah file ke R2 storage dengan nama unik.
     * @param fileBuffer Buffer isi file.
     * @param mimeType Tipe MIME file.
     * @param folder Prefix folder tujuan di bucket (opsional).
     * @returns Key objek file yang tersimpan di storage.
     * @throws Error jika proses unggah ke storage gagal.
     */
    async uploadFile(
        fileBuffer: Buffer,
        mimeType: string,
        folder: string = ""
    ): Promise<string> {
        try {
            const fileExtension = mimeType.split("/")[1] || "bin";
            const uniqueFileName = `${folder}${nanoid()}.${fileExtension}`;

            const putCommand = new PutObjectCommand({
                Bucket: BUCKET_NAME,
                Key: uniqueFileName,
                Body: fileBuffer,
                ContentType: mimeType
            });

            await r2Client.send(putCommand);
            log.info("StorageService", `File berhasil diunggah ke storage: ${uniqueFileName}`);

            return uniqueFileName;
        } catch (uploadError) {
            const errorMessage = uploadError instanceof Error ? uploadError.message : String(uploadError);
            log.error("StorageService", `Gagal mengunggah file ke storage: ${errorMessage}`);
            throw new Error("Gagal mengunggah file ke storage");
        }
    }

    /**
     * Mengunduh file dari R2 storage berdasarkan object key.
     * @param objectKey Key objek file di bucket.
     * @returns Buffer isi file.
     * @throws Error jika file tidak ditemukan atau proses unduh gagal.
     */
    async downloadFile(objectKey: string): Promise<Buffer> {
        try {
            const getCommand = new GetObjectCommand({
                Bucket: BUCKET_NAME,
                Key: objectKey
            });
            const response = await r2Client.send(getCommand);

            if (!response.Body) {
                throw new Error("File tidak ditemukan di storage");
            }

            const byteArray = await response.Body.transformToByteArray();
            return Buffer.from(byteArray);
        } catch (downloadError) {
            const errorMessage = downloadError instanceof Error ? downloadError.message : String(downloadError);
            log.error("StorageService", `Gagal mengunduh file ${objectKey} dari storage: ${errorMessage}`);
            throw new Error("Gagal mengunduh file dari storage");
        }
    }

    /**
     * Membuat presigned URL untuk mengakses file di R2 storage, dengan caching di Redis.
     * @param objectKey Key objek file di bucket.
     * @param expiresIn Masa berlaku URL dalam detik (default 3600).
     * @returns Presigned URL untuk mengakses file.
     * @throws Error jika pembuatan presigned URL gagal.
     */
    async getPresignedUrl(objectKey: string, expiresIn: number = 3600): Promise<string> {
        try {
            const redis = getRedisClient();
            const cacheKey = `presigned_url:${objectKey}`;
            const cachedUrl = await redis.get(cacheKey);
            if (cachedUrl) {
                return cachedUrl;
            }

            const getCommand = new GetObjectCommand({
                Bucket: BUCKET_NAME,
                Key: objectKey
            });

            const presignedUrl = await getSignedUrl(r2Client, getCommand, { expiresIn });

            const ttlSeconds = Math.max(expiresIn - 300, 60);
            await redis.set(cacheKey, presignedUrl, "EX", ttlSeconds);

            return presignedUrl;
        } catch (presignError) {
            const errorMessage = presignError instanceof Error ? presignError.message : String(presignError);
            log.error("StorageService", `Gagal membuat presigned URL untuk: ${objectKey}: ${errorMessage}`);
            throw new Error("Gagal membuat presigned access URL");
        }
    }

    /**
     * Menghapus file dari R2 storage dan membersihkan cache presigned URL-nya di Redis.
     * @param objectKey Key objek file di bucket.
     * @returns Promise yang selesai setelah file dihapus.
     * @throws Error jika penghapusan file dari storage gagal.
     */
    async deleteFile(objectKey: string): Promise<void> {
        try {
            const deleteCommand = new DeleteObjectCommand({
                Bucket: BUCKET_NAME,
                Key: objectKey
            });
            await r2Client.send(deleteCommand);

            try {
                const redis = getRedisClient();
                await redis.del(`presigned_url:${objectKey}`);
            } catch (_) {}

            log.info("StorageService", `File berhasil dihapus dari storage: ${objectKey}`);
        } catch (deleteError) {
            const errorMessage = deleteError instanceof Error ? deleteError.message : String(deleteError);
            log.error("StorageService", `Gagal menghapus file ${objectKey} dari storage: ${errorMessage}`);
            throw new Error("Gagal menghapus file dari storage");
        }
    }
}

export const storageService = new StorageService();

/**
 * Mengunggah file ke R2 storage menggunakan instance default `storageService`.
 * @param fileBuffer Buffer isi file.
 * @param mimeType Tipe MIME file.
 * @param folder Prefix folder tujuan di bucket (opsional).
 * @returns Key objek file yang tersimpan di storage.
 */
export const uploadFileToR2 = (fileBuffer: Buffer, mimeType: string, folder: string = "") =>
    storageService.uploadFile(fileBuffer, mimeType, folder);

/**
 * Mengunduh file dari R2 storage menggunakan instance default `storageService`.
 * @param objectKey Key objek file di bucket.
 * @returns Buffer isi file.
 */
export const downloadFileFromR2 = (objectKey: string) =>
    storageService.downloadFile(objectKey);

/**
 * Menghapus file dari R2 storage menggunakan instance default `storageService`.
 * @param objectKey Key objek file di bucket.
 * @returns Promise yang selesai setelah file dihapus.
 */
export const deleteFileFromR2 = (objectKey: string) =>
    storageService.deleteFile(objectKey);

/**
 * Membuat presigned URL dari R2 storage menggunakan instance default `storageService`.
 * @param objectKey Key objek file di bucket.
 * @param expiresIn Masa berlaku URL dalam detik (default 3600).
 * @returns Presigned URL untuk mengakses file.
 */
export const getPresignedUrl = (objectKey: string, expiresIn: number = 3600) =>
    storageService.getPresignedUrl(objectKey, expiresIn);
