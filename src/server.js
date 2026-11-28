import { createApp } from './app.js';
import { seedSampleData } from './db/seed.js';

const PORT = Number(process.env.PORT || 3000);
const { app, db } = createApp();

// Seed sample data automatically if the database is brand new (optional, safe & idempotent)
if (process.env.AUTO_SEED !== 'false') {
  seedSampleData(db);
}

app.listen(PORT, () => {
  console.log(`Maurya Tent House Admin Panel running at http://localhost:${PORT}`);
});
