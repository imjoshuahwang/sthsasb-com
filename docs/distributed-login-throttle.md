# Distributed login throttle candidate

`AUTH_THROTTLE_ENABLED` defaults to off. While off, login retains its existing local 10-attempt/15-minute behavior. Enabling it is intentionally a separate production change-control action: it requires `DATA_BACKEND=supabase`, a server-only `AUTH_THROTTLE_HMAC_SECRET`, direct Vercel-production attestation, and `AUTH_THROTTLE_VERCEL_HOSTS` with exact approved hosts.

When enabled, malformed credentials still receive existing validation text; well-formed signin/register requests reserve separate pair (10/15m) and source (30/15m) buckets before account or password work. Missing secret/store/address provenance fails closed with the existing rate-limit message. The migration stores only HMAC digests and aggregate timestamps in `private`; anon and authenticated have neither table nor RPC access. Pair state is cleared only after successful credential/account/profile paths; source state remains.

Do not enable in preview or production until the topology record, private spoof-resistance attestation, retention/support/monitoring owner, disposable database concurrency/ACL proof, and migration change-control gate are approved.
