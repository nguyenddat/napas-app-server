#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
sudo install -d -m 0700 /srv/napas-openbao/{private,data,audit,export}
if ! sudo test -f /srv/napas-openbao/private/ca/ca.pem; then
    bash ops/openbao/helper.sh prepare
fi
sudo install -m 0644 ops/openbao/config.hcl /srv/napas-openbao/config.hcl
if ! sudo podman container exists napas-openbao; then
    sudo podman create --name napas-openbao --network host --user 1000:1000 \
        --read-only --tmpfs /tmp:size=32m --cap-drop ALL --security-opt no-new-privileges \
        --memory 384m --cpus 0.5 \
        -v /srv/napas-openbao/config.hcl:/etc/bao/config.hcl:ro \
        -v /srv/napas-openbao/data:/bao/data -v /srv/napas-openbao/audit:/bao/audit \
        -v /srv/napas-openbao/private/server:/private/server:ro \
        --entrypoint bao \
        ghcr.io/openbao/openbao:2.7.3@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9 \
        server -config=/etc/bao/config.hcl
fi
sudo cp ops/openbao/napas-openbao.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now napas-openbao
printf 'OpenBao đã khởi động. Dùng helper.sh init cho kho mới hoặc unseal cho kho hiện có.\n'
