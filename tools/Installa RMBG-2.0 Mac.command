#!/usr/bin/env bash
set -euo pipefail

# Aggiunge Homebrew al PATH (necessario quando lo script si apre con doppio clic dal Finder)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BASE_DIR="$HOME/Documents/RMBG"
MODEL_DIR="$BASE_DIR/RMBG-2.0"
VENV_DIR="$BASE_DIR/.venv"
CERTS_DIR="$BASE_DIR/certs"
LOG_FILE="$BASE_DIR/server.log"
PLIST_PATH="$HOME/Library/LaunchAgents/it.centrotice.rmbg.plist"

echo ""
echo "============================================================"
echo "  Centro TICE - Installazione Scontorno RMBG-2.0 su Mac"
echo "============================================================"
echo "  Cartella di installazione: $BASE_DIR"
echo ""

mkdir -p "$BASE_DIR" "$CERTS_DIR" "$HOME/Library/LaunchAgents"

# 1. Trova Python compatibile (preferisce 3.12 Homebrew per supporto PyTorch MPS)
PY_BIN=""
for cand in /opt/homebrew/bin/python3.12 /usr/local/bin/python3.12 python3.12 python3.11 python3.13 python3; do
  if command -v "$cand" >/dev/null 2>&1; then
    PY_BIN="$(command -v "$cand")"
    break
  fi
done

if [ -z "$PY_BIN" ]; then
  echo "ERRORE: Python 3 non trovato."
  echo "Installa Homebrew e Python 3.12 da https://brew.sh poi riprova."
  read -r -p "Premi Invio per chiudere..." _
  exit 1
fi

echo "[1/5] Uso Python: $PY_BIN ($("$PY_BIN" --version))"

# 2. Crea ambiente virtuale e installa dipendenze
if [ ! -x "$VENV_DIR/bin/python" ]; then
  echo "[2/5] Creo l'ambiente Python in $VENV_DIR ..."
  "$PY_BIN" -m venv "$VENV_DIR"
else
  echo "[2/5] Ambiente Python già presente in $VENV_DIR"
fi

echo "      Installo/aggiorno PyTorch (con GPU Mac MPS) e librerie..."
"$VENV_DIR/bin/python" -m pip install --upgrade pip >/dev/null
"$VENV_DIR/bin/pip" install --upgrade \
  torch torchvision transformers pillow flask flask-cors huggingface_hub timm kornia einops

# Copia lo script server nella cartella Documenti/RMBG così resta indipendente dalla repo
if [ ! -f "$SCRIPT_DIR/rmbg_server.py" ]; then
  echo "ERRORE: non trovo $SCRIPT_DIR/rmbg_server.py"
  read -r -p "Premi Invio per chiudere..." _
  exit 1
fi
cp "$SCRIPT_DIR/rmbg_server.py" "$BASE_DIR/rmbg_server.py"

# 3. Scarica il modello briaai/RMBG-2.0 in ~/Documents/RMBG/RMBG-2.0
MODEL_OK=0
if [ -f "$MODEL_DIR/config.json" ] && (compgen -G "$MODEL_DIR/*.safetensors" >/dev/null || compgen -G "$MODEL_DIR/*.bin" >/dev/null); then
  MODEL_OK=1
fi

if [ "$MODEL_OK" -eq 1 ]; then
  echo "[3/5] Modello RMBG-2.0 già presente in $MODEL_DIR (salto il download)."
else
  echo ""
  echo "[3/5] Download di briaai/RMBG-2.0 in $MODEL_DIR"
  echo "      Il modello è gratuito per uso non commerciale, ma Hugging Face richiede:"
  echo "      1) Aver accettato i termini su https://huggingface.co/briaai/RMBG-2.0"
  echo "      2) Un token personale di lettura (hf_...) creato su:"
  echo "         https://huggingface.co/settings/tokens"
  echo ""
  TOKEN="${HF_TOKEN:-}"
  if [ -z "$TOKEN" ]; then
    read -r -s -p "      Incolla il token Hugging Face (non si vede mentre scrivi) e premi Invio: " TOKEN
    echo ""
  fi
  if [ -z "$TOKEN" ]; then
    echo "ERRORE: token Hugging Face vuoto. Impossibile scaricare briaai/RMBG-2.0."
    read -r -p "Premi Invio per chiudere..." _
    exit 1
  fi

  echo "      Scarico i file del modello (~1 GB)..."
  mkdir -p "$MODEL_DIR"
  HF_TOKEN_ENV="$TOKEN" RMBG_DL_DIR="$MODEL_DIR" "$VENV_DIR/bin/python" - <<'PY'
import os
from huggingface_hub import snapshot_download

snapshot_download(
    repo_id="briaai/RMBG-2.0",
    local_dir=os.environ["RMBG_DL_DIR"],
    token=os.environ["HF_TOKEN_ENV"],
)
print("      Download completato.")
PY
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

echo "      Se macOS ti chiede la password del Mac, inseriscila per rendere attendibile HTTPS locale in Safari."
mkcert -install
mkcert -cert-file "$CERTS_DIR/cert.pem" -key-file "$CERTS_DIR/key.pem" 127.0.0.1 localhost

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
    <string>$VENV_DIR/bin/python</string>
    <string>$BASE_DIR/rmbg_server.py</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>RMBG_MODEL</key>
    <string>$MODEL_DIR</string>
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
    <key>PYTHONUNBUFFERED</key>
    <string>1</string>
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
for _ in $(seq 1 15); do
  if HEALTH_JSON="$(curl -sf --max-time 2 https://127.0.0.1:7865/health 2>/dev/null)"; then
    break
  fi
  sleep 1
done

echo ""
if [ -n "$HEALTH_JSON" ]; then
  echo "TUTTO PRONTO!"
  echo "  Risposta server: $HEALTH_JSON"
  echo "  Modello locale : $MODEL_DIR"
  echo "  Indirizzo PWA  : https://127.0.0.1:7865"
  echo ""
  echo "Da ora parte da solo quando accendi il Mac (consuma quasi zero finché non scontorni)."
  echo "La PWA Safari lo aggancerà automaticamente all'apertura."
else
  echo "ATTENZIONE: il servizio non risponde ancora su https://127.0.0.1:7865/health."
  echo "Controlla il file di log: $LOG_FILE"
fi
echo ""
read -r -p "Premi Invio per chiudere questa finestra..." _
