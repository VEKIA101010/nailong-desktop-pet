#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

APP="DesktopPet"
BUILD="build"

rm -rf "$BUILD"
mkdir -p "$BUILD"

# 1. 生成图标 PNG（取精灵图第一帧）
python3 tools/make_icon.py renderer/assets/spritesheet.webp "$BUILD/icon.png"

# 2. PNG -> icns
ICONSET="$BUILD/pet.iconset"
mkdir -p "$ICONSET"
sips -z 16 16 "$BUILD/icon.png" --out "$ICONSET/icon_16x16.png" >/dev/null
sips -z 32 32 "$BUILD/icon.png" --out "$ICONSET/icon_16x16@2x.png" >/dev/null
sips -z 32 32 "$BUILD/icon.png" --out "$ICONSET/icon_32x32.png" >/dev/null
sips -z 64 64 "$BUILD/icon.png" --out "$ICONSET/icon_32x32@2x.png" >/dev/null
sips -z 128 128 "$BUILD/icon.png" --out "$ICONSET/icon_128x128.png" >/dev/null
sips -z 256 256 "$BUILD/icon.png" --out "$ICONSET/icon_128x128@2x.png" >/dev/null
sips -z 256 256 "$BUILD/icon.png" --out "$ICONSET/icon_256x256.png" >/dev/null
sips -z 512 512 "$BUILD/icon.png" --out "$ICONSET/icon_256x256@2x.png" >/dev/null
sips -z 512 512 "$BUILD/icon.png" --out "$ICONSET/icon_512x512.png" >/dev/null
cp "$BUILD/icon.png" "$ICONSET/icon_512x512@2x.png"
iconutil -c icns "$ICONSET" -o "$BUILD/pet.icns"

# 3. 组装 .app
APPDIR="$BUILD/$APP.app"
cp -R node_modules/electron/dist/Electron.app "$APPDIR"
rm -f "$APPDIR/Contents/Resources/default_app.asar"
mkdir -p "$APPDIR/Contents/Resources/app"
cp package.json main.js preload.js weather.js "$APPDIR/Contents/Resources/app/"
cp -R renderer "$APPDIR/Contents/Resources/app/"
cp "$BUILD/pet.icns" "$APPDIR/Contents/Resources/pet.icns"

# 4. 修改 Info.plist
PLIST="$APPDIR/Contents/Info.plist"
PB=/usr/libexec/PlistBuddy
VERSION=$(python3 -c "import json;print(json.load(open('package.json'))['version'])")
$PB -c "Set :CFBundleDisplayName 桌宠" "$PLIST"
$PB -c "Set :CFBundleName 桌宠" "$PLIST"
$PB -c "Set :CFBundleIdentifier com.local.desktoppet" "$PLIST"
$PB -c "Set :CFBundleShortVersionString $VERSION" "$PLIST"
$PB -c "Set :CFBundleVersion $VERSION" "$PLIST"
$PB -c "Set :CFBundleIconFile pet.icns" "$PLIST"
$PB -c "Delete :ElectronAsarIntegrity" "$PLIST" 2>/dev/null || true
$PB -c "Add :LSUIElement bool true" "$PLIST" 2>/dev/null || $PB -c "Set :LSUIElement true" "$PLIST"

# 5. 临时签名（本机运行）
codesign --force --deep --sign - "$APPDIR"

echo "built: $APPDIR"
