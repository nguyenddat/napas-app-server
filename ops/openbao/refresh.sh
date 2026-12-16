#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
bash ops/openbao/helper.sh issue
sudo python3 ops/openbao/connect.py
