# Endpoint Explorer

A passive metadata inspector for public websites. It must not bypass authentication, enumerate private APIs, extract secrets, or probe internal networks.

## Required protections

- Accept only `http:` and `https:` URLs.
- Resolve DNS and reject loopback, private, link-local, multicast, reserved, and IPv4-mapped IPv6 destinations.
- Revalidate every redirect target and cap redirect count.
- Block cloud metadata IPs and non-public ports; apply strict timeouts and response-size limits.
- Do not forward cookies, authorization headers, or browser credentials.
- Inspect only public response metadata, documented links, and openly served assets.
- Apply per-user rate limits and audit requests.
