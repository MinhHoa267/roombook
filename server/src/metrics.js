import client from 'prom-client';

export function createMetrics(pool) {
  const register = new client.Registry();
  client.collectDefaultMetrics({ register });

  const requests = new client.Counter({
    name: 'http_requests_total',
    help: 'Số request đã xử lý',
    labelNames: ['method', 'route', 'status'],
    registers: [register],
  });
  const duration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Thời gian xử lý request (giây)',
    labelNames: ['method', 'route'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register],
  });
  const created = new client.Counter({
    name: 'roombook_bookings_created_total',
    help: 'Số lịch đặt thành công',
    labelNames: ['room'],
    registers: [register],
  });
  const conflicts = new client.Counter({
    name: 'roombook_booking_conflicts_total',
    help: 'Số lần bị từ chối vì trùng giờ',
    labelNames: ['room'],
    registers: [register],
  });
  const cancelled = new client.Counter({
    name: 'roombook_bookings_cancelled_total',
    help: 'Số lịch bị hủy',
    registers: [register],
  });

  const dbUp = new client.Gauge({
    name: 'roombook_db_up',
    help: '1 = app hỏi được PostgreSQL, 0 = không',
    registers: [register],
  });
  // Đọc từ DB mỗi lần Prometheus tới lấy số liệu. Hai instance trả cùng một số nên dashboard dùng max().
  new client.Gauge({
    name: 'roombook_bookings_upcoming',
    help: 'Số lịch chưa kết thúc',
    registers: [register],
    async collect() {
      try {
        const { rows } = await pool.query('SELECT count(*)::int AS n FROM bookings WHERE ends_at > now()');
        this.set(rows[0].n);
        dbUp.set(1);
      } catch {
        dbUp.set(0);
      }
    },
  });

  return { register, requests, duration, created, conflicts, cancelled };
}
