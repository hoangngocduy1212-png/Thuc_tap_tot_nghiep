import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import authRoutes from './modules/auth/auth.routes';
import areasRoutes from './modules/areas/areas.routes';
import usersRoutes from './modules/users/users.routes';
import amenitiesRoutes from './modules/amenities/amenities.routes';
import listingsRoutes from './modules/listings/listings.routes';
import featuresRoutes from './modules/listings/features.routes';
import searchRoutes from './modules/search/search.routes';
import uploadsRoutes from './modules/uploads/uploads.routes';
import savedRoutes from './modules/saved/saved.routes';
import appointmentRoutes from './modules/appointments/appointments.routes';
import reviewRoutes from './modules/reviews/reviews.routes';
import reportRoutes from './modules/reports/reports.routes';
import chatRoutes from './modules/chat/chat.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';
import tenanciesRoutes from './modules/tenancies/tenancies.routes';
import roommateRoutes from './modules/roommate/roommate.routes';

export const app = express();

const corsOrigins = env.NODE_ENV === 'development'
  ? [env.CLIENT_URL, 'http://localhost:3000', 'http://127.0.0.1:3000']
  : env.CLIENT_URL;

// Khi chạy sau proxy (Render, Vercel, Nginx) cần bật để rate limit lấy đúng IP người dùng
app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok' } });
});

// ---- Gắn các module (thêm module mới ở đây) ----
const API = '/api/v1';
app.use(`${API}/auth`, authRoutes);
app.use(API, usersRoutes);
app.use(API, areasRoutes);
app.use(API, amenitiesRoutes);
app.use(API, listingsRoutes);
app.use(API, featuresRoutes);
app.use(API, searchRoutes);
app.use(API, uploadsRoutes);
app.use(API, savedRoutes);
app.use(API, appointmentRoutes);
app.use(API, reviewRoutes);
app.use(API, reportRoutes);
app.use(API, chatRoutes);
app.use(API, notificationsRoutes);
app.use(API, tenanciesRoutes);
app.use(API, roommateRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
