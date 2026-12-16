ui = true
disable_mlock = true
api_addr = "https://openbao:8200"
cluster_addr = "https://openbao:8201"

storage "raft" {
  path = "/bao/data"
  node_id = "napas-local-1"
}

listener "tcp" {
  address = "0.0.0.0:8200"
  tls_cert_file = "/private/server/server.pem"
  tls_key_file = "/private/server/server-key.pem"
  tls_min_version = "tls12"
  disable_unauthed_generate_root_endpoints = true
}

# UI chỉ mở trên loopback của EC2, truy cập từ máy trình diễn qua SSH tunnel.
listener "tcp" {
  address = "127.0.0.1:8202"
  tls_disable = true
  disable_unauthed_generate_root_endpoints = true
}

audit "file" "local" {
  options {
    file_path = "/bao/audit/audit.jsonl"
    log_raw = "false"
  }
}
