/**
 * Shared identifiers and local-date helpers.
 * Date-only values are parsed in local time to avoid UTC date shifts.
 */

export function createId(): string {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function shiftLocalDate(value: string, amount: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return getLocalDateString(new Date(year, month - 1, day + amount));
}

export function formatDateLabel(value: string, invalidFallback = ""): string {
  const dateOnly = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let date: Date;

  if (dateOnly) {
    const [year, month, day] = dateOnly.slice(1).map(Number);
    if ([year, month, day].some(part => !part)) return invalidFallback;
    date = new Date(year, month - 1, day);
  } else {
    date = new Date(value);
  }

  if (Number.isNaN(date.getTime())) return invalidFallback;

  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getDay()];
  return `${date.getFullYear()} ${date.getMonth() + 1} ${date.getDate()} ${weekday}`;
}
