import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayRange, toVietnam, validateBooking } from '../src/rules.js';

const at = (time, day = '2027-01-15') => new Date(`${day}T${time}:00+07:00`);
const now = at('08:00', '2027-01-10');
const booking = (changes = {}) => ({
  roomId: 'sen',
  title: 'Họp kế hoạch',
  organizer: 'Lan',
  startsAt: at('09:00').toISOString(),
  endsAt: at('10:00').toISOString(),
  ...changes,
});
const errorsOf = (changes) => Object.keys(validateBooking(booking(changes), now).errors);

test('lịch hợp lệ không có lỗi nào', () => {
  assert.deepEqual(errorsOf({}), []);
});

test('giờ kết thúc phải sau giờ bắt đầu', () => {
  assert.deepEqual(errorsOf({ endsAt: at('09:00').toISOString() }), ['endsAt']);
  assert.deepEqual(errorsOf({ endsAt: at('08:00').toISOString() }), ['endsAt']);
});

test('tối đa 4 giờ mỗi lần đặt', () => {
  assert.deepEqual(errorsOf({ endsAt: at('13:00').toISOString() }), []);
  assert.deepEqual(errorsOf({ endsAt: at('13:15').toISOString() }), ['endsAt']);
});

test('chỉ đặt trong giờ mở cửa 07:00-21:00 giờ Việt Nam', () => {
  assert.deepEqual(errorsOf({ startsAt: at('07:00').toISOString(), endsAt: at('08:00').toISOString() }), []);
  assert.deepEqual(errorsOf({ startsAt: at('06:45').toISOString(), endsAt: at('08:00').toISOString() }), ['startsAt']);
  assert.deepEqual(errorsOf({ startsAt: at('20:00').toISOString(), endsAt: at('21:00').toISOString() }), []);
  assert.deepEqual(errorsOf({ startsAt: at('20:00').toISOString(), endsAt: at('21:15').toISOString() }), ['endsAt']);
});

test('không đặt được giờ đã qua, giờ lẻ, hoặc giờ thiếu múi giờ', () => {
  assert.deepEqual(errorsOf({ startsAt: at('09:00', '2027-01-09').toISOString(), endsAt: at('10:00', '2027-01-09').toISOString() }), ['startsAt']);
  assert.deepEqual(errorsOf({ startsAt: at('09:07').toISOString() }), ['startsAt']);
  assert.deepEqual(errorsOf({ startsAt: '2027-01-15T09:00:00' }), ['startsAt']);
});

test('phòng, nội dung và người đặt phải hợp lệ', () => {
  assert.deepEqual(errorsOf({ roomId: 'khong-co', title: '  ', organizer: 'A' }), ['roomId', 'title', 'organizer']);
  assert.ok(Object.keys(validateBooking(undefined, now).errors).length > 0);
});

test('đổi giờ và ngày theo múi giờ Việt Nam', () => {
  assert.deepEqual(toVietnam(new Date('2027-01-14T18:30:00Z')), { day: '2027-01-15', minute: 90 });
  assert.equal(dayRange('2027-01-15').start.toISOString(), '2027-01-14T17:00:00.000Z');
  assert.equal(dayRange('2027-02-30'), null);
  assert.equal(dayRange('hôm nay'), null);
});
