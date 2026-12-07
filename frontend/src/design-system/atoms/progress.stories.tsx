import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import {
  Button,
  Icon,
  IconButton,
  Progress,
  Spinner,
  type IconName,
} from "./index";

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

export const BarraDeProgresso = meta.story({
  name: "Barra de progresso informa o valor e limita o preenchimento",
  render: () => (
    <div style={{ display: "grid", gap: 12, width: 240 }}>
      <Progress label="Cadastro da clínica" value={3} max={8} />
      <Progress label="Consultas do mês" value={12} max={10} />
      <Progress label="Unidades sem limite" value={2} max={0} />
    </div>
  ),
  play: async ({ canvas }) => {
    const cadastro = canvas.getByRole("progressbar", {
      name: "Cadastro da clínica",
    });
    await expect(cadastro).toHaveAttribute("aria-valuenow", "3");
    await expect(cadastro).toHaveAttribute("aria-valuemin", "0");
    await expect(cadastro).toHaveAttribute("aria-valuemax", "8");
    const preenchido = (barra: HTMLElement) =>
      (barra.querySelector("i") as HTMLElement).style.width;
    await expect(preenchido(cadastro)).toBe("38%");
    // Acima do máximo, a barra para em 100%; sem máximo, fica vazia.
    await expect(
      preenchido(canvas.getByRole("progressbar", { name: "Consultas do mês" })),
    ).toBe("100%");
    await expect(
      preenchido(
        canvas.getByRole("progressbar", { name: "Unidades sem limite" }),
      ),
    ).toBe("0%");
  },
});
