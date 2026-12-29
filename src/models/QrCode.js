const mongoose = require('mongoose');

const qrCodeSchema = new mongoose.Schema(
  {
    slotId: { type: String, required: true, uppercase: true, index: true },
    slotTitle: { type: String, default: '' },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    email: { type: String, required: true, lowercase: true, index: true },
    issuerEmail: { type: String, default: '', lowercase: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    time: { type: String, required: true }, // HH:mm
    timestamp: { type: Number, required: true }, // epoch ms of dynamic QR
    hash: { type: String, required: true }, // OpenSSL HMAC-SHA256 hash
    scanHash: { type: String, default: '' }, // SHA-256(email:timestamp:scanKey)
    action: { type: String, enum: ['generated', 'scanned'], required: true, index: true },
    valid: { type: Boolean, default: true },
    validationMessage: { type: String, default: 'Valid' },
    deviceInfo: {
      userAgent: { type: String, default: '' },
      platform: { type: String, default: '' },
      deviceId: { type: String, default: '' },
      notifiedAt: { type: Date, default: null },
    },
    expiresAt: { type: Date, default: null },
    scannedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

qrCodeSchema.index({ action: 1, scannedAt: -1 });
qrCodeSchema.index({ user: 1, action: 1, createdAt: -1 });

module.exports = mongoose.model('QrCode', qrCodeSchema);

