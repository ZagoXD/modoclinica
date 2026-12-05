"use client";

import { useState } from "react";
import { Icon } from "./icon";
import { Input, type InputProps } from "./input";

/** Campo de senha com o botão de mostrar e ocultar o que foi digitado. */
export function PasswordInput(props: Omit<InputProps, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password">
      <Input {...props} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        aria-label="Mostrar senha"
        aria-pressed={visible}
        title={visible ? "Ocultar senha" : "Mostrar senha"}
        onClick={() => setVisible(!visible)}
      >
        <Icon name={visible ? "olho-fechado" : "olho"} />
      </button>
    </span>
  );
}
