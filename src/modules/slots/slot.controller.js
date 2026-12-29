const slotService = require('./slot.service');
const { asyncHandler } = require('../../utils/errors');

const create = asyncHandler(async (req, res) => {
  const slot = await slotService.createSlot(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Slot created successfully.',
    data: slot,
  });
});

const validate = asyncHandler(async (req, res) => {
  const { slotId, date, time } = req.body;
  const result = await slotService.validateSlotByCode(slotId, date, time);
  res.json({
    success: result.valid,
    data: result,
  });
});

const list = asyncHandler(async (req, res) => {
  const slots = await slotService.listSlots(req.query);
  res.json({
    success: true,
    count: slots.length,
    data: slots,
  });
});

const getOne = asyncHandler(async (req, res) => {
  const slot = await slotService.getSlotByIdOrCode(req.params.id);
  res.json({
    success: true,
    data: slot.toSafeJSON(),
  });
});

const update = asyncHandler(async (req, res) => {
  const slot = await slotService.updateSlot(req.params.id, req.body);
  res.json({
    success: true,
    message: 'Slot updated.',
    data: slot,
  });
});

const remove = asyncHandler(async (req, res) => {
  const result = await slotService.deleteSlot(req.params.id);
  res.json({
    success: true,
    message: 'Slot deleted.',
    data: result,
  });
});

module.exports = { create, validate, list, getOne, update, remove };

