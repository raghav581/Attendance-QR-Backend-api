const reportService = require('./report.service');
const { asyncHandler } = require('../../utils/errors');

const generate = asyncHandler(async (req, res) => {
  const report = await reportService.generateReport(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Report generated and checksummed via OpenSSL.',
    data: report,
  });
});

const validate = asyncHandler(async (req, res) => {
  const result = await reportService.validateReport(req.params.id || req.body.reportId);
  res.json({
    success: result.valid,
    data: result,
  });
});

const list = asyncHandler(async (_req, res) => {
  const reports = await reportService.listReports();
  res.json({
    success: true,
    count: reports.length,
    data: reports,
  });
});

const getOne = asyncHandler(async (req, res) => {
  const report = await reportService.getReport(req.params.id);
  res.json({
    success: true,
    data: report,
  });
});

const remove = asyncHandler(async (req, res) => {
  const result = await reportService.deleteReport(req.params.id);
  res.json({
    success: true,
    message: 'Report deleted.',
    data: result,
  });
});

module.exports = { generate, validate, list, getOne, remove };

