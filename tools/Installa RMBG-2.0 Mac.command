#!/usr/bin/env bash
set -euo pipefail

# Aggiunge Homebrew al PATH (necessario quando si apre con doppio clic dal Finder)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BASE_DIR="$HOME/Documents/RMBG"
CERTS_DIR="$BASE_DIR/certs"
LOG_FILE="$BASE_DIR/server.log"
PLIST_PATH="$HOME/Library/LaunchAgents/it.centrotice.rmbg.plist"

echo ""
echo "================================================================"
echo "  Centro TICE - Scontorno RMBG-2.0 leggero su Mac (C++ / CoreML)"
echo "================================================================"
echo "  Niente Python né PyTorch (~60 MB di motore + 1 file .onnx)"
echo "  Cartella di installazione: $BASE_DIR"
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
echo "[1/5] Uso Node.js: $NODE_BIN ($("$NODE_BIN" -v))"

# 2. Installa solo onnxruntime-node e sharp (~50-70 MB) in ~/Documents/RMBG
echo "[2/5] Installo il motore ONNX Runtime (CoreML) + Sharp in $BASE_DIR ..."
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

if [ ! -f "$SCRIPT_DIR/rmbg_onnx_server.mjs" ]; then
  echo "ERRORE: non trovo $SCRIPT_DIR/rmbg_onnx_server.mjs"
  read -r -p "Premi Invio per chiudere..." _
  exit 1
fi
cp "$SCRIPT_DIR/rmbg_onnx_server.mjs" "$BASE_DIR/rmbg_onnx_server.mjs"

# 3. Controlla o scarica il file .onnx di briaai/RMBG-2.0
EXISTING_ONNX=""
for f in "$BASE_DIR"/*.onnx "$BASE_DIR"/onnx/*.onnx; do
  if [ -f "$f" ]; then
    EXISTING_ONNX="$f"
    break
  fi
done

if [ -n "$EXISTING_ONNX" ]; then
  echo "[3/5] Modello ONNX già presente: $EXISTING_ONNX (salto il download)."
else
  echo ""
  echo "[3/5] Download del file ONNX di briaai/RMBG-2.0 in $BASE_DIR"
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
echo "[4/5] Configuro HTTPS locale per Safari (mkcert)..."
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

# 5. Configura avvio automatico al login (LaunchAgent)
echo ""
echo "[5/5] Configuro il servizio automatico in background..."
cat > "$PLIST_PATH" <<PLIST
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
  <string>$LOG_FILE</string>
  <key>StandardErrorPath</key>
  <string>$LOG_FILE</string>
</dict>
</plist>
PLIST

UID_NUM="$(id -u)"
launchctl bootout "gui/$UID_NUM" "$PLIST_PATH" 2>/dev/null || launchctl unload "$PLIST_PATH" 2>/dev/null || true
if ! launchctl bootstrap "gui/$UID_NUM" "$PLIST_PATH" 2>/dev/null; then
  launchctl load -w "$PLIST_PATH"
fi

echo "      Attendo avvio del server HTTPS su https://127.0.0.1:7865 ..."
HEALTH_JSON=""
for _ in $(seq 1 12); do
  if HEALTH_JSON="$(curl -sf --max-time 2 https://127.0.0.1:7865/health 2>/dev/null)"; then
    break
  fi
  sleep 1
done

echo ""
if [ -n "$HEALTH_JSON" ]; then
  echo "TUTTO PRONTO!"
  echo "  Risposta server: $HEALTH_JSON"
  echo "  Cartella locale: $BASE_DIR"
  echo "  Indirizzo PWA  : https://127.0.0.1:7865"
  echo ""
  echo "Da ora parte da solo quando accendi il Mac (consuma pochissima RAM finché non scontorni)."
  echo "La PWA Safari lo aggancerà automaticamente all'apertura."
else
  echo "ATTENZIONE: il servizio non risponde ancora su https://127.0.0.1:7865/health."
  echo "Controlla il file di log: $LOG_FILE"
fi
echo ""
read -r -p "Premi Invio per chiudere questa finestra..." _
