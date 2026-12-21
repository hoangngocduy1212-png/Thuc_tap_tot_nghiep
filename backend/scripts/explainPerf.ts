import 'dotenv/config';
import mongoose from 'mongoose';

async function main() {
  await mongoose.connect(process.env.MONGODB_URI!);
  const db = mongoose.connection.db!;
  const checks: Array<[string, Record<string, unknown>]> = [
    ['listings', { status: 'approved', deletedAt: null, roomStatus: 'available' }],
    ['appointments', { status: { $in: ['pending', 'confirmed'] } }],
    ['conversations', { participantIds: { $exists: true } }],
    ['notifications', { read: false }],
    ['tenancies', { status: { $in: ['pending', 'active'] } }],
  ];
  for (const [name, query] of checks) {
    const result = await db.collection(name).find(query).limit(20).explain('executionStats');
    const stats = result.executionStats;
    console.log(JSON.stringify({ name, nReturned: stats.nReturned, totalDocsExamined: stats.totalDocsExamined, totalKeysExamined: stats.totalKeysExamined, executionTimeMs: stats.executionTimeMillis }));
  }
  await mongoose.disconnect();
}
main().catch((error) => { console.error(error); process.exit(1); });
