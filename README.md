# RoomBook

Hệ thống đặt phòng họp: xem phòng trống theo giờ, đặt, sửa, hủy lịch. Hai người không thể đặt trùng giờ một phòng.

- Website: https://room.storyverse.io.vn
- Dashboard: https://room.storyverse.io.vn/grafana/

Bài Final môn Intro to DevOps, tập trung vào vận hành: deploy tự động, tự quay lui, giám sát và cảnh báo.

## Kiến trúc

```mermaid
flowchart LR
  U[Người dùng] -->|HTTPS 443| N[Nginx trên VPS]
  N -->|file tĩnh| W[/var/www/roombook/current/]
  N -->|/api| A1[api-1 :5101]
  N -->|/api| A2[api-2 :5102]
  N -->|/grafana| G[Grafana]
  A1 --> D[(PostgreSQL)]
  A2 --> D
  P[Prometheus] -->|/metrics| A1
  P -->|/metrics| A2
  P --> E[node-exporter]
  G --> P
  P --> M[Alertmanager] --> T[Telegram]
  H[GitHub Actions] -->|đẩy image| R[ghcr.io]
  H -->|SSH: deploy commit| V[lệnh roombook trên VPS]
  R --> V
  H --> T
```

Từ internet chỉ vào được cổng SSH, 80 và 443. App và Grafana chỉ nghe `127.0.0.1`. PostgreSQL, Prometheus, Alertmanager, node-exporter không mở cổng nào ra khỏi mạng Docker.

| Phần | Công nghệ |
|---|---|
| Giao diện | React, Vite, Nginx serve file tĩnh |
| Server | Node.js 22, Express 5 |
| Database | PostgreSQL 16 |
| Chạy app | Docker Compose, systemd bật khi VPS khởi động |
| CI/CD | GitHub Actions, GitHub Container Registry |
| Giám sát | Prometheus, Grafana, Alertmanager, node-exporter |

## API

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| GET | `/api/bookings?date=YYYY-MM-DD` | Lịch trong ngày; bỏ `date` thì trả các lịch sắp tới |
| GET | `/api/bookings/:id` | Chi tiết |
| POST | `/api/bookings` | Đặt (cần mã) |
| PUT | `/api/bookings/:id` | Sửa (cần mã) |
| DELETE | `/api/bookings/:id` | Hủy (cần mã) |
| GET | `/api/rooms` | Danh sách phòng |
| GET | `/api/health` | Sức khỏe app, database và phiên bản đang chạy |

Mã truy cập gửi trong header `x-access-key`. Trùng giờ trả `409`, dữ liệu sai trả `400` kèm lỗi từng ô.

Luật: 07:00-21:00 giờ Việt Nam, chẵn 15 phút, tối đa 4 giờ, không đặt giờ đã qua.

## Chạy trên máy cá nhân

Cần Node 22 và Docker.

```bash
docker run -d --name roombook-dev -e POSTGRES_PASSWORD=dev -p 127.0.0.1:5432:5432 postgres:16-alpine
cd server && npm ci && npm test

# Linux, macOS, Git Bash
DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres ACCESS_KEY=dev npm run dev
```

```powershell
# Windows PowerShell
$env:DATABASE_URL="postgres://postgres:dev@localhost:5432/postgres"; $env:ACCESS_KEY="dev"; npm run dev
```

Cửa sổ thứ hai: `cd client`, `npm ci`, `npm run dev`, rồi mở http://localhost:5173.

## Pipeline

1. Mọi push và pull request: unit test, test API với PostgreSQL thật, test quy tắc cảnh báo, build thử image.
2. Push vào `main` và bước 1 xanh: build image gắn mã commit, đẩy lên `ghcr.io`, SSH vào VPS gọi `deploy <commit>`.
3. VPS thay từng app: rút khỏi Nginx, thay container, đợi `/api/health` trả đúng commit, đưa lại vào Nginx. Hỏng thì tự quay về bản trước và workflow đỏ.
4. Runner gọi website từ internet để kiểm tra đúng phiên bản.
5. Telegram nhận đúng một tin ✅ hoặc ❌.

Rollback: tab **Actions → Rollback → Run workflow**, hoặc `roombook rollback` trên VPS.

## Dựng lại hệ thống

Xem [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md). Xử lý sự cố: [docs/RUNBOOK.md](docs/RUNBOOK.md).

## Cấu trúc thư mục

```
client/       giao diện React
server/       API, luật đặt phòng, migration, test
compose.yml   2 app + PostgreSQL
ops/          script dựng VPS, lệnh vận hành, Nginx, systemd
monitoring/   Prometheus, Alertmanager, Grafana và dashboard
.github/      pipeline và rollback
```
