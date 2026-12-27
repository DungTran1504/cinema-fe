#!/usr/bin/env bash
# Test deploy.sh, dev-deploy.sh, seed-cluster.sh với helm, npm, k3d, node giả. Không cần cụm, không đọc bí mật thật.
set -u
D=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
unset KUBE_CONTEXT IMAGE_REGISTRY SKIP_IF_OLDER SKIP_BUILD DEPLOY_TIMEOUT
fail=0
check() { if eval "$2"; then echo "OK   $1"; else echo "SAI  $1"; fail=1; fi; }

# ---- deploy.sh
cat > "$TMP/helm" <<'STUB'
#!/bin/bash
if [ "$1" = version ]; then echo "$FAKE_HELM_VERSION+gabc"; exit 0; fi
if [ "$1" = get ] && [ "$2" = values ]; then [ -n "${FAKE_CUR:-}" ] && printf '{"image":{"tag":"%s"}}\n' "$FAKE_CUR" || echo null; exit 0; fi
echo "$@" > "$ARGS_FILE"
STUB
chmod +x "$TMP/helm"
export ARGS_FILE="$TMP/args"
args() { cat "$ARGS_FILE" 2>/dev/null; }
run() { rm -f "$ARGS_FILE"; PATH="$TMP:$PATH" FAKE_HELM_VERSION=$1 IMAGE_REGISTRY=$2 bash "$D/deploy.sh" booking-web abc123 k3d >/dev/null 2>&1; args; }
A4=$(run v4.3.3 ghcr.io/Owner); A3=$(run v3.12.3 "")
check "Helm 4 ⇒ --rollback-on-failure (không --atomic)" 'grep -q -- "--rollback-on-failure" <<< "$A4" && ! grep -q -- "--atomic" <<< "$A4"'
check "Helm 3 ⇒ --atomic" 'grep -q -- "--atomic" <<< "$A3" && ! grep -q -- "--rollback-on-failure" <<< "$A3"'
check "Helm 4 ⇒ --force-conflicts (sửa tay trong cụm không chặn deploy)" 'grep -q -- "--force-conflicts" <<< "$A4"'
check "Helm 3 ⇒ không --force-conflicts (Helm 3 không có cờ này)" '[ -n "$A3" ] && ! grep -q -- "--force-conflicts" <<< "$A3"'
check "ghim --kube-context k3d-cinema, namespace cinema" 'grep -q -- "--kube-context k3d-cinema -n cinema " <<< "$A4"'
check "release booking-web, chart cinema-web, values chung rồi tới môi trường" 'grep -q -- "^upgrade --install booking-web [^ ]*/helm/cinema-web .*-f [^ ]*/values/booking-web.yaml -f [^ ]*/values/k3d/booking-web.yaml " <<< "$A4"'
check "image từ GHCR là cinema-fe-<app>, owner viết thường" 'grep -q "image.repository=ghcr.io/owner/cinema-fe-booking-web --set image.tag=abc123 " <<< "$A4"'
check "đường dev dùng image local cinema-fe/<app>" 'grep -q "image.repository=cinema-fe/booking-web " <<< "$A3"'
ctx() { rm -f "$ARGS_FILE"; PATH="$TMP:$PATH" FAKE_HELM_VERSION=v4.3.3 KUBE_CONTEXT=$1 bash "$D/deploy.sh" booking-web abc123 "$2" >"$TMP/out" 2>&1; rc=$?; }
ctx cinema-gcp k3d
check "env k3d mà KUBE_CONTEXT=cinema-gcp sót trong shell ⇒ dừng, không deploy lên GCP" '[ $rc = 2 ] && [ ! -f "$ARGS_FILE" ] && grep -q "KUBE_CONTEXT=cinema-gcp" "$TMP/out"'
ctx "" gcp
check "env gcp mà không có KUBE_CONTEXT ⇒ dừng" '[ $rc != 0 ] && [ ! -f "$ARGS_FILE" ] && grep -q "cần KUBE_CONTEXT" "$TMP/out"'
ctx cinema-gcp gcp
check "env gcp ⇒ đúng context, values gcp" '[ $rc = 0 ] && grep -q -- "--kube-context cinema-gcp .*/values/gcp/booking-web.yaml " "$ARGS_FILE"'
ctx default gcp
check "env gcp nhận context default (runner trên node-1)" '[ $rc = 0 ] && grep -q -- "--kube-context default " "$ARGS_FILE"'
for c in cluster-a k3d-cinema; do
  ctx $c gcp
  check "env gcp mà KUBE_CONTEXT=$c ⇒ dừng, không deploy nhầm cụm" '[ $rc = 2 ] && [ ! -f "$ARGS_FILE" ] && grep -q "KUBE_CONTEXT=$c" "$TMP/out"'
done
# SKIP_IF_OLDER=1 (deploy "bản mới nhất"): không ghi đè bản mới hơn đang chạy. Không bật: chỉ định tag cũ = quay về chủ động.
G="$TMP/repo"; mkdir -p "$G/deploy"; cp "$D/deploy.sh" "$G/deploy/" 2>/dev/null
git -C "$G" init -q && git -C "$G" -c user.email=t@t -c user.name=t commit -q --allow-empty -m c1
c1=$(git -C "$G" rev-parse --short=12 HEAD)
git -C "$G" -c user.email=t@t -c user.name=t commit -q --allow-empty -m c2
c2=$(git -C "$G" rev-parse --short=12 HEAD)
rung() { rm -f "$ARGS_FILE"; PATH="$TMP:$PATH" FAKE_HELM_VERSION=v4.3.3 FAKE_CUR=$2 SKIP_IF_OLDER=${SKIP:-1} bash "$G/deploy/deploy.sh" cinema-admin "$1" k3d >/dev/null 2>&1; rc=$?; [ $rc = 0 ] || { echo "lỗi $rc"; return; }; [ -f "$ARGS_FILE" ] && echo upgrade || echo skip; }
check "bản đang chạy mới hơn ⇒ bỏ qua" '[ "$(rung "$c1" "$c2")" = skip ]'
check "bản mới hơn bản đang chạy ⇒ deploy" '[ "$(rung "$c2" "$c1")" = upgrade ]'
check "deploy lại đúng bản đang chạy ⇒ deploy" '[ "$(rung "$c2" "$c2")" = upgrade ]'
check "tag không phải commit (dev) ⇒ deploy" '[ "$(rung dev "$c2")" = upgrade ]'
check "chưa có release ⇒ deploy" '[ "$(rung "$c1" "")" = upgrade ]'
check "không bật SKIP_IF_OLDER, tag cũ hơn ⇒ vẫn deploy (quay về)" '[ "$(SKIP=0 rung "$c1" "$c2")" = upgrade ]'

# ---- dev-deploy.sh
F="$TMP/fe"; mkdir -p "$F/deploy" "$TMP/dev"; cp "$D/dev-deploy.sh" "$F/deploy/" 2>/dev/null
export LOG="$TMP/dev.log"
for c in npm k3d; do printf '#!/bin/bash\necho "%s $*" >> "$LOG"\n' $c > "$TMP/dev/$c"; done
for c in build-image deploy; do printf '#!/bin/bash\necho "%s registry=${IMAGE_REGISTRY:-} $*" >> "$LOG"\n' $c > "$F/deploy/$c.sh"; done
chmod +x "$TMP/dev/"* "$F/deploy/"*
dev() { : > "$LOG"; PATH="$TMP/dev:$PATH" env IMAGE_REGISTRY=ghcr.io/owner "$@" bash "$F/deploy/dev-deploy.sh" >/dev/null 2>&1; rc=$?; }
dev
check "dev: build một lần, trước mọi việc khác" '[ $rc = 0 ] && [ "$(sed -n 1p "$LOG")" = "npm run build" ] && [ "$(grep -c "^npm" "$LOG")" = 1 ]'
check "dev: đóng ba image tag dev" '[ "$(grep "^build-image" "$LOG" | cut -d" " -f3- | tr "\n" ",")" = "booking-web cinema-fe/booking-web:dev,cinema-admin cinema-fe/cinema-admin:dev,platform-admin cinema-fe/platform-admin:dev," ]'
check "dev: nạp đúng ba image vào cụm cinema" 'grep -q "^k3d image import -c cinema cinema-fe/booking-web:dev cinema-fe/cinema-admin:dev cinema-fe/platform-admin:dev *$" "$LOG"'
check "dev: deploy ba app vào k3d bằng image local, có podAnnotations.rev" '[ "$(grep -cE "^deploy registry= (booking-web|cinema-admin|platform-admin) dev k3d --set-string podAnnotations.rev=[0-9]+$" "$LOG")" = 3 ]'
dev SKIP_BUILD=1
check "dev: SKIP_BUILD=1 ⇒ không build, vẫn nạp image và deploy" '[ $rc = 0 ] && ! grep -qE "^(npm|build-image)" "$LOG" && grep -q "^k3d" "$LOG" && [ "$(grep -c "^deploy" "$LOG")" = 3 ]'

# ---- seed-cluster.sh: cây thư mục và file bí mật giả.
S="$TMP/cay/cinema-fe"; SEC="$TMP/cay/cinema-infra/secrets"
mkdir -p "$S/deploy/values/gcp" "$S/scripts" "$SEC" "$TMP/seed"; cp "$D/seed-cluster.sh" "$S/deploy/" 2>/dev/null
for e in k3d gcp; do
  printf '#x\ncore-bootstrap.CINEMA_BOOTSTRAP_PLATFORM_ADMIN_EMAIL=%s@thu.vn\ncore-bootstrap.CINEMA_BOOTSTRAP_PLATFORM_ADMIN_PASSWORD=mat-khau-%s=x\n' $e $e > "$SEC/$e.env"
done
cat > "$TMP/seed/node" <<'STUB'
#!/bin/bash
{ echo "args=$*"; for v in CORE_URL BOOKING_URL SEED_ADMIN_EMAIL SEED_ADMIN_PASSWORD SEED_STAFF_PASSWORD; do echo "$v=${!v:-}"; done; } > "$LOG"
exit ${FAKE_NODE_RC:-0}
STUB
# chmod giả không làm gì: file phải có quyền 600 ngay lúc tạo.
printf '#!/bin/bash\n' > "$TMP/seed/chmod"; chmod +x "$TMP/seed/node" "$TMP/seed/chmod"
domain() { printf 'replicas: 2\ningress:\n  hosts: [admin.%s]\n' "$1" > "$S/deploy/values/gcp/cinema-admin.yaml"; }
seed() { rm -f "$LOG"; (umask 000; PATH="$TMP/seed:$PATH" bash "$S/deploy/seed-cluster.sh" "$@") > "$TMP/out" 2>&1; rc=$?; }
got() { grep -qxF -- "$1" "$LOG" 2>/dev/null; }
staff() { sed -n 's/^SEED_STAFF_PASSWORD=//p' "$1" 2>/dev/null; }
domain example.vn
seed k3d; P1=$(staff "$LOG")
check "seed k3d: gọi seed-dev.mjs qua admin.cinema.localhost:8088" '[ $rc = 0 ] && got "args=$S/scripts/seed-dev.mjs" && got CORE_URL=http://admin.cinema.localhost:8088 && got BOOKING_URL=http://admin.cinema.localhost:8088'
check "seed k3d: tài khoản chủ nền tảng lấy từ k3d.env" 'got SEED_ADMIN_EMAIL=k3d@thu.vn && got SEED_ADMIN_PASSWORD=mat-khau-k3d=x'
check "seed: mật khẩu nhân viên sinh ngẫu nhiên, 24 ký tự hex" '[[ $P1 =~ ^[0-9a-f]{24}$ ]]'
check "seed: mật khẩu nằm ở secrets/seed-k3d.env, quyền 600 ngay từ lúc tạo" '[ -n "$P1" ] && [ "$(staff "$SEC/seed-k3d.env")" = "$P1" ] && [ "$(ls -l "$SEC/seed-k3d.env" | cut -c1-10)" = "-rw-------" ]'
check "seed: in đường dẫn file, không in mật khẩu nào" 'grep -qF "/cinema-infra/secrets/seed-k3d.env" "$TMP/out" && ! grep -qF -e "$P1" -e mat-khau "$TMP/out"'
seed k3d
check "seed: chạy lần hai dùng lại mật khẩu cũ" '[ $rc = 0 ] && [ -n "$P1" ] && [ "$(staff "$LOG")" = "$P1" ] && [ "$(staff "$SEC/seed-k3d.env")" = "$P1" ]'
check "seed: lần hai cũng không in mật khẩu" '[ $rc = 0 ] && [ -n "$P1" ] && ! grep -qF -e "$P1" -e mat-khau "$TMP/out"'
seed gcp
check "seed gcp: https://admin.<miền> đọc từ values, tài khoản gcp.env, mật khẩu riêng" '[ $rc = 0 ] && got CORE_URL=https://admin.example.vn && got BOOKING_URL=https://admin.example.vn && got SEED_ADMIN_EMAIL=gcp@thu.vn && got SEED_ADMIN_PASSWORD=mat-khau-gcp=x && [ -n "$(staff "$LOG")" ] && [ "$(staff "$LOG")" != "$P1" ]'
FAKE_NODE_RC=1 seed gcp
check "seed: seed-dev.mjs lỗi ⇒ thoát khác 0" '[ $rc != 0 ] && [ -f "$LOG" ]'
rm -f "$SEC/seed-gcp.env"; domain DOMAIN; seed gcp
check "seed gcp: values còn DOMAIN ⇒ dừng, có câu báo, không nạp, không tạo file" '[ $rc != 0 ] && grep -q "set-domain.sh" "$TMP/out" && [ ! -f "$LOG" ] && [ ! -f "$SEC/seed-gcp.env" ]'
printf 'SEED_STAFF_PASSWORD=\n' > "$SEC/seed-k3d.env"; seed k3d
check "seed: file mật khẩu có mà trống ⇒ dừng, không tự sinh cái mới" '[ $rc != 0 ] && grep -q "seed-k3d.env" "$TMP/out" && [ ! -f "$LOG" ] && [ -z "$(staff "$SEC/seed-k3d.env")" ]'
rm -f "$SEC/seed-k3d.env"; : > "$SEC/k3d.env"; seed k3d
check "seed: thiếu tài khoản chủ nền tảng ⇒ dừng, không nạp" '[ $rc != 0 ] && grep -q "k3d.env" "$TMP/out" && [ ! -f "$LOG" ]'
seed prod
check "seed: môi trường lạ ⇒ thoát 2" '[ $rc = 2 ] && [ ! -f "$LOG" ]'
exit $fail
