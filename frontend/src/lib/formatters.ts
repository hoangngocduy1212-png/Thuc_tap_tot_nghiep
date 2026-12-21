const HCM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export function formatChatTime(value: string | Date): string {
	const date = typeof value === 'string' ? new Date(value) : value;
	return new Intl.DateTimeFormat('vi-VN', { timeZone: HCM_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

export function formatChatListTime(value?: string): string {
	if (!value) return '';
	const date = new Date(value);
	const now = new Date();
	const today = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
	const messageDay = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
	if (today === messageDay) return formatChatTime(date);
	const yesterday = new Date(now.getTime() - 24 * 60 * 60_000);
	const yesterdayDay = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(yesterday);
	if (yesterdayDay === messageDay) return 'Hôm qua';
	return new Intl.DateTimeFormat('vi-VN', { timeZone: HCM_TIME_ZONE, day: '2-digit', month: '2-digit' }).format(date);
}

export function formatChatDay(value: string | Date): string {
	const date = typeof value === 'string' ? new Date(value) : value;
	const day = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
	const now = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
	if (day === now) return 'Hôm nay';
	const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - 24 * 60 * 60_000));
	if (day === yesterday) return 'Hôm qua';
	return new Intl.DateTimeFormat('vi-VN', { timeZone: HCM_TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

export function formatAppointmentDateTime(value: string | Date): string {
	const date = typeof value === 'string' ? new Date(value) : value;
	const parts = new Intl.DateTimeFormat('vi-VN', {
		timeZone: HCM_TIME_ZONE,
		weekday: 'long',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(date);
	const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
	const weekday = get('weekday');
	return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${get('day')}/${get('month')}/${get('year')} · ${get('hour')}:${get('minute')}`;
}

export function formatAppointmentTime(value: string | Date): string {
	return new Intl.DateTimeFormat('vi-VN', { timeZone: HCM_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(typeof value === 'string' ? new Date(value) : value);
}

export function formatVnd(value?: number): string {
	return typeof value === 'number' ? `${value.toLocaleString('vi-VN')} đ` : 'Chưa cập nhật giá';
}

export function hcmDateInputValue(date = new Date()): string {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: HCM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
	const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
	return `${get('year')}-${get('month')}-${get('day')}`;
}

export function hcmDateTimeToIso(date: string, time: string): string {
	const [year, month, day] = date.split('-').map(Number);
	const [hour, minute] = time.split(':').map(Number);
	return new Date(Date.UTC(year, month - 1, day, hour - 7, minute)).toISOString();
}

export function formatTimeRemaining(target: string | Date, now = Date.now()): string {
	const milliseconds = new Date(target).getTime() - now;
	if (milliseconds <= 0) return 'Đã hết hạn';
	const totalMinutes = Math.floor(milliseconds / 60_000);
	const days = Math.floor(totalMinutes / 1440);
	const hours = Math.floor((totalMinutes % 1440) / 60);
	const minutes = totalMinutes % 60;
	if (days) return `Còn ${days} ngày ${hours} giờ`;
	if (hours) return `Còn ${hours} giờ ${minutes} phút`;
	return `Còn ${minutes} phút`;
}
