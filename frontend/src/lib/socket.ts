import { io, type Socket } from 'socket.io-client';

export function connectNotificationSocket(token: string): Socket {
	const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
	const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL ?? new URL(apiUrl).origin;
	return io(socketUrl, { auth: { token }, autoConnect: true });
}
