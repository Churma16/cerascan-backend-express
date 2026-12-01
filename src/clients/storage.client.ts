import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2Client } from "../config/r2";
import { getRedisClient } from "../config/redis";
import { nanoid } from "nanoid";
import { log } from "../utils/logger.util";

const BUCKET_NAME = process.env.R2_BUCKET_NAME || "vgg-storage";

export class StorageService {
    /**
     * Uploads a file to R2 storage with a generated unique key.
     * @param fileBuffer File contents as a buffer.
     * @param mimeType File MIME type.
     * @param folder Optional folder prefix in the bucket.
     * @returns Object key of the uploaded file.
     * @throws When uploading to storage fails.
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
     * Downloads a file from R2 storage by its object key.
     * @param objectKey Object key in the bucket.
     * @returns File contents as a buffer.
     * @throws When the file is missing or downloading fails.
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
     * Generates a presigned URL for an R2 object, cached in Redis.
     * @param objectKey Object key in the bucket.
     * @param expiresIn URL lifetime in seconds (defaults to 3600).
     * @returns Presigned URL for accessing the file.
     * @throws When generating the presigned URL fails.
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
            await redis.set(cacheKey, presignedUrl, { EX: ttlSeconds });

            return presignedUrl;
        } catch (presignError) {
            const errorMessage = presignError instanceof Error ? presignError.message : String(presignError);
            log.error("StorageService", `Gagal membuat presigned URL untuk: ${objectKey}: ${errorMessage}`);
            throw new Error("Gagal membuat presigned access URL");
        }
    }

    /**
     * Deletes a file from R2 storage and clears its cached presigned URL from Redis.
     * @param objectKey Object key in the bucket.
     * @throws When deleting the file from storage fails.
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
 * Uploads a file to R2 storage using the default `storageService` instance.
 * @param fileBuffer File contents as a buffer.
 * @param mimeType File MIME type.
 * @param folder Optional folder prefix in the bucket.
 * @returns Object key of the uploaded file.
 */
export const uploadFileToR2 = (fileBuffer: Buffer, mimeType: string, folder: string = "") =>
    storageService.uploadFile(fileBuffer, mimeType, folder);

/**
 * Downloads a file from R2 storage using the default `storageService` instance.
 * @param objectKey Object key in the bucket.
 * @returns File contents as a buffer.
 */
export const downloadFileFromR2 = (objectKey: string) =>
    storageService.downloadFile(objectKey);

/**
 * Deletes a file from R2 storage using the default `storageService` instance.
 * @param objectKey Object key in the bucket.
 */
export const deleteFileFromR2 = (objectKey: string) =>
    storageService.deleteFile(objectKey);

/**
 * Generates a presigned URL from R2 storage using the default `storageService` instance.
 * @param objectKey Object key in the bucket.
 * @param expiresIn URL lifetime in seconds (defaults to 3600).
 * @returns Presigned URL for accessing the file.
 */
export const getPresignedUrl = (objectKey: string, expiresIn: number = 3600) =>
    storageService.getPresignedUrl(objectKey, expiresIn);
