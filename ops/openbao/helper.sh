#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
image=$(sudo k3s kubectl -n napas get deployment participants -o jsonpath='{.spec.template.spec.containers[0].image}')
sudo podman run --rm --pull=never --user 0:0 --network host --add-host openbao:127.0.0.1 \
    -v "$PWD/ops/openbao:/tools:ro" \
    -v /srv/napas-openbao/private:/private \
    -v /srv/napas-openbao/data:/bao/data \
    -v /srv/napas-openbao/audit:/bao/audit \
    -v /srv/napas-openbao/export:/data \
    "$image" python /tools/manage.py "$@"
