import path from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Gate de cobertura do plano do frontend (docs/plano-frontend-modoclinica.md#cobertura-mínima-de-95).
const sobOGate = [
  "src/proxy.ts",
  "src/app/api/**",
  "src/shared/**",
  "src/design-system/**",
  "src/modules/*/{api,model,ui,screens}/**",
];

// Fora da medição, com justificativa.
const foraDaMedicao = [
  "**/*.stories.tsx", // stories são a própria verificação dos componentes
  "**/*.{css,txt,woff2}", // estilos, licença e fonte não são código executável
  "**/fixtures/**", // dados sintéticos
  "**/index.ts", // só reexportam a API pública de cada pasta
  "src/shared/api/types.ts", // só tipos
  "src/shared/api/openapi.generated.ts", // tipos gerados do contrato C#
  "src/shared/api/openapi.json", // snapshot do contrato, verificado pela suíte HTTP
  "src/modules/*/model/types.ts", // só tipos
  "src/design-system/tokens/font.ts", // declaração processada pelo compilador do Next
];

// Exclusão temporária: as telas movidas na FE-03. Cada tarefa de tela remove o seu módulo
// ao entregá-lo com 95%; a lista termina vazia na FE-14. Código novo nunca entra aqui.
const exclusaoTemporaria = [
  "src/modules/acessos/screens/**", // FE-13
  "src/modules/privacidade/screens/**", // FE-13
  "src/modules/operacao/screens/**", // FE-13
];

const dirname = import.meta.dirname;

export default defineConfig({
  resolve: { alias: { "@": path.join(dirname, "src") } },
  test: {
    coverage: {
      provider: "v8",
      include: sobOGate,
      exclude: [...foraDaMedicao, ...exclusaoTemporaria],
      reporter: ["text", "json", "json-summary", "lcov"],
      reportsDirectory: path.join(dirname, "coverage"),
      thresholds: {
        lines: 95,
        branches: 95,
        functions: 95,
        statements: 95,
        "src/modules/painel/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/agenda/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/clinica/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/equipe/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/catalogo/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/pacientes/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/comercial/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
        "src/modules/autenticacao/**": {
          lines: 95,
          branches: 95,
          functions: 95,
          statements: 95,
        },
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["unit-tests/**/*.test.mjs"],
          alias: [
            {
              find: /^\.\/(action-form|editor)$/,
              replacement: path.join(
                dirname,
                "unit-tests/stubs/form-components.mjs",
              ),
            },
          ],
        },
      },
      {
        extends: true,
        plugins: [
          storybookTest({ configDir: path.join(dirname, ".storybook") }),
        ],
        test: {
          name: "storybook",
          browser: {
            enabled: true,
            headless: true,
            api: process.env.VITEST_BROWSER_PORT
              ? { port: Number(process.env.VITEST_BROWSER_PORT) }
              : undefined,
            provider: playwright({}),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
