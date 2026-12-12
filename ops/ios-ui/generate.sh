#!/bin/bash
set -euo pipefail
: "${RUNNER_TEMP:?}"
cd "$RUNNER_TEMP"
curl -fsSL --retry 3 https://github.com/yonaskolb/XcodeGen/releases/download/2.49.1/xcodegen.zip -o xcodegen.zip
echo "85a9fc411a8d0c1679093b9cd56f6cc4d6b360758eb8a0819cc730e10730f63b  xcodegen.zip" | shasum -a 256 --check
ditto -x -k xcodegen.zip XcodeGen
generator=$(find "$RUNNER_TEMP/XcodeGen" -type f -name xcodegen -print -quit)
test -n "$generator"
chmod +x "$generator"
"$generator" generate
