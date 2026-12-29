# Dựng RoomBook từ VPS Ubuntu

Các giá trị dưới đây dùng `room.storyverse.io.vn` và cổng SSH `24700`. Dựng ở nơi khác thì thay cho đúng.

Script không sửa website khác trên VPS: RoomBook dùng file Nginx, cổng, database và thư mục riêng.

## 1. DNS

Thêm bản ghi: loại `A`, host `room`, giá trị là IP của VPS. Không sửa các bản ghi đang có.

Nếu trang quản lý DNS có nút bật proxy hoặc bảo vệ cho từng bản ghi thì **tắt** cho `room`, để tên miền trỏ thẳng về VPS.

```powershell
nslookup room.storyverse.io.vn 8.8.8.8
```

Phải ra đúng IP của VPS rồi mới làm tiếp bước 4.

## 2. Khóa SSH cho GitHub Actions

Trên máy cá nhân, đứng **ngoài** thư mục `roombook`:

```powershell
ssh-keygen -t ed25519 -f roombook_deploy -C roombook-deploy
Get-Content roombook_deploy.pub
```

Hỏi passphrase thì nhấn Enter hai lần. File không có đuôi `.pub` là khóa bí mật.

## 3. Chép code lên VPS và điền cấu hình

```powershell
scp -P 24700 -r roombook root@IP_VPS:/root/
ssh -p 24700 root@IP_VPS
```

```bash
cd /root/roombook
cp ops/config.env.example ops/config.env
nano ops/config.env
```

## 4. Cài đặt

```bash
bash ops/setup-vps.sh
```

Nếu tường lửa đang tắt, script liệt kê các cổng sẽ bị đóng và hỏi trước khi bật. Cuối script in ra **ACCESS_KEY** và dòng **VPS_KNOWN_HOSTS**, lưu cả hai.

Mở cửa sổ khác thử SSH lại trước khi đóng cửa sổ này.

## 5. GitHub

Tạo repo trống tên `roombook`. Vào **Settings → Secrets and variables → Actions**.

| Secret | Giá trị |
|---|---|
| `VPS_HOST` | `room.storyverse.io.vn` |
| `VPS_PORT` | `24700` |
| `VPS_SSH_KEY` | Toàn bộ file `roombook_deploy` |
| `VPS_KNOWN_HOSTS` | Dòng script in ra ở bước 4 |
| `TELEGRAM_BOT_TOKEN` | Token của bot |
| `TELEGRAM_CHAT_ID` | Số chat id |

| `DISCORD_WEBHOOK_URL` | Không bắt buộc: webhook Discord |

Tab **Variables**: `DOMAIN` = `room.storyverse.io.vn`

Chép khóa bí mật vào clipboard: `Get-Content roombook_deploy -Raw | Set-Clipboard`

```powershell
cd roombook
git init -b main
git add .
git status      # không được thấy config.env hay roombook_deploy
git commit -m "RoomBook: ứng dụng và hạ tầng"
git remote add origin https://github.com/TEN_TAI_KHOAN/roombook.git
git push -u origin main
```

Tab **Actions** xanh, Telegram có tin ✅, website mở được là xong.

## 6. Giám sát

```bash
cd /root/roombook
bash ops/setup-monitoring.sh
roombook grafana-viewer
```

Vào `https://room.storyverse.io.vn/grafana/`, thư mục **RoomBook** có hai dashboard: *Ứng dụng* và *Máy chủ*.

### Gửi thêm vào Discord (không bắt buộc)

Trong server Discord: **Cài đặt kênh → Tích hợp → Webhook → Webhook mới → Sao chép URL**. URL này là bí mật như mật khẩu.

- Tin deploy: thêm secret `DISCORD_WEBHOOK_URL` trên GitHub.
- Tin cảnh báo: điền `DISCORD_WEBHOOK_URL` trong `ops/config.env` trên VPS rồi chạy lại `setup-monitoring.sh`.

## 7. Nghiệm thu

```bash
roombook status
roombook drill-stop     # đợi tin FIRING
roombook drill-start    # đợi tin RESOLVED
roombook backup
reboot                  # vài phút sau website và Grafana phải tự lên
```

## Thử tải

Chạy ngay trên VPS, gọi thẳng vào một app để không vướng giới hạn 10 request/giây của Nginx:

```bash
docker run --rm --network host node:22-alpine npx -y autocannon -c 20 -d 30 http://127.0.0.1:5101/api/bookings
```

Thử lúc vắng người dùng, và chụp dashboard trong lúc chạy.

## Đổi cấu hình sau này

Pipeline chỉ cập nhật ứng dụng. Khi sửa `ops/`, `compose.yml` hoặc `monitoring/`, chép code mới lên VPS rồi chạy lại `setup-vps.sh` hoặc `setup-monitoring.sh`. Mật khẩu và dữ liệu được giữ nguyên. Riêng `compose.yml` có hiệu lực ở lần deploy kế tiếp.
