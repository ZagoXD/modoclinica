/** Junta classes CSS, ignorando valores falsos. */
export const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");
