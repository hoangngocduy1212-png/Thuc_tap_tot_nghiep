import { createServer } from 'http';
import { app } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';
import { startAppointmentExpiryJob } from './jobs/expireAppointments';
import { setupSockets } from './sockets';

async function main(): Promise<void> {
  await connectDB();
  const httpServer = createServer(app);
  setupSockets(httpServer);
  httpServer.listen(env.PORT, () => {
    console.log(`[server] Vinrent API chạy tại http://localhost:${env.PORT}/api/v1`);
  });
}

main().catch((err) => {
  console.error('[server] Không khởi động được:', err);
  process.exit(1);
});
