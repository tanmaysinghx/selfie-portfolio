import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..');

/** Compiles the app's markdown.ts to plain JS so build scripts render posts exactly like the browser does. */
export async function loadRenderer() {
  const source = await readFile(join(ROOT, 'src/app/features/blog/markdown.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  });
  // Inside node_modules so the compiled file can resolve its own `marked` import.
  const out = join(ROOT, 'node_modules', '.cache', 'blog-prerender', 'markdown.mjs');
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, outputText);
  return (await import(`${pathToFileURL(out).href}?t=${Date.now()}`)).renderMarkdown;
}
