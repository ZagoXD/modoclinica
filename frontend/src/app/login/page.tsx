"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { login } from "@/lib/api";
import { LoginScreen } from "@/components/organisms/login-screen";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });

  useEffect(() => {
    const token = window.localStorage.getItem("odonto-access-token");
    if (token) {
      router.replace("/painel");
    }
  }, [router]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const response = await login(loginForm.email, loginForm.password);
      window.localStorage.setItem("odonto-access-token", response.access);
      window.localStorage.setItem("odonto-refresh-token", response.refresh);
      setSuccess("Acesso realizado com sucesso.");
      router.push("/painel");
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Falha ao autenticar.");
    }
  }

  return (
    <LoginScreen
      loginForm={loginForm}
      setLoginForm={setLoginForm}
      handleLogin={handleLogin}
      error={error}
      success={success}
    />
  );
}
