import { cx } from "@/shared/lib";

/** Indicador visual de progresso; quem o usa anuncia o estado em texto. */
export function Spinner({ size = "sm" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={cx("spinner", size === "md" && "spinner-md")}
      aria-hidden="true"
    />
  );
}
