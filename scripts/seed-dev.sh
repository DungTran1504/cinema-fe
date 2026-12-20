#!/usr/bin/env bash
# Nạp dữ liệu mẫu vào backend local (Compose của cinema-be). Chạy lại được.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=scripts/seed-dev.env
[ -f "$ENV_FILE" ] || ENV_FILE=scripts/seed-dev.example.env
echo "Cấu hình: $ENV_FILE"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

exec node scripts/seed-dev.mjs "$@"
