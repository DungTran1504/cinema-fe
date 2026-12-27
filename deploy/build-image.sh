#!/usr/bin/env bash
# Đóng dist/<app>/browser vào image nginx: build-image.sh <app> <image:tag> [--push]
# Không --push: kiến trúc của máy, nạp vào Docker. --push: amd64 và arm64, đẩy thẳng lên registry.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
app=${1:-} image=${2:-} push=${3:-}
die() { echo "build-image: $1" >&2; exit 1; }
case "$app" in booking-web | cinema-admin | platform-admin) ;; *) die "không có app '$app'" ;; esac
[ -n "$image" ] || die "thiếu tên image"
case "$push" in '') set -- --load ;; --push) set -- --platform linux/amd64,linux/arm64 --push ;; *) die "không hiểu '$push'" ;; esac

src="$D/../dist/$app/browser"
[ -f "$src/index.html" ] || die "chưa có dist/$app/browser, chạy npm run build trước"
[ -z "$(find "$src" -name '*.map')" ] || die "dist/$app có file .map, đây không phải bản production"

CTX=$(mktemp -d); trap 'rm -rf "$CTX"' EXIT
mkdir "$CTX/nginx"
cp "$D/nginx/nginx.conf" "$D/nginx/security-headers.conf" "$CTX/nginx/"
cp "$D/nginx/permissions/$app.conf" "$CTX/nginx/permissions.conf"
# Không -p, -a: ETag của nginx là giờ sửa + cỡ file, mà hai bản index.html thường cùng cỡ. Giữ giờ cũ là khách kẹt trang cũ.
cp -R "$src" "$CTX/html"
find "$CTX/html" -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.svg' \) -exec gzip -9 -k {} +
chmod -R u=rwX,go=rX "$CTX"

docker buildx build "$@" --provenance=false -f "$D/Dockerfile" -t "$image" "$CTX"
