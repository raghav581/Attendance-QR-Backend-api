const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema(
  {
    reportId: { type: String, required: true, unique: true, index: true },
    type: {
      type: String,
      enum: ['attendance_summary', 'slot_utilization', 'qr_scan_log', 'user_activity'],
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    filters: {
      dateFrom: { type: String, default: '' },
      dateTo: { type: String, default: '' },
      slotId: { type: String, default: '' },
    },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    rows: { type: [mongoose.Schema.Types.Mixed], default: [] },
    checksum: { type: String, required: true }, // OpenSSL SHA-256 checksum for report validation
    validated: { type: Boolean, default: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    generatedByEmail: { type: String, required: true },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Report', reportSchema);

