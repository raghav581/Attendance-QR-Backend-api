const QrCode = require('../../models/QrCode');
const Slot = require('../../models/Slot');
const User = require('../../models/User');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { normalizeSlotId, normalizeEmail } = require('../../utils/validators');
const {
  generateSlotQrHash,
  generateUserScanHash,
  safeEqualHex,
} = require('../../utils/openssl');
const { ensurePrivateShaKey } = require('../users/user.service');
const attendanceService = require('../attendance/attendance.service');

/**
 * Generates a dynamic 1-second QR payload signed with the issuer's OpenSSL private SHA key.
 * To avoid flooding MongoDB when ticking every second, updates a single active generation record
 * per (slotId, user) unless `persistSnapshot: true` is passed.
 */
async function generateDynamicQr({ slotId, persistSnapshot = false }, user) {
  const normalizedSlotId = normalizeSlotId(slotId);
  if (!normalizedSlotId) {
    throw new AppError('slotId is required to generate a QR code.', 400, 'MISSING_SLOT_ID');
  }

  const slot = await Slot.findOne({ slotId: normalizedSlotId });
  if (!slot) {
    throw new AppError(`Slot "${normalizedSlotId}" not found.`, 404, 'SLOT_NOT_FOUND');
  }
  if (slot.status === 'cancelled') {
    throw new AppError(`Cannot generate QR for cancelled slot "${normalizedSlotId}".`, 400, 'SLOT_CANCELLED');
  }

  const { user: userWithKey } = await ensurePrivateShaKey(user);
  const now = new Date();
  const timestamp = now.getTime();
  // Format local HH:mm for display inside payload while keeping slot's date
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const date = slot.date;

  const hash = await generateSlotQrHash({
    privateKey: userWithKey.privateShaKey,
    slotId: slot.slotId,
    date,
    time,
    timestamp,
    issuerEmail: userWithKey.email,
  });

  const windowSec = Math.max(5, Math.min(300, env.qrTimestampWindowSec));
  const expiresAt = new Date(timestamp + windowSec * 1000);

  let record;
  if (persistSnapshot) {
    record = await QrCode.create({
      slotId: slot.slotId,
      slotTitle: slot.title,
      user: userWithKey._id,
      email: userWithKey.email,
      issuerEmail: userWithKey.email,
      date,
      time,
      timestamp,
      hash,
      action: 'generated',
      valid: true,
      validationMessage: 'Generated via OpenSSL HMAC-SHA256',
      expiresAt,
    });
  } else {
    record = await QrCode.findOneAndUpdate(
      { slotId: slot.slotId, user: userWithKey._id, action: 'generated' },
      {
        $set: {
          slotTitle: slot.title,
          email: userWithKey.email,
          issuerEmail: userWithKey.email,
          date,
          time,
          timestamp,
          hash,
          valid: true,
          validationMessage: 'Live dynamic QR (rotates every second)',
          expiresAt,
        },
      },
      { upsert: true, new: true }
    );
  }

  const payload = {
    v: 1,
    slotId: slot.slotId,
    slotTitle: slot.title,
    date,
    time,
    timestamp,
    issuerEmail: userWithKey.email,
    hash,
  };

  return {
    qrId: record._id.toString(),
    payload,
    encoded: JSON.stringify(payload),
    expiresAt: expiresAt.toISOString(),
    refreshIntervalMs: 1000,
    windowSeconds: windowSec,
    algorithm: 'OpenSSL HMAC-SHA256',
  };
}

/**
 * Validates timestamp freshness FIRST, then verifies OpenSSL hashes and slot metadata.
 */
async function validateQrPayload({ qrPayload, rawData, email, timestamp, scanHash }, scannerUser) {
  let parsed = qrPayload;
  if (!parsed && rawData) {
    if (typeof rawData === 'object') {
      parsed = rawData;
    } else {
      try {
        parsed = JSON.parse(rawData);
      } catch {
        throw new AppError('QR payload is not valid JSON.', 400, 'INVALID_QR_FORMAT');
      }
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new AppError('Missing QR payload data.', 400, 'MISSING_QR_PAYLOAD');
  }

  const slotId = normalizeSlotId(parsed.slotId);
  const qrDate = parsed.date;
  const qrTime = parsed.time;
  const qrTimestamp = Number(timestamp ?? parsed.timestamp);
  const issuerEmail = normalizeEmail(parsed.issuerEmail || parsed.email || '');
  const qrHash = String(parsed.hash || '').trim().toLowerCase();

  // STEP 1: Validate timestamp freshness FIRST (per spec)
  if (!qrTimestamp || Number.isNaN(qrTimestamp)) {
    throw new AppError('Invalid or missing QR timestamp.', 400, 'INVALID_TIMESTAMP');
  }
  const windowSec = Math.max(
    5,
    scannerUser?.settings?.qrWindowSeconds || env.qrTimestampWindowSec
  );
  const nowMs = Date.now();
  const ageMs = nowMs - qrTimestamp;
  const maxDriftMs = windowSec * 1000;

  if (Math.abs(ageMs) > maxDriftMs) {
    const secondsOff = Math.round(Math.abs(ageMs) / 1000);
    throw new AppError(
      ageMs > 0
        ? `QR code timestamp expired (${secondsOff}s old; max allowed is ${windowSec}s). Please scan the live QR.`
        : `QR code timestamp is too far in the future (${secondsOff}s ahead). Check device clock.`,
      400,
      'TIMESTAMP_EXPIRED',
      { ageMs, windowSec }
    );
  }

  // STEP 2: Validate scanner's email + timestamp SHA-256 hash using OpenSSL (if provided)
  if (scanHash) {
    const { user: scannerWithKey, scanKey } = await ensurePrivateShaKey(scannerUser);
    const scannerEmail = normalizeEmail(email || scannerWithKey.email);
    if (scannerEmail !== scannerWithKey.email) {
      throw new AppError('Scanner email does not match authenticated user.', 403, 'EMAIL_MISMATCH');
    }
    const expectedScanHash = await generateUserScanHash({
      email: scannerEmail,
      timestamp: qrTimestamp,
      key: scanKey,
    });
    if (!safeEqualHex(expectedScanHash, String(scanHash))) {
      throw new AppError(
        'OpenSSL SHA-256 scan hash verification failed for email and timestamp.',
        401,
        'SCAN_HASH_INVALID'
      );
    }
  }

  // STEP 3: Validate QR issuer HMAC-SHA256 hash with OpenSSL
  if (!issuerEmail || !qrHash) {
    throw new AppError('QR code is missing issuer email or cryptographic hash.', 400, 'MISSING_QR_HASH');
  }
  const issuer = await User.findOne({ email: issuerEmail }).select('+privateShaKey');
  if (!issuer || !issuer.privateShaKey) {
    throw new AppError('QR issuer key could not be verified.', 401, 'ISSUER_NOT_FOUND');
  }
  const expectedIssuerHash = await generateSlotQrHash({
    privateKey: issuer.privateShaKey,
    slotId,
    date: qrDate,
    time: qrTime,
    timestamp: qrTimestamp,
    issuerEmail: issuer.email,
  });
  if (!safeEqualHex(expectedIssuerHash, qrHash)) {
    throw new AppError(
      'QR code signature is invalid or tampered with (OpenSSL HMAC check failed).',
      401,
      'QR_SIGNATURE_INVALID'
    );
  }

  // STEP 4: Validate slot existence, date, and status
  if (!slotId) {
    throw new AppError('QR code is missing slotId.', 400, 'MISSING_SLOT_ID');
  }
  const slot = await Slot.findOne({ slotId });
  if (!slot) {
    throw new AppError(`Slot "${slotId}" does not exist.`, 404, 'SLOT_NOT_FOUND');
  }
  if (slot.status === 'cancelled') {
    throw new AppError(`Slot "${slotId}" has been cancelled.`, 400, 'SLOT_CANCELLED');
  }
  if (qrDate && slot.date !== qrDate) {
    throw new AppError(
      `Slot date mismatch. Slot is scheduled for ${slot.date}, QR has ${qrDate}.`,
      400,
      'SLOT_DATE_MISMATCH'
    );
  }

  return {
    valid: true,
    slot,
    parsed: {
      slotId: slot.slotId,
      slotTitle: slot.title,
      date: qrDate || slot.date,
      time: qrTime || slot.startTime,
      timestamp: qrTimestamp,
      issuerEmail: issuer.email,
      hash: qrHash,
    },
    ageMs,
    windowSec,
  };
}

/**
 * Full QR scan flow: validate -> store scan record -> notify device log -> mark attendance.
 */
async function scanAndRecordQr(body, scannerUser, reqMeta = {}) {
  const validation = await validateQrPayload(body, scannerUser);
  const { slot, parsed, ageMs, windowSec } = validation;

  const deviceInfo = {
    userAgent: String(body.deviceInfo?.userAgent || reqMeta.userAgent || '').slice(0, 300),
    platform: String(body.deviceInfo?.platform || '').slice(0, 80),
    deviceId: String(body.deviceInfo?.deviceId || '').slice(0, 120),
    notifiedAt: new Date(),
  };

  const scannedAt = new Date();
  const qrRecord = await QrCode.create({
    slotId: slot.slotId,
    slotTitle: slot.title,
    user: scannerUser._id,
    email: scannerUser.email,
    issuerEmail: parsed.issuerEmail,
    date: parsed.date,
    time: parsed.time,
    timestamp: parsed.timestamp,
    hash: parsed.hash,
    scanHash: String(body.scanHash || ''),
    action: 'scanned',
    valid: true,
    validationMessage: 'Scanned successfully — timestamp, OpenSSL SHA hash, and slot verified.',
    deviceInfo,
    scannedAt,
  });

  // Record attendance on the basis of QR scan
  const attendanceResult = await attendanceService.markAttendanceFromQrScan({
    slot,
    user: scannerUser,
    qrRecord,
    qrTimestamp: parsed.timestamp,
    qrHash: parsed.hash,
    deviceInfo,
  });

  console.log(
    `[qr-notify] Device notified scan for slot=${slot.slotId} user=${scannerUser.email} device=${deviceInfo.platform || 'unknown'} at=${scannedAt.toISOString()}`
  );

  return {
    message: 'Scanned successfully',
    qrRecord: {
      id: qrRecord._id.toString(),
      slotId: qrRecord.slotId,
      slotTitle: qrRecord.slotTitle,
      email: qrRecord.email,
      issuerEmail: qrRecord.issuerEmail,
      date: qrRecord.date,
      time: qrRecord.time,
      timestamp: qrRecord.timestamp,
      hash: qrRecord.hash,
      scanHash: qrRecord.scanHash,
      valid: qrRecord.valid,
      validationMessage: qrRecord.validationMessage,
      deviceInfo: qrRecord.deviceInfo,
      scannedAt: qrRecord.scannedAt,
    },
    validation: {
      timestampFresh: true,
      ageSeconds: Number((ageMs / 1000).toFixed(2)),
      windowSeconds: windowSec,
      openSslHashVerified: true,
      slotVerified: true,
      deviceNotified: true,
    },
    attendance: attendanceResult,
  };
}

async function listQrCodes(query = {}, user) {
  const filter = {};
  if (query.action && ['generated', 'scanned'].includes(query.action)) {
    filter.action = query.action;
  }
  if (query.slotId) {
    filter.slotId = normalizeSlotId(query.slotId);
  }
  if (query.mine === 'true' || user.role === 'user') {
    filter.user = user._id;
  }

  const limit = Math.min(200, Math.max(1, Number(query.limit) || 100));
  const records = await QrCode.find(filter)
    .sort({ scannedAt: -1, updatedAt: -1, createdAt: -1 })
    .limit(limit);

  return records.map((r) => ({
    id: r._id.toString(),
    slotId: r.slotId,
    slotTitle: r.slotTitle,
    email: r.email,
    issuerEmail: r.issuerEmail,
    date: r.date,
    time: r.time,
    timestamp: r.timestamp,
    hash: r.hash,
    scanHash: r.scanHash,
    action: r.action,
    valid: r.valid,
    validationMessage: r.validationMessage,
    deviceInfo: r.deviceInfo,
    scannedAt: r.scannedAt || r.createdAt,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  }));
}

async function storeQrCode(body, user) {
  const slotId = normalizeSlotId(body.slotId);
  if (!slotId || !body.hash) {
    throw new AppError('slotId and hash are required to store a QR record.', 400, 'MISSING_FIELDS');
  }
  const slot = await Slot.findOne({ slotId });
  const now = new Date();
  const record = await QrCode.create({
    slotId,
    slotTitle: slot ? slot.title : body.slotTitle || '',
    user: user._id,
    email: user.email,
    issuerEmail: normalizeEmail(body.issuerEmail || user.email),
    date: body.date || now.toISOString().slice(0, 10),
    time: body.time || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    timestamp: Number(body.timestamp) || now.getTime(),
    hash: String(body.hash),
    action: body.action === 'scanned' ? 'scanned' : 'generated',
    valid: body.valid !== false,
    validationMessage: body.validationMessage || 'Stored manually',
    scannedAt: body.action === 'scanned' ? now : null,
  });
  return record;
}

module.exports = {
  generateDynamicQr,
  validateQrPayload,
  scanAndRecordQr,
  listQrCodes,
  storeQrCode,
};

