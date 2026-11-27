#!/bin/zsh
set -e

export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
project_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
export PUPPETEER_CACHE_DIR="$project_dir/.cache/puppeteer"
cd "$project_dir/motion-playground"

echo "个人动效库：http://localhost:5177"
echo "启动后用浏览器打开上面的地址；按 Control+C 停止服务。"
exec npm run dev -- --host 127.0.0.1
