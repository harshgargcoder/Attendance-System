function toMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const parts = hhmm.trim().split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Calculates overtime in WHOLE HOURS only (60m, 120m, 180m...)
 * after the standard shift end time (default 17:30).
 * Staff (category 'S') are NOT eligible for overtime (returns 0).
 */
export function calculateOvertimeMinutes(exitTime, shiftEnd = '17:30', category = 'W') {
  if (String(category || 'W').toUpperCase() === 'S') return 0;
  const exitMins = toMinutes(exitTime);
  const endMins = toMinutes(shiftEnd);
  if (exitMins === null || endMins === null || exitMins <= endMins) return 0;
  const extra = exitMins - endMins;
  return Math.floor(extra / 60) * 60;
}

/**
 * Formats overtime minutes into whole-hour text:
 * <60 -> "0 hours", 60 -> "1 hour", 120 -> "2 hours"
 */
export function formatOvertimeLabel(otMinutes) {
  const hrs = Math.floor(Number(otMinutes || 0) / 60);
  if (hrs <= 0) return '0 hours';
  return `${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
}
