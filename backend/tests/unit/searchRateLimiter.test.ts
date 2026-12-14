import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createSearchLimiter } from '../../src/middlewares/rateLimiter';
import { AppError } from '../../src/utils/appError';

describe('shared search rate limiter', () => {
	it('allows ten requests per minute and rejects the eleventh with RATE_LIMITED', async () => {
		const app = express();
		app.get('/limited', createSearchLimiter(false), (_req, res) => res.status(200).end());
		app.use((error: AppError, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
			res.status(error.status).json({ code: error.code });
		});
		for (let index = 0; index < 10; index += 1) await request(app).get('/limited').expect(200);
		const response = await request(app).get('/limited').expect(429);
		expect(response.body.code).toBe('RATE_LIMITED');
	});
});