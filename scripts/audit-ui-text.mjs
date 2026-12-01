import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(process.cwd(), "apps/web/src/views");
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".tsx")) files.push(path);
  }
}
walk(root);
const values = new Map();
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function add(value, node, kind) {
    const normalized = value.replace(/\s+/g, " ").trim();
    if (!/[A-Za-z]/.test(normalized) || normalized.length < 2) return;
    const list = values.get(normalized) ?? [];
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    list.push(`${relative(process.cwd(), file)}:${line}:${kind}`);
    values.set(normalized, list);
  }
  function visit(node) {
    if (ts.isJsxText(node)) add(node.getText(source), node, "text");
    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) && ["placeholder", "title", "alt", "aria-label"].includes(node.name.text)) add(node.initializer.text, node, node.name.text);
    ts.forEachChild(node, visit);
  }
  visit(source);
}
const rows = [...values.entries()].map(([text, locations]) => ({ text, locations }));
if (process.argv.includes("--json")) process.stdout.write(JSON.stringify(rows, null, 2));
else for (const row of rows) process.stdout.write(`${row.text}\t${row.locations.length}\t${row.locations[0]}\n`);
