import request from 'supertest';
import { createApp, resetDatabase } from './harness';

/** AC-03.1: the demo-account picker exists only when DEMO_MODE=true. The app reads the flag at start, so this file builds its own app. */
it('AC-03.1 hides demo accounts when demo mode is off', async () => {
  await resetDatabase();
  process.env.DEMO_MODE = 'false';
  const app = await createApp();
  try {
    await request(app.getHttpServer()).get('/api/v1/auth/demo-accounts').expect(404);
  } finally {
    await app.close();
    process.env.DEMO_MODE = 'true';
  }
}, 120_000);
