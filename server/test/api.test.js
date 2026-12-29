// Test tích hợp: gọi API thật với PostgreSQL thật. Cần biến TEST_DATABASE_URL trỏ tới database chỉ dùng để test.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { createPool, migrate } from '../src/db.js';

if (!process.env.TEST_DATABASE_URL) throw new Error('Thiếu TEST_DATABASE_URL');

const pool = createPool(process.env.TEST_DATABASE_URL);
const key = 'khoa-de-test';
let server;
let base;

const day = new Date(Date.now() + 31 * 3600_000 + 24 * 3600_000).toISOString().slice(0, 10);
const booking = (from, to, changes = {}) => ({
  roomId: 'sen', title: 'Họp kế hoạch', organizer: 'Lan',
  startsAt: `${day}T${from}:00+07:00`, endsAt: `${day}T${to}:00+07:00`, ...changes,
});
const call = async (method, path, body, headers = { 'x-access-key': key }) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
};

before(async () => {
  await migrate(pool);
  await migrate(pool); // chạy lần hai phải không làm gì
  server = createApp({ pool, accessKey: key, version: 'test' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => pool.query('TRUNCATE bookings'));
after(async () => {
  server.closeAllConnections();
  server.close();
  await pool.end();
});

test('đủ 5 thao tác CRUD', async () => {
  const created = await call('POST', '/api/bookings', booking('09:00', '10:00'));
  assert.equal(created.status, 201);
  const path = `/api/bookings/${created.body.id}`;
  assert.equal((await call('GET', path)).body.title, 'Họp kế hoạch');
  assert.equal((await call('GET', `/api/bookings?date=${day}`)).body.length, 1);
  assert.equal((await call('PUT', path, booking('09:00', '11:00', { title: 'Họp dài hơn' }))).body.title, 'Họp dài hơn');
  assert.equal((await call('DELETE', path)).status, 204);
  assert.equal((await call('GET', path)).status, 404);
});

test('trùng giờ cùng phòng bị từ chối, nối tiếp hoặc khác phòng thì được', async () => {
  const first = await call('POST', '/api/bookings', booking('09:00', '10:00'));
  assert.equal((await call('POST', '/api/bookings', booking('09:30', '10:30'))).status, 409);
  const next = await call('POST', '/api/bookings', booking('10:00', '11:00'));
  assert.equal(next.status, 201);
  assert.equal((await call('POST', '/api/bookings', booking('09:30', '10:30', { roomId: 'mai' }))).status, 201);
  assert.equal((await call('PUT', `/api/bookings/${next.body.id}`, booking('09:45', '11:00'))).status, 409);
  assert.equal((await call('PUT', `/api/bookings/${first.body.id}`, booking('09:00', '09:45'))).status, 200);
});

test('20 người bấm đặt cùng lúc thì đúng 1 người được', async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => call('POST', '/api/bookings', booking('14:00', '15:00'))));
  const codes = results.map((r) => r.status);
  assert.equal(codes.filter((c) => c === 201).length, 1);
  assert.equal(codes.filter((c) => c === 409).length, 19);
});

test('thiếu khóa, dữ liệu sai, id lạ và JSON hỏng đều trả lỗi gọn gàng', async () => {
  assert.equal((await call('POST', '/api/bookings', booking('09:00', '10:00'), {})).status, 401);
  assert.equal((await call('DELETE', '/api/bookings/1', undefined, { 'x-access-key': 'sai' })).status, 401);
  const invalid = await call('POST', '/api/bookings', booking('10:00', '09:00'));
  assert.equal(invalid.status, 400);
  assert.ok(invalid.body.fields.endsAt);
  assert.equal((await call('GET', '/api/bookings/abc')).status, 404);
  assert.equal((await call('GET', '/api/bookings?date=abc')).status, 400);
  const broken = await fetch(`${base}/api/bookings`, { method: 'POST', body: '{', headers: { 'content-type': 'application/json', 'x-access-key': key } });
  assert.equal(broken.status, 400);
});

test('health và metrics', async () => {
  assert.deepEqual((await call('GET', '/api/health')).body, { status: 'ok', database: 'ok', version: 'test' });
  const { body } = await call('GET', '/metrics');
  assert.match(body, /http_requests_total\{method="GET",route="\/api\/bookings\/:id",status="404"\}/);
  assert.match(body, /roombook_booking_conflicts_total\{room="sen"\} [1-9]/);
  assert.match(body, /roombook_db_up 1/);
});
