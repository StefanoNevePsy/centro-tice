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
RES_DIR="$CONTENTS/Resources"

echo ""
echo "==============================================================="
echo "  Centro TICE - Installazione App di Controllo Mac (Launchpad)"
echo "==============================================================="
echo ""

# 1. Spegne eventuali servizi sempre attivi in background (LaunchAgent)
echo "[1/4] Disattivo eventuali servizi automatici sempre accesi..."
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
echo "[2/4] Compilo '$APP_NAME' in $APP_PATH ..."
mkdir -p "$MACOS_DIR" "$RES_DIR"
swiftc -O "$SRC" -o "$MACOS_DIR/CentroTiceAI" -framework AppKit -framework Foundation

# 3. Genera icona macOS (AppIcon.icns) coerente con Centro TICE
echo "[3/4] Creo l'icona dell'app (AppIcon.icns)..."
TMP_ICON_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_ICON_DIR"' EXIT
ICON_1024="$TMP_ICON_DIR/icon_1024.png"
ICONSET="$TMP_ICON_DIR/AppIcon.iconset"
mkdir -p "$ICONSET"

ICON_OUT="$ICON_1024" swift - <<'SWIFT'
import AppKit
import Foundation

let outPath = ProcessInfo.processInfo.environment["ICON_OUT"]!
let size = 1024
let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: size,
    pixelsHigh: size,
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
)!
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = ctx
let cg = ctx.cgContext

// Sfondo arrotondato stile icona macOS (inchiostro caldo Centro TICE)
let pad: CGFloat = 96
let boxRect = CGRect(x: pad, y: pad, width: CGFloat(size) - pad * 2, height: CGFloat(size) - pad * 2)
let rounded = NSBezierPath(roundedRect: boxRect, xRadius: 196, yRadius: 196)
rounded.addClip()

let bgGrad = NSGradient(
    starting: NSColor(calibratedRed: 0.13, green: 0.11, blue: 0.10, alpha: 1.0),
    ending: NSColor(calibratedRed: 0.22, green: 0.17, blue: 0.15, alpha: 1.0)
)!
bgGrad.draw(in: rounded, angle: 120)

// Bordo sottile caldo
let borderPath = NSBezierPath(roundedRect: boxRect.insetBy(dx: 4, dy: 4), xRadius: 192, yRadius: 192)
NSColor(calibratedRed: 0.97, green: 0.95, blue: 0.92, alpha: 0.14).setStroke()
borderPath.lineWidth = 8
borderPath.stroke()

func sparklePath(cx: CGFloat, cy: CGFloat, r: CGFloat, inner: CGFloat) -> NSBezierPath {
    let p = NSBezierPath()
    p.move(to: NSPoint(x: cx, y: cy + r))
    p.curve(to: NSPoint(x: cx + r, y: cy),
            controlPoint1: NSPoint(x: cx + inner, y: cy + inner * 1.1),
            controlPoint2: NSPoint(x: cx + inner * 1.1, y: cy + inner))
    p.curve(to: NSPoint(x: cx, y: cy - r),
            controlPoint1: NSPoint(x: cx + inner * 1.1, y: cy - inner),
            controlPoint2: NSPoint(x: cx + inner, y: cy - inner * 1.1))
    p.curve(to: NSPoint(x: cx - r, y: cy),
            controlPoint1: NSPoint(x: cx - inner, y: cy - inner * 1.1),
            controlPoint2: NSPoint(x: cx - inner * 1.1, y: cy - inner))
    p.curve(to: NSPoint(x: cx, y: cy + r),
            controlPoint1: NSPoint(x: cx - inner * 1.1, y: cy + inner),
            controlPoint2: NSPoint(x: cx - inner, y: cy + inner * 1.1))
    p.close()
    return p
}

// Scintilla principale in gradiente vermiglio -> oro
let mainStar = sparklePath(cx: 492, cy: 492, r: 245, inner: 42)
let starGrad = NSGradient(
    starting: NSColor(calibratedRed: 0.88, green: 0.35, blue: 0.28, alpha: 1.0),
    ending: NSColor(calibratedRed: 0.96, green: 0.62, blue: 0.08, alpha: 1.0)
)!
starGrad.draw(in: mainStar, angle: 45)

// Scintille secondarie color carta calda
NSColor(calibratedRed: 0.97, green: 0.95, blue: 0.92, alpha: 0.92).setFill()
sparklePath(cx: 716, cy: 716, r: 84, inner: 16).fill()
sparklePath(cx: 298, cy: 700, r: 44, inner: 9).fill()

// Piccolo anello centrale luminoso
cg.setFillColor(NSColor(calibratedRed: 0.97, green: 0.95, blue: 0.92, alpha: 0.28).cgColor)
cg.fillEllipse(in: CGRect(x: 468, y: 468, width: 48, height: 48))

NSGraphicsContext.restoreGraphicsState()
let pngData = rep.representation(using: .png, properties: [:])!
try pngData.write(to: URL(fileURLWithPath: outPath))
SWIFT

for sz in 16 32 128 256 512; do
  /usr/bin/sips -z "$sz" "$sz" "$ICON_1024" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  /usr/bin/sips -z "$sz2" "$sz2" "$ICON_1024" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns "$ICONSET" -o "$RES_DIR/AppIcon.icns"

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
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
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
echo "[4/4] Fatto! L'app con la nuova icona è pronta in: $APP_PATH"
echo "      La trovi subito in Applicazioni, Spotlight e Launchpad."
echo ""
if [ "${NO_PAUSE:-0}" != "1" ]; then
  read -r -p "Premi Invio per chiudere..." _
fi
