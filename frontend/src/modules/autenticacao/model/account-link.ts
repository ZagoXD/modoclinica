export const accountLinks = {
  reset: { title: "Redefinir senha", endpoint: "/auth/reset" },
  invite: { title: "Aceitar convite", endpoint: "/auth/accept-invite" },
} as const;

export function accountToken(url: string) {
  const link = new URL(url);
  const token =
    new URLSearchParams(link.hash.slice(1)).get("token") ??
    link.searchParams.get("token");
  if (!token) throw new Error("Abra o link recebido por e-mail.");
  return token;
}
