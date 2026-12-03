#!/bin/sh
set -e
[ -d /run/systemd/system ] && systemctl daemon-reload || true
if [ "$1" = purge ]; then
    rm -rf /var/lib/burnbox
    userdel burnbox >/dev/null 2>&1 || true
fi
