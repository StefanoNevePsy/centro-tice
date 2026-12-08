#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$SCRIPT_DIR/CentroTiceAIApp.swift"
if [ ! -f "$SRC" ]; then
  echo "ERRORE: non trovo $SRC"
  exit 1
fi

APP_NAME="Centro TICE AI.app"
DEST_DIR="/Applications"
if [ ! -w "$DEST_DIR" ]; then
  DEST_DIR="$HOME/Applications"
  mkdir -p "$DEST_DIR"
fi
APP_PATH="$DEST_DIR/$APP_NAME"
CONTENTS="$APP_PATH/Contents"
MACOS_DIR="$CONTENTS/MacOS"

echo ""
echo "==============================================================="
echo "  Centro TICE - Installazione App di Controllo Mac (Launchpad)"
echo "==============================================================="
echo ""

# 1. Spegne eventuali servizi sempre attivi in background (LaunchAgent)
echo "[1/3] Disattivo eventuali servizi automatici sempre accesi..."
UID_NUM="$(id -u)"
for lbl in it.centrotice.rmbg it.centrotice.apple-img; do
  PLIST="$HOME/Library/LaunchAgents/$lbl.plist"
  if [ -f "$PLIST" ]; then
    launchctl bootout "gui/$UID_NUM" "$PLIST" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true
    rm -f "$PLIST"
    echo "      Rimosso avvio automatico: $lbl"
  fi
done

# 2. Compila l'app nativa macOS (.app)
echo "[2/3] Compilo '$APP_NAME' in $APP_PATH ..."
mkdir -p "$MACOS_DIR"
swiftc -O "$SRC" -o "$MACOS_DIR/CentroTiceAI" -framework AppKit -framework Foundation

cat > "$CONTENTS/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Centro TICE AI</string>
  <key>CFBundleDisplayName</key>
  <string>Centro TICE AI</string>
  <key>CFBundleIdentifier</key>
  <string>it.centrotice.ai-control</string>
  <key>CFBundleVersion</key>
  <string>1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleExecutable</key>
  <string>CentroTiceAI</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST

touch "$APP_PATH"
echo "[3/3] Fatto! L'app è pronta in: $APP_PATH"
echo "      La trovi subito in Applicazioni, Spotlight e Launchpad."
echo ""
if [ "${NO_PAUSE:-0}" != "1" ]; then
  read -r -p "Premi Invio per chiudere..." _
fi
