/**
 * Parse a date string (YYYY-MM-DD) and a bestTimeToPost string like "17:30 Europe/London"
 * into an exact UTC Date object, accurately handling DST for any IANA timezone.
 */
export function parseBestTimeToPost(dateStr, bestTimeStr) {
  if (!dateStr || !bestTimeStr) return null;
  const dateMatch = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;

  const timeMatch = String(bestTimeStr).trim().match(/^(\d{1,2}):(\d{2})(?:\s+([A-Za-z0-9_/+.-]+))?$/);
  if (!timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const timeZone = timeMatch[3] || 'Europe/London';

  // Start with a UTC guess equal to the wall-clock time, then refine using Intl.DateTimeFormat.
  // Two iterations guarantee exact conversion even across DST transition boundaries.
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utcMs = targetWallMs;

  const dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });

  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(
      dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value])
    );
    const renderedWallMs = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
      0
    );
    const diff = targetWallMs - renderedWallMs;
    if (diff === 0) break;
    utcMs += diff;
  }

  return new Date(utcMs);
}

/**
 * Return today's YYYY-MM-DD in the given IANA timezone (default Europe/London).
 */
export function getTodayInTimeZone(timeZone = 'Europe/London', now = new Date()) {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return dtf.format(now);
}
