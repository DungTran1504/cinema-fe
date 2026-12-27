#!/usr/bin/env bash
# Test resolve-tag.sh với curl giả (GHCR) và repo git tạm.
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
G="$TMP/repo"; git init -q "$G"
c() { git -C "$G" -c user.email=t@t -c user.name=t commit -q --allow-empty -m "$1"; git -C "$G" rev-parse --short=12 HEAD; }
c1=$(c c1); c2=$(c c2); c3=$(c c3)
# Chỉ trả lời đúng gói o/cinema-fe-booking-web: sai tên gói hay quên viết thường owner là đỏ.
cat > "$TMP/curl" <<'STUB'
#!/bin/bash
echo "$*" >> "$CURL_LOG"
case "$*" in
  *"ghcr.io/token?scope=repository:o/cinema-fe-booking-web:pull"*) echo '{"token":"t0k"}' ;;
  *ghcr.io/v2/o/cinema-fe-booking-web/tags/list*) [ -n "${FAKE_TAGS:-}" ] && printf '{"name":"x","tags":%s}\n' "$FAKE_TAGS" || { echo '{"errors":[{"code":"NAME_UNKNOWN"}]}'; exit 22; } ;;
  *) exit 22 ;;
esac
STUB
chmod +x "$TMP/curl"
export CURL_LOG="$TMP/curl.log"
fail=0
run() { : > "$CURL_LOG"; (cd "$G" && PATH="$TMP:$PATH" OWNER=O TOKEN=x "$@" bash "$DIR/resolve-tag.sh" booking-web 2>&1); }
check() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "SAI  $1: muốn '$3', nhận '$2'"; fail=1; fi; }
check "để trống ⇒ image của đúng commit mới nhất" "$(run env FAKE_TAGS="[\"$c1\",\"$c2\",\"$c3\",\"dev\"]" TAG=)" "$c3"
out=$(run env FAKE_TAGS="[\"$c1\",\"$c2\"]" TAG=); rc=$?
check "để trống mà commit mới nhất chưa có image (CI đang chạy hoặc đỏ) ⇒ dừng, không lấy bản cũ" "$rc:$(grep -c "$c3 chưa có image" <<< "$out"):$(grep -cx "$c2" <<< "$out")" "1:1:0"
check "tag chỉ định có trên GHCR ⇒ dùng (kể cả cũ hơn để quay về)" "$(run env FAKE_TAGS="[\"$c1\",\"$c2\"]" TAG="$c1")" "$c1"
out=$(run env FAKE_TAGS="[\"$c1\"]" TAG="$c3"); rc=$?
check "tag chỉ định không có trên GHCR ⇒ lỗi" "$rc:$(grep -c 'không có image' <<< "$out")" "1:1"
out=$(run env FAKE_TAGS= TAG=); rc=$?
check "app chưa có image nào ⇒ lỗi" "$rc:$(grep -c 'chưa có image' <<< "$out")" "1:1"
# Ô tag do người bấm gõ: sai dạng thì dừng ngay, chưa gọi GHCR, kể cả khi GHCR có tag tên đó.
bad() {
  local out rc
  out=$(run env FAKE_TAGS="[\"$c1\",\"dev\",\"latest\"]" TAG="$2"); rc=$?
  check "$1 ⇒ lỗi, không gọi GHCR" "$rc:$(grep -c 'phải là 12 ký tự' <<< "$out"):$(wc -l < "$CURL_LOG" | tr -d ' ')" "1:1:0"
}
bad "tag không phải mã commit (dev)" dev
bad "tag là biểu thức chính quy" '.*'
bad "tag nhiều dòng" "$c1"$'\n'latest
bad "tag kèm lệnh shell" "$c1;id"
exit $fail
