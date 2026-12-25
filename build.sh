#!/usr/bin/env bash
# Gom bản web vào _site/. Code nằm trong thư mục mang mã phiên bản
# để trình duyệt không trộn file cũ với file mới sau mỗi lần deploy.
set -euo pipefail
cd "$(dirname "$0")"
v="v-${1:-local}"
rm -rf _site && mkdir -p "_site/$v"
cp -r web/. "_site/$v/"
rm "_site/$v/index.html"
cp web/icon.svg _site/
sed -e "s#href=\"style.css\"#href=\"$v/style.css\"#" -e "s#src=\"app.js\"#src=\"$v/app.js\"#" web/index.html > _site/index.html
grep -q "$v/app.js" _site/index.html && grep -q "$v/style.css" _site/index.html
