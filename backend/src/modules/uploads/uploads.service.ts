import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { createUploadSignature, deleteCloudinaryAsset } from '../../config/cloudinary';
import type { UploadSignatureQuery } from './uploads.validation';

export function getUploadSignature(userId: string, query: UploadSignatureQuery) {
	return createUploadSignature(`vinrent/${query.type}/${userId}`);
}

export async function deleteUpload(userId: string, publicId: string): Promise<void> {
	const allowedFolders = [`vinrent/listings/${userId}/`, `vinrent/roommate/${userId}/`];
	if (!allowedFolders.some((folder) => publicId.startsWith(folder))) {
		throw new AppError(403, ERROR_CODES.NOT_OWNER, 'Bạn không có quyền xóa ảnh này');
	}
	try {
		await deleteCloudinaryAsset(publicId);
	} catch (error) {
		if (error instanceof AppError) throw error;
		throw new AppError(503, ERROR_CODES.UPLOAD_FAILED, 'Không thể xóa ảnh khỏi Cloudinary');
	}
}
