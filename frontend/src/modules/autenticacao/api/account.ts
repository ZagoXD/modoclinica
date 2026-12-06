import { api, type ApiSchema } from "@/shared/api";

export function startSession(
  email: string,
  password: string,
  remember: boolean,
) {
  return api<ApiSchema<"MfaChallenge"> | undefined>("/auth/login", "POST", {
    email,
    password,
    ...(remember ? { remember } : {}),
  });
}

export function verifySession(input: ApiSchema<"MfaInput">) {
  return api<ApiSchema<"MfaCompleted">>("/auth/mfa/verify", "POST", input);
}

export function recoverAccount(email: string) {
  return api("/auth/recover", "POST", { email });
}

export function changePassword(input: ApiSchema<"ChangePasswordInput">) {
  return api("/auth/change-password", "POST", input);
}

export function setAccountPassword(
  path: "/auth/reset" | "/auth/accept-invite",
  input: ApiSchema<"SetPasswordInput">,
) {
  return api(path, "POST", input);
}
