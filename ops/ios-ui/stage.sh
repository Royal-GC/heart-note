#!/bin/bash
set -euo pipefail

# The simulator and the device build share an identical resource inventory
# and the same app and extension targets. No signing files are copied in.
test -n "$RUNNER_TEMP"
mkdir -p "$RUNNER_TEMP/tests" "$RUNNER_TEMP/HomeScene"
cp -R ios "$RUNNER_TEMP/sim-source"
cp -R shared/icons "$RUNNER_TEMP/SceneIcons"
cp ops/ios-ui/project.yml "$RUNNER_TEMP/project.yml"
while IFS= read -r name || [[ -n "$name" ]]; do
    [[ "$name" =~ ^home(-[a-z0-9-]+)?[.](js|css|html|webp|glb)$ ]]
    cp "server/web/$name" "$RUNNER_TEMP/HomeScene/"
done < shared/home-assets.txt
bash ops/ios-ui/generate.sh
