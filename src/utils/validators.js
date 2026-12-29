const isValidEmail = (email) =>
  typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

const isValidDateString = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());

const isValidTimeString = (value) =>
  typeof value === 'string' && /^\d{2}:\d{2}$/.test(value.trim());

const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

const normalizeSlotId = (slotId) =>
  typeof slotId === 'string' ? slotId.trim().toUpperCase().replace(/\s+/g, '-') : '';

const validateSlotTimeRange = (startTime, endTime) => {
  if (!isValidTimeString(startTime) || !isValidTimeString(endTime)) return false;
  return startTime < endTime;
};

module.exports = {
  isValidEmail,
  isValidDateString,
  isValidTimeString,
  normalizeEmail,
  normalizeSlotId,
  validateSlotTimeRange,
};

