/** Iniciais num círculo lilás. Decorativo: o nome fica no texto ao lado. */
export function Avatar({
  name,
  size = "md",
}: {
  name: string;
  size?: "sm" | "md";
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <span className={"avatar avatar-" + size} aria-hidden="true">
      {initials}
    </span>
  );
}
