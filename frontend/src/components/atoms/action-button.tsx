import { ReactNode } from "react";

import { classNames } from "@/lib/utils";

type ActionButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  type?: "button" | "submit";
  disabled?: boolean;
};

export function ActionButton({
  children,
  onClick,
  variant = "primary",
  type = "button",
  disabled = false,
}: ActionButtonProps) {
  const variants = {
    primary: "bg-[var(--accent)] text-white hover:opacity-90",
    secondary: "bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[rgba(13,139,114,0.18)]",
    ghost: "bg-white text-[var(--foreground)] hover:bg-white/70",
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={classNames(
        "rounded-full px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
        variants[variant],
      )}
    >
      {children}
    </button>
  );
}
