import { field } from "@/shared/forms";

export const email = field("email", "E-mail", {
  type: "email",
  required: true,
});
export const password = field("password", "Senha", {
  type: "password",
  required: true,
});
