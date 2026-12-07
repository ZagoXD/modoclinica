function normalizeHost(value: string | null) {
  return value?.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

function hostListed(hostname: string | undefined, hosts: string | undefined) {
  return hosts?.split(",").some((entry) => entry.trim() === hostname) ?? false;
}

export function clinicSiteHost(value: string | null) {
  const hostname = normalizeHost(value);
  return hostname &&
    hostListed(hostname, process.env.MODO_PUBLIC_CLINIC_HOSTS) &&
    !hostListed(hostname, process.env.MODO_SAAS_HOSTS)
    ? hostname
    : null;
}

export function saasHostAllowed(value: string | null) {
  const hosts = process.env.MODO_SAAS_HOSTS;
  return hosts === undefined || hostListed(normalizeHost(value), hosts);
}

export function clinicSiteCandidate(value: string | null) {
  if (process.env.MODO_DYNAMIC_CLINIC_HOSTS !== "1" || saasHostAllowed(value))
    return null;
  const host = normalizeHost(value);
  const dnsName =
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  return host && host.length <= 253 && dnsName.test(host) ? host : null;
}
