#!/usr/bin/env bash
# Bật Prometheus, Alertmanager, Grafana và node-exporter. Chạy lại để cập nhật cấu hình.
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "LỖI: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Hãy chạy bằng root."
[[ -f /opt/roombook/app.env ]] || die "Chạy ops/setup-vps.sh trước."
sed -i 's/\r$//' ops/config.env
# shellcheck source=/dev/null
source ops/config.env
DISCORD_WEBHOOK_URL=${DISCORD_WEBHOOK_URL:-}
[[ "$DISCORD_WEBHOOK_URL" =~ ^(https://discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+)?$ ]] || die "DISCORD_WEBHOOK_URL chưa đúng."

target=/opt/roombook/monitoring
install -d "$target"
cp -r monitoring/. "$target/"
chmod -R a+rX "$target"

if [[ ! -f "$target/.env" ]]; then
  (umask 077; echo "GRAFANA_ADMIN_PASSWORD=$(openssl rand -hex 12)" >"$target/.env")
fi
sed -i '/^DOMAIN=/d' "$target/.env"
echo "DOMAIN=$DOMAIN" >>"$target/.env"
chmod 600 "$target/.env"

sed -i "s/__CHAT_ID__/$TELEGRAM_CHAT_ID/" "$target/alertmanager/alertmanager.yml"
sed -i "s/__DOMAIN__/$DOMAIN/g" "$target/alertmanager/telegram.tmpl"
# Token nằm ở file riêng, chỉ user 65534 (user chạy Alertmanager trong container) đọc được.
printf '%s' "$TELEGRAM_BOT_TOKEN" >"$target/alertmanager/telegram-token"
chown 65534 "$target/alertmanager/telegram-token"
chmod 400 "$target/alertmanager/telegram-token"
if [[ -n "$DISCORD_WEBHOOK_URL" ]]; then
  printf '%s' "$DISCORD_WEBHOOK_URL" >"$target/alertmanager/discord-webhook"
  chown 65534 "$target/alertmanager/discord-webhook"
  chmod 400 "$target/alertmanager/discord-webhook"
else
  sed -i '/# DISCORD:/,/# HET-DISCORD/d' "$target/alertmanager/alertmanager.yml"
fi

cd "$target"
docker compose up -d --force-recreate
echo "Đợi Grafana khởi động (lần đầu có thể hơn 1 phút)..."
for _ in $(seq 1 90); do
  curl -fsS -m 2 http://127.0.0.1:3100/grafana/api/health >/dev/null 2>&1 && ready=1 && break
  sleep 2
done
[[ -n "${ready:-}" ]] || die "Grafana chưa lên. Xem log: docker logs roombook-monitoring-grafana-1"
echo "XONG. Grafana: https://$DOMAIN/grafana/"
echo "Tài khoản admin (lưu lại): admin / $(sed -n 's/^GRAFANA_ADMIN_PASSWORD=//p' .env)"
echo "Tạo tài khoản cho giảng viên: roombook grafana-viewer"
