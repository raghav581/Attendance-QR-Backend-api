const mongoose = require('mongoose');

const slotBookingSchema = new mongoose.Schema(
  {
    slot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true, index: true },
    slotId: { type: String, required: true, uppercase: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userEmail: { type: String, required: true, lowercase: true },
    userName: { type: String, default: '' },
    status: {
      type: String,
      enum: ['confirmed', 'cancelled', 'attended'],
      default: 'confirmed',
    },
    notes: { type: String, default: '', maxlength: 500 },
    bookedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

slotBookingSchema.index({ slot: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('SlotBooking', slotBookingSchema);

