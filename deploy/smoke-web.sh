#!/usr/bin/env bash
# smoke-web.sh <http|https> <miền[:cổng]> <rạp> — kiểm đường vào của ba app qua ingress. In OK/SAI; có SAI thì exit 1.
# Tên miền thật thì trang nền tảng và trang nút vặn sự cố phải nằm sau Cloudflare Access (bỏ kiểm: ACCESS=0). Nút vặn (chaos-enabled) phải đang bật.
set -u
proto=${1:-} X=${2:-} slug=${3:-}
case $proto in http|https) ;; *) X= ;; esac
[ -n "$X" ] && [ -n "$slug" ] || { echo "dùng: smoke-web.sh <http|https> <miền[:cổng]> <rạp>" >&2; exit 2; }
case ${X%%:*} in *.localhost) ACCESS=${ACCESS:-0} ;; *) ACCESS=${ACCESS:-1} ;; esac
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
fail=0

# get <url> [tham số curl]: để lại $url, $code, header và thân trong $TMP.
get() {
  url=$1; shift
  : > "$TMP/head"; : > "$TMP/body"
  code=$(curl -s --connect-timeout 5 --max-time 15 -D "$TMP/head" -o "$TMP/body" -w '%{http_code}' "$@" "$url")
}
hdr() { tr -d '\r' < "$TMP/head" | awk -v k="$1:" 'tolower(substr($0, 1, length(k))) == k {sub(/^[^:]*: */, ""); v = $0} END {print v}'; }
title() { grep -qF "<title>$1</title>" "$TMP/body"; }
no_store() { hdr cache-control | grep -q no-store; }
json() { hdr content-type | grep -q '^application/json' && jq -e . "$TMP/body" >/dev/null 2>&1; }
html() { hdr content-type | grep -qi html || grep -qiE '<!doctype|<html' "$TMP/body"; }
on_access() { [ "$code" = 302 ] && hdr location | grep -qE '^https://[A-Za-z0-9-]+\.cloudflareaccess\.com/'; }
received() {
  local h v
  printf 'HTTP %s' "$code"
  for h in content-type cache-control content-encoding; do v=$(hdr $h); [ -z "$v" ] || printf ', %s: %s' $h "$v"; done
  v=$(hdr location); [ -z "$v" ] || printf ', về %s' "${v%%\?*}"
  [ -n "$(hdr content-security-policy)" ] || printf ', không có CSP'
}
check() { if eval "$2"; then echo "OK   $url ⇒ $1"; else echo "SAI  $url ⇒ cần $1; nhận $(received)${note:-}"; fail=1; fi; }
# behind <mô tả khi không có Access> <điều kiện>: có Access thì phải bị chặn trước khi tới cụm.
behind() {
  if [ "$ACCESS" = 0 ]; then check "$1" "$2"; return; fi
  local note=
  case $code in 200|401) note=' — KHÔNG qua Access, đang mở ra internet: DỪNG LẠI' ;; esac
  check "302 về Cloudflare Access" on_access
}

web=$proto://$slug.$X admin=$proto://admin.$X platform=$proto://platform.$X pay=$proto://pay.$X

js=
for path in / /don/x/ve; do
  get "$web$path"
  check "200, trang khách, no-cache, có CSP" '[ "$code" = 200 ] && title "Đặt vé xem phim" && hdr cache-control | grep -q no-cache && [ -n "$(hdr content-security-policy)" ]'
  [ -n "$js" ] || js=$(grep -oE '(src|href)="[^"]+\.js"' "$TMP/body" | sed -n '1{s/^[^"]*"//;s/"$//;p;}')
done
get "$web/"
check "cookie giữ khách ở một pod" 'grep -qi "^set-cookie: *cb-web=" "$TMP/head"'
get "$admin/"
check "200, trang quản trị rạp" '[ "$code" = 200 ] && title "Quản trị rạp"'
get "$platform/"
behind "200, trang quản trị nền tảng" '[ "$code" = 200 ] && title "Quản trị nền tảng"'
# Values k3d không khai miền gốc.
case ${X%%:*} in
  *.localhost) ;;
  *) get "$proto://$X/"; check "200, trang khách" '[ "$code" = 200 ] && title "Đặt vé xem phim"' ;;
esac

get "$web/${js#/}" -H 'Accept-Encoding: gzip, br'
check "file JS đầu tiên của trang khách: 200, immutable, có nén" '[ -n "$js" ] && [ "$code" = 200 ] && hdr content-type | grep -q javascript && hdr cache-control | grep -q immutable && hdr content-encoding | grep -qE "gzip|br|zstd"'
get "$web/chunk-KHONGCO0.js"
check "404, no-store" '[ "$code" = 404 ] && no_store'

get "$web/api/v1/core/public/tenant" -H "X-Tenant: $slug"
check "200, JSON" '[ "$code" = 200 ] && json'
get "$admin/api/v1/core/admin/cinemas"
check "401, không phải HTML" '[ "$code" = 401 ] && ! html'
if [ "$ACCESS" = 0 ]; then
  get "$platform/api/v1/core/platform/tenants"
  check "401, không phải HTML" '[ "$code" = 401 ] && ! html'
fi
# Bắt tay xong thì kết nối còn mở, curl dừng vì hết giờ: chỉ xét mã trả về.
get "$web/ws" --http1.1 --max-time 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ=='
check "101 (WebSocket)" '[ "$code" = 101 ]'

get "$pay/assets/tokens.css"
check "200, text/css" '[ "$code" = 200 ] && hdr content-type | grep -q "^text/css"'
get "$pay/admin/chaos"
behind "401" '[ "$code" = 401 ]'

for site in "$web" "$admin" "$pay"; do
  for path in /internal/x /actuator/health; do
    get "$site$path"
    check "404" '[ "$code" = 404 ]'
  done
done
exit $fail
