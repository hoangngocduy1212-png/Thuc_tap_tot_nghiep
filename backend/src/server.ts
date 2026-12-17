import { createServer } from 'http';
import { app } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';
import { startAppointmentExpiryJob } from './jobs/expireAppointments';
import { startAppointmentReminderJob } from './jobs/appointmentReminders';
import { startUnconfirmedAppointmentJob } from './jobs/markUnconfirmedAppointments';
import { setupSockets } from './sockets';

async function main(): Promise<void> {
  await connectDB();
  const httpServer = createServer(app);
  setupSockets(httpServer);
  startAppointmentExpiryJob();
  startAppointmentReminderJob();
  startUnconfirmedAppointmentJob();
  httpServer.listen(env.PORT, () => {
    console.log(`[server] Vinrent API chạy tại http://localhost:${env.PORT}/api/v1`);
  });
}

main().catch((err) => {
  console.error('[server] Không khởi động được:', err);
  process.exit(1);
});
