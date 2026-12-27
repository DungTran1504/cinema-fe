#!/usr/bin/env bash
# env INPUTS = toJSON(inputs) của form "Run workflow" → mảng JSON app được tick, thứ tự cố định.
set -euo pipefail
out=$(jq -c '. as $i | ["booking-web","cinema-admin","platform-admin"]
  | map(select(($i[.] // false) | tostring == "true"))' <<< "${INPUTS:?INPUTS}")
[ "$out" = '[]' ] && { echo "Chưa chọn app nào để deploy"; exit 1; }
echo "$out"
