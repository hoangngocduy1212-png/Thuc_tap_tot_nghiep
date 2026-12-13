import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db';
import { ADMIN_ROLE, ACTIVE_USER_STATUS } from '../src/constants/roles';
import { User } from '../src/modules/users/user.model';

const BCRYPT_COST = 10;

export async function seedAdmin() {
	const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
	const password = process.env.ADMIN_PASSWORD ?? '';
	const name = process.env.ADMIN_NAME?.trim();
	if (!email || !password || !name) {
		throw new Error('ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_NAME are required');
	}
	if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
		throw new Error('ADMIN_PASSWORD must be at least 10 characters and contain a letter and a number');
	}

	if (await User.exists({ email })) {
		console.log('[seed:admin] An account with ADMIN_EMAIL already exists; it was not changed.');
		return false;
	}

	try {
		await User.create({
			email,
			passwordHash: await bcrypt.hash(password, BCRYPT_COST),
			name,
			role: ADMIN_ROLE,
			status: ACTIVE_USER_STATUS,
			emailVerified: true,
		});
		console.log('[seed:admin] Admin account created.');
		return true;
	} catch (error) {
		if ((error as { code?: number }).code === 11000) {
			console.log('[seed:admin] An account with ADMIN_EMAIL already exists; it was not changed.');
			return false;
		}
		throw error;
	}
}

async function main() {
	if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
		throw new Error('Admin seeding is disabled in production without SEED_ALLOW_PRODUCTION=true');
	}

	try {
		await connectDB();
		await seedAdmin();
	} finally {
		await disconnectDB();
	}
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seedAdmin.ts')) {
	main().catch(() => {
		console.error('[seed:admin] Failed; credentials and connection details were not logged.');
		process.exitCode = 1;
	});
}
