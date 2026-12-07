import storybook from "eslint-plugin-storybook";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

// Regras de dependência do plano do frontend (docs/1.0/plano-frontend-modoclinica.md).
// Imports dentro do mesmo elemento (um módulo, uma área de shared, um nível do
// design system) não são verificados; os imports entre elementos seguem as políticas.
const modulosDeBase = ["pacientes", "catalogo", "clinica", "equipe"];
const niveisAbaixo = {
  tokens: [],
  atoms: ["tokens"],
  molecules: ["tokens", "atoms"],
  organisms: ["tokens", "atoms", "molecules"],
  templates: ["tokens", "atoms", "molecules", "organisms"],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "import/resolver": { typescript: { alwaysTryTypes: true } },
      "boundaries/include": ["src/**/*"],
      "boundaries/elements": [
        { type: "app", pattern: "src/app", partialMatch: false },
        {
          type: "nivel",
          pattern: "src/design-system/*",
          partialMatch: false,
          capture: ["nivel"],
        },
        {
          type: "design-system",
          pattern: "src/design-system",
          partialMatch: false,
        },
        {
          type: "modulo",
          pattern: "src/modules/*",
          partialMatch: false,
          capture: ["modulo"],
        },
        {
          type: "shared",
          pattern: "src/shared/*",
          partialMatch: false,
          capture: ["area"],
        },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        2,
        {
          default: "disallow",
          policies: [
            // As rotas montam telas e compõem domínios (regra 3).
            {
              from: { element: { type: "app" } },
              allow: {
                to: {
                  element: { types: ["design-system", "modulo", "shared"] },
                },
              },
            },
            // Atomic Design: cada nível usa só os níveis abaixo (regra 1).
            ...Object.entries(niveisAbaixo).map(([nivel, abaixo]) => ({
              from: { element: { type: "nivel", captured: { nivel } } },
              allow: {
                to: [
                  { element: { type: "nivel", captured: { nivel: abaixo } } },
                  { element: { type: "shared", captured: { area: "lib" } } },
                ],
              },
            })),
            {
              from: { element: { type: "design-system" } },
              allow: { to: { element: { type: "nivel" } } },
            },
            {
              from: { element: { type: "shared" } },
              allow: {
                to: { element: { types: ["shared", "design-system"] } },
              },
            },
            {
              from: { element: { type: "modulo" } },
              allow: {
                to: { element: { types: ["shared", "design-system"] } },
              },
            },
            // A agenda pode usar os módulos de base; a base não depende dela (regra 2).
            {
              from: {
                element: { type: "modulo", captured: { modulo: "agenda" } },
              },
              allow: {
                to: {
                  element: {
                    type: "modulo",
                    captured: { modulo: modulosDeBase },
                  },
                },
              },
            },
            // Módulos, áreas de shared e o design system se usam somente pelo index.ts.
            {
              disallow: {
                to: {
                  element: {
                    types: ["modulo", "shared", "design-system"],
                    fileInternalPath: "!index.ts",
                  },
                },
              },
              message:
                "Importe {{ to.element.types.[0] }} somente pelo index.ts.",
            },
          ],
        },
      ],
      // Conteúdo renderizado como texto (V1.2.1).
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            "Renderize conteúdo como texto. Exceções exigem justificativa versionada.",
        },
      ],
      // Somente o cliente de shared/api chama fetch (mesma origem, no-store e X-Odonto-Request).
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Use o cliente de @/shared/api." },
      ],
    },
  },
  {
    // O cliente HTTP e o proxy de mesma origem são os únicos que chamam fetch.
    files: ["src/shared/api/client.ts", "src/app/api/**"],
    rules: { "no-restricted-globals": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Gerados: worker do MSW, relatórios de cobertura e Storybook estático.
    ".storybook/public/**",
    "coverage/**",
    "storybook-static/**",
  ]),
  ...storybook.configs["flat/recommended"],
]);

export default eslintConfig;
