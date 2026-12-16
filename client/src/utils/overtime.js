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
 * Calculates overtime in 30-minute increments (30m, 60m, 90m, 120m...)
 * after the standard shift end time (default 17:30).
 */
export function calculateOvertimeMinutes(exitTime, shiftEnd = '17:30') {
  const exitMins = toMinutes(exitTime);
  const endMins = toMinutes(shiftEnd);
  if (exitMins === null || endMins === null || exitMins <= endMins) return 0;
  const extra = exitMins - endMins;
  return Math.floor(extra / 30) * 30;
}

/**
 * Formats overtime minutes into readable 30-minute slab text:
 * 30 -> "30 minutes", 60 -> "1 hour", 90 -> "1 hour 30 minutes", 120 -> "2 hours"
 */
export function formatOvertimeLabel(otMinutes) {
  if (!otMinutes || otMinutes <= 0) return '0 min';
  const hrs = Math.floor(otMinutes / 60);
  const mins = otMinutes % 60;
  const hrPart = hrs > 0 ? `${hrs} ${hrs === 1 ? 'hour' : 'hours'}` : '';
  const minPart = mins > 0 ? `${mins} minutes` : '';
  return [hrPart, minPart].filter(Boolean).join(' ');
}
