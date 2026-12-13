import { createHash } from 'node:crypto';
import { env } from './env';
import { ERROR_CODES } from '../constants/errorCodes';
import { AppError } from '../utils/appError';

function getCloudinarySettings() {
	if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
		throw new AppError(503, ERROR_CODES.UPLOAD_FAILED, 'Dịch vụ tải ảnh chưa được cấu hình');
	}
	return {
		cloudName: env.CLOUDINARY_CLOUD_NAME,
		apiKey: env.CLOUDINARY_API_KEY,
		apiSecret: env.CLOUDINARY_API_SECRET,
	};
}

function signatureFor(parameters: Record<string, string | number>, apiSecret: string): string {
	const canonical = Object.entries(parameters)
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([key, value]) => `${key}=${value}`)
		.join('&');
	return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

export function createUploadSignature(folder: string, timestamp = Math.floor(Date.now() / 1000)) {
	const config = getCloudinarySettings();
	return {
		cloudName: config.cloudName,
		apiKey: config.apiKey,
		timestamp,
		signature: signatureFor({ folder, timestamp }, config.apiSecret),
		folder,
	};
}

export async function deleteCloudinaryAsset(publicId: string): Promise<void> {
	const config = getCloudinarySettings();
	const timestamp = Math.floor(Date.now() / 1000);
	const signature = signatureFor({ public_id: publicId, timestamp }, config.apiSecret);
	const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/destroy`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			public_id: publicId,
			timestamp: String(timestamp),
			api_key: config.apiKey,
			signature,
		}),
	});
	if (!response.ok) throw new AppError(503, ERROR_CODES.UPLOAD_FAILED, 'Không thể xóa ảnh khỏi Cloudinary');
	const result = (await response.json()) as { result?: string };
	if (result.result !== 'ok' && result.result !== 'not found') {
		throw new AppError(503, ERROR_CODES.UPLOAD_FAILED, 'Cloudinary không xác nhận đã xóa ảnh');
	}
}
