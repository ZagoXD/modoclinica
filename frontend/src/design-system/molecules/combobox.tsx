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
 * Campo de escolha com busca, padrão de toda escolha única dos formulários:
 * sem texto mostra todas as opções e, ao digitar, filtra a lista. Com
 * `onSearch`, a busca vai para quem fornece as opções (por exemplo, a API)
 * depois de uma pausa na digitação; sem ela, o filtro é local pelo nome.
 *
 * Funciona solto, com `value` e `onChange`, ou dentro de um formulário, com
 * `name` e `defaultValue`: o valor escolhido segue por um campo oculto.
 */
export function Combobox({
  id,
  name,
  options,
  value: controlled,
  defaultValue = "",
  onChange,
  required,
  disabled,
  loading = false,
  onSearch,
  placeholder = "Selecione",
  empty = "Nenhum resultado.",
  invalidMessage = "Escolha uma opção da lista.",
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  id?: string;
  name?: string;
  options?: ComboboxOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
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
  const hidden = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [own, setOwn] = useState(defaultValue);
  const value = controlled ?? own;
  const [chosen, setChosen] = useState<ComboboxOption>();
  const [query, setQuery] = useState<string>();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // As opções podem chegar depois do campo; o rótulo vem delas.
  const label =
    options?.find((option) => option.value === value)?.label ??
    (chosen?.value === value ? chosen.label : "");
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

  // O reset do formulário não alcança campos ocultos: volta ao valor inicial.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const reset = () => {
      setOwn(defaultValue);
      setChosen(undefined);
      setQuery(undefined);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);

  useEffect(() => {
    input.current?.setCustomValidity(required && !value ? invalidMessage : "");
  }, [required, value, invalidMessage]);

  function search(term: string) {
    if (!onSearch) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(term.trim()), 250);
  }

  function commit(next: string, option?: ComboboxOption) {
    setChosen(option);
    setQuery(undefined);
    setOpen(false);
    if (searching) search("");
    if (next === value) return;
    setOwn(next);
    onChange?.(next);
    // Avisa o formulário em volta, como faria um campo nativo; o modal usa
    // isso para saber que há alterações não salvas.
    if (hidden.current) {
      hidden.current.value = next;
      hidden.current.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function leave() {
    if (!open && query === undefined) return;
    // Apagar o texto limpa a escolha; texto solto volta para a escolha atual.
    if (query === "" && !required) commit("");
    else {
      setQuery(undefined);
      setOpen(false);
      if (searching) search("");
    }
  }

  function show() {
    if (open) return;
    setOpen(true);
    setActive(
      Math.max(
        0,
        shown.findIndex((o) => o.value === value),
      ),
    );
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) =>
        shown.length ? (index + step + shown.length) % shown.length : 0,
      );
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (shown[active]) commit(shown[active].value, shown[active]);
    } else if (event.key === "Escape" && open) {
      // Fecha só a lista, sem fechar o modal em volta.
      event.preventDefault();
      event.stopPropagation();
      leave();
    }
  }

  const activeId = open && shown[active] ? listId + "-" + active : undefined;
  return (
    <span className={cx("combobox", disabled && "is-disabled")}>
      <input
        ref={input}
        id={id}
        className="input"
        type="text"
        role="combobox"
        autoComplete="off"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        placeholder={placeholder}
        value={query ?? label}
        onChange={(event) => {
          setQuery(event.target.value);
          setFresh(false);
          setActive(0);
          setOpen(true);
          search(event.target.value);
        }}
        onClick={show}
        onBlur={leave}
        onKeyDown={keys}
      />
      <Icon name={open ? "buscar" : "baixo"} className="combobox-mark" />
      {name ? (
        <input ref={hidden} type="hidden" name={name} value={value} />
      ) : null}
      {open ? (
        // O aviso de espera ou de vazio fica fora do listbox, que só aceita opções.
        <div className="combobox-list">
          <ul id={listId} role="listbox" aria-busy={loading || undefined}>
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
                onClick={(event) => {
                  // Dentro de um <label>, o clique seria repassado ao campo e
                  // reabriria a lista; cancelá-lo impede esse repasse.
                  event.preventDefault();
                  commit(option.value, option);
                }}
              >
                {option.label}
                {option.value === value ? <Icon name="check" /> : null}
              </li>
            ))}
          </ul>
          {loading ? (
            <p className="combobox-note" aria-live="polite">
              Buscando…
            </p>
          ) : shown.length ? null : (
            <p className="combobox-note">{empty}</p>
          )}
        </div>
      ) : null}
    </span>
  );
}
