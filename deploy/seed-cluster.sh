#!/usr/bin/env bash
# seed-cluster.sh <k3d|gcp> — nạp hai rạp mẫu vào cụm qua ingress. Chạy lại được.
# Mật khẩu chủ rạp và nhân viên mẫu sinh ngẫu nhiên một lần, nằm ở cinema-infra/secrets/seed-<env>.env.
set -euo pipefail
umask 077
D=$(cd "$(dirname "$0")" && pwd)
FE=$(cd "$D/.." && pwd)
case ${1:-} in
  k3d) web=http://admin.cinema.localhost:8088 ;;
  gcp)
    domain=$(sed -n 's/^ *hosts:.*admin\.\([A-Za-z0-9.-]*\).*/\1/p' "$D/values/gcp/cinema-admin.yaml")
    case $domain in ''|*DOMAIN*) echo "chưa chạy cinema-infra/scripts/set-domain.sh" >&2; exit 1 ;; esac
    web=https://admin.$domain
    ;;
  *) echo "dùng: seed-cluster.sh k3d|gcp" >&2; exit 2 ;;
esac
INFRA=$(cd "$FE/../cinema-infra" && pwd)
SECRETS="$INFRA/secrets/$1.env"
SEED="$INFRA/secrets/seed-$1.env"
val() { grep "^$2=" "$1" | cut -d= -f2-; }
email=$(val "$SECRETS" core-bootstrap.CINEMA_BOOTSTRAP_PLATFORM_ADMIN_EMAIL) && password=$(val "$SECRETS" core-bootstrap.CINEMA_BOOTSTRAP_PLATFORM_ADMIN_PASSWORD) \
  || { echo "thiếu tài khoản chủ nền tảng trong $SECRETS" >&2; exit 1; }
if [ ! -e "$SEED" ]; then
  staff=$(openssl rand -hex 12)
  printf 'SEED_STAFF_PASSWORD=%s\n' "$staff" > "$SEED"
fi
staff=$(val "$SEED" SEED_STAFF_PASSWORD || true)
# Không tự sinh lại: rạp mẫu có thể đã nạp bằng mật khẩu cũ.
[ -n "$staff" ] || { echo "không có SEED_STAFF_PASSWORD trong $SEED" >&2; exit 1; }
CORE_URL=$web BOOKING_URL=$web SEED_ADMIN_EMAIL=$email SEED_ADMIN_PASSWORD=$password SEED_STAFF_PASSWORD=$staff \
  node "$FE/scripts/seed-dev.mjs"
echo "Trang quản trị rạp: $web"
echo "Mật khẩu chủ rạp và nhân viên mẫu: $SEED"
