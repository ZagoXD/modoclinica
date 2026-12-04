import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkStorybook } from "../scripts/storybook-check.mjs";
import { test } from "./support.mjs";

function withFrontend(files, run) {
  const root = mkdtempSync(path.join(tmpdir(), "modo-storybook-"));
  try {
    for (const [file, source] of Object.entries({
      "tsconfig.json": "{}",
      ...files,
    })) {
      const destination = path.join(root, file);
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, source);
    }
    run(root);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

test("reconhece componentes pelo alias e pelo render de uma story agrupada", () => {
  withFrontend(
    {
      "src/design-system/button.tsx": `export function Button() { return <button />; }
        export function IconButton() { return <button />; }
        export type VisualState = string;`,
      "src/design-system/index.ts": `export { Button, IconButton } from './button';`,
      "src/design-system/actions.stories.tsx": `import { Button as Action, IconButton } from './index';
        function Example() { return <><Action /><IconButton /></>; }
        const meta = preview.meta({ render: () => <Example /> });
        export const Grouped = meta.story({});`,
      "src/modules/agenda/ui/booking.tsx": `export default function Booking<T>() { return <form />; }`,
      "src/modules/agenda/ui/booking.stories.tsx": `import Booking from './booking';
        const meta = preview.meta({ component: Booking<string> });
        export const BookingForm = meta.story({});`,
    },
    (root) => {
      assert.deepEqual(checkStorybook(root), { count: 3, missing: [] });
    },
  );
});

test("reprova exportações sem story mesmo quando outro componente do arquivo já está no catálogo", () => {
  withFrontend(
    {
      "src/shared/forms/editor.tsx": `export function Editor() { return <form />; }
        export function Preview() { return <aside />; }`,
      "src/shared/forms/editor.stories.tsx": `import { Editor, Preview } from './editor';
        const meta = preview.meta({ component: Preview });
        const draft = meta.story({});
        export const RealStory = meta.story({ render: () => <Editor /> });`,
      "src/modules/agenda/screens/page.tsx": `export default function Page() { return <main />; }`,
    },
    (root) => {
      assert.deepEqual(checkStorybook(root), {
        count: 2,
        missing: ["src/shared/forms/editor.tsx (Preview)"],
      });
    },
  );
});
