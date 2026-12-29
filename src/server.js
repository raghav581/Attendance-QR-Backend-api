const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { getOpenSslVersion } = require('./utils/openssl');

async function start() {
  const opensslVersion = await getOpenSslVersion();
  console.log(`[crypto] OpenSSL detected: ${opensslVersion}`);
  if (opensslVersion === 'unavailable') {
    console.warn('[crypto] WARNING: openssl binary not found on PATH. QR hashing will fail until OpenSSL is installed.');
  }

  await connectDB();

  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(`[server] Private backend listening on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});

