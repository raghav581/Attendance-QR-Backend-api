const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    notificationsEnabled: { type: Boolean, default: true },
    theme: { type: String, enum: ['light', 'dark', 'system'], default: 'light' },
    timezone: { type: String, default: 'UTC' },
    qrWindowSeconds: { type: Number, min: 5, max: 300, default: 30 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, select: false },
    googleId: { type: String, sparse: true, index: true },
    avatarUrl: { type: String, default: '' },
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    role: { type: String, enum: ['admin', 'organizer', 'user'], default: 'user' },
    // OpenSSL-generated private SHA key created on user's first login
    privateShaKey: { type: String, select: false, default: null },
    keyGeneratedAt: { type: Date, default: null },
    phone: { type: String, default: '', trim: true },
    department: { type: String, default: '', trim: true },
    settings: { type: settingsSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
    lastLogoutAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    avatarUrl: this.avatarUrl,
    authProvider: this.authProvider,
    role: this.role,
    hasPrivateShaKey: Boolean(this.keyGeneratedAt),
    keyGeneratedAt: this.keyGeneratedAt,
    phone: this.phone,
    department: this.department,
    settings: this.settings,
    isActive: this.isActive,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('User', userSchema);

