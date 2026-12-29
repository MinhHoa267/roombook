// Luật đặt phòng. Toàn hàm thuần (không đụng DB, không đụng mạng) nên unit test rất nhanh.

export const ROOMS = [
  { id: 'sen', name: 'Phòng Sen', capacity: 6 },
  { id: 'cuc', name: 'Phòng Cúc', capacity: 10 },
  { id: 'mai', name: 'Phòng Mai', capacity: 16 },
  { id: 'truc', name: 'Phòng Trúc', capacity: 30 },
];

export const OPEN_MINUTE = 7 * 60; // 07:00
export const CLOSE_MINUTE = 21 * 60; // 21:00
export const STEP_MINUTES = 15;
export const MAX_MINUTES = 4 * 60;

const MINUTE = 60_000;
const VN_OFFSET = 7 * 60 * MINUTE; // Việt Nam luôn là UTC+7, không có giờ mùa hè

// Đổi một thời điểm sang { day: '2026-12-29', minute: 540 } theo giờ Việt Nam.
export function toVietnam(date) {
  const shifted = new Date(date.getTime() + VN_OFFSET);
  return {
    day: shifted.toISOString().slice(0, 10),
    minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

// '2026-12-29' -> thời điểm đầu ngày và cuối ngày theo giờ Việt Nam. Sai định dạng trả về null.
export function dayRange(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) return null;
  const start = new Date(`${day}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime()) || toVietnam(start).day !== day) return null;
  return { start, end: new Date(start.getTime() + 24 * 60 * MINUTE) };
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Bắt buộc có múi giờ (Z hoặc +07:00) để không phụ thuộc giờ của máy chủ.
function instant(value) {
  if (typeof value !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Trả về { errors, value }. errors rỗng nghĩa là hợp lệ.
export function validateBooking(input, now = new Date()) {
  const errors = {};
  const value = {
    roomId: text(input?.roomId),
    title: text(input?.title),
    organizer: text(input?.organizer),
    startsAt: instant(input?.startsAt),
    endsAt: instant(input?.endsAt),
  };

  if (!ROOMS.some((room) => room.id === value.roomId)) errors.roomId = 'Hãy chọn một phòng có trong danh sách.';
  if (value.title.length < 3 || value.title.length > 100) errors.title = 'Nội dung họp cần từ 3 đến 100 ký tự.';
  if (value.organizer.length < 2 || value.organizer.length > 60) errors.organizer = 'Tên người đặt cần từ 2 đến 60 ký tự.';
  if (!value.startsAt) errors.startsAt = 'Giờ bắt đầu không hợp lệ.';
  if (!value.endsAt) errors.endsAt = 'Giờ kết thúc không hợp lệ.';
  if (errors.startsAt || errors.endsAt) return { errors, value };

  const start = toVietnam(value.startsAt);
  const end = toVietnam(value.endsAt);
  const minutes = (value.endsAt - value.startsAt) / MINUTE;
  const onGrid = (date) => date.getTime() % (STEP_MINUTES * MINUTE) === 0;

  if (!onGrid(value.startsAt)) errors.startsAt = 'Giờ bắt đầu phải chẵn 15 phút.';
  else if (value.startsAt < now) errors.startsAt = 'Không đặt được giờ đã qua.';
  else if (start.minute < OPEN_MINUTE) errors.startsAt = 'Phòng mở cửa từ 07:00.';

  if (!onGrid(value.endsAt)) errors.endsAt = 'Giờ kết thúc phải chẵn 15 phút.';
  else if (minutes <= 0) errors.endsAt = 'Giờ kết thúc phải sau giờ bắt đầu.';
  else if (start.day !== end.day || end.minute > CLOSE_MINUTE) errors.endsAt = 'Phòng đóng cửa lúc 21:00.';
  else if (minutes > MAX_MINUTES) errors.endsAt = 'Mỗi lần đặt tối đa 4 giờ.';

  return { errors, value };
}
