import type { ReactNode } from "react";
import { Button, type ButtonProps } from "./button";

export type IconButtonProps = Omit<ButtonProps, "children" | "aria-label"> & {
  /** Nome acessível e dica do botão. */
  label: string;
  children: ReactNode;
};

export function IconButton({
  label,
  variant = "ghost",
  className,
  children,
  ...rest
}: IconButtonProps) {
  return (
    <Button
      variant={variant}
      className={className ? "btn-icon " + className : "btn-icon"}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </Button>
  );
}
