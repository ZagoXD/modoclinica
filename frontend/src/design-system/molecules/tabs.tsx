"use client";

import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";

export type TabItem = {
  id: string;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
};

/** Abas no padrão WAI-ARIA: setas, Home e End movem o foco e ativam a aba. */
export function Tabs({
  label,
  items,
  selected,
  defaultSelected,
  onSelect,
}: {
  label: string;
  items: TabItem[];
  selected?: string;
  defaultSelected?: string;
  onSelect?: (id: string) => void;
}) {
  const base = useId();
  const enabled = items.filter((item) => !item.disabled);
  const [own, setOwn] = useState(defaultSelected ?? enabled[0]?.id);
  const current = selected ?? own;
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  function choose(id: string) {
    setOwn(id);
    onSelect?.(id);
  }

  function move(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    const position = enabled.findIndex((item) => item.id === id);
    const target = {
      ArrowRight: enabled[(position + 1) % enabled.length],
      ArrowLeft: enabled[(position - 1 + enabled.length) % enabled.length],
      Home: enabled[0],
      End: enabled[enabled.length - 1],
    }[event.key];
    if (!target) return;
    event.preventDefault();
    choose(target.id);
    buttons.current.get(target.id)?.focus();
  }

  return (
    <div className="tabs">
      <div role="tablist" aria-label={label} className="tablist">
        {items.map((item) => (
          <button
            key={item.id}
            ref={(node) => {
              if (node) buttons.current.set(item.id, node);
              else buttons.current.delete(item.id);
            }}
            type="button"
            role="tab"
            id={base + item.id + "-aba"}
            className="tab"
            aria-selected={item.id === current}
            aria-controls={base + item.id + "-painel"}
            tabIndex={item.id === current ? 0 : -1}
            disabled={item.disabled}
            onClick={() => choose(item.id)}
            onKeyDown={(event) => move(event, item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item) =>
        item.id === current ? (
          <div
            key={item.id}
            role="tabpanel"
            id={base + item.id + "-painel"}
            aria-labelledby={base + item.id + "-aba"}
            tabIndex={0}
            className="tabpanel"
          >
            {item.content}
          </div>
        ) : null,
      )}
    </div>
  );
}
