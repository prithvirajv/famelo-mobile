// Node module hooks that let the real screens of App.tsx run under test: the React Native and Expo packages become the stand-ins in ./stubs, TSX is
// compiled with the TypeScript compiler already in the project, and a bare "./src/x" import finds x.ts.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import ts from "typescript";

const here = path.dirname(fileURLToPath(import.meta.url));
const stub = (name) => pathToFileURL(path.join(here, "stubs", name)).href;
const STUBS = new Map([["react-native", "react-native.mjs"], ["@react-native-async-storage/async-storage", "async-storage.mjs"]]);
const EXPO = /^(expo-[a-z-]+(\/legacy)?|@expo\/vector-icons|react-native-safe-area-context)$/;

export async function resolve(specifier, context, next) {
  if (STUBS.has(specifier)) return { url: stub(STUBS.get(specifier)), shortCircuit: true };
  if (EXPO.test(specifier)) return { url: stub("expo-generic.mjs"), shortCircuit: true };
  if (specifier.startsWith(".") && context.parentURL && !/\.(m?js|tsx?|json)$/.test(specifier)) {
    const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    for (const extension of [".ts", ".tsx"]) if (existsSync(base + extension)) return { url: pathToFileURL(base + extension).href, shortCircuit: true };
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (/\.tsx?$/.test(url) && !url.includes("/node_modules/")) { // also .ts: Node can only strip simple TypeScript (not parameter properties like src/api.ts)
    const source = readFileSync(fileURLToPath(url), "utf8");
    const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false } });
    return { format: "module", source: out.outputText, shortCircuit: true };
  }
  return next(url, context);
}
