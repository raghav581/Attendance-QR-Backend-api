const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { AppError, asyncHandler } = require('../utils/errors');

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.qr_token) {
    return req.cookies.qr_token;
  }
  return null;
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function setAuthCookie(res, token) {
  res.cookie('qr_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production' && process.env.COOKIE_SECURE === 'true',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res) {
  res.clearCookie('qr_token', {
    httpOnly: true,
    sameSite: 'lax',
  });
}

/**
 * Enforces that requests come through the private reverse proxy when INTERNAL_PROXY_KEY is configured.
 */
function requireInternalProxy(req, res, next) {
  if (!env.internalProxyKey) return next();
  if (req.path === '/health' || req.path === '/api/health') return next();
  const headerKey = req.headers['x-internal-proxy-key'];
  if (headerKey !== env.internalProxyKey) {
    return next(new AppError('Direct backend access is forbidden. Use the private gateway.', 403, 'PRIVATE_BACKEND'));
  }
  return next();
}

const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new AppError('Authentication required. Please log in.', 401, 'UNAUTHORIZED');
  }
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError('Invalid or expired session token.', 401, 'TOKEN_INVALID');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    throw new AppError('User account not found or deactivated.', 401, 'USER_NOT_FOUND');
  }

  // Reject tokens issued before logout
  if (user.lastLogoutAt && payload.iat && payload.iat * 1000 < user.lastLogoutAt.getTime() - 1000) {
    throw new AppError('Session has been logged out. Please log in again.', 401, 'SESSION_REVOKED');
  }

  req.user = user;
  req.token = token;
  next();
});

const requireRole = (...allowedRoles) => (req, _res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
  }
  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new AppError(
        `Insufficient permissions. Required role: ${allowedRoles.join(' or ')}.`,
        403,
        'FORBIDDEN'
      )
    );
  }
  return next();
};

module.exports = {
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireInternalProxy,
  authenticate,
  requireRole,
};

