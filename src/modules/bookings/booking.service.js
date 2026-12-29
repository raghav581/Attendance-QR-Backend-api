const Slot = require('../../models/Slot');
const SlotBooking = require('../../models/SlotBooking');
const { AppError } = require('../../utils/errors');
const { normalizeSlotId } = require('../../utils/validators');

async function validateBooking(slotId, user) {
  const normalized = normalizeSlotId(slotId);
  const slot = await Slot.findOne({ slotId: normalized });
  if (!slot) {
    throw new AppError(`Slot "${normalized}" not found.`, 404, 'SLOT_NOT_FOUND');
  }
  if (slot.status === 'cancelled' || slot.status === 'completed') {
    throw new AppError(`Slot "${normalized}" is ${slot.status} and cannot be booked.`, 400, 'SLOT_UNAVAILABLE');
  }
  if (slot.bookedCount >= slot.capacity) {
    throw new AppError(`Slot "${normalized}" is already full.`, 409, 'SLOT_FULL');
  }
  const existing = await SlotBooking.findOne({ slot: slot._id, user: user._id });
  if (existing && existing.status !== 'cancelled') {
    throw new AppError(`You already have a booking for slot "${normalized}".`, 409, 'ALREADY_BOOKED');
  }
  return { slot, existing };
}

async function bookSlot({ slotId, notes }, user) {
  const { slot, existing } = await validateBooking(slotId, user);

  let booking;
  if (existing && existing.status === 'cancelled') {
    existing.status = 'confirmed';
    existing.notes = notes || '';
    existing.bookedAt = new Date();
    booking = await existing.save();
  } else {
    booking = await SlotBooking.create({
      slot: slot._id,
      slotId: slot.slotId,
      user: user._id,
      userEmail: user.email,
      userName: user.name,
      status: 'confirmed',
      notes: typeof notes === 'string' ? notes.trim() : '',
    });
  }

  slot.bookedCount += 1;
  await slot.save();

  return booking;
}

async function listBookings(query = {}, user) {
  const filter = {};
  if (query.slotId) filter.slotId = normalizeSlotId(query.slotId);
  if (query.status) filter.status = query.status;
  if (query.mine === 'true' || user.role === 'user') {
    filter.user = user._id;
  }
  return SlotBooking.find(filter)
    .populate('slot', 'slotId title date startTime endTime location status')
    .sort({ bookedAt: -1 });
}

async function cancelBooking(bookingId, user) {
  const booking = await SlotBooking.findById(bookingId);
  if (!booking) {
    throw new AppError('Booking not found.', 404, 'BOOKING_NOT_FOUND');
  }
  if (booking.user.toString() !== user._id.toString() && user.role === 'user') {
    throw new AppError('You can only cancel your own bookings.', 403, 'FORBIDDEN');
  }
  if (booking.status === 'cancelled') {
    return booking;
  }
  booking.status = 'cancelled';
  await booking.save();

  const slot = await Slot.findById(booking.slot);
  if (slot && slot.bookedCount > 0) {
    slot.bookedCount -= 1;
    await slot.save();
  }
  return booking;
}

module.exports = { validateBooking, bookSlot, listBookings, cancelBooking };

