const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    slot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true, index: true },
    slotId: { type: String, required: true, uppercase: true, index: true },
    slotTitle: { type: String, default: '' },
    slotDate: { type: String, default: '' },
    slotTime: { type: String, default: '' },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userEmail: { type: String, required: true, lowercase: true, index: true },
    userName: { type: String, default: '' },
    qrCodeRef: { type: mongoose.Schema.Types.ObjectId, ref: 'QrCode', default: null },
    qrTimestamp: { type: Number, required: true },
    qrHash: { type: String, required: true },
    status: { type: String, enum: ['present', 'late'], default: 'present' },
    method: { type: String, enum: ['qr_scan'], default: 'qr_scan' },
    deviceInfo: {
      userAgent: { type: String, default: '' },
      platform: { type: String, default: '' },
      deviceId: { type: String, default: '' },
    },
    markedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

attendanceSchema.index({ slot: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);

