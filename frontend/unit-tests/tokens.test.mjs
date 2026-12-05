import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "./support.mjs";

const css = readFileSync(
  new URL("../src/design-system/tokens/theme.css", import.meta.url),
  "utf8",
);
const frontend = new URL("../", import.meta.url);

function declarations(block) {
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );
}

const light = declarations(css.match(/^:root\s*\{([\s\S]*?)^\}/m)[1]);
const dark = {
  ...light,
  ...declarations(
    css.match(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\}/,
    )[1],
  ),
};

function rgba(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex)
    return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const rgb = value.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/);
  assert.ok(rgb, `cor não suportada: ${value}`);
  return [...rgb.slice(1, 4).map(Number), Number(rgb[4] ?? 1)];
}

function resolve(theme, name, seen = []) {
  assert.ok(Object.hasOwn(theme, name), `token ausente: --${name}`);
  assert.ok(!seen.includes(name), `referência circular: --${name}`);
  return theme[name].replace(/var\(--([\w-]+)\)/g, (_, target) =>
    resolve(theme, target, [...seen, name]),
  );
}

// Cor translúcida composta sobre o fundo em que aparece.
function over(color, background) {
  const [r, g, b, a] = rgba(color);
  const base = rgba(background);
  return [r, g, b].map((c, i) => c * a + base[i] * (1 - a));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(theme, foreground, background, base = "surface") {
  const back = over(resolve(theme, background), resolve(theme, base));
  const front = over(
    resolve(theme, foreground),
    `#${back.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`,
  );
  const [high, low] = [luminance(front), luminance(back)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// [texto, fundo, mínimo]: 4,5:1 para texto (1.4.3) e 3:1 para bordas e foco (1.4.11).
const pairs = [
  ["text", "bg", 4.5],
  ["text", "surface", 4.5],
  ["text", "sunken", 4.5],
  ["text-2", "surface", 4.5],
  ["muted", "surface", 4.5],
  ["muted", "bg", 4.5],
  ["primary-text", "surface", 4.5],
  ["primary-text", "bg", 4.5],
  ["primary-text", "primary-soft", 4.5],
  ["text", "primary-soft", 4.5],
  ["on-primary", "primary", 4.5],
  ["on-primary", "primary-hover", 4.5],
  ["danger", "danger-soft", 4.5],
  ["danger", "surface", 4.5],
  ["success", "success-soft", 4.5],
  ["warning", "warning-soft", 4.5],
  ["info", "info-soft", 4.5],
  ["neutral", "neutral-soft", 4.5],
  ["signal-ink", "signal-soft", 4.5],
  ["on-danger", "danger", 4.5],
  ["text", "stage", 4.5],
  ["muted", "stage", 4.5],
  ["border-input", "surface", 3],
  ["border-input", "input-bg", 3],
  ["focus", "bg", 3],
  ["focus", "surface", 3],
];

for (const [name, theme] of [
  ["claro", light],
  ["escuro", dark],
]) {
  test(`tema ${name}: os pares de texto e de componente atingem o contraste AA`, () => {
    for (const [foreground, background, minimum] of pairs) {
      const ratio = contrast(theme, foreground, background);
      assert.ok(
        ratio >= minimum,
        `${foreground} sobre ${background}: ${ratio.toFixed(2)}:1, mínimo ${minimum}:1`,
      );
    }
  });
}

test("claro e escuro resolvem todos os tokens semânticos sem referências ausentes", () => {
  const colors = Object.keys(light).filter(
    (name) =>
      !name.startsWith("palette-") &&
      !name.startsWith("dark-") &&
      !name.startsWith("shadow-"),
  );
  assert.ok(colors.length > 0);
  for (const name of colors) {
    rgba(resolve(light, name));
    rgba(resolve(dark, name));
  }
});

test("o tema escuro por data-theme repete o tema escuro do sistema", () => {
  const explicit = declarations(
    css.match(/^:root\[data-theme="dark"\]\s*\{([\s\S]*?)^\}/m)[1],
  );
  const system = declarations(
    css.match(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\}/,
    )[1],
  );
  assert.deepEqual(explicit, system);
});

test("os tokens não dependem de recursos externos", () => {
  assert.doesNotMatch(css, /url\(|@import|https?:/);
});

test("cada cor-base sRGB aparece uma única vez e todo valor de cor usa a paleta", () => {
  const palette = Object.entries(light).filter(([name]) =>
    name.startsWith("palette-"),
  );
  assert.ok(palette.length > 0);
  const values = new Map();
  for (const [name, triplet] of palette) {
    assert.match(triplet, /^\d{1,3} \d{1,3} \d{1,3}$/);
    const channels = triplet.split(" ").map(Number);
    assert.ok(
      channels.every((channel) => channel <= 255),
      `--${name} fora de sRGB`,
    );
    const key = channels.join(" ");
    assert.ok(!values.has(key), `--${name} repete --${values.get(key)}`);
    assert.ok(css.includes(`var(--${name})`), `--${name} sem uso`);
    values.set(key, name);
  }
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b|\brgba?\(\s*\d/i);
});

test("estilos da aplicação e stories não declaram cores literais fora de theme.css", () => {
  const files = globSync(
    ["src/**/*.{css,scss,tsx,jsx,svg}", ".storybook/**/*.{css,tsx,jsx}"],
    {
      cwd: fileURLToPath(frontend),
    },
  );
  const color =
    /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
  const namedColor =
    /(?:^|[\s,])(?:white|black|red|blue|green|gray|grey|yellow|orange|purple|pink|rebeccapurple)(?=$|[\s,])/i;
  for (const file of files) {
    if (
      file.endsWith("/tokens/theme.css") ||
      file.endsWith("\\tokens\\theme.css")
    )
      continue;
    const source = readFileSync(
      new URL(file.replaceAll("\\", "/"), frontend),
      "utf8",
    );
    // Analisa valores de declaração e atributos, sem confundir âncoras ou strings de texto com cores.
    const values = file.match(/\.s?css$/)
      ? [
          ...source
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .matchAll(/(?:^|[;{\n])\s*(?:--)?[-\w]+\s*:\s*([^;{}]+)(?=[;}])/g),
        ].map(([, value]) => value.trim())
      : [
          ...source.matchAll(
            /\b(?:color|background(?:Color)?|borderColor|fill|stroke|stopColor)\s*[:=]\s*[{]?\s*["']([^"']+)["']/gi,
          ),
        ].map(([, value]) => value);
    for (const value of values) {
      assert.doesNotMatch(value, color, `${file}: ${value}`);
      assert.doesNotMatch(value, namedColor, `${file}: ${value}`);
    }
  }
});
