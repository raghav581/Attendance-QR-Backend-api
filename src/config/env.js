const dotenv = require('dotenv');
dotenv.config();

const parseList = (value, fallback = []) => {
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
};

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/qr_attendance',
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-jwt-secret-change-in-prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  allowedGoogleEmails: parseList(
    process.env.ALLOWED_GOOGLE_EMAILS,
    ['admin@example.com', 'alice@example.com', 'bob@example.com', 'scanner@example.com']
  ),
  allowDevGoogleLogin:
    process.env.ALLOW_DEV_GOOGLE_LOGIN !== undefined
      ? process.env.ALLOW_DEV_GOOGLE_LOGIN === 'true'
      : (process.env.NODE_ENV || 'development') !== 'production',
  corsOrigins: (process.env.CORS_ORIGINS ||
    'http://localhost:5173,http://localhost:5174,http://localhost:8080,http://localhost:8081')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  internalProxyKey: process.env.INTERNAL_PROXY_KEY || '',
  qrTimestampWindowSec: Number(process.env.QR_TIMESTAMP_WINDOW_SEC) || 30,
};

module.exports = env;

