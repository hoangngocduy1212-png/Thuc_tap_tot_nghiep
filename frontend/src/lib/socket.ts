import { io, type Socket } from 'socket.io-client';

let sharedSocket: Socket | null = null;
let sharedToken: string | null = null;

export function connectNotificationSocket(token: string): Socket {
	if (sharedSocket && sharedToken === token) return sharedSocket;
	sharedSocket?.disconnect();
	const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
	const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL ?? new URL(apiUrl).origin;
	sharedToken = token;
	sharedSocket = io(socketUrl, { auth: { token }, autoConnect: true });
	return sharedSocket;
}

export function disconnectNotificationSocket(): void {
	sharedSocket?.disconnect();
	sharedSocket = null;
	sharedToken = null;
}
