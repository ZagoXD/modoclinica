"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    const token = window.localStorage.getItem("odonto-access-token");
    router.replace(token ? "/painel" : "/login");
  }, [router]);

  return null;
}
