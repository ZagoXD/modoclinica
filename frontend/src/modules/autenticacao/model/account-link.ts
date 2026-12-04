export const accountLinks = {
  reset: { title: "Redefinir senha", endpoint: "/auth/reset" },
  invite: { title: "Aceitar convite", endpoint: "/auth/accept-invite" },
} as const;

export function accountToken(url: string) {
  const token = new URL(url).searchParams.get("token");
  if (!token) throw new Error("Abra o link recebido por e-mail.");
  return token;
}
