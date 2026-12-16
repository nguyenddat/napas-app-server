path "auth/token/create/napas-member-app" {
  capabilities = ["update"]
  allowed_parameters = {
    "policies" = ["napas-member-app"]
    "ttl" = ["8h"]
    "explicit_max_ttl" = ["8h"]
    "renewable" = [false]
    "no_default_policy" = [true]
  }
  required_parameters = ["policies", "ttl", "explicit_max_ttl", "renewable", "no_default_policy"]
}
path "auth/token/lookup-self" {
  capabilities = ["read"]
}
path "sys/capabilities-self" {
  capabilities = ["update"]
}
path "auth/token/revoke-accessor" {
  capabilities = ["update"]
}
path "transit/keys/napas-member-escrow/rotate" {
  capabilities = ["update"]
}
path "transit/keys/napas-member-escrow" {
  capabilities = ["read"]
}
path "transit/keys" {
  capabilities = ["list"]
}
path "sys/internal/ui/mounts" {
  capabilities = ["read"]
}
path "sys/mounts" {
  capabilities = ["read"]
}
path "sys/policies/acl" {
  capabilities = ["list"]
}
path "sys/policies/acl/napas-member-app" {
  capabilities = ["read"]
}
path "sys/policies/acl/napas-operator" {
  capabilities = ["read"]
}
path "sys/storage/raft/snapshot" {
  capabilities = ["read", "update"]
}
