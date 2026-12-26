import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { RoommateComment, RoommateImage, RoommatePageResult, RoommatePost, RoommatePostInput, RoommatePostingEligibility } from '../types';

export async function getRoommatePosts(params: { areaId?: string; minPrice?: number; maxPrice?: number; page?: number; limit?: number } = {}): Promise<RoommatePageResult> {
	const { data } = await apiClient.get<ApiSuccess<RoommatePost[]> & { meta: RoommatePageResult['meta'] }>('/roommate-posts', { params });
	return { posts: data.data, meta: data.meta };
}

export async function getRoommatePost(id: string): Promise<RoommatePost> {
	const { data } = await apiClient.get<ApiSuccess<{ post: RoommatePost }>>(`/roommate-posts/${id}`);
	return data.data.post;
}

export async function getMyRoommatePosts(): Promise<RoommatePost[]> {
	const { data } = await apiClient.get<ApiSuccess<{ posts: RoommatePost[] }>>('/me/roommate-posts');
	return data.data.posts;
}

export async function getRoommatePostingEligibility(): Promise<RoommatePostingEligibility> {
	const { data } = await apiClient.get<ApiSuccess<RoommatePostingEligibility>>('/me/roommate-posting');
	return data.data;
}

export async function createRoommatePost(input: RoommatePostInput): Promise<RoommatePost> {
	const { data } = await apiClient.post<ApiSuccess<{ post: RoommatePost }>>('/roommate-posts', input);
	return data.data.post;
}

export async function updateRoommatePost(id: string, input: Partial<RoommatePostInput>): Promise<RoommatePost> {
	const { data } = await apiClient.patch<ApiSuccess<{ post: RoommatePost }>>(`/roommate-posts/${id}`, input);
	return data.data.post;
}

export async function closeRoommatePost(id: string, status: 'filled' | 'closed'): Promise<RoommatePost> {
	const { data } = await apiClient.post<ApiSuccess<{ post: RoommatePost }>>(`/roommate-posts/${id}/close`, { status });
	return data.data.post;
}

export async function deleteRoommatePost(id: string): Promise<void> {
	await apiClient.delete(`/roommate-posts/${id}`);
}

export async function toggleRoommateLike(id: string): Promise<{ liked: boolean; likeCount: number }> {
	const { data } = await apiClient.post<ApiSuccess<{ liked: boolean; likeCount: number }>>(`/roommate-posts/${id}/like`);
	return data.data;
}

export async function getRoommateComments(id: string): Promise<RoommateComment[]> {
	const { data } = await apiClient.get<ApiSuccess<{ comments: RoommateComment[] }>>(`/roommate-posts/${id}/comments`);
	return data.data.comments;
}

export async function createRoommateComment(id: string, content: string, parentId?: string): Promise<RoommateComment> {
	const { data } = await apiClient.post<ApiSuccess<{ comment: RoommateComment }>>(`/roommate-posts/${id}/comments`, { content, ...(parentId ? { parentId } : {}) });
	return data.data.comment;
}

export async function updateRoommateComment(id: string, content: string): Promise<void> {
	await apiClient.patch(`/comments/${id}`, { content });
}

export async function deleteRoommateComment(id: string): Promise<void> {
	await apiClient.delete(`/comments/${id}`);
}

export async function uploadRoommateImage(file: File): Promise<RoommateImage> {
	const { data } = await apiClient.get<ApiSuccess<{ cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string }>>('/uploads/signature', { params: { type: 'roommate' } });
	const signature = data.data;
	const form = new FormData();
	form.append('file', file);
	form.append('api_key', signature.apiKey);
	form.append('timestamp', String(signature.timestamp));
	form.append('signature', signature.signature);
	form.append('folder', signature.folder);
	const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/image/upload`, { method: 'POST', body: form });
	if (!response.ok) throw new Error('Không tải được ảnh phòng. Vui lòng thử lại.');
	const uploaded = await response.json() as { secure_url: string; public_id: string };
	return { url: uploaded.secure_url, publicId: uploaded.public_id };
}
