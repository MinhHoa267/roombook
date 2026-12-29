import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { createMetrics } from './metrics.js';
import { ROOMS, dayRange, validateBooking } from './rules.js';

const COLUMNS = `id::int, room_id AS "roomId", title, organizer,
  starts_at AS "startsAt", ends_at AS "endsAt", created_at AS "createdAt"`;

const sha256 = (text) => createHash('sha256').update(text).digest();

export function createApp({ pool, accessKey, version = 'dev' }) {
  const app = express();
  const metrics = createMetrics(pool);
  app.disable('x-powered-by');

  // Nhãn route là mẫu đường dẫn (/api/bookings/:id), không phải đường dẫn thật,
  // nếu không mỗi id sẽ sinh một chuỗi số liệu mới và Prometheus phình bộ nhớ.
  app.use((req, res, next) => {
    if (req.path === '/metrics') return next();
    const stop = metrics.duration.startTimer();
    res.on('finish', () => {
      const route = req.route?.path ?? 'khac';
      metrics.requests.inc({ method: req.method, route, status: res.statusCode });
      stop({ method: req.method, route });
    });
    next();
  });

  // Nginx không chuyển tiếp /metrics, chỉ Prometheus trong mạng Docker gọi được.
  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', metrics.register.contentType).send(await metrics.register.metrics());
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'ok', version });
    } catch {
      res.status(503).json({ status: 'error', database: 'error', version });
    }
  });

  app.use(express.json({ limit: '10kb' }));

  const requireKey = (req, res, next) => {
    // So sánh bản băm cùng độ dài, thời gian so không phụ thuộc số ký tự đúng.
    if (timingSafeEqual(sha256(req.get('x-access-key') ?? ''), sha256(accessKey))) return next();
    res.status(401).json({ error: 'Mã truy cập chưa đúng.' });
  };

  const parseId = (req, res, next) => {
    if (/^[1-9]\d{0,8}$/.test(req.params.id)) return next();
    res.status(404).json({ error: 'Không tìm thấy lịch đặt này.' });
  };

  const parseBooking = (req, res, next) => {
    const { errors, value } = validateBooking(req.body);
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ error: 'Thông tin chưa hợp lệ.', fields: errors });
    }
    req.booking = value;
    next();
  };

  app.get('/api/rooms', (_req, res) => res.json(ROOMS));

  app.get('/api/access', requireKey, (_req, res) => res.status(204).end());

  app.get('/api/bookings', async (req, res) => {
    if (req.query.date === undefined) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM bookings WHERE ends_at > now() ORDER BY starts_at, room_id LIMIT 200`,
      );
      return res.json(rows);
    }
    const range = dayRange(req.query.date);
    if (!range) return res.status(400).json({ error: 'Ngày phải có dạng YYYY-MM-DD.' });
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM bookings WHERE starts_at >= $1 AND starts_at < $2 ORDER BY starts_at, room_id`,
      [range.start, range.end],
    );
    res.json(rows);
  });

  app.get('/api/bookings/:id', parseId, async (req, res) => {
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM bookings WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Không tìm thấy lịch đặt này.' });
    res.json(rows[0]);
  });

  app.post('/api/bookings', requireKey, parseBooking, async (req, res) => {
    const b = req.booking;
    const { rows } = await pool.query(
      `INSERT INTO bookings (room_id, title, organizer, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
      [b.roomId, b.title, b.organizer, b.startsAt, b.endsAt],
    );
    metrics.created.inc({ room: b.roomId });
    res.status(201).json(rows[0]);
  });

  app.put('/api/bookings/:id', requireKey, parseId, parseBooking, async (req, res) => {
    const b = req.booking;
    const { rows } = await pool.query(
      `UPDATE bookings SET room_id = $1, title = $2, organizer = $3, starts_at = $4, ends_at = $5, updated_at = now()
       WHERE id = $6 RETURNING ${COLUMNS}`,
      [b.roomId, b.title, b.organizer, b.startsAt, b.endsAt, req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Không tìm thấy lịch đặt này.' });
    res.json(rows[0]);
  });

  app.delete('/api/bookings/:id', requireKey, parseId, async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM bookings WHERE id = $1', [req.params.id]);
    if (rowCount === 0) return res.status(404).json({ error: 'Không tìm thấy lịch đặt này.' });
    metrics.cancelled.inc();
    res.status(204).end();
  });

  app.use((_req, res) => res.status(404).json({ error: 'Không có đường dẫn này.' }));

  // Express 5 tự chuyển lỗi của hàm async vào đây, nên một câu SQL lỗi không làm sập process.
  app.use((error, req, res, _next) => {
    // 23P01 = vi phạm ràng buộc EXCLUDE, tức là trùng giờ.
    if (error.code === '23P01') {
      metrics.conflicts.inc({ room: req.booking.roomId });
      return res.status(409).json({ error: 'Phòng này đã có người đặt trong khung giờ đó.' });
    }
    if (error.status >= 400 && error.status < 500) {
      return res.status(error.status).json({ error: 'Request không hợp lệ.' });
    }
    console.error(`${req.method} ${req.path}:`, error.message);
    res.status(500).json({ error: 'Máy chủ gặp lỗi, thử lại sau ít phút.' });
  });

  return app;
}
