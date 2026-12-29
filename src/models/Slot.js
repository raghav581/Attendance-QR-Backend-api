const mongoose = require('mongoose');

const slotSchema = new mongoose.Schema(
  {
    slotId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    date: { type: String, required: true, index: true }, // YYYY-MM-DD
    startTime: { type: String, required: true }, // HH:mm
    endTime: { type: String, required: true }, // HH:mm
    location: { type: String, default: 'Main Hall', trim: true, maxlength: 160 },
    capacity: { type: Number, required: true, min: 1, max: 10000, default: 50 },
    bookedCount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['scheduled', 'active', 'completed', 'cancelled'],
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByEmail: { type: String, required: true },
  },
  { timestamps: true }
);

slotSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    slotId: this.slotId,
    title: this.title,
    description: this.description,
    date: this.date,
    startTime: this.startTime,
    endTime: this.endTime,
    location: this.location,
    capacity: this.capacity,
    bookedCount: this.bookedCount,
    availableSeats: Math.max(0, this.capacity - this.bookedCount),
    status: this.status,
    createdBy: this.createdBy?.toString(),
    createdByEmail: this.createdByEmail,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Slot', slotSchema);

