#!/usr/bin/env bash
set -Eeuo pipefail

stage=${1:?missing staging directory}
release=${2:?missing release name}
[[ $release =~ ^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}$ ]]
test "$(id -u)" -eq 0

exec 9>/run/lock/heart-note-deploy.lock
flock -w 30 9

home=/opt/heart-note
current=$home/current
target=$home/releases/$release
backup=/var/backups/heart-note/$release
site=$(readlink -f /etc/nginx/sites-enabled/royalgc)
snippet=/etc/nginx/snippets/heart-note.conf
zones=/etc/nginx/conf.d/heart-note-zones.conf
unit=/etc/systemd/system/heart-note.service
include='    include /etc/nginx/snippets/heart-note.conf;'
test "$site" = /etc/nginx/sites-available/royalgc
test ! -e "$current" || test -L "$current"
test ! -e "$target"

if [[ -L $current ]]; then previous=$(readlink "$current"); else previous=; fi
if systemctl is-active --quiet heart-note.service; then was_active=1; else was_active=0; fi
if systemctl is-enabled --quiet heart-note.service 2>/dev/null; then was_enabled=1; else was_enabled=0; fi

install -d -m 0700 "$backup"
cp -ap "$site" "$backup/site"
for key in snippet zones unit; do
    original=${!key}
    if [[ -f $original ]]; then cp -ap "$original" "$backup/$key"; fi
done

switched=0
reload_attempted=0
rollback() {
    result=$?
    trap - ERR
    set +e
    if (( ! was_enabled )); then systemctl disable heart-note.service >/dev/null 2>&1; fi
    if (( switched )); then
        if [[ -n $previous ]]; then
            ln -s "$previous" "$home/.rollback-$release" && mv -Tf "$home/.rollback-$release" "$current"
        else
            rm -f "$current"
        fi
    fi
    cp -ap "$backup/site" "$site"
    for key in snippet zones unit; do
        destination=${!key}
        if [[ -f $backup/$key ]]; then
            cp -ap "$backup/$key" "$destination"
        else
            rm -f "$destination"
        fi
    done
    systemctl daemon-reload
    if (( was_active )); then systemctl restart heart-note.service; else systemctl stop heart-note.service; fi
    if (( reload_attempted )); then nginx -t && systemctl reload nginx; fi
    echo "Heart Note deployment failed. Previous configuration restored from $backup." >&2
    exit "$result"
}
trap rollback ERR

install -d -m 0755 "$home" "$home/releases" "$target" "$target/web"
install -m 0644 "$stage/server/app.py" "$target/app.py"
install -m 0644 "$stage/server/heart_push.py" "$target/heart_push.py"
install -m 0644 "$stage/server/heart_home.py" "$stage/server/heart_records.py" "$target/"
install -m 0644 "$stage/server/home_geometry.py" "$stage/server/home_geometry.json" "$target/"
install -m 0644 "$stage/server/heart_vault.py" "$target/heart_vault.py"
install -m 0644 "$stage/server/heart_apns.py" "$target/heart_apns.py"
for asset in index.html app.js style.css push.js push.css sw.js notifications.html notifications.webmanifest \
    heart-note.webmanifest push-icon.png push-icon-large.png; do
    install -m 0644 "$stage/server/web/$asset" "$target/web/$asset"
done
while IFS= read -r name || [[ -n "$name" ]]; do
    name=${name%$'\r'}
    [[ "$name" =~ ^home(-[a-z0-9-]+)?[.](js|css|html|webp|glb)$ ]] || exit 1
    install -m 0644 "$stage/server/web/$name" "$target/web/$name"
done < "$stage/shared/home-assets.txt"
/usr/bin/python3 -I -B -c 'import sys; path = sys.argv[1]; compile(open(path, "rb").read(), path, "exec")' "$target/app.py"
/usr/bin/python3 -I -B -c 'import cryptography, sys; path = sys.argv[1]; compile(open(path, "rb").read(), path, "exec")' "$target/heart_push.py"
systemd-analyze verify "$stage/ops/heart-note.service"

nginx_changed=0
# Preserve the separately published fitting room when upgrading the main app.
candidate="$stage/heart-note-site.conf"
cp "$stage/ops/nginx-heart-note.conf" "$candidate"
studio_include="include $home/knit-room/current/preview.conf;"
if [[ -f "$home/knit-room/current/preview.conf" && -f "$snippet" ]] &&
    grep -Fxq "$studio_include" "$snippet" && ! grep -Fxq "$studio_include" "$candidate"; then
    printf '\n%s\n' "$studio_include" >>"$candidate"
fi
if ! cmp -s "$candidate" "$snippet"; then
    install -m 0644 "$candidate" "$snippet"
    nginx_changed=1
fi
if ! cmp -s "$stage/ops/nginx-heart-note-zones.conf" "$zones"; then
    install -m 0644 "$stage/ops/nginx-heart-note-zones.conf" "$zones"
    nginx_changed=1
fi
case $(grep -Fxc "$include" "$site" || true) in
    0)
        awk -v line="$include" '
            { print }
            $0 == "    include /etc/nginx/snippets/royalgc-bot-locations.conf;" { print line; inserted++ }
            END { if (inserted != 1) exit 1 }
        ' "$site" > "$stage/royalgc.new"
        install -m "$(stat -c %a "$site")" "$stage/royalgc.new" "$site.heart-note-$release"
        mv -Tf "$site.heart-note-$release" "$site"
        nginx_changed=1
        ;;
    1) ;;
    *) echo "Heart Note nginx include is duplicated" >&2; false ;;
esac
nginx -t

install -m 0644 "$stage/ops/heart-note.service" "$unit"
ln -s "$target" "$home/.current-$release"
mv -Tf "$home/.current-$release" "$current"
switched=1
systemctl daemon-reload
systemctl restart heart-note.service

healthy=0
for attempt in {1..16}; do
    if [[ $(curl -fsS --max-time 2 http://127.0.0.1:8317/healthz 2>/dev/null) == '{"ok":true}' ]]; then
        healthy=1
        break
    fi
    sleep 0.25
done
test "$healthy" -eq 1
if (( nginx_changed )); then
    reload_attempted=1
    systemctl reload nginx
fi

healthy=0
for attempt in {1..12}; do
    if [[ $(curl -fsS --max-time 2 --resolve royalgc.fun:443:127.0.0.1 https://royalgc.fun/heart-note/api/healthz 2>/dev/null) == '{"ok":true}' ]]; then
        healthy=1
        break
    fi
    sleep 0.25
done
test "$healthy" -eq 1
curl -fsS --max-time 5 --resolve royalgc.fun:443:127.0.0.1 https://royalgc.fun/heart-note/ > "$stage/active-index.html"
cmp -s "$stage/active-index.html" "$target/web/index.html"
systemctl enable heart-note.service
echo "Heart Note release $release verified on the HTTPS origin."
