const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function formatDateLabel(value: string, invalidFallback = value): string {
  const dateParts = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateParts
    ? new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]))
    : new Date(value);

  if (Number.isNaN(date.getTime())) return invalidFallback;

  const year = dateParts ? Number(dateParts[1]) : date.getFullYear();
  const month = dateParts ? Number(dateParts[2]) : date.getMonth() + 1;
  const day = dateParts ? Number(dateParts[3]) : date.getDate();

  return `${year} ${month} ${day} ${WEEKDAYS[date.getDay()]}`;
}

export function shiftDate(value: string, amount: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return getLocalDateString(new Date(year, month - 1, day + amount));
}
