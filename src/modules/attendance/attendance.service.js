const Attendance = require('../../models/Attendance');
const SlotBooking = require('../../models/SlotBooking');
const { normalizeSlotId } = require('../../utils/validators');

/**
 * Attendance is recorded strictly on the basis of a validated QR scan.
 */
async function markAttendanceFromQrScan({ slot, user, qrRecord, qrTimestamp, qrHash, deviceInfo }) {
  const existing = await Attendance.findOne({ slot: slot._id, user: user._id });
  if (existing) {
    return {
      alreadyMarked: true,
      status: existing.status,
      markedAt: existing.markedAt,
      recordId: existing._id.toString(),
    };
  }

  // Determine present vs late based on slot date/startTime
  const now = new Date();
  let status = 'present';
  const slotStart = new Date(`${slot.date}T${slot.startTime}:00`);
  if (!Number.isNaN(slotStart.getTime()) && now.getTime() - slotStart.getTime() > 15 * 60 * 1000) {
    status = 'late';
  }

  const record = await Attendance.create({
    slot: slot._id,
    slotId: slot.slotId,
    slotTitle: slot.title,
    slotDate: slot.date,
    slotTime: `${slot.startTime}–${slot.endTime}`,
    user: user._id,
    userEmail: user.email,
    userName: user.name,
    qrCodeRef: qrRecord._id,
    qrTimestamp,
    qrHash,
    status,
    method: 'qr_scan',
    deviceInfo: {
      userAgent: deviceInfo?.userAgent || '',
      platform: deviceInfo?.platform || '',
      deviceId: deviceInfo?.deviceId || '',
    },
    markedAt: now,
  });

  // Update matching booking status to 'attended' if one exists
  await SlotBooking.findOneAndUpdate(
    { slot: slot._id, user: user._id, status: 'confirmed' },
    { $set: { status: 'attended' } }
  );

  return {
    alreadyMarked: false,
    status: record.status,
    markedAt: record.markedAt,
    recordId: record._id.toString(),
  };
}

async function validateAttendance(slotId, user) {
  const normalized = normalizeSlotId(slotId);
  const existing = await Attendance.findOne({ slotId: normalized, user: user._id });
  return {
    slotId: normalized,
    alreadyAttended: Boolean(existing),
    record: existing || null,
  };
}

async function listAttendance(query = {}, user) {
  const filter = {};
  if (query.slotId) filter.slotId = normalizeSlotId(query.slotId);
  if (query.status) filter.status = query.status;
  if (query.mine === 'true' || user.role === 'user') {
    filter.user = user._id;
  }
  const limit = Math.min(300, Math.max(1, Number(query.limit) || 150));
  return Attendance.find(filter).sort({ markedAt: -1 }).limit(limit);
}

module.exports = { markAttendanceFromQrScan, validateAttendance, listAttendance };

