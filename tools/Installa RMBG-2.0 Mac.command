#!/usr/bin/env bash
set -euo pipefail

# Aggiunge Homebrew al PATH (necessario quando si apre con doppio clic dal Finder)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BASE_DIR="$HOME/Documents/RMBG"
CERTS_DIR="$BASE_DIR/certs"
LOG_RMBG="$BASE_DIR/server.log"
LOG_APPLE="$BASE_DIR/apple_img.log"
PLIST_RMBG="$HOME/Library/LaunchAgents/it.centrotice.rmbg.plist"
PLIST_APPLE="$HOME/Library/LaunchAgents/it.centrotice.apple-img.plist"

echo ""
echo "=================================================================="
echo "  Centro TICE - Installazione locale su Mac (Scontorno + Apple AI)"
echo "=================================================================="
echo "  Tutto viene installato dentro: $BASE_DIR"
echo "  Dopo l'installazione non ti servirà più aprire questa cartella."
echo ""

mkdir -p "$BASE_DIR" "$CERTS_DIR" "$HOME/Library/LaunchAgents"

# 1. Trova Node.js (incluso nvm o Homebrew)
NODE_BIN=""
if command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
elif [ -d "$HOME/.nvm/versions/node" ]; then
  NODE_BIN="$(ls -1 "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
fi

if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  if command -v brew >/dev/null 2>&1; then
    echo "Node.js non trovato: lo installo con Homebrew..."
    brew install node
    NODE_BIN="$(command -v node)"
  else
    echo "ERRORE: Node.js non trovato. Installalo da https://nodejs.org o con Homebrew (brew install node)."
    read -r -p "Premi Invio per chiudere..." _
    exit 1
  fi
fi

export PATH="$(dirname "$NODE_BIN"):$PATH"
NPM_BIN="$(dirname "$NODE_BIN")/npm"
echo "[1/6] Uso Node.js: $NODE_BIN ($("$NODE_BIN" -v))"

# 2. Installa solo onnxruntime-node e sharp (~50-70 MB) in ~/Documents/RMBG
echo "[2/6] Installo il motore ONNX Runtime (CoreML) + Sharp in $BASE_DIR ..."
if [ ! -f "$BASE_DIR/package.json" ]; then
  cat > "$BASE_DIR/package.json" <<'JSON'
{
  "name": "centro-tice-rmbg-onnx",
  "private": true,
  "type": "module"
}
JSON
fi

(
  cd "$BASE_DIR"
  "$NPM_BIN" install --omit=dev --no-audit --no-fund onnxruntime-node sharp
)

# Copia rmbg_onnx_server.mjs dentro ~/Documents/RMBG (cerca prima qui poi in BASE_DIR)
SRC_RMBG=""
if [ -f "$SCRIPT_DIR/rmbg_onnx_server.mjs" ]; then
  SRC_RMBG="$SCRIPT_DIR/rmbg_onnx_server.mjs"
elif [ -f "$BASE_DIR/rmbg_onnx_server.mjs" ]; then
  SRC_RMBG="$BASE_DIR/rmbg_onnx_server.mjs"
fi
if [ -z "$SRC_RMBG" ]; then
  echo "ERRORE: non trovo rmbg_onnx_server.mjs né in $SCRIPT_DIR né in $BASE_DIR"
  read -r -p "Premi Invio per chiudere..." _
  exit 1
fi
if [ "$SRC_RMBG" != "$BASE_DIR/rmbg_onnx_server.mjs" ]; then
  cp "$SRC_RMBG" "$BASE_DIR/rmbg_onnx_server.mjs"
fi

# 3. Controlla o scarica il file .onnx di briaai/RMBG-2.0
EXISTING_ONNX=""
for f in "$BASE_DIR"/*.onnx "$BASE_DIR"/onnx/*.onnx; do
  if [ -f "$f" ]; then
    EXISTING_ONNX="$f"
    break
  fi
done

if [ -n "$EXISTING_ONNX" ]; then
  echo "[3/6] Modello ONNX già presente: $EXISTING_ONNX (salto il download)."
else
  echo ""
  echo "[3/6] Download del file ONNX di briaai/RMBG-2.0 in $BASE_DIR"
  echo "      Scegli quale file scaricare:"
  echo "        1) model_quantized.onnx (349 MB - consigliato: veloce e leggero)"
  echo "        2) model.onnx           (977 MB - precisione massima)"
  echo "        3) Lo scarico io a mano dal browser e lo metto in $BASE_DIR"
  echo ""
  read -r -p "      Scelta [1]: " CHOICE
  CHOICE="${CHOICE:-1}"

  if [ "$CHOICE" = "3" ]; then
    echo ""
    echo "      Scarica il file da: https://huggingface.co/briaai/RMBG-2.0/tree/main/onnx"
    echo "      Salvalo direttamente dentro: $BASE_DIR"
    echo "      Poi riapri questo script per completare l'avvio."
    read -r -p "      Premi Invio per chiudere..." _
    exit 0
  fi

  ONNX_FILE="model_quantized.onnx"
  if [ "$CHOICE" = "2" ]; then
    ONNX_FILE="model.onnx"
  fi

  echo ""
  echo "      Hugging Face richiede (una sola volta, gratis):"
  echo "      1) Aver accettato la licenza su https://huggingface.co/briaai/RMBG-2.0"
  echo "      2) Un token di lettura (hf_...) da https://huggingface.co/settings/tokens"
  echo ""
  TOKEN="${HF_TOKEN:-}"
  if [ -z "$TOKEN" ]; then
    read -r -s -p "      Incolla il token Hugging Face (non si vede mentre scrivi) e premi Invio: " TOKEN
    echo ""
  fi
  if [ -z "$TOKEN" ]; then
    echo "ERRORE: token vuoto. Puoi comunque scaricare $ONNX_FILE dal browser su:"
    echo "https://huggingface.co/briaai/RMBG-2.0/tree/main/onnx"
    echo "e copiarlo in $BASE_DIR."
    read -r -p "Premi Invio per chiudere..." _
    exit 1
  fi

  URL="https://huggingface.co/briaai/RMBG-2.0/resolve/main/onnx/$ONNX_FILE"
  DEST="$BASE_DIR/$ONNX_FILE"
  echo "      Scarico $ONNX_FILE in $DEST ..."
  curl -fL --progress-bar -H "Authorization: Bearer $TOKEN" "$URL" -o "$DEST.part"
  mv "$DEST.part" "$DEST"
  echo "      Download completato."
fi

# 4. Certificato HTTPS locale con mkcert (necessario perché Safari PWA accetti 127.0.0.1)
echo ""
echo "[4/6] Configuro HTTPS locale per Safari (mkcert)..."
if ! command -v mkcert >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "      Installo mkcert tramite Homebrew..."
    brew install mkcert
  else
    echo "ERRORE: mkcert e brew non trovati."
    echo "Installa Homebrew (https://brew.sh) oppure esegui: brew install mkcert"
    read -r -p "Premi Invio per chiudere..." _
    exit 1
  fi
fi

if [ ! -f "$CERTS_DIR/cert.pem" ] || [ ! -f "$CERTS_DIR/key.pem" ]; then
  echo "      Se macOS ti chiede la password del Mac, inseriscila per rendere attendibile HTTPS locale in Safari."
  mkcert -install
  mkcert -cert-file "$CERTS_DIR/cert.pem" -key-file "$CERTS_DIR/key.pem" 127.0.0.1 localhost
else
  echo "      Certificati HTTPS già presenti in $CERTS_DIR."
fi

# 5. Prepara Apple Image Playground locale dentro ~/Documents/RMBG
APPLE_READY=0
SRC_APPLE=""
if [ -f "$SCRIPT_DIR/apple_image_server.swift" ]; then
  SRC_APPLE="$SCRIPT_DIR/apple_image_server.swift"
elif [ -f "$BASE_DIR/apple_image_server.swift" ]; then
  SRC_APPLE="$BASE_DIR/apple_image_server.swift"
fi

echo ""
if [ -n "$SRC_APPLE" ] && command -v swiftc >/dev/null 2>&1; then
  echo "[5/6] Compilo Apple Image Playground in $BASE_DIR/apple_image_server ..."
  if [ "$SRC_APPLE" != "$BASE_DIR/apple_image_server.swift" ]; then
    cp "$SRC_APPLE" "$BASE_DIR/apple_image_server.swift"
  fi
  if [ -f "$SCRIPT_DIR/Avvia Apple Immagini Mac.command" ] && [ "$SCRIPT_DIR/Avvia Apple Immagini Mac.command" != "$BASE_DIR/Avvia Apple Immagini Mac.command" ]; then
    cp "$SCRIPT_DIR/Avvia Apple Immagini Mac.command" "$BASE_DIR/Avvia Apple Immagini Mac.command"
    chmod +x "$BASE_DIR/Avvia Apple Immagini Mac.command"
  fi

  if [ ! -x "$BASE_DIR/apple_image_server" ] || [ "$BASE_DIR/apple_image_server.swift" -nt "$BASE_DIR/apple_image_server" ]; then
    swiftc -O "$BASE_DIR/apple_image_server.swift" -o "$BASE_DIR/apple_image_server" \
      -framework ImagePlayground -framework AppKit -framework Network -framework Security
  fi

  P12_FILE="$CERTS_DIR/identity.p12"
  if [ ! -f "$P12_FILE" ] || [ "$CERTS_DIR/cert.pem" -nt "$P12_FILE" ]; then
    /usr/bin/openssl pkcs12 -export \
      -inkey "$CERTS_DIR/key.pem" \
      -in "$CERTS_DIR/cert.pem" \
      -out "$P12_FILE" \
      -passout pass:tice
  fi
  APPLE_READY=1
else
  echo "[5/6] Apple Image Playground saltato (swiftc o apple_image_server.swift non trovato)."
fi

# 6. Configura avvio automatico al login (LaunchAgent) per entrambi i servizi
echo ""
echo "[6/6] Configuro i servizi automatici in background..."
UID_NUM="$(id -u)"

cat > "$PLIST_RMBG" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>it.centrotice.rmbg</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$BASE_DIR/rmbg_onnx_server.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>RMBG_MODEL</key>
    <string>$BASE_DIR</string>
    <key>RMBG_HOST</key>
    <string>127.0.0.1</string>
    <key>RMBG_PORT</key>
    <string>7865</string>
    <key>RMBG_IDLE_MIN</key>
    <string>10</string>
    <key>RMBG_CERT</key>
    <string>$CERTS_DIR/cert.pem</string>
    <key>RMBG_KEY</key>
    <string>$CERTS_DIR/key.pem</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$LOG_RMBG</string>
  <key>StandardErrorPath</key>
  <string>$LOG_RMBG</string>
</dict>
</plist>
PLIST

launchctl bootout "gui/$UID_NUM" "$PLIST_RMBG" 2>/dev/null || launchctl unload "$PLIST_RMBG" 2>/dev/null || true
if ! launchctl bootstrap "gui/$UID_NUM" "$PLIST_RMBG" 2>/dev/null; then
  launchctl load -w "$PLIST_RMBG"
fi

if [ "$APPLE_READY" -eq 1 ]; then
  cat > "$PLIST_APPLE" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>it.centrotice.apple-img</string>
  <key>ProgramArguments</key>
  <array>
    <string>$BASE_DIR/apple_image_server</string>
    <string>--port</string>
    <string>8766</string>
    <string>--p12</string>
    <string>$CERTS_DIR/identity.p12</string>
    <string>--p12-pass</string>
    <string>tice</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$LOG_APPLE</string>
  <key>StandardErrorPath</key>
  <string>$LOG_APPLE</string>
</dict>
</plist>
PLIST

  launchctl bootout "gui/$UID_NUM" "$PLIST_APPLE" 2>/dev/null || launchctl unload "$PLIST_APPLE" 2>/dev/null || true
  if ! launchctl bootstrap "gui/$UID_NUM" "$PLIST_APPLE" 2>/dev/null; then
    launchctl load -w "$PLIST_APPLE"
  fi
fi

echo "      Attendo avvio dei servizi HTTPS..."
HEALTH_RMBG=""
for _ in $(seq 1 12); do
  if HEALTH_RMBG="$(curl -sf --max-time 2 https://127.0.0.1:7865/health 2>/dev/null)"; then
    break
  fi
  sleep 1
done

HEALTH_APPLE=""
if [ "$APPLE_READY" -eq 1 ]; then
  for _ in $(seq 1 10); do
    if HEALTH_APPLE="$(curl -sf --max-time 3 https://127.0.0.1:8766/health 2>/dev/null)"; then
      break
    fi
    sleep 1
  done
fi

echo ""
if [ -n "$HEALTH_RMBG" ]; then
  echo "SCONTORNO RMBG-2.0 PRONTO!"
  echo "  Risposta : $HEALTH_RMBG"
  echo "  Indirizzo: https://127.0.0.1:7865"
else
  echo "ATTENZIONE: il servizio RMBG non risponde ancora su https://127.0.0.1:7865/health."
  echo "Controlla il log: $LOG_RMBG"
fi

if [ "$APPLE_READY" -eq 1 ]; then
  echo ""
  if [ -n "$HEALTH_APPLE" ]; then
    echo "APPLE IMAGE PLAYGROUND PRONTO!"
    echo "  Risposta : $HEALTH_APPLE"
    echo "  Indirizzo: https://127.0.0.1:8766"
  else
    echo "ATTENZIONE: Apple Image Playground non risponde ancora su https://127.0.0.1:8766/health."
    echo "Controlla il log: $LOG_APPLE (su Mac serve Apple Intelligence attiva nelle Impostazioni)."
  fi
fi

echo ""
echo "Tutti i file sono ora in: $BASE_DIR"
echo "Entrambi i servizi partono da soli all'accensione del Mac e vengono agganciati dalla PWA Safari."
echo ""
read -r -p "Premi Invio per chiudere questa finestra..." _
