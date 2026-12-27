#!/usr/bin/env bash
# Chạy image như trong cụm (gốc chỉ đọc, uid 101, bỏ capability, trần 64 MB) rồi kiểm bằng curl: test-image.sh <app> <image>
set -u
app=${1:-} image=${2:-}
camera='()'
case "$app" in
  booking-web) title='Đặt vé xem phim' ;;
  cinema-admin) title='Quản trị rạp' camera='(self)' ;;
  platform-admin) title='Quản trị nền tảng' ;;
  *) echo "dùng: test-image.sh <booking-web|cinema-admin|platform-admin> <image>" >&2; exit 1 ;;
esac
TMP=$(mktemp -d); CID=
trap 'rm -rf "$TMP"; [ -z "$CID" ] || docker rm -f "$CID" >/dev/null 2>&1' EXIT
fail=0
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "SAI  $1"; echo "       muốn: $2"; echo "       được: $3"; fail=1; fi; }

CID=$(docker run --rm -d --name "cinema-fe-test-$app-$$" --read-only --tmpfs /tmp --user 101 --cap-drop ALL \
  --memory 64m -p 127.0.0.1::8080 "$image") || { echo "SAI  container không chạy"; exit 1; }
addr=$(docker port "$CID" 8080/tcp | head -1)
up=
for _ in $(seq 1 50); do curl -s -o /dev/null "http://$addr/" && { up=1; break; }; sleep 0.2; done
[ -n "$up" ] || { echo "SAI  nginx không lên sau 10 giây"; docker logs "$CID" 2>&1 | tail -5; exit 1; }

HOST=may-xanh.cinema.localhost:8088
HASHED='-[A-Z0-9]{8}\.[a-z0-9]+$'
# Gọi một đường dẫn, ghi header vào $TMP/h và thân vào $TMP/b.
get() { local p=$1; shift; : > "$TMP/h"; : > "$TMP/b"; curl -s --path-as-is -m 10 -H "Host: $HOST" -D "$TMP/h" -o "$TMP/b" "$@" "http://$addr$p"; }
code() { awk 'NR == 1 { print $2 }' "$TMP/h"; }
hdr() { tr -d '\r' < "$TMP/h" | awk -v n="$1" 'BEGIN { n = tolower(n) ":" } index(tolower($0), n) == 1 { sub(/^[^:]*:[ ]*/, ""); print }'; }
is_html() { grep -qi '<app-root' "$TMP/b" && echo "index.html" || echo "không phải index.html"; }
inside() { docker exec "$CID" sh -c "$1"; }

# Trang và đường dẫn màn
csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws://$HOST wss://$HOST; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
security() {
  check "$1: Content-Security-Policy" "$csp" "$(hdr Content-Security-Policy)"
  check "$1: X-Content-Type-Options" nosniff "$(hdr X-Content-Type-Options)"
  check "$1: Referrer-Policy" strict-origin-when-cross-origin "$(hdr Referrer-Policy)"
  check "$1: X-Robots-Tag" 'noindex, nofollow' "$(hdr X-Robots-Tag)"
  check "$1: Permissions-Policy" "camera=$camera, microphone=(), geolocation=()" "$(hdr Permissions-Policy)"
}
for p in / /index.html /don/x/ve /don/x/ve/ '/don-hang?tim=a.b'; do
  get "$p"
  check "$p ⇒ 200, index.html, no-cache" '200 index.html no-cache' "$(code) $(is_html) $(hdr Cache-Control)"
done
get /
cp "$TMP/b" "$TMP/index.html"
security /
check "/ là $title" "$title" "$(sed -n 's/.*<title>\(.*\)<\/title>.*/\1/p' "$TMP/index.html")"
check "không lộ phiên bản nginx" nginx "$(hdr Server)"
check "index.html không có <script> viết thẳng" '' "$(grep -oi '<script[^>]*>' "$TMP/index.html" | grep -vi ' src=')"
check "index.html không có onload= hay on…= nào" '' "$(grep -oiE '[[:space:]]on[a-z]+=' "$TMP/index.html")"
etag=$(hdr ETag); get / -H "If-None-Match: $etag"
check "/ gửi lại đúng ETag ⇒ 304, vẫn no-cache" '304 no-cache' "$(code) $(hdr Cache-Control)"

# File có mã băm
refs=$(grep -oE '(src|href)="[^"]+\.(js|css)"' "$TMP/index.html" | sed 's/.*="//; s/"$//; s|^/*|/|' | sort -u)
js=$(grep -m1 '\.js$' <<< "$refs"); css=$(grep -m1 '\.css$' <<< "$refs"); font=$(inside 'cd /srv/web 2>/dev/null && find . -name "*.woff2" | head -1' | sed 's|^\.||')
bad=; for p in $refs; do get "$p"; [ "$(code)" = 200 ] || bad="$bad $p"; done
check "mọi JS, CSS mà index.html trỏ tới đều có" 'có, thiếu:' "$([ -n "$refs" ] && echo có || echo trống), thiếu:$bad"
for p in "$js" "$css" "$font"; do
  get "${p:-/khong-tim-thay}"
  check "${p:-(không có file)} ⇒ 200, nhớ một năm" '200 public, max-age=31536000, immutable' "$(code) $(hdr Cache-Control)"
done
get "${js:-/khong-tim-thay}"
security 'file JS'
check "JS không nén vẫn có Vary" Accept-Encoding "$(hdr Vary)"
for p in / "$js" "$css"; do
  get "${p:-/khong-tim-thay}" -H 'Accept-Encoding: gzip'
  check "${p:-(không có file)} nén gzip, có Vary" 'gzip Accept-Encoding' "$(hdr Content-Encoding) $(hdr Vary)"
done
get "${js:-/khong-tim-thay}" -H 'Accept-Encoding: gzip' -H 'Via: 1.1 proxy'
check "qua proxy có Via vẫn nén" gzip "$(hdr Content-Encoding)"
get /favicon.ico
check "/favicon.ico ⇒ 200, nhớ một giờ" '200 public, max-age=3600' "$(code) $(hdr Cache-Control)"
get /healthz
check "/healthz ⇒ 200, no-store, không phải index.html" '200 no-store không phải index.html' "$(code) $(hdr Cache-Control) $(is_html)"

# Không được trả index.html, không được để Cloudflare nhớ
for p in /chunk-KHONGCO0.js /media/khong-co-ABCDEFGH.woff2 /x.map /.env /.git/config /robots.txt \
  /api /api/v1/core/public/tenant /ws /ws/seats /internal/x /actuator/health; do
  get "$p"
  check "$p ⇒ 404, no-store, không phải index.html" '404 no-store không phải index.html' "$(code) $(hdr Cache-Control) $(is_html)"
done
get /chunk-KHONGCO0.js; security 'file không có'
get /api/v1/x; security 'đường dẫn /api'
for m in POST PUT DELETE OPTIONS; do
  get / -X "$m"; check "$m / ⇒ 405" 405 "$(code)"
done
security '405'
get /api/v1/x -X POST; check "POST /api/v1/x ⇒ 405" 405 "$(code)"
get / -I; check "HEAD / ⇒ 200" 200 "$(code)"

# Trong image
files=$(inside 'cd /srv/web 2>/dev/null && find . -type f')
check "mọi JS, CSS, phông đều có mã băm" 'có, sai:' "$(grep -qE '\.(js|css|woff2?)$' <<< "$files" && echo có || echo trống), sai:$(grep -E '\.(js|css|woff2?|ttf|otf)$' <<< "$files" | grep -vE -- "$HASHED")"
check "không có file .map" '' "$(grep '\.map$' <<< "$files")"
check "mọi html, js, css, svg có bản .gz đúng nội dung, cùng giờ sửa" 'có, sai:' "$(inside '
  cd /srv/web 2>/dev/null || exit; n=0; bad=
  for f in $(find . -type f \( -name "*.html" -o -name "*.js" -o -name "*.css" -o -name "*.svg" \)); do
    n=$((n + 1))
    [ -f "$f.gz" ] && [ "$(stat -c %Y "$f")" = "$(stat -c %Y "$f.gz")" ] && gunzip -c "$f.gz" | cmp -s - "$f" || bad="$bad $f"
  done
  [ $n -gt 0 ] && echo "có, sai:$bad"')"
check "một tiến trình con, không theo số CPU của nút" 1 "$(docker top "$CID" | grep -c 'nginx: worker process')"
check "User của image" 101 "$(docker image inspect --format '{{.Config.User}}' "$image")"
check "nhãn source trỏ về repo" https://github.com/DungTran1504/cinema-fe "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.source"}}' "$image")"
# Không dùng .Size của docker inspect: với kho containerd đó là cỡ đã nén.
mb=$(($(docker export "$CID" | wc -c) / 1000000))
check "image chưa nén ≤ 40 MB (đang $mb MB)" có "$([ "$mb" -le 40 ] && echo có || echo không)"

# Tắt êm: yêu cầu đang gửi dở lúc container nhận lệnh dừng vẫn phải được trả lời.
exec 3<> "/dev/tcp/${addr%:*}/${addr##*:}"
printf 'GET /healthz HTTP/1.1\r\nHost: x\r\nConnection: close\r\n' >&3
sleep 0.3
docker stop -t 10 "$CID" >/dev/null & stop=$!
sleep 1
line=; { printf '\r\n' >&3 && IFS= read -r -t 5 line <&3; } 2>/dev/null
exec 3>&-
check "dừng container khi đang có yêu cầu dở ⇒ vẫn trả lời xong" 'HTTP/1.1 200 OK' "${line%$'\r'}"
wait $stop; CID=
exit $fail
