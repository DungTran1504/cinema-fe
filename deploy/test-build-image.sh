#!/usr/bin/env bash
# Test build-image.sh: docker giả cho tham số và ngữ cảnh build, docker thật cho ETag giữa hai bản.
set -u
D=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); IMG="cinema-fe-test-build-$$"; CIDS=
trap 'rm -rf "$TMP"; [ -z "$CIDS" ] || docker rm -f $CIDS >/dev/null 2>&1; docker image rm "$IMG:a" "$IMG:b" >/dev/null 2>&1' EXIT
fail=0
check() { if eval "$2"; then echo "OK   $1"; else echo "SAI  $1"; fail=1; fi; }

# Repo giả: dist nhỏ, mọi file mang giờ cố định như khi giải nén artifact.
# Mỗi lượt một muối: cache của COPY không xét giờ sửa, dist y hệt lượt trước sẽ lấy lại lớp cũ và xanh giả.
SALT="$$-$(date +%s)"
R="$TMP/repo"; mkdir -p "$R/deploy" "$TMP/bin"
cp -R "$D/build-image.sh" "$D/Dockerfile" "$D/nginx" "$R/deploy/" 2>/dev/null
make_dist() { # <app> <mã băm 8 ký tự>
  local b="$R/dist/$1/browser"; rm -rf "$b"; mkdir -p "$b/media"
  echo "<!doctype html><title>$1 $SALT</title><app-root></app-root><script src=\"main-$2.js\" type=\"module\"></script>" > "$b/index.html"
  echo "console.log('$2')" > "$b/main-$2.js"; echo 'a{}' > "$b/styles-$2.css"; echo '<svg/>' > "$b/media/x-$2.svg"
  echo x > "$b/media/f-$2.woff2"; echo x > "$b/favicon.ico"
  find "$b" -exec touch -t 202001010000 {} +
}
for a in booking-web cinema-admin platform-admin; do make_dist $a AAAAAAAA; done

cat > "$TMP/bin/docker" <<'STUB'
#!/bin/bash
printf '%s\n' "$@" > "$OUT/args"; for ctx; do :; done; cp -Rp "$ctx" "$OUT/ctx"; echo "$ctx" > "$OUT/path"
STUB
chmod +x "$TMP/bin/docker"
run() { rm -rf "$TMP/args" "$TMP/ctx"; PATH="$TMP/bin:$PATH" OUT=$TMP bash "$R/deploy/build-image.sh" "$@" > "$TMP/log" 2>&1; }
has() { grep -qxF -- "$1" "$TMP/args" 2>/dev/null; }
called() { [ -f "$TMP/args" ]; }
mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }

start=$(date +%s)
run cinema-admin reg/x:abc; rc=$?; end=$(date +%s)
check "không --push ⇒ nạp vào Docker, đúng tag" '[ $rc = 0 ] && has buildx && has --load && has reg/x:abc && ! has --push'
check "không --push ⇒ kiến trúc của máy" 'called && ! grep -q -- "--platform" "$TMP/args"'
H="$TMP/ctx/html"
check "ngữ cảnh có đủ file của dist" '[ -z "$(cd "$R/dist/cinema-admin/browser" && find . -type f | while read -r f; do cmp -s "$f" "$H/$f" || echo "$f"; done)" ]'
check "nén sẵn html, js, css, svg" '[ -f "$H/index.html.gz" ] && [ -f "$H/main-AAAAAAAA.js.gz" ] && [ -f "$H/styles-AAAAAAAA.css.gz" ] && [ -f "$H/media/x-AAAAAAAA.svg.gz" ]'
check "không nén phông, ico" '[ -d "$H" ] && [ -z "$(find "$H" -name "*.woff2.gz" -o -name "*.ico.gz")" ]'
fresh() { local f t n=0; while IFS= read -r f; do n=$((n + 1)); t=$(mtime "$f"); [ "$t" -ge "$start" ] && [ "$t" -le "$end" ] || return 1; done < <(find "$H" -type f 2>/dev/null); [ $n -gt 0 ]; }
check "dist mang giờ cũ ⇒ mọi file trong image mang giờ build" fresh
check "file .gz cùng giờ với file gốc" '[ -f "$H/index.html.gz" ] && [ "$(mtime "$H/index.html")" = "$(mtime "$H/index.html.gz")" ]'
check "không đụng tới dist" '[ -z "$(find "$R/dist" -name "*.gz")" ] && [ "$(mtime "$R/dist/cinema-admin/browser/index.html")" -lt "$start" ]'
check "không để lại thư mục tạm" 'called && [ ! -e "$(cat "$TMP/path")" ]'
(umask 077; run booking-web reg/x:abc)
check "umask chặt vẫn đọc được bằng uid 101" '[ -d "$H" ] && [ -z "$(find "$TMP/ctx/html" "$TMP/ctx/nginx" ! -perm -004)" ]'

run booking-web reg/x:abc --push; rc=$?
check "--push ⇒ hai kiến trúc, đẩy thẳng, đúng tag" '[ $rc = 0 ] && has buildx && has linux/amd64,linux/arm64 && has --push && has reg/x:abc && ! has --load'

stops() { run "$@"; [ $? != 0 ] && ! called; }
touch "$R/dist/booking-web/browser/main-AAAAAAAA.js.map"
check "dist có .map ⇒ dừng" 'stops booking-web reg/x:abc && grep -q "\.map" "$TMP/log"'
rm -rf "$R/dist/booking-web"
check "chưa build app ⇒ dừng" 'stops booking-web reg/x:abc && grep -q "npm run build" "$TMP/log"'
check "app lạ ⇒ dừng" 'stops core-api reg/x:abc && grep -q "không có app" "$TMP/log"'
check "thiếu tên image ⇒ dừng" 'stops cinema-admin && grep -q "tên image" "$TMP/log"'
check "tham số lạ ⇒ dừng" 'stops cinema-admin reg/x:abc --pus && grep -q -- "--pus" "$TMP/log"'

# Hai bản index.html cùng cỡ, dist cùng giờ: trình duyệt giữ bản a hỏi lại thì phải nhận bản b, không phải 304.
serve() { # <tag> ⇒ địa chỉ
  local id; id=$(docker run --rm -d --name "$IMG-$1" --read-only --tmpfs /tmp -p 127.0.0.1::8080 "$IMG:$1") || return 1
  docker port "$id" 8080/tcp | head -1
}
etag() { curl -s --retry 20 --retry-delay 1 --retry-all-errors -D - -o /dev/null "$@" | tr -d '\r' | awk 'tolower($1) == "etag:" { sub(/^[^ ]* /, ""); print }'; }
make_dist booking-web AAAAAAAA; bash "$R/deploy/build-image.sh" booking-web "$IMG:a" > "$TMP/log" 2>&1 || tail -5 "$TMP/log"
sleep 1
make_dist booking-web BBBBBBBB; bash "$R/deploy/build-image.sh" booking-web "$IMG:b" > "$TMP/log" 2>&1 || tail -5 "$TMP/log"
CIDS="$IMG-a $IMG-b"; a=$(serve a); b=$(serve b)
for gz in '' gzip; do
  old=$(etag -H "Accept-Encoding: $gz" "http://$a/"); same=$(curl -s -o /dev/null -w '%{http_code}' -H "Accept-Encoding: $gz" -H "If-None-Match: $old" "http://$a/")
  etag "http://$b/" > /dev/null
  new=$(curl -s -o "$TMP/new" -w '%{http_code}' -H "Accept-Encoding: $gz" -H "If-None-Match: $old" "http://$b/")
  body=$(if [ -n "$gz" ]; then gzip -dc < "$TMP/new"; else cat "$TMP/new"; fi 2>/dev/null)
  check "thay bản${gz:+ (gzip)}: ETag cũ ⇒ 200 và trang mới; cùng bản ⇒ 304" '[ -n "$old" ] && [ "$same" = 304 ] && [ "$new" = 200 ] && grep -q main-BBBBBBBB <<< "$body"'
done
exit $fail
