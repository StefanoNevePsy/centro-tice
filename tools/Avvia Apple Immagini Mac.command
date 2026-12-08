#!/bin/bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$DIR/apple_image_server.swift"
BIN="/tmp/centro-tice-apple-img-server"
PORT="${1:-8766}"

if [ ! -x "$BIN" ] || [ "$SRC" -nt "$BIN" ]; then
  echo "Compilazione Apple ImageCreator server..."
  swiftc -O "$SRC" -o "$BIN" -framework ImagePlayground -framework AppKit -framework Network
fi

echo "Avvio server immagini locale su http://127.0.0.1:$PORT"
echo "Nell'app: Immagini AI > Apple Mac (URL: http://127.0.0.1:$PORT)"
echo "Premi Ctrl+C per fermarlo."
exec "$BIN" --port "$PORT"
