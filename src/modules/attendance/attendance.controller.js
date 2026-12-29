const attendanceService = require('./attendance.service');
const { asyncHandler } = require('../../utils/errors');

const list = asyncHandler(async (req, res) => {
  const records = await attendanceService.listAttendance(req.query, req.user);
  res.json({
    success: true,
    count: records.length,
    data: records,
  });
});

const validate = asyncHandler(async (req, res) => {
  const result = await attendanceService.validateAttendance(
    req.body.slotId || req.query.slotId,
    req.user
  );
  res.json({
    success: true,
    data: result,
  });
});

module.exports = { list, validate };

