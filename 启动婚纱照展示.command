#!/bin/bash
set -e

cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

PORT=5188
URL="http://127.0.0.1:${PORT}/"

echo "=================================================="
echo "  ✨ 正在启动「星轨圣诞树婚纱照展示」"
echo "  📌 专属端口：${PORT}（不会占用其他项目常用的 5173 端口）"
echo "  🛑 展示结束后直接关闭此终端窗口，或按 Ctrl + C 即可释放端口"
echo "=================================================="

# If already running on this port, simply open the browser tab
if lsof -i :${PORT} -sTCP:LISTEN >/dev/null 2>&1; then
  echo "检测到服务已在运行，正在为你打开浏览器..."
  open "${URL}"
  exit 0
fi

# Open browser shortly after Vite binds the port
(sleep 1.5 && open "${URL}") &

exec npm run dev -- --port ${PORT} --host 127.0.0.1
