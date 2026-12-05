import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import { definePreview } from "@storybook/nextjs-vite";
import { setupWorker } from "msw/browser";
import addonMsw from "msw-storybook-addon";
import { STORY_FINISHED } from "storybook/internal/core-events";
import { addons } from "storybook/preview-api";
import { manrope } from "../src/design-system/tokens/font";
import "../src/app/globals.css";

// O verificador espera o fim da renderização, do play e dos relatórios da story.
if (new URLSearchParams(globalThis.location?.search).has("catalogCheck")) {
  addons.getChannel().on(STORY_FINISHED, ({ storyId, status }) => {
    document.documentElement.dataset.catalogStory = storyId;
    document.documentElement.dataset.catalogStatus = status;
  });
}

const viewport = (
  name: string,
  width: number,
  type: "mobile" | "tablet" | "desktop",
) => ({ name, type, styles: { width: `${width}px`, height: "900px" } });

export default definePreview({
  addons: [
    addonA11y(),
    addonDocs(),
    addonMsw(async () => {
      const worker = setupWorker();
      await worker.start({
        quiet: true,
        // Chamada à API sem handler na story é erro; arquivos do Storybook passam direto.
        onUnhandledFrame({ frame, defaults }) {
          const { request } = frame.data as { request?: Request };
          if (request && new URL(request.url).pathname.startsWith("/api/"))
            defaults.error();
        },
      });
      return worker;
    }),
  ],
  globalTypes: {
    theme: {
      description: "Tema",
      toolbar: {
        title: "Tema",
        icon: "mirror",
        items: [
          { value: "sistema", title: "Sistema" },
          { value: "light", title: "Claro" },
          { value: "dark", title: "Escuro" },
        ],
        dynamicTitle: true,
      },
    },
    density: {
      description: "Densidade",
      toolbar: {
        title: "Densidade",
        icon: "component",
        items: [
          { value: "compacta", title: "Compacta" },
          { value: "padrao", title: "Padrão" },
          { value: "confortavel", title: "Confortável" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "sistema", density: "padrao" },
  decorators: [
    (Story, { globals }) => {
      const root = document.documentElement;
      root.lang = "pt-BR";
      root.classList.add(manrope.variable);
      if (globals.theme === "light" || globals.theme === "dark")
        root.dataset.theme = globals.theme;
      else delete root.dataset.theme;
      root.dataset.density = globals.density;
      return <Story />;
    },
  ],
  parameters: {
    layout: "padded",
    a11y: { test: "error" },
    viewport: {
      options: {
        celular: viewport("Celular 360", 360, "mobile"),
        tablet: viewport("Tablet 768", 768, "tablet"),
        desktop: viewport("Desktop 1440", 1440, "desktop"),
      },
    },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
});
