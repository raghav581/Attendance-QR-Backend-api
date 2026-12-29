const Slot = require('../../models/Slot');
const SlotBooking = require('../../models/SlotBooking');
const { AppError } = require('../../utils/errors');
const {
  isValidDateString,
  validateSlotTimeRange,
  normalizeSlotId,
} = require('../../utils/validators');

function validateSlotInput({ slotId, title, date, startTime, endTime, capacity }, isUpdate = false) {
  if (!isUpdate || slotId !== undefined) {
    const normalized = normalizeSlotId(slotId);
    if (!normalized || normalized.length < 3 || normalized.length > 40) {
      throw new AppError('Slot ID must be 3 to 40 characters (letters, numbers, hyphens).', 400, 'INVALID_SLOT_ID');
    }
  }
  if (!isUpdate || title !== undefined) {
    if (!title || typeof title !== 'string' || title.trim().length < 2) {
      throw new AppError('Slot title must be at least 2 characters.', 400, 'INVALID_TITLE');
    }
  }
  if (!isUpdate || date !== undefined) {
    if (!isValidDateString(date)) {
      throw new AppError('Date must be in YYYY-MM-DD format.', 400, 'INVALID_DATE');
    }
  }
  if (!isUpdate || (startTime !== undefined && endTime !== undefined)) {
    if (!validateSlotTimeRange(startTime, endTime)) {
      throw new AppError('Start time and end time must be HH:mm, with end time after start time.', 400, 'INVALID_TIME_RANGE');
    }
  }
  if (capacity !== undefined) {
    const cap = Number(capacity);
    if (Number.isNaN(cap) || cap < 1 || cap > 10000) {
      throw new AppError('Capacity must be a number between 1 and 10000.', 400, 'INVALID_CAPACITY');
    }
  }
}

async function generateUniqueSlotId(date) {
  const compactDate = (date || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const candidate = `SLOT-${compactDate}-${randomSuffix}`;
  const exists = await Slot.exists({ slotId: candidate });
  if (exists) {
    return `SLOT-${compactDate}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }
  return candidate;
}

async function createSlot(data, user) {
  const slotId = data.slotId ? normalizeSlotId(data.slotId) : await generateUniqueSlotId(data.date);
  validateSlotInput({ ...data, slotId }, false);

  const existing = await Slot.findOne({ slotId });
  if (existing) {
    throw new AppError(`Slot ID "${slotId}" already exists. Slot IDs must be unique.`, 409, 'DUPLICATE_SLOT_ID');
  }

  const slot = await Slot.create({
    slotId,
    title: data.title.trim(),
    description: typeof data.description === 'string' ? data.description.trim() : '',
    date: data.date.trim(),
    startTime: data.startTime.trim(),
    endTime: data.endTime.trim(),
    location: typeof data.location === 'string' && data.location.trim() ? data.location.trim() : 'Main Hall',
    capacity: Number(data.capacity) || 50,
    status: ['scheduled', 'active', 'completed', 'cancelled'].includes(data.status)
      ? data.status
      : 'active',
    createdBy: user._id,
    createdByEmail: user.email,
  });

  return slot.toSafeJSON();
}

async function validateSlotByCode(slotId, date, time) {
  const normalized = normalizeSlotId(slotId);
  if (!normalized) {
    return { valid: false, reason: 'Slot ID is required.' };
  }
  const slot = await Slot.findOne({ slotId: normalized });
  if (!slot) {
    return { valid: false, reason: `Slot "${normalized}" does not exist.` };
  }
  if (slot.status === 'cancelled') {
    return { valid: false, reason: `Slot "${normalized}" has been cancelled.` };
  }
  if (date && slot.date !== date) {
    return { valid: false, reason: `Slot date mismatch. Expected ${slot.date}, received ${date}.` };
  }
  if (time && (time < slot.startTime || time > slot.endTime)) {
    return {
      valid: false,
      reason: `Outside slot window (${slot.startTime}–${slot.endTime}). Provided time: ${time}.`,
    };
  }
  return { valid: true, slot: slot.toSafeJSON() };
}

async function listSlots(query = {}) {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.date) filter.date = query.date;
  if (query.search) {
    const regex = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ slotId: regex }, { title: regex }, { location: regex }];
  }
  const slots = await Slot.find(filter).sort({ date: -1, startTime: 1, createdAt: -1 });
  return slots.map((s) => s.toSafeJSON());
}

async function getSlotByIdOrCode(identifier) {
  const isObjectId = /^[0-9a-fA-F]{24}$/.test(identifier);
  const slot = isObjectId
    ? await Slot.findById(identifier)
    : await Slot.findOne({ slotId: normalizeSlotId(identifier) });
  if (!slot) {
    throw new AppError('Slot not found.', 404, 'SLOT_NOT_FOUND');
  }
  return slot;
}

async function updateSlot(identifier, data) {
  const slot = await getSlotByIdOrCode(identifier);
  const nextStart = data.startTime ?? slot.startTime;
  const nextEnd = data.endTime ?? slot.endTime;
  validateSlotInput(
    {
      slotId: data.slotId,
      title: data.title,
      date: data.date,
      startTime: nextStart,
      endTime: nextEnd,
      capacity: data.capacity,
    },
    true
  );

  if (data.slotId) {
    const normalized = normalizeSlotId(data.slotId);
    if (normalized !== slot.slotId) {
      const dup = await Slot.findOne({ slotId: normalized });
      if (dup) {
        throw new AppError(`Slot ID "${normalized}" already exists.`, 409, 'DUPLICATE_SLOT_ID');
      }
      slot.slotId = normalized;
    }
  }
  if (data.title !== undefined) slot.title = data.title.trim();
  if (data.description !== undefined) slot.description = String(data.description).trim();
  if (data.date !== undefined) slot.date = data.date.trim();
  slot.startTime = nextStart;
  slot.endTime = nextEnd;
  if (data.location !== undefined) slot.location = String(data.location).trim() || 'Main Hall';
  if (data.capacity !== undefined) slot.capacity = Math.max(slot.bookedCount, Number(data.capacity));
  if (['scheduled', 'active', 'completed', 'cancelled'].includes(data.status)) {
    slot.status = data.status;
  }

  await slot.save();
  return slot.toSafeJSON();
}

async function deleteSlot(identifier) {
  const slot = await getSlotByIdOrCode(identifier);
  await SlotBooking.deleteMany({ slot: slot._id });
  await Slot.deleteOne({ _id: slot._id });
  return { deletedSlotId: slot.slotId };
}

module.exports = {
  createSlot,
  validateSlotByCode,
  listSlots,
  getSlotByIdOrCode,
  updateSlot,
  deleteSlot,
};

