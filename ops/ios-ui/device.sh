#!/bin/bash
set -euo pipefail

# Build both targets with Xcode's normal process-info-plist and Embed App
# Extensions phases. Personal signing is applied later, after download.
test -n "$RUNNER_TEMP"
derived="$RUNNER_TEMP/build-device"
app="$derived/Build/Products/Release-iphoneos/HeartNote.app"
widget="$app/PlugIns/HeartNoteWidgets.appex"
xcodebuild -quiet -project "$RUNNER_TEMP/HeartControls.xcodeproj" -scheme HeartNote \
  -sdk iphoneos -destination 'generic/platform=iOS' -configuration Release \
  -derivedDataPath "$derived" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO \
  COMPRESS_PNG_FILES=NO ARCHS=arm64 build
plist() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Info.plist"; }
for target in "$app" "$widget"; do
  plutil -lint "$target/Info.plist"
  binary="$target/$(plist "$target" CFBundleExecutable)"
  test -x "$binary"
  xcrun lipo "$binary" -verify_arch arm64
  xcrun vtool -show-build "$binary"
  test "$(plist "$target" UIDeviceFamily:0)" = 1
  test "$(plist "$target" DTPlatformName)" = iphoneos
  test "$(plist "$target" CFBundleSupportedPlatforms:0)" = iPhoneOS
  test -n "$(plist "$target" DTSDKName)"
  test -n "$(plist "$target" DTXcode)"
  test ! -e "$target/embedded.mobileprovision"
done
for key in CFBundleShortVersionString CFBundleVersion MinimumOSVersion; do
  test "$(plist "$app" "$key")" = "$(plist "$widget" "$key")"
done
test "$(plist "$app" CFBundleIdentifier)" = fun.royalgc.heartnote
test "$(plist "$widget" CFBundleIdentifier)" = "$(plist "$app" CFBundleIdentifier).widgets"
test "$(plist "$widget" NSExtension:NSExtensionPointIdentifier)" = com.apple.widgetkit-extension
test "$(plist "$widget" CFBundlePackageType)" = XPC!
otool -l "$widget/HeartNoteWidgets" | grep -A 2 LC_RPATH
for file in ios/HeartNote.entitlements ios/Widgets/HeartNoteWidgets.entitlements; do
  plutil -lint "$file"
  test "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.application-groups:0' "$file")" = group.fun.royalgc.heartnote
done
cmp ios/OfflineWidget.js "$app/OfflineWidget.js"
for f in ios/AppIcon*.png shared/icons/hn_*.png; do
  test -s "$app/$(basename "$f")"
done
while IFS= read -r name || [[ -n "$name" ]]; do
  cmp "server/web/$name" "$app/HomeScene/$name"
done < shared/home-assets.txt
mkdir -p "$RUNNER_TEMP/ipa/Payload" "$GITHUB_WORKSPACE/ios-artifact"
ditto --norsrc --noextattr "$app" "$RUNNER_TEMP/ipa/Payload/HeartNote.app"
(cd "$RUNNER_TEMP/ipa" && /usr/bin/zip -qry "$GITHUB_WORKSPACE/ios-artifact/HeartNote-unsigned.ipa" Payload)
/usr/bin/unzip -tq ios-artifact/HeartNote-unsigned.ipa
