import base64
import json
import subprocess
from pathlib import Path

private = Path("/srv/napas-openbao/private")
credentials = {
    "apiVersion": "v1", "kind": "Secret",
    "metadata": {"name": "napas-openbao-client", "namespace": "napas"},
    "data": {
        "token": base64.b64encode((private / "app/token").read_bytes()).decode(),
        "ca.pem": base64.b64encode((private / "ca/ca.pem").read_bytes()).decode(),
    },
}
command = ["k3s", "kubectl", "-n", "napas"]
subprocess.run(command + ["apply", "-f", "-"], input=json.dumps(credentials), text=True, check=True)
patch = {"spec": {"template": {"spec": {
    "volumes": [{"name": "openbao-client", "secret": {"secretName": "napas-openbao-client"}}],
    "containers": [{"name": "participants", "volumeMounts": [
        {"name": "openbao-client", "mountPath": "/etc/napas-openbao", "readOnly": True},
    ], "env": [
        {"name": "NAPAS_PARTICIPANTS_OPENBAO_URL", "value": "https://172.31.18.222:8200"},
        {"name": "NAPAS_PARTICIPANTS_OPENBAO_TOKEN_FILE", "value": "/etc/napas-openbao/token"},
        {"name": "NAPAS_PARTICIPANTS_OPENBAO_CA_FILE", "value": "/etc/napas-openbao/ca.pem"},
    ]}],
}}}}
subprocess.run(command + ["patch", "deployment", "participants", "--type", "strategic", "--patch", json.dumps(patch)], check=True)
