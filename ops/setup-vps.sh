#!/usr/bin/env bash
# Dựng RoomBook trên VPS Ubuntu, sống chung với website đang có. Chạy lại nhiều lần được.
# Script chỉ thêm file của riêng RoomBook, không sửa cấu hình Nginx, database hay app khác.
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "LỖI: $*" >&2; exit 1; }
step() { echo; echo "=== $* ==="; }

[[ $EUID -eq 0 ]] || die "Hãy chạy bằng root."
[[ -f ops/config.env ]] || die "Chưa có ops/config.env. Chép từ ops/config.env.example rồi điền."
sed -i 's/\r$//' ops/config.env # file sửa trên Windows hay dính ký tự xuống dòng lạ
# shellcheck source=/dev/null
source ops/config.env

[[ "${DOMAIN:-}" =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || die "DOMAIN chưa đúng."
[[ "${EMAIL:-}" == *@*.* && "$EMAIL" != email-that* ]] || die "Chưa điền EMAIL."
[[ "${SSH_PORT:-}" =~ ^[0-9]+$ ]] || die "SSH_PORT phải là số."
[[ "${GITHUB_REPO:-}" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ && "$GITHUB_REPO" != ten-tai-khoan/* ]] || die "Chưa điền GITHUB_REPO."
ssh-keygen -l -f <(echo "${DEPLOY_PUBLIC_KEY:-}") >/dev/null 2>&1 || die "DEPLOY_PUBLIC_KEY không phải khóa công khai hợp lệ."
[[ "${TELEGRAM_BOT_TOKEN:-}" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || die "TELEGRAM_BOT_TOKEN chưa đúng."
[[ "${TELEGRAM_CHAT_ID:-}" =~ ^-?[0-9]+$ ]] || die "TELEGRAM_CHAT_ID phải là số."

step "1/7 Kiểm tra VPS có chỗ cho RoomBook không"
owner_of() { ss -Hltnp "sport = :$1" | grep -oP 'users:\(\("\K[^"]+' | sort -u | tr '\n' ' ' || true; }
web=$(owner_of 80)$(owner_of 443)
[[ "$web" =~ ^(nginx\ )*$ ]] || die "Cổng 80/443 đang do '$web' giữ, không phải Nginx. Dừng lại để không làm hỏng website đang chạy."
for port in 5101 5102 3100; do
  owner=$(owner_of "$port")
  if [[ -n "$owner" ]] && ! docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -q "^roombook.*:$port->"; then
    die "Cổng $port đang do '$owner' dùng."
  fi
done
free_mb=$(df --output=avail -m / | tail -1)
((free_mb > 5000)) || die "Ổ đĩa chỉ còn ${free_mb}MB, cần ít nhất 5000MB."
echo "Ổn. RAM còn dùng được: $(free -m | awk '/Mem:/ {print $7}')MB, đĩa còn: ${free_mb}MB."

step "2/7 Cài gói cần thiết"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update -q
packages=(curl openssl ufw fail2ban)
command -v certbot >/dev/null || packages+=(certbot)
command -v nginx >/dev/null || packages+=(nginx)
command -v docker >/dev/null || packages+=(docker.io)
docker compose version >/dev/null 2>&1 || packages+=(docker-compose-v2)
apt-get install -y -q "${packages[@]}"
systemctl enable --now nginx docker
# Thêm bộ nhớ đệm trên đĩa nếu VPS chưa có, để lúc RAM căng hệ thống không tắt ngang app.
if [[ -z "$(swapon --show)" ]]; then
  fallocate -l 1G /swapfile-roombook
  chmod 600 /swapfile-roombook
  mkswap /swapfile-roombook >/dev/null
  swapon /swapfile-roombook
  grep -q swapfile-roombook /etc/fstab || echo '/swapfile-roombook none swap sw 0 0' >>/etc/fstab
fi

step "3/7 Tường lửa"
ports=("$SSH_PORT" 80 443)
# Cổng của chính phiên SSH đang dùng, phòng khi SSH_PORT điền sai.
[[ -n "${SSH_CONNECTION:-}" ]] && ports+=("$(awk '{print $4}' <<<"$SSH_CONNECTION")")
for port in "${ports[@]}"; do ufw allow "$port/tcp" >/dev/null; done
if ! ufw status | grep -q 'Status: active'; then
  others=$(ss -Hltn | awk '{print $4}' | grep -vE '^(127\.|\[::1\])' | grep -oE '[0-9]+$' | sort -un | grep -vxE "$(IFS='|'; echo "${ports[*]}")" | tr '\n' ' ' || true)
  if [[ -n "$others" ]]; then
    echo "Tường lửa đang tắt. Bật lên thì các cổng này không còn vào được từ internet: $others"
    echo "Website đi qua Nginx (80/443) không bị ảnh hưởng."
    read -r -p "Bật tường lửa? [y/N] " answer
    [[ "$answer" == [yY] ]] || die "Đã dừng. Muốn giữ cổng nào thì chạy 'ufw allow <cổng>/tcp' rồi chạy lại script."
  fi
  ufw --force enable
fi
ufw status

step "4/7 Mật khẩu và thư mục"
install -d /opt/roombook /opt/roombook/postgres /etc/nginx/roombook /var/www/roombook/releases /var/www/roombook/acme
umask 077
# Chỉ tạo mật khẩu ở lần đầu. Đổi mật khẩu DB khi đã có dữ liệu sẽ làm app không đăng nhập được.
if [[ ! -f /opt/roombook/app.env ]]; then
  cat >/opt/roombook/app.env <<EOF
IMAGE_REPO=${GITHUB_REPO,,}
DB_ADMIN_PASSWORD=$(openssl rand -hex 24)
APP_DB_PASSWORD=$(openssl rand -hex 24)
ACCESS_KEY=$(openssl rand -hex 8)
EOF
fi
sed -i "s|^IMAGE_REPO=.*|IMAGE_REPO=${GITHUB_REPO,,}|" /opt/roombook/app.env
umask 022
install -m 644 compose.yml /opt/roombook/compose.yml
install -m 755 ops/postgres/init.sh /opt/roombook/postgres/init.sh
install -m 755 ops/bin/roombook ops/bin/roombook-ssh /usr/local/bin/
docker network inspect roombook >/dev/null 2>&1 || docker network create roombook >/dev/null

step "5/7 User deploy cho GitHub Actions"
id roombook-deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash roombook-deploy
install -d -m 700 -o roombook-deploy -g roombook-deploy /home/roombook-deploy/.ssh
echo "restrict,command=\"/usr/local/bin/roombook-ssh\" $DEPLOY_PUBLIC_KEY" >/home/roombook-deploy/.ssh/authorized_keys
chown roombook-deploy: /home/roombook-deploy/.ssh/authorized_keys
chmod 600 /home/roombook-deploy/.ssh/authorized_keys
cat >/etc/sudoers.d/roombook.new <<'EOF'
roombook-deploy ALL=(root) NOPASSWD: /usr/local/bin/roombook deploy *, /usr/local/bin/roombook rollback, /usr/local/bin/roombook rollback *
EOF
chmod 440 /etc/sudoers.d/roombook.new
visudo -cqf /etc/sudoers.d/roombook.new || die "File sudoers sai."
mv /etc/sudoers.d/roombook.new /etc/sudoers.d/roombook

step "6/7 systemd, backup hằng ngày, fail2ban"
install -m 644 ops/systemd/* /etc/systemd/system/
systemctl daemon-reload
systemctl enable roombook.service
systemctl enable --now roombook-backup.timer
if [[ ! -f /etc/fail2ban/jail.d/roombook-sshd.conf ]]; then
  cat >/etc/fail2ban/jail.d/roombook-sshd.conf <<EOF
# Sai mật khẩu SSH 5 lần trong 10 phút thì chặn IP đó 1 giờ.
[sshd]
enabled = true
port = $SSH_PORT
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
fi
systemctl enable fail2ban
systemctl restart fail2ban

step "7/7 Nginx và HTTPS"
conf=/etc/nginx/conf.d/roombook.conf
apply_nginx() { # hỏng cấu hình thì gỡ ra ngay, website khác không bị ảnh hưởng
  [[ -f "$conf" ]] && cp "$conf" /tmp/roombook-nginx.old
  sed "s/__DOMAIN__/$DOMAIN/g" "$1" >"$conf"
  if ! nginx -t; then
    if [[ -f /tmp/roombook-nginx.old ]]; then mv /tmp/roombook-nginx.old "$conf"; else rm "$conf"; fi
    die "Cấu hình Nginx sai, đã trả lại như cũ."
  fi
  rm -f /tmp/roombook-nginx.old
  systemctl reload nginx
}
if [[ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]]; then
  apply_nginx ops/nginx/http.conf
  certbot certonly --webroot -w /var/www/roombook/acme -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email -n \
    --deploy-hook "systemctl reload nginx" ||
    die "Chưa xin được chứng chỉ. Kiểm tra bản ghi DNS của $DOMAIN đã trỏ về VPS này chưa, rồi chạy lại script."
fi
if [[ ! -f /etc/nginx/roombook/upstream.conf ]]; then
  printf 'upstream roombook_api {\n    server 127.0.0.1:5101;\n    server 127.0.0.1:5102;\n    keepalive 16;\n}\n' >/etc/nginx/roombook/upstream.conf
fi
apply_nginx ops/nginx/https.conf
certbot renew --cert-name "$DOMAIN" --dry-run

echo
echo "XONG. Website sẽ báo lỗi 500 cho tới lần deploy đầu tiên từ GitHub, như vậy là bình thường."
echo "Mã truy cập để đặt, sửa, hủy lịch (lưu lại, đừng đưa lên GitHub):"
grep '^ACCESS_KEY=' /opt/roombook/app.env
echo
echo "Giá trị cho secret VPS_KNOWN_HOSTS trên GitHub (chép nguyên một dòng):"
host=$DOMAIN
[[ "$SSH_PORT" == 22 ]] || host="[$DOMAIN]:$SSH_PORT"
echo "$host $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
echo
echo "Giữ cửa sổ này, mở cửa sổ khác thử SSH lại trước khi đóng."
