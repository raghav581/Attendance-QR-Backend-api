const qrService = require('./qr.service');
const { asyncHandler } = require('../../utils/errors');

const generate = asyncHandler(async (req, res) => {
  const slotId = req.body.slotId || req.query.slotId;
  const persistSnapshot = req.body.persistSnapshot === true || req.query.persist === 'true';
  const result = await qrService.generateDynamicQr({ slotId, persistSnapshot }, req.user);
  res.json({
    success: true,
    data: result,
  });
});

const validate = asyncHandler(async (req, res) => {
  const result = await qrService.validateQrPayload(req.body, req.user);
  res.json({
    success: true,
    message: 'QR code is valid.',
    data: {
      valid: result.valid,
      slot: result.slot.toSafeJSON(),
      parsed: result.parsed,
      ageSeconds: Number((result.ageMs / 1000).toFixed(2)),
      windowSeconds: result.windowSec,
    },
  });
});

const scan = asyncHandler(async (req, res) => {
  const result = await qrService.scanAndRecordQr(req.body, req.user, {
    userAgent: req.headers['user-agent'] || '',
  });
  res.status(201).json({
    success: true,
    message: result.message,
    data: result,
  });
});

const store = asyncHandler(async (req, res) => {
  const record = await qrService.storeQrCode(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'QR code stored.',
    data: record,
  });
});

const list = asyncHandler(async (req, res) => {
  const records = await qrService.listQrCodes(req.query, req.user);
  res.json({
    success: true,
    count: records.length,
    data: records,
  });
});

const listScanned = asyncHandler(async (req, res) => {
  const records = await qrService.listQrCodes({ ...req.query, action: 'scanned' }, req.user);
  res.json({
    success: true,
    count: records.length,
    data: records,
  });
});

module.exports = { generate, validate, scan, store, list, listScanned };

