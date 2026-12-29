import { createApp } from './app.js';
import { createPool, migrate } from './db.js';

const { DATABASE_URL, ACCESS_KEY, PORT = '5000', HOST = '0.0.0.0', APP_VERSION } = process.env;

if (!DATABASE_URL || !ACCESS_KEY) {
  console.error('Thiếu biến môi trường DATABASE_URL hoặc ACCESS_KEY.');
  process.exit(1);
}

const pool = createPool(DATABASE_URL);
await migrate(pool);

const server = createApp({ pool, accessKey: ACCESS_KEY, version: APP_VERSION }).listen(Number(PORT), HOST, (error) => {
  if (error) throw error;
  console.log(`RoomBook ${APP_VERSION ?? 'dev'} đang nghe ${HOST}:${PORT}`);
});
// Lâu hơn keepalive 60 giây của Nginx, để app không đóng kết nối ngay lúc Nginx đang gửi request.
server.keepAliveTimeout = 65_000;

// docker stop gửi SIGTERM: ngừng nhận request mới, làm nốt request đang dở rồi mới thoát.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    server.closeIdleConnections();
    setTimeout(() => process.exit(1), 8000).unref();
  });
}
