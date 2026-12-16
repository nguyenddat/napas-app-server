from datetime import UTC, datetime, timedelta
from ipaddress import ip_address
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization

private = Path("/private")
ca = x509.load_pem_x509_certificate((private / "ca/ca.pem").read_bytes())
ca_key = serialization.load_pem_private_key((private / "operator/ca-key.pem").read_bytes(), password=None)
server_key = serialization.load_pem_private_key((private / "server/server-key.pem").read_bytes(), password=None)
previous = x509.load_pem_x509_certificate((private / "server/server.pem").read_bytes())
names = list(previous.extensions.get_extension_for_class(x509.SubjectAlternativeName).value)
public = x509.IPAddress(ip_address("3.104.106.62"))
if public not in names:
    names.append(public)
now = datetime.now(UTC)
certificate = (
    x509.CertificateBuilder()
    .subject_name(previous.subject)
    .issuer_name(ca.subject)
    .public_key(server_key.public_key())
    .serial_number(x509.random_serial_number())
    .not_valid_before(now - timedelta(minutes=1))
    .not_valid_after(min(now + timedelta(days=90), ca.not_valid_after_utc))
    .add_extension(x509.SubjectAlternativeName(names), False)
    .add_extension(x509.BasicConstraints(ca=False, path_length=None), True)
    .sign(ca_key, hashes.SHA256())
)
# Giữ inode vì OpenBao đang bind mount thư mục chứng chỉ.
(private / "server/server.pem").write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
print("Chứng chỉ OpenBao đã có SAN cho public IPv4 của EC2 app.")
