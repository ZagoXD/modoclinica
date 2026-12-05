import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button, Icon, IconButton, Spinner, type IconName } from "./index";

const meta = preview.meta({ title: "Átomos/Ações e progresso" });
const submit = fn();
const icons: IconName[] = [
  "info",
  "sucesso",
  "aviso",
  "erro",
  "fechar",
  "mais",
  "vazio",
];

export const AcoesDeFormulario = meta.story({
  beforeEach: () => {
    submit.mockClear();
  },
  render: () => (
    <form
      aria-label="Cadastro"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Button>Prévia</Button>
      <Button type="submit">Confirmar</Button>
      <IconButton label="Remover" disabled>
        <Icon name="fechar" />
      </IconButton>
      <IconButton label="Atualizar" loading>
        <Icon name="mais" />
      </IconButton>
    </form>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Prévia" }));
    await expect(submit).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Confirmar" }));
    await expect(submit).toHaveBeenCalledOnce();
    await expect(
      canvas.getByRole("button", { name: "Remover" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "Atualizar" }),
    ).toHaveAttribute("aria-busy", "true");
  },
});

export const IconesDecorativos = meta.story({
  render: () => (
    <ul>
      {icons.map((name) => (
        <li key={name}>
          <Icon name={name} /> {name}
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(icons.length);
    for (const item of canvas.getAllByRole("listitem")) {
      await expect(item.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      await expect(item.querySelector("svg path")).toHaveAttribute(
        "d",
        expect.any(String),
      );
    }
    await expect(canvas.queryByRole("img")).toBeNull();
  },
});

export const ProgressoComAnuncio = meta.story({
  render: () => (
    <div role="status">
      <Spinner /> <Spinner size="md" /> Sincronizando agenda…
    </div>
  ),
  play: async ({ canvas }) => {
    const status = canvas.getByRole("status");
    await expect(status).toHaveTextContent("Sincronizando agenda…");
    await expect(canvas.getAllByRole("status")).toHaveLength(1);
    await expect(status.querySelectorAll('[aria-hidden="true"]')).toHaveLength(
      2,
    );
  },
});
