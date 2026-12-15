import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI là bắt buộc'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET phải dài tối thiểu 16 ký tự'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  EMAIL_VERIFY_EXPIRES_HOURS: z.coerce.number().positive().default(24),

  // Để trống SMTP_HOST thì môi trường dev chỉ in liên kết xác thực ra console
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default('no-reply@vinrent.local'),

  CLOUDINARY_CLOUD_NAME: z.string().default(''),
  CLOUDINARY_API_KEY: z.string().default(''),
  CLOUDINARY_API_SECRET: z.string().default(''),

  CLIENT_URL: z.string().url().default('http://localhost:3000'),
  LLM_PROVIDER: z.enum(['gemini', 'openai']).default('gemini'),
  LLM_API_KEY: z.string().default(''),
  LLM_MODEL: z.string().trim().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(3500),
  SEARCH_AI_DEADLINE_MS: z.coerce.number().int().positive().default(6000),
  SEARCH_DB_RESERVE_MS: z.coerce.number().int().nonnegative().default(1500),
  SEARCH_SCORE_WEIGHT_AMENITY: z.coerce.number().positive().default(0.4),
  SEARCH_SCORE_WEIGHT_PRICE: z.coerce.number().positive().default(0.35),
  SEARCH_SCORE_WEIGHT_FEATURES: z.coerce.number().positive().default(0.25),
  SEARCH_AMENITY_MAX_DISTANCE_M: z.coerce.number().positive().default(2000),
  APPOINTMENT_SLOT_MINUTES: z.coerce.number().int().positive().default(30),
  APPOINTMENT_PENDING_LIMIT: z.coerce.number().int().positive().default(3),
  APPOINTMENT_RESPONSE_HOURS: z.coerce.number().positive().default(24),
  OSRM_URL: z.string().url().default('https://router.project-osrm.org'),
  DIRECTIONS_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
}).superRefine((config, ctx) => {
  if (config.NODE_ENV !== 'test') {
    for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const) {
      if (!config[key]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `${key} là bắt buộc` });
    }
  }
  if (config.SEARCH_SCORE_WEIGHT_AMENITY + config.SEARCH_SCORE_WEIGHT_PRICE + config.SEARCH_SCORE_WEIGHT_FEATURES <= 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['SEARCH_SCORE_WEIGHT_AMENITY'], message: 'Tổng trọng số chấm điểm phải lớn hơn 0' });
  }
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Cấu hình môi trường (.env) không hợp lệ:\n${lines.join('\n')}`);
}

export const env = parsed.data;
