const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');

const env = require('./config/env');
const { requireInternalProxy } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { getOpenSslVersion } = require('./utils/openssl');

const userRoutes = require('./modules/users/user.routes');
const slotRoutes = require('./modules/slots/slot.routes');
const bookingRoutes = require('./modules/bookings/booking.routes');
const qrRoutes = require('./modules/qr/qr.routes');
const attendanceRoutes = require('./modules/attendance/attendance.routes');
const reportRoutes = require('./modules/reports/report.routes');

const app = express();

app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin) || env.nodeEnv !== 'production') {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600, // Generous to support 1-second dynamic QR polling across multiple clients
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

// Enforce private backend gateway header when INTERNAL_PROXY_KEY is configured
app.use(requireInternalProxy);

app.get('/api/health', async (_req, res) => {
  const opensslVersion = await getOpenSslVersion();
  res.json({
    success: true,
    status: 'ok',
    service: 'qr-attendance-backend',
    visibility: env.internalProxyKey ? 'private-gateway' : 'local-dev',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    openssl: opensslVersion,
    timestamp: new Date().toISOString(),
  });
});

// Core API Modules
app.use('/api/users', userRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/reports', reportRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;

