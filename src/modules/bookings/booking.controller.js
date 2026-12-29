const bookingService = require('./booking.service');
const { asyncHandler } = require('../../utils/errors');

const book = asyncHandler(async (req, res) => {
  const booking = await bookingService.bookSlot(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Slot booked successfully.',
    data: booking,
  });
});

const validate = asyncHandler(async (req, res) => {
  const { slot } = await bookingService.validateBooking(req.body.slotId, req.user);
  res.json({
    success: true,
    message: 'Slot is available for booking.',
    data: slot.toSafeJSON(),
  });
});

const list = asyncHandler(async (req, res) => {
  const bookings = await bookingService.listBookings(req.query, req.user);
  res.json({
    success: true,
    count: bookings.length,
    data: bookings,
  });
});

const cancel = asyncHandler(async (req, res) => {
  const booking = await bookingService.cancelBooking(req.params.id, req.user);
  res.json({
    success: true,
    message: 'Booking cancelled.',
    data: booking,
  });
});

module.exports = { book, validate, list, cancel };

