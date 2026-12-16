#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
umask 077

db_ip=${NAPAS_DB_PUBLIC_IP:-16.179.19.132}
db_host=napas-db.example.internal
db_ca=k8s/napas-db-ca.crt
config_dir=${XDG_CONFIG_HOME:-$HOME/.config}/napas-app-server

if [[ ! $db_ip =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
    printf 'NAPAS_DB_PUBLIC_IP phải là địa chỉ IPv4.\n' >&2
    exit 1
fi
if [[ -n $(git status --porcelain) ]]; then
    printf 'Hãy triển khai từ một checkout Git sạch.\n' >&2
    exit 1
fi
image="localhost/napas-app-server:$(git rev-parse --short=12 HEAD)"

install -d -m 0700 "$config_dir"
exec 9>"$config_dir/deploy.lock"
flock -n 9
sudo -v

if ! command -v k3s >/dev/null; then
    installer=$(mktemp)
    trap 'rm -f -- "$installer"' EXIT
    curl -fsSLo "$installer" https://get.k3s.io
    sudo env INSTALL_K3S_VERSION='v1.35.11+k3s1' sh "$installer" server \
        --disable traefik --disable servicelb --secrets-encryption
    rm -f -- "$installer"
    trap - EXIT
fi

kubectl() { sudo k3s kubectl "$@"; }
kubectl wait --for=create "node/$(hostname -s)" --timeout=120s
kubectl wait --for=condition=Ready node --all --timeout=120s
db_crd=$(kubectl get crd clusters.postgresql.cnpg.io --ignore-not-found -o name)
if [[ -n $db_crd ]]; then
    db_cluster=$(kubectl -n napas get clusters.postgresql.cnpg.io napas-db --ignore-not-found -o name)
    if [[ -n $db_cluster ]]; then
        printf 'Cụm này đang chạy PostgreSQL NAPAS. Hãy chạy script trên EC2 app.\n' >&2
        exit 1
    fi
fi
kubectl -n kube-system wait --for=create deployment/metrics-server --timeout=120s
kubectl -n kube-system rollout status deployment/metrics-server --timeout=180s
kubectl wait --for=condition=Available apiservice/v1beta1.metrics.k8s.io --timeout=120s

if ! command -v podman >/dev/null; then
    sudo apt-get update
    sudo apt-get install -y podman
fi
sudo podman build --tag "$image" .
sudo podman save --format docker-archive "$image" | sudo k3s ctr -n k8s.io images import -

password_file="$config_dir/db-password"
if [[ ! -f $password_file ]]; then
    read -rsp 'Mật khẩu từ Secret napas-db-app trên EC2 DB: ' db_password
    printf '\n'
else
    db_password=$(<"$password_file")
fi
if [[ ! $db_password =~ ^[[:xdigit:]]{64}$ ]]; then
    printf 'Mật khẩu của cụm demo phải gồm 64 ký tự hex.\n' >&2
    exit 1
fi
if [[ ! -f $password_file ]]; then
    printf '%s\n' "$db_password" > "$password_file"
fi
db_url="postgresql+psycopg://napas:${db_password}@${db_host}:30432/napas?hostaddr=${db_ip}&sslmode=verify-full&sslrootcert=/etc/napas/napas-db-ca.crt&connect_timeout=5"

keys_file="$config_dir/service-keys"
if [[ ! -f $keys_file ]]; then
    pending_keys=$(mktemp "$config_dir/.keys.XXXXXX")
    trap 'rm -f -- "$pending_keys"' EXIT
    for key in gateway_internal gateway_lookup switching_lookup settlement_lookup settlement_gateway \
        settlement_feed participants_admin switching_admin settlement_admin; do
        secret=$(openssl rand -hex 32)
        printf '%s=%s\n' "$key" "$secret" >> "$pending_keys"
    done
    secret=$(openssl rand -base64 32)
    printf 'delivery=%s\n' "$secret" >> "$pending_keys"
    mv -- "$pending_keys" "$keys_file"
    trap - EXIT
fi
declare -A keys
while IFS='=' read -r key value; do
    keys[$key]=$value
done < "$keys_file"

kubectl create namespace napas --dry-run=client -o yaml | kubectl apply -f -
kubectl -n napas create configmap napas-db-ca --from-file="$db_ca" --dry-run=client -o yaml | kubectl apply -f -

create_secret() (
    local name=$1
    shift
    local values
    values=$(mktemp "$config_dir/.secret.XXXXXX")
    trap 'rm -f -- "$values"' EXIT
    printf '%s\n' "$@" > "$values"
    kubectl -n napas create secret generic "$name" --from-env-file="$values" --dry-run=client -o yaml |
        kubectl apply --server-side --field-manager=napas-deploy -f -
)

create_secret napas-database "NAPAS_DATABASE_URL=$db_url"
create_secret gateway-secrets \
    "NAPAS_INTERNAL_KEY=${keys[gateway_internal]}" "NAPAS_PARTICIPANTS_LOOKUP_KEY=${keys[gateway_lookup]}" \
    "NAPAS_SETTLEMENT_KEY=${keys[settlement_gateway]}"
create_secret participants-secrets \
    "NAPAS_PARTICIPANTS_ADMIN_KEY=${keys[participants_admin]}" "NAPAS_PARTICIPANTS_GATEWAY_LOOKUP_KEY=${keys[gateway_lookup]}" \
    "NAPAS_PARTICIPANTS_SWITCHING_LOOKUP_KEY=${keys[switching_lookup]}" \
    "NAPAS_PARTICIPANTS_SETTLEMENT_LOOKUP_KEY=${keys[settlement_lookup]}" "NAPAS_PARTICIPANTS_KEY_DELIVERY_SECRET=${keys[delivery]}"
create_secret switching-secrets \
    "NAPAS_SWITCHING_ADMIN_KEY=${keys[switching_admin]}" "NAPAS_SWITCHING_GATEWAY_KEY=${keys[gateway_internal]}" \
    "NAPAS_SWITCHING_PARTICIPANTS_LOOKUP_KEY=${keys[switching_lookup]}" "NAPAS_SWITCHING_SETTLEMENT_KEY=${keys[settlement_feed]}"
create_secret settlement-secrets \
    "NAPAS_SETTLEMENT_ADMIN_KEY=${keys[settlement_admin]}" "NAPAS_SETTLEMENT_SWITCHING_FEED_KEY=${keys[settlement_feed]}" \
    "NAPAS_SETTLEMENT_GATEWAY_KEY=${keys[settlement_gateway]}" "NAPAS_SETTLEMENT_PARTICIPANTS_LOOKUP_KEY=${keys[settlement_lookup]}"

job=$(sed "s|image: napas-app-server:local|image: $image|" k8s/migrate.yaml | kubectl -n napas create -f - -o name)
if ! kubectl -n napas wait --for=condition=Complete "$job" --timeout=200s; then
    kubectl -n napas logs "$job" >&2 || true
    exit 1
fi

config_hash=$( { printf '%s\n' "$db_url"; cat "$keys_file" "$db_ca"; } | sha256sum | cut -c1-16)
sed -e "s|image: napas-app-server:local|image: $image|" \
    -e "s|napas.io/config-revision: app-config-revision|napas.io/config-revision: \"$config_hash\"|" \
    k8s/workloads.yaml | kubectl apply -f -

for service in participants gateway switching settlement switching-worker; do
    kubectl -n napas rollout status "deployment/$service" --timeout=240s
done
kubectl -n napas get deployments,services,hpa
