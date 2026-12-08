#!/bin/bash
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$DIR/apple_image_server.swift"
BIN="/tmp/centro-tice-apple-img-server"
PORT="${1:-8766}"

if [ ! -x "$BIN" ] || [ "$SRC" -nt "$BIN" ]; then
  echo "Compilazione Apple ImageCreator server..."
  swiftc -O "$SRC" -o "$BIN" -framework ImagePlayground -framework AppKit -framework Network -framework Security
fi

CERTS_DIR="$HOME/Documents/RMBG/certs"
if [ ! -f "$CERTS_DIR/cert.pem" ] || [ ! -f "$CERTS_DIR/key.pem" ]; then
  CERTS_DIR="$HOME/Documents/CentroTICE-Local/certs"
fi

if ! command -v mkcert >/dev/null 2>&1 && command -v brew >/dev/null 2>&1; then
  echo "Installo mkcert tramite Homebrew per HTTPS locale (necessario su Safari PWA)..."
  brew install mkcert
fi

if command -v mkcert >/dev/null 2>&1; then
  mkdir -p "$CERTS_DIR"
  if [ ! -f "$CERTS_DIR/cert.pem" ] || [ ! -f "$CERTS_DIR/key.pem" ]; then
    echo "Configuro certificato HTTPS locale per Safari (potrebbe chiederti la password del Mac)..."
    mkcert -install
    mkcert -cert-file "$CERTS_DIR/cert.pem" -key-file "$CERTS_DIR/key.pem" 127.0.0.1 localhost
  fi
  P12_FILE="$CERTS_DIR/identity.p12"
  if [ ! -f "$P12_FILE" ] || [ "$CERTS_DIR/cert.pem" -nt "$P12_FILE" ]; then
    /usr/bin/openssl pkcs12 -export \
      -inkey "$CERTS_DIR/key.pem" \
      -in "$CERTS_DIR/cert.pem" \
      -out "$P12_FILE" \
      -passout pass:tice
  fi
  echo "Avvio server immagini locale in HTTPS su https://127.0.0.1:$PORT"
  echo "Nell'app: Immagini AI > Apple Mac (URL: https://127.0.0.1:$PORT)"
  echo "Premi Ctrl+C per fermarlo."
  exec "$BIN" --port "$PORT" --p12 "$P12_FILE" --p12-pass tice
fi

echo "Avviso: mkcert non disponibile, avvio in HTTP su http://127.0.0.1:$PORT (Safari PWA potrebbe bloccarlo)."
echo "Premi Ctrl+C per fermarlo."
exec "$BIN" --port "$PORT"
