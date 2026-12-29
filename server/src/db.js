import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

export function createPool(connectionString) {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
  // Mất kết nối lúc rảnh (ví dụ DB restart) không được làm sập process.
  pool.on('error', (error) => console.error('Kết nối PostgreSQL lỗi:', error.message));
  return pool;
}

// Chạy các file .sql chưa từng chạy, theo thứ tự tên. Khóa để 2 instance không chạy cùng lúc.
export async function migrate(pool) {
  const folder = new URL('../migrations/', import.meta.url);
  const files = (await readdir(folder)).filter((name) => name.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(20261229)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));
    for (const name of files.filter((file) => !done.has(file))) {
      const sql = await readFile(new URL(name, folder), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
        console.log(`Đã chạy migration ${name}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(20261229)').catch(() => {});
    client.release();
  }
}
