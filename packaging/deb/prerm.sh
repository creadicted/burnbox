#!/bin/sh
set -e
# Stop on remove, but not while upgrading (postinst restarts it then).
if [ "$1" = remove ] && [ -d /run/systemd/system ]; then
    systemctl disable --now burnbox.service >/dev/null 2>&1 || true
fi
