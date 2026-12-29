// Mọi giờ trên màn hình là giờ Việt Nam (UTC+7), dù người xem đang ở múi giờ nào.
const VN = 7 * 3600_000;

export const OPEN = 7 * 60;
export const CLOSE = 21 * 60;

export const vnDay = (date = new Date()) => new Date(new Date(date).getTime() + VN).toISOString().slice(0, 10);
export const vnMinute = (date = new Date()) => {
  const d = new Date(new Date(date).getTime() + VN);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
export const clock = (minute) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const toIso = (day, minute) => new Date(`${day}T${clock(minute)}:00+07:00`).toISOString();
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const longDay = (day) =>
  new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
export const slots = (from, to) => Array.from({ length: (to - from) / 15 + 1 }, (_, i) => from + i * 15);
