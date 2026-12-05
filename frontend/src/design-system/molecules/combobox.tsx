"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { cx } from "@/shared/lib";
import { Icon } from "../atoms";

export type ComboboxOption = { value: string; label: string };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Campo de escolha com busca: digitar filtra a lista e, sem texto, ela mostra
 * todas as opções. Com `onSearch`, a busca vai para quem fornece as opções
 * (por exemplo, a API) depois de uma pausa na digitação; sem ela, o filtro é
 * local pelo nome. O valor escolhido segue no formulário por um campo oculto
 * com `name`.
 */
export function Combobox({
  id,
  name,
  options,
  defaultValue = "",
  required,
  loading = false,
  onSearch,
  placeholder = "Digite para buscar",
  empty = "Nenhum resultado.",
  invalidMessage = "Escolha uma opção da lista.",
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  id?: string;
  name: string;
  options?: ComboboxOption[];
  defaultValue?: string;
  required?: boolean;
  loading?: boolean;
  onSearch?: (term: string) => void;
  placeholder?: string;
  empty?: string;
  invalidMessage?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [value, setValue] = useState(defaultValue);
  const [chosen, setChosen] = useState<string>();
  const [query, setQuery] = useState<string>();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // As opções podem chegar depois do campo; o rótulo inicial vem delas.
  const label =
    chosen ?? options?.find((option) => option.value === value)?.label ?? "";
  const text = query ?? label;
  const searching = query !== undefined && query !== label;
  // Com busca externa, a lista filtra pelo nome na hora e passa a mostrar o
  // resultado da busca assim que novas opções chegam.
  const [seen, setSeen] = useState(options);
  const [fresh, setFresh] = useState(true);
  if (options !== seen) {
    setSeen(options);
    setFresh(true);
  }
  const shown =
    !options || !searching || (onSearch && fresh)
      ? (options ?? [])
      : options.filter((option) => plain(option.label).includes(plain(query)));

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    input.current?.setCustomValidity(required && !value ? invalidMessage : "");
  }, [required, value, invalidMessage]);

  function search(term: string) {
    if (!onSearch) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(term.trim()), 250);
  }

  function choose(option: ComboboxOption) {
    setValue(option.value);
    setChosen(option.label);
    setQuery(undefined);
    setOpen(false);
    if (searching) search("");
  }

  function leave() {
    setOpen(false);
    // Texto solto sem escolha volta para o que estava escolhido.
    if (searching) {
      setQuery(undefined);
      search("");
    }
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) =>
        shown.length ? (index + step + shown.length) % shown.length : 0,
      );
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (shown[active]) choose(shown[active]);
    } else if (event.key === "Escape" && open) {
      // Fecha só a lista, sem fechar o modal em volta.
      event.preventDefault();
      event.stopPropagation();
      leave();
    }
  }

  const activeId = open && shown[active] ? listId + "-" + active : undefined;
  return (
    <span className="combobox">
      <input
        ref={input}
        id={id}
        className="input"
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        placeholder={placeholder}
        value={text}
        onChange={(event) => {
          setQuery(event.target.value);
          setFresh(false);
          setValue("");
          setChosen(undefined);
          setActive(0);
          setOpen(true);
          search(event.target.value);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={leave}
        onKeyDown={keys}
      />
      <Icon name={open ? "buscar" : "baixo"} className="combobox-mark" />
      <input type="hidden" name={name} value={value} />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="combobox-list"
          aria-busy={loading || undefined}
        >
          {shown.map((option, index) => (
            <li
              key={option.value}
              id={listId + "-" + index}
              role="option"
              aria-selected={option.value === value}
              className={cx(index === active && "is-active")}
              // Mantém o foco no campo para o clique não fechar a lista antes.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(option)}
            >
              {option.label}
              {option.value === value ? <Icon name="check" /> : null}
            </li>
          ))}
          {loading ? (
            <li className="combobox-note" aria-live="polite">
              Buscando…
            </li>
          ) : shown.length ? null : (
            <li className="combobox-note">{empty}</li>
          )}
        </ul>
      ) : null}
    </span>
  );
}
