const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const User = require('../../models/User');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { isValidEmail, normalizeEmail } = require('../../utils/validators');
const { generatePrivateShaKey, deriveScanKey } = require('../../utils/openssl');

const googleClient = env.googleClientId ? new OAuth2Client(env.googleClientId) : null;

async function ensurePrivateShaKey(userDoc) {
  let userWithKey = await User.findById(userDoc._id).select('+privateShaKey');
  let newlyGenerated = false;
  if (!userWithKey.privateShaKey) {
    userWithKey.privateShaKey = await generatePrivateShaKey();
    userWithKey.keyGeneratedAt = new Date();
    await userWithKey.save();
    newlyGenerated = true;
  }
  const scanKey = await deriveScanKey(userWithKey.privateShaKey, userWithKey.email);
  return { user: userWithKey, scanKey, keyNewlyGenerated: newlyGenerated };
}

async function registerUser({ name, email, password, role, phone, department }) {
  const normalizedEmail = normalizeEmail(email);
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    throw new AppError('Name must be at least 2 characters.', 400, 'INVALID_NAME');
  }
  if (!isValidEmail(normalizedEmail)) {
    throw new AppError('Please provide a valid email address.', 400, 'INVALID_EMAIL');
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    throw new AppError('Password must be at least 8 characters long.', 400, 'INVALID_PASSWORD');
  }

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
  }

  // First registered user becomes admin automatically; otherwise organizer/user defaults safely
  const userCount = await User.countDocuments();
  let assignedRole = 'organizer';
  if (userCount === 0) {
    assignedRole = 'admin';
  } else if (role === 'user' || role === 'organizer') {
    assignedRole = role;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    authProvider: 'local',
    role: assignedRole,
    phone: typeof phone === 'string' ? phone.trim() : '',
    department: typeof department === 'string' ? department.trim() : '',
  });

  return user;
}

async function loginUser({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  if (!isValidEmail(normalizedEmail) || !password) {
    throw new AppError('Email and password are required.', 400, 'MISSING_CREDENTIALS');
  }

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash +privateShaKey');
  if (!user || !user.isActive) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }
  if (!user.passwordHash) {
    throw new AppError(
      'This account uses Google Sign-In. Please continue with Google.',
      400,
      'USE_GOOGLE_LOGIN'
    );
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const { user: updatedUser, scanKey, keyNewlyGenerated } = await ensurePrivateShaKey(user);
  updatedUser.lastLoginAt = new Date();
  await updatedUser.save();

  return { user: updatedUser, scanKey, keyNewlyGenerated };
}

async function loginWithGoogle({ idToken, devEmail, devName }) {
  let verifiedEmail = '';
  let verifiedName = '';
  let googleId = '';
  let avatarUrl = '';

  if (idToken && googleClient && env.googleClientId) {
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: env.googleClientId,
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.email || !payload.email_verified) {
        throw new AppError('Google account email could not be verified.', 401, 'GOOGLE_UNVERIFIED');
      }
      verifiedEmail = normalizeEmail(payload.email);
      verifiedName = payload.name || verifiedEmail.split('@')[0];
      googleId = payload.sub;
      avatarUrl = payload.picture || '';
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('Invalid Google ID token.', 401, 'GOOGLE_TOKEN_INVALID');
    }
  } else if (env.allowDevGoogleLogin && devEmail) {
    verifiedEmail = normalizeEmail(devEmail);
    verifiedName = (devName && devName.trim()) || verifiedEmail.split('@')[0];
    googleId = `dev-google-${verifiedEmail}`;
  } else {
    throw new AppError(
      'Google Sign-In requires a valid Google ID token (or dev mode allowlist selection).',
      400,
      'GOOGLE_AUTH_REQUIRED'
    );
  }

  // Strictly enforce fixed set of allowed Google emails
  if (!env.allowedGoogleEmails.includes(verifiedEmail)) {
    throw new AppError(
      `Access denied: "${verifiedEmail}" is not in the authorized email allowlist.`,
      403,
      'EMAIL_NOT_ALLOWED'
    );
  }

  let user = await User.findOne({ email: verifiedEmail }).select('+privateShaKey');
  if (!user) {
    const isAdmin = verifiedEmail === env.allowedGoogleEmails[0];
    user = await User.create({
      name: verifiedName,
      email: verifiedEmail,
      googleId,
      avatarUrl,
      authProvider: 'google',
      role: isAdmin ? 'admin' : 'user',
    });
  } else {
    if (!user.googleId) user.googleId = googleId;
    if (avatarUrl && !user.avatarUrl) user.avatarUrl = avatarUrl;
    if (!user.isActive) {
      throw new AppError('Your account has been deactivated.', 403, 'ACCOUNT_DEACTIVATED');
    }
    await user.save();
  }

  const { user: updatedUser, scanKey, keyNewlyGenerated } = await ensurePrivateShaKey(user);
  updatedUser.lastLoginAt = new Date();
  await updatedUser.save();

  return { user: updatedUser, scanKey, keyNewlyGenerated };
}

async function logoutUser(user) {
  user.lastLogoutAt = new Date();
  await user.save();
  return true;
}

async function getProfile(user) {
  const { user: withKey, scanKey } = await ensurePrivateShaKey(user);
  return {
    ...withKey.toSafeJSON(),
    scanKey,
  };
}

async function updateProfile(user, { name, phone, department, avatarUrl }) {
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2) {
      throw new AppError('Name must be at least 2 characters.', 400, 'INVALID_NAME');
    }
    user.name = name.trim();
  }
  if (phone !== undefined) user.phone = String(phone).trim().slice(0, 32);
  if (department !== undefined) user.department = String(department).trim().slice(0, 120);
  if (avatarUrl !== undefined) user.avatarUrl = String(avatarUrl).trim().slice(0, 500);
  await user.save();
  return user.toSafeJSON();
}

async function updateSettings(user, updates = {}) {
  const next = { ...(user.settings ? user.settings.toObject?.() || user.settings : {}) };
  if (typeof updates.notificationsEnabled === 'boolean') {
    next.notificationsEnabled = updates.notificationsEnabled;
  }
  if (['light', 'dark', 'system'].includes(updates.theme)) {
    next.theme = updates.theme;
  }
  if (typeof updates.timezone === 'string' && updates.timezone.trim()) {
    next.timezone = updates.timezone.trim().slice(0, 64);
  }
  if (updates.qrWindowSeconds !== undefined) {
    const val = Number(updates.qrWindowSeconds);
    if (Number.isNaN(val) || val < 5 || val > 300) {
      throw new AppError('QR validation window must be between 5 and 300 seconds.', 400, 'INVALID_WINDOW');
    }
    next.qrWindowSeconds = Math.round(val);
  }
  user.settings = next;
  await user.save();
  return user.toSafeJSON();
}

async function deleteUserAccount(targetUserId, requester) {
  const targetId = targetUserId || requester._id.toString();
  const isSelf = targetId === requester._id.toString();
  if (!isSelf && requester.role !== 'admin') {
    throw new AppError('Only admins can delete other users.', 403, 'FORBIDDEN');
  }
  const user = await User.findById(targetId);
  if (!user) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }
  await User.deleteOne({ _id: user._id });
  return { deletedUserId: user._id.toString(), email: user.email };
}

async function listUsers() {
  const users = await User.find().sort({ createdAt: -1 });
  return users.map((u) => u.toSafeJSON());
}

async function updateUserRole(targetUserId, role, requester) {
  if (!['admin', 'organizer', 'user'].includes(role)) {
    throw new AppError('Role must be one of: admin, organizer, user.', 400, 'INVALID_ROLE');
  }
  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }
  if (user._id.toString() === requester._id.toString() && role !== 'admin') {
    throw new AppError('Admins cannot demote themselves.', 400, 'CANNOT_DEMOTE_SELF');
  }
  user.role = role;
  await user.save();
  return user.toSafeJSON();
}

function getGoogleAuthConfig() {
  return {
    googleClientId: env.googleClientId || null,
    devModeAllowed: env.allowDevGoogleLogin && !env.googleClientId,
    allowedEmails: env.allowedGoogleEmails,
  };
}

module.exports = {
  ensurePrivateShaKey,
  registerUser,
  loginUser,
  loginWithGoogle,
  logoutUser,
  getProfile,
  updateProfile,
  updateSettings,
  deleteUserAccount,
  listUsers,
  updateUserRole,
  getGoogleAuthConfig,
};

