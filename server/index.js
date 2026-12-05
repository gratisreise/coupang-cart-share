import { createApp } from './app.js';
process.umask(0o077);
const port = Number(process.env.PORT || 3210),
  host = process.env.HOST || '127.0.0.1';
const { server } = createApp({
  databasePath: process.env.DATABASE_PATH || './data/shares.sqlite',
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${port}`,
  trustProxy: process.env.TRUST_PROXY === '1',
});
server.listen(port, host, () =>
  console.log(`Cart Share ready: ${process.env.PUBLIC_URL || `http://localhost:${port}`}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    server.close();
    setTimeout(() => process.exit(0), 5000).unref();
  });
