const Report = require('../../models/Report');
const Slot = require('../../models/Slot');
const SlotBooking = require('../../models/SlotBooking');
const Attendance = require('../../models/Attendance');
const QrCode = require('../../models/QrCode');
const User = require('../../models/User');
const { AppError } = require('../../utils/errors');
const { sha256OpenSsl, safeEqualHex } = require('../../utils/openssl');
const { normalizeSlotId } = require('../../utils/validators');

const VALID_TYPES = ['attendance_summary', 'slot_utilization', 'qr_scan_log', 'user_activity'];

async function computeReportChecksum(report) {
  const canonical = JSON.stringify({
    reportId: report.reportId,
    type: report.type,
    filters: report.filters,
    summary: report.summary,
    rowCount: report.rows.length,
  });
  return sha256OpenSsl(canonical);
}

async function generateReport({ type, title, dateFrom, dateTo, slotId }, user) {
  if (!VALID_TYPES.includes(type)) {
    throw new AppError(`Invalid report type. Must be one of: ${VALID_TYPES.join(', ')}`, 400, 'INVALID_REPORT_TYPE');
  }

  const cleanSlotId = slotId ? normalizeSlotId(slotId) : '';
  const filters = { dateFrom: dateFrom || '', dateTo: dateTo || '', slotId: cleanSlotId };

  let summary = {};
  let rows = [];
  let defaultTitle = 'Report';

  if (type === 'attendance_summary') {
    defaultTitle = 'Attendance Summary Report';
    const filter = {};
    if (cleanSlotId) filter.slotId = cleanSlotId;
    if (dateFrom || dateTo) {
      filter.markedAt = {};
      if (dateFrom) filter.markedAt.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
      if (dateTo) filter.markedAt.$lte = new Date(`${dateTo}T23:59:59.999Z`);
    }
    const records = await Attendance.find(filter).sort({ markedAt: -1 }).limit(500);
    const presentCount = records.filter((r) => r.status === 'present').length;
    const lateCount = records.filter((r) => r.status === 'late').length;
    summary = {
      totalAttendance: records.length,
      presentCount,
      lateCount,
      uniqueSlots: new Set(records.map((r) => r.slotId)).size,
      uniqueUsers: new Set(records.map((r) => r.userEmail)).size,
    };
    rows = records.map((r) => ({
      slotId: r.slotId,
      slotTitle: r.slotTitle,
      userEmail: r.userEmail,
      userName: r.userName,
      status: r.status,
      method: r.method,
      markedAt: r.markedAt,
    }));
  } else if (type === 'slot_utilization') {
    defaultTitle = 'Slot Utilization Report';
    const filter = {};
    if (cleanSlotId) filter.slotId = cleanSlotId;
    const slots = await Slot.find(filter).sort({ date: -1, startTime: 1 });
    const attendanceCounts = await Attendance.aggregate([
      { $group: { _id: '$slotId', count: { $sum: 1 } } },
    ]);
    const attMap = Object.fromEntries(attendanceCounts.map((a) => [a._id, a.count]));
    rows = slots.map((s) => ({
      slotId: s.slotId,
      title: s.title,
      date: s.date,
      time: `${s.startTime}–${s.endTime}`,
      capacity: s.capacity,
      bookedCount: s.bookedCount,
      attendedCount: attMap[s.slotId] || 0,
      utilizationPct: s.capacity ? Math.round(((attMap[s.slotId] || 0) / s.capacity) * 100) : 0,
      status: s.status,
    }));
    const totalCapacity = slots.reduce((sum, s) => sum + s.capacity, 0);
    const totalAttended = rows.reduce((sum, r) => sum + r.attendedCount, 0);
    summary = {
      totalSlots: slots.length,
      totalCapacity,
      totalBooked: slots.reduce((sum, s) => sum + s.bookedCount, 0),
      totalAttended,
      overallUtilizationPct: totalCapacity ? Math.round((totalAttended / totalCapacity) * 100) : 0,
    };
  } else if (type === 'qr_scan_log') {
    defaultTitle = 'QR Scan Audit Log';
    const filter = { action: 'scanned' };
    if (cleanSlotId) filter.slotId = cleanSlotId;
    const scans = await QrCode.find(filter).sort({ scannedAt: -1 }).limit(500);
    summary = {
      totalScans: scans.length,
      validScans: scans.filter((s) => s.valid).length,
      invalidScans: scans.filter((s) => !s.valid).length,
      uniqueDevices: new Set(scans.map((s) => s.deviceInfo?.deviceId || s.deviceInfo?.platform || 'web')).size,
    };
    rows = scans.map((s) => ({
      slotId: s.slotId,
      email: s.email,
      date: s.date,
      time: s.time,
      valid: s.valid,
      device: s.deviceInfo?.platform || 'web',
      scannedAt: s.scannedAt,
    }));
  } else if (type === 'user_activity') {
    defaultTitle = 'User Activity Report';
    const users = await User.find().sort({ createdAt: -1 });
    const bookingCounts = await SlotBooking.aggregate([{ $group: { _id: '$userEmail', count: { $sum: 1 } } }]);
    const scanCounts = await QrCode.aggregate([
      { $match: { action: 'scanned' } },
      { $group: { _id: '$email', count: { $sum: 1 } } },
    ]);
    const bMap = Object.fromEntries(bookingCounts.map((b) => [b._id, b.count]));
    const sMap = Object.fromEntries(scanCounts.map((s) => [s._id, s.count]));
    rows = users.map((u) => ({
      name: u.name,
      email: u.email,
      role: u.role,
      authProvider: u.authProvider,
      hasOpenSslKey: Boolean(u.keyGeneratedAt),
      bookings: bMap[u.email] || 0,
      qrScans: sMap[u.email] || 0,
      lastLoginAt: u.lastLoginAt,
    }));
    summary = {
      totalUsers: users.length,
      admins: users.filter((u) => u.role === 'admin').length,
      organizers: users.filter((u) => u.role === 'organizer').length,
      standardUsers: users.filter((u) => u.role === 'user').length,
      usersWithOpenSslKeys: users.filter((u) => Boolean(u.keyGeneratedAt)).length,
    };
  }

  const reportId = `RPT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const draft = { reportId, type, filters, summary, rows };
  const checksum = await computeReportChecksum(draft);

  const report = await Report.create({
    reportId,
    type,
    title: (title && title.trim()) || defaultTitle,
    filters,
    summary,
    rows,
    checksum,
    validated: true,
    generatedBy: user._id,
    generatedByEmail: user.email,
    generatedAt: new Date(),
  });

  return report;
}

async function validateReport(reportIdOrMongoId) {
  const isObjectId = /^[0-9a-fA-F]{24}$/.test(reportIdOrMongoId);
  const report = isObjectId
    ? await Report.findById(reportIdOrMongoId)
    : await Report.findOne({ reportId: reportIdOrMongoId });
  if (!report) {
    throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
  }
  const recomputed = await computeReportChecksum(report);
  const valid = safeEqualHex(recomputed, report.checksum);
  if (report.validated !== valid) {
    report.validated = valid;
    await report.save();
  }
  return {
    reportId: report.reportId,
    valid,
    storedChecksum: report.checksum,
    recomputedChecksum: recomputed,
    algorithm: 'OpenSSL SHA-256',
  };
}

async function listReports() {
  return Report.find().sort({ generatedAt: -1 }).limit(100);
}

async function getReport(id) {
  const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
  const report = isObjectId ? await Report.findById(id) : await Report.findOne({ reportId: id });
  if (!report) {
    throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
  }
  return report;
}

async function deleteReport(id) {
  const report = await getReport(id);
  await Report.deleteOne({ _id: report._id });
  return { deletedReportId: report.reportId };
}

module.exports = { generateReport, validateReport, listReports, getReport, deleteReport };

