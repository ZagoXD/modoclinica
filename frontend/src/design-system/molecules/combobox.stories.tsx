import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "../atoms";
import { Combobox, type ComboboxOption } from "./combobox";
import { Field } from "./field";

const dentistas: ComboboxOption[] = [
  { value: "ana", label: "Dra. Ana Lima" },
  { value: "livia", label: "Dra. Lívia Souza" },
  { value: "paulo", label: "Dr. Paulo Prado" },
  { value: "joao", label: "Dr. João São Pedro" },
];

const pacientes: ComboboxOption[] = [
  { value: "pac-1", label: "Bruno Alves" },
  { value: "pac-2", label: "Carla Dias" },
  { value: "pac-3", label: "Marina Souza" },
  { value: "pac-4", label: "Marcos Lima" },
];

const meta = preview.meta({
  title: "Moléculas/Combobox",
  args: { onChange: fn(), onSearch: fn() },
});

const lista = (campo: HTMLElement) =>
  document.getElementById(
    campo.getAttribute("aria-controls") as string,
  ) as HTMLElement;
// Painel com a lista e o aviso de espera ou de vazio.
const painel = (campo: HTMLElement) =>
  lista(campo).parentElement as HTMLElement;
const nomes = (campo: HTMLElement) =>
  within(lista(campo))
    .queryAllByRole("option")
    .map((option) => option.textContent);
const ativa = (campo: HTMLElement) =>
  document.getElementById(campo.getAttribute("aria-activedescendant") as string)
    ?.textContent;

export const FiltroLocal = meta.story({
  name: "Escolha única filtra pelo nome sem acento e funciona pelo teclado",
  render: (args) => (
    <Field label="Dentista">
      {(control) => (
        <Combobox {...control} options={dentistas} onChange={args.onChange} />
      )}
    </Field>
  ),
  play: async ({ args, canvas }) => {
    const campo = canvas.getByRole("combobox", { name: "Dentista" });
    await expect(campo).toHaveValue("");
    await expect(campo).toHaveAttribute("placeholder", "Selecione");
    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await expect(campo).not.toHaveAttribute("aria-activedescendant");

    // Sem texto, mostra todas as opções; sem escolha, a primeira fica ativa.
    await userEvent.click(campo);
    await expect(campo).toHaveAttribute("aria-expanded", "true");
    await expect(nomes(campo)).toEqual(dentistas.map((d) => d.label));
    await expect(ativa(campo)).toBe("Dra. Ana Lima");
    await userEvent.click(campo);
    await expect(campo).toHaveAttribute("aria-expanded", "true");

    // Busca sem acento e sem diferenciar maiúsculas.
    await userEvent.type(campo, "LIVIA");
    await expect(nomes(campo)).toEqual(["Dra. Lívia Souza"]);
    await userEvent.keyboard("{ArrowDown}");
    await expect(ativa(campo)).toBe("Dra. Lívia Souza");
    await userEvent.keyboard("{Enter}");
    await expect(args.onChange).toHaveBeenCalledWith("livia");
    await expect(campo).toHaveValue("Dra. Lívia Souza");
    await expect(campo).toHaveAttribute("aria-expanded", "false");

    // Seta para baixo abre a lista na opção escolhida, marcada com o check.
    await userEvent.keyboard("{ArrowDown}");
    await expect(campo).toHaveAttribute("aria-expanded", "true");
    await expect(ativa(campo)).toBe("Dra. Lívia Souza");
    const escolhida = within(lista(campo)).getByRole("option", {
      name: "Dra. Lívia Souza",
    });
    await expect(escolhida).toHaveAttribute("aria-selected", "true");
    await expect(escolhida.querySelector("svg")).not.toBeNull();
    await userEvent.keyboard("{ArrowUp}");
    await expect(ativa(campo)).toBe("Dra. Ana Lima");
    await userEvent.keyboard("{ArrowUp}");
    await expect(ativa(campo)).toBe("Dr. João São Pedro");
    await userEvent.keyboard("{ArrowDown}");
    await expect(ativa(campo)).toBe("Dra. Ana Lima");
    await userEvent.hover(
      within(lista(campo)).getByRole("option", { name: "Dr. Paulo Prado" }),
    );
    await expect(ativa(campo)).toBe("Dr. Paulo Prado");
    // Esc fecha só a lista e mantém a escolha.
    await userEvent.keyboard("{Escape}");
    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await expect(campo).toHaveValue("Dra. Lívia Souza");
    await userEvent.keyboard("{Escape}{Enter}");
    await expect(campo).toHaveAttribute("aria-expanded", "false");

    // Texto sem correspondência mostra o aviso e não escolhe nada.
    await userEvent.type(campo, "xyz");
    await expect(nomes(campo)).toEqual([]);
    await expect(painel(campo)).toHaveTextContent("Nenhum resultado.");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(args.onChange).toHaveBeenCalledOnce();
    // Sair com texto solto volta para a escolha atual.
    await userEvent.tab();
    await expect(campo).toHaveValue("Dra. Lívia Souza");
    await expect(campo).toHaveAttribute("aria-expanded", "false");

    // Clique escolhe; repetir a mesma opção não avisa de novo.
    await userEvent.click(campo);
    await userEvent.click(
      within(lista(campo)).getByRole("option", { name: "Dr. Paulo Prado" }),
    );
    await expect(args.onChange).toHaveBeenLastCalledWith("paulo");
    await expect(campo).toHaveFocus();
    await userEvent.click(campo);
    await userEvent.click(
      within(lista(campo)).getByRole("option", { name: "Dr. Paulo Prado" }),
    );
    await expect(args.onChange).toHaveBeenCalledTimes(2);

    // Apagar o texto de um campo opcional limpa a escolha.
    await userEvent.clear(campo);
    await userEvent.tab();
    await expect(args.onChange).toHaveBeenLastCalledWith("");
    await expect(campo).toHaveValue("");
    // Sair sem abrir a lista não muda nada.
    campo.focus();
    await userEvent.tab();
    await expect(args.onChange).toHaveBeenCalledTimes(3);
  },
});

export const NoFormulario = meta.story({
  name: "Campo obrigatório valida, envia o identificador e volta no reset",
  args: { onSubmit: fn(), onInput: fn() },
  render: (args) => (
    <form
      aria-label="Consulta"
      noValidate
      onInput={args.onInput}
      onSubmit={(event) => {
        event.preventDefault();
        args.onSubmit(
          Object.fromEntries(new FormData(event.currentTarget).entries()),
        );
      }}
    >
      <Field label="Dentista" required>
        {(control) => (
          <Combobox
            {...control}
            name="dentist"
            options={dentistas}
            invalidMessage="Escolha quem vai atender."
          />
        )}
      </Field>
      <Field label="Unidade">
        {(control) => (
          <Combobox
            {...control}
            name="unit"
            defaultValue="centro"
            options={[
              { value: "centro", label: "Unidade Centro" },
              { value: "norte", label: "Unidade Norte" },
            ]}
          />
        )}
      </Field>
      <Button type="submit">Agendar</Button>
      <Button type="reset" variant="secondary">
        Limpar
      </Button>
    </form>
  ),
  play: async ({ args, canvas }) => {
    const dentista = canvas.getByRole("combobox", { name: /Dentista/ });
    const unidade = canvas.getByRole("combobox", { name: "Unidade" });
    await expect(unidade).toHaveValue("Unidade Centro");
    // A validade do campo obrigatório é aplicada depois da montagem.
    await waitFor(() => expect(dentista).toBeInvalid());
    await expect((dentista as HTMLInputElement).validationMessage).toBe(
      "Escolha quem vai atender.",
    );

    await userEvent.click(dentista);
    await userEvent.click(
      canvas.getByRole("option", { name: "Dr. Paulo Prado" }),
    );
    await waitFor(() => expect(dentista).toBeValid());
    // A escolha avisa o formulário como um campo nativo.
    await expect(args.onInput).toHaveBeenCalledOnce();

    // Em campo obrigatório, apagar o texto não descarta a escolha.
    await userEvent.clear(dentista);
    await userEvent.tab();
    await expect(dentista).toHaveValue("Dr. Paulo Prado");

    await userEvent.click(unidade);
    await userEvent.click(
      canvas.getByRole("option", { name: "Unidade Norte" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Agendar" }));
    await expect(args.onSubmit).toHaveBeenLastCalledWith({
      dentist: "paulo",
      unit: "norte",
    });

    // O reset do formulário volta ao valor inicial de cada campo.
    await userEvent.click(canvas.getByRole("button", { name: "Limpar" }));
    await waitFor(() => expect(unidade).toHaveValue("Unidade Centro"));
    await expect(dentista).toHaveValue("");
    await waitFor(() => expect(dentista).toBeInvalid());
    await userEvent.click(canvas.getByRole("button", { name: "Agendar" }));
    await expect(args.onSubmit).toHaveBeenLastCalledWith({
      dentist: "",
      unit: "centro",
    });
  },
});

function BuscaDePaciente({ onSearch }: { onSearch: (term: string) => void }) {
  const [options, setOptions] = useState(pacientes.slice(0, 2));
  const [loading, setLoading] = useState(false);
  return (
    <Field label="Paciente">
      {(control) => (
        <Combobox
          {...control}
          options={options}
          loading={loading}
          placeholder="Digite para buscar"
          empty="Nenhum paciente encontrado."
          onSearch={(term) => {
            onSearch(term);
            setLoading(true);
            // Resultado sintético, como a API devolveria depois de um instante.
            setTimeout(() => {
              setOptions(
                term
                  ? pacientes.filter((p) =>
                      p.label.toLowerCase().includes(term.toLowerCase()),
                    )
                  : pacientes.slice(0, 2),
              );
              setLoading(false);
            }, 300);
          }}
        />
      )}
    </Field>
  );
}

export const BuscaExterna = meta.story({
  name: "Busca externa espera a pausa, mostra a espera e o resultado",
  render: (args) => <BuscaDePaciente onSearch={args.onSearch} />,
  play: async ({ args, canvas }) => {
    const campo = canvas.getByRole("combobox", { name: "Paciente" });
    await userEvent.click(campo);
    await expect(nomes(campo)).toEqual(["Bruno Alves", "Carla Dias"]);

    // Enquanto a busca não volta, filtra o que já está na tela.
    await userEvent.type(campo, "mar");
    await expect(nomes(campo)).toEqual([]);
    await waitFor(() => expect(args.onSearch).toHaveBeenCalledOnce());
    await expect(args.onSearch).toHaveBeenCalledWith("mar");
    await expect(lista(campo)).toHaveAttribute("aria-busy", "true");
    await expect(painel(campo)).toHaveTextContent("Buscando…");
    await expect(painel(campo)).not.toHaveTextContent(
      "Nenhum paciente encontrado.",
    );
    // O resultado da busca substitui a lista.
    await waitFor(() =>
      expect(nomes(campo)).toEqual(["Marina Souza", "Marcos Lima"]),
    );
    await expect(lista(campo)).not.toHaveAttribute("aria-busy");

    // Escolher encerra a busca: a lista volta ao início, mas o nome escolhido fica.
    await userEvent.keyboard("{Enter}");
    await expect(campo).toHaveValue("Marina Souza");
    await waitFor(() => expect(args.onSearch).toHaveBeenLastCalledWith(""));
    await userEvent.click(campo);
    await waitFor(() =>
      expect(nomes(campo)).toEqual(["Bruno Alves", "Carla Dias"]),
    );
    await expect(campo).toHaveValue("Marina Souza");

    // Busca sem resultado mostra o aviso próprio.
    await userEvent.clear(campo);
    await userEvent.type(campo, "zzz");
    await waitFor(() => expect(args.onSearch).toHaveBeenLastCalledWith("zzz"));
    await waitFor(() =>
      expect(painel(campo)).toHaveTextContent("Nenhum paciente encontrado."),
    );
    // Sair no meio da busca devolve a escolha e reinicia a lista.
    await userEvent.tab();
    await expect(campo).toHaveValue("Marina Souza");
    await waitFor(() => expect(args.onSearch).toHaveBeenLastCalledWith(""));
  },
});

function Controlado({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState("ana");
  return (
    <>
      <Field label="Responsável">
        {(control) => (
          <Combobox
            {...control}
            options={dentistas}
            value={value}
            onChange={(next) => {
              onChange(next);
              setValue(next);
            }}
          />
        )}
      </Field>
      <Button variant="secondary" onClick={() => setValue("joao")}>
        Usar o plantonista
      </Button>
      <Field label="Sala">
        {(control) => <Combobox {...control} disabled />}
      </Field>
    </>
  );
}

export const ControladoEDesabilitado = meta.story({
  name: "Valor controlado acompanha o estado e campo desabilitado bloqueia",
  render: (args) => <Controlado onChange={args.onChange} />,
  play: async ({ args, canvas }) => {
    const campo = canvas.getByRole("combobox", { name: "Responsável" });
    await expect(campo).toHaveValue("Dra. Ana Lima");
    await userEvent.click(
      canvas.getByRole("button", { name: "Usar o plantonista" }),
    );
    await expect(campo).toHaveValue("Dr. João São Pedro");
    await expect(args.onChange).not.toHaveBeenCalled();
    await userEvent.click(campo);
    await userEvent.click(
      canvas.getByRole("option", { name: "Dra. Ana Lima" }),
    );
    await expect(args.onChange).toHaveBeenCalledWith("ana");
    await expect(campo).toHaveValue("Dra. Ana Lima");

    // Sem opções e desabilitado: não abre nem recebe texto.
    const sala = canvas.getByRole("combobox", { name: "Sala" });
    await expect(sala).toBeDisabled();
    await expect(sala.closest(".combobox")).toHaveClass("is-disabled");
    await userEvent.click(sala);
    await expect(sala).toHaveAttribute("aria-expanded", "false");
  },
});

export const SemOpcoes = meta.story({
  name: "Lista sem opções carregadas mostra o aviso de vazio",
  render: () => (
    <Field label="Convênio">{(control) => <Combobox {...control} />}</Field>
  ),
  play: async ({ canvas }) => {
    const campo = canvas.getByRole("combobox", { name: "Convênio" });
    await userEvent.click(campo);
    await expect(nomes(campo)).toEqual([]);
    await expect(painel(campo)).toHaveTextContent("Nenhum resultado.");
    await userEvent.type(campo, "sorriso");
    await expect(painel(campo)).toHaveTextContent("Nenhum resultado.");
    await expect(campo).not.toHaveAttribute("aria-activedescendant");
  },
});

export const DentroDoRotulo = meta.story({
  name: "Dentro de um rótulo, escolher com clique fecha a lista e guarda o valor",
  render: (args) => (
    <label>
      Dentista
      <Combobox name="dentist" options={dentistas} onChange={args.onChange} />
    </label>
  ),
  play: async ({ args, canvas }) => {
    const campo = canvas.getByRole("combobox", { name: "Dentista" });
    await userEvent.click(campo);
    await expect(campo).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(
      within(lista(campo)).getByRole("option", { name: "Dr. Paulo Prado" }),
    );
    // O rótulo não repassa o clique ao campo, que reabriria a lista.
    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await expect(campo).toHaveValue("Dr. Paulo Prado");
    await expect(campo).toHaveFocus();
    await expect(args.onChange).toHaveBeenCalledOnce();
    await expect(args.onChange).toHaveBeenCalledWith("paulo");
    await expect(
      canvas.getByDisplayValue("paulo", { exact: true }),
    ).toHaveAttribute("name", "dentist");
    // Clicar no texto do rótulo continua levando ao campo e abre a lista.
    await userEvent.click(canvas.getByText("Dentista"));
    await expect(campo).toHaveFocus();
    await expect(campo).toHaveAttribute("aria-expanded", "true");
  },
});
