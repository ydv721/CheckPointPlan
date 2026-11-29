const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function formatDateLabel(value: string, invalidFallback = value): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = dateOnly
    ? (() => {
        const [year, month, day] = value.split("-").map(Number);
        return new Date(year, month - 1, day);
      })()
    : new Date(value);

  if (Number.isNaN(date.getTime())) return invalidFallback;

  return `${date.getFullYear()} ${date.getMonth() + 1} ${date.getDate()} ${WEEKDAYS[date.getDay()]}`;
}

export function shiftDate(value: string, amount: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return getLocalDateString(new Date(year, month - 1, day + amount));
}
