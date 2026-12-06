export function clinicSiteHost(value: string | null) {
  const hostname = value?.toLowerCase().replace(/:\d+$/, "");
  const allowedHosts = process.env.MODO_PUBLIC_CLINIC_HOSTS?.split(",") ?? [];
  return hostname && allowedHosts.includes(hostname) ? hostname : null;
}
