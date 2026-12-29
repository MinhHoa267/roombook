# Runbook

Mở đầu mọi sự cố: SSH vào VPS, chạy `roombook status`.

| Cảnh báo | Nghĩa là | Kiểm tra | Xử lý |
|---|---|---|---|
| **AppDown** | Cả hai app chết quá 1 phút | `docker ps -a`, `docker logs --tail 50 roombook-api-1-1` | Vừa deploy xong: `roombook rollback`. Không thì `systemctl restart roombook` |
| **OneInstanceDown** | Một app chết quá 3 phút, website vẫn chạy | `docker logs --tail 50 roombook-api-1-1` (hoặc `api-2-1`) | `docker restart roombook-api-1-1` |
| **DatabaseDown** | App không hỏi được PostgreSQL | `docker logs --tail 50 roombook-db-1`, `df -h /` | Đầy đĩa thì dọn trước. Sau đó `docker restart roombook-db-1` |
| **HighErrorRate** | Trên 5% request lỗi 5xx | `roombook logs` | Bắt đầu ngay sau deploy: `roombook rollback` |
| **SlowResponses** | 5% request chậm nhất mất trên 1 giây | `docker stats --no-stream`, dashboard Ứng dụng | Xem CPU, RAM trước rồi mới nghi code |
| **HighCpu** | CPU trên 80% suốt 5 phút | `top -o %CPU` | Xác định tiến trình. Cẩn thận: VPS còn website khác |
| **HighMemory** | RAM trên 90% suốt 5 phút | `docker stats --no-stream`, `free -h` | Khởi động lại đúng container đang phình |
| **DiskAlmostFull** | Đĩa trên 85% | `docker system df`, `du -xh / --max-depth=2 \| sort -h \| tail` | `docker image prune`. Không chạy lệnh prune có `--volumes`: dữ liệu nằm trong volume |
| **NodeExporterDown** | Mất số liệu máy chủ | `docker logs --tail 50 roombook-monitoring-node-exporter-1` | `docker restart roombook-monitoring-node-exporter-1` |

## Khi nào báo người khác

- AppDown hoặc DatabaseDown quá 15 phút chưa xử lý được.
- Nghi mất dữ liệu: dừng lại, chạy `roombook backup` giữ hiện trạng, rồi mới bàn khôi phục.
- Không SSH được: dùng Console (VNC) trên trang quản lý của iNET.

## Khôi phục database

```bash
ls -lh /var/backups/roombook
roombook restore /var/backups/roombook/TEN_FILE.sql.gz
```

Lệnh hỏi xác nhận, tự backup hiện trạng trước, và khôi phục trong một transaction.

## Rollback và migration

Rollback đổi code, **không** đảo ngược thay đổi cấu trúc bảng. Vì vậy migration mới phải để bản code cũ vẫn chạy được: thêm cột trước, xóa cột ở lần deploy sau.

## Giám sát không thấy được gì

Cả VPS sập thì Prometheus sập theo và không có tin nào. Cần thêm một dịch vụ bên ngoài gọi `https://room.storyverse.io.vn/api/health` mỗi vài phút.
