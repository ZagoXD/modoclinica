"use client";

export function Fault({ error }: { error?: Error }) {
  return error ? (
    <p role="alert" className="notice error">
      {error.message}
    </p>
  ) : null;
}
