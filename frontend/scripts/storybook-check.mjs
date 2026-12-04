import { globSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const componentPatterns = [
  "src/design-system/**/*.tsx",
  "src/modules/*/ui/**/*.tsx",
  "src/shared/forms/**/*.tsx",
];

function isStoryFile(file) {
  return file.endsWith(".stories.tsx");
}

function valueSymbol(checker, symbol) {
  return symbol && symbol.flags & ts.SymbolFlags.Alias
    ? checker.getAliasedSymbol(symbol)
    : symbol;
}

function property(object, name) {
  if (!object || !ts.isObjectLiteralExpression(object)) return undefined;
  const found = object.properties.find(
    (member) =>
      ts.isPropertyAssignment(member) && member.name.getText() === name,
  );
  return found?.initializer;
}

function cataloguedComponents(stories, checker) {
  const used = new Set();
  for (const story of stories) {
    const visited = new Set();
    function visit(node) {
      if (visited.has(node)) return;
      visited.add(node);
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const symbol = valueSymbol(
          checker,
          checker.getSymbolAtLocation(node.tagName),
        );
        if (symbol) {
          used.add(symbol);
          for (const declaration of symbol.declarations ?? []) {
            if (declaration.getSourceFile() === story) visit(declaration);
          }
        }
      }
      ts.forEachChild(node, visit);
    }

    const declaration = checker.getSymbolAtLocation(story);
    if (!declaration) continue;
    for (const exported of checker.getExportsOfModule(declaration)) {
      const call = exported.valueDeclaration?.initializer;
      if (
        !call ||
        !ts.isCallExpression(call) ||
        !ts.isPropertyAccessExpression(call.expression)
      )
        continue;
      if (call.expression.name.text !== "story") continue;

      const meta = checker.getSymbolAtLocation(call.expression.expression)
        ?.valueDeclaration?.initializer;
      const defaults =
        meta && ts.isCallExpression(meta) ? meta.arguments[0] : undefined;
      const storyOptions = call.arguments[0];
      const render =
        property(storyOptions, "render") ?? property(defaults, "render");
      if (render) {
        const localRender =
          checker.getSymbolAtLocation(render)?.valueDeclaration;
        visit(localRender?.getSourceFile() === story ? localRender : render);
      } else {
        const component =
          property(storyOptions, "component") ??
          property(defaults, "component");
        if (!component) continue;
        const reference = ts.isExpressionWithTypeArguments(component)
          ? component.expression
          : component;
        const symbol = valueSymbol(
          checker,
          checker.getSymbolAtLocation(reference),
        );
        if (symbol) used.add(symbol);
      }
    }
  }
  return used;
}

export function checkStorybook(frontend) {
  const components = globSync(componentPatterns, { cwd: frontend }).filter(
    (file) => !isStoryFile(file),
  );
  const stories = globSync("src/**/*.stories.tsx", { cwd: frontend });
  const configPath = path.join(frontend, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error)
    throw new Error(
      ts.flattenDiagnosticMessageText(config.error.messageText, "\n"),
    );
  const { options } = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    frontend,
  );
  const program = ts.createProgram(
    [...components, ...stories].map((file) => path.join(frontend, file)),
    // O inventário precisa de símbolos e imports. O tsc do CI verifica os tipos.
    { ...options, noLib: true, types: [] },
  );
  const checker = program.getTypeChecker();
  const used = cataloguedComponents(
    stories.map((file) => program.getSourceFile(path.join(frontend, file))),
    checker,
  );
  const missing = [];
  let count = 0;
  for (const file of components.sort()) {
    const source = program.getSourceFile(path.join(frontend, file));
    const sourceModule = checker.getSymbolAtLocation(source);
    if (!sourceModule) continue;
    for (const exported of checker.getExportsOfModule(sourceModule)) {
      const name = exported.getName();
      if (name !== "default" && !/^[A-Z]/.test(name)) continue;
      const symbol = valueSymbol(checker, exported);
      if (!(symbol.flags & ts.SymbolFlags.Value)) continue;
      if (!symbol.declarations?.some((node) => node.getSourceFile() === source))
        continue;
      count++;
      if (!used.has(symbol))
        missing.push(`${file.replaceAll("\\", "/")} (${name})`);
    }
  }
  return { count, missing };
}

const script = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === script) {
  const { count, missing } = checkStorybook(
    path.resolve(path.dirname(script), ".."),
  );
  if (missing.length) {
    console.error("Componentes sem story no catálogo:\n" + missing.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`${count} componentes de interface com stories no catálogo.`);
  }
}
