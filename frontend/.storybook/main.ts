import { defineMain } from "@storybook/nextjs-vite/node";

// Storybook roda à parte do Next: nada daqui entra no build da aplicação.
// O worker do MSW fica em .storybook/public, nunca em public/.
export default defineMain({
  stories: ["../src/**/*.stories.tsx"],
  addons: [
    "@storybook/addon-vitest",
    "@storybook/addon-a11y",
    "@storybook/addon-docs",
    "msw-storybook-addon",
  ],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["./public", "../public"],
  core: { disableTelemetry: true },
});
