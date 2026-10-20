import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaContractPath = "supabase/schema-contract.json";
const applicationContractPath = "src/lib/data/database-contract.ts";
const applicationSource = "src/lib/data/supabase.ts";
const applicationSourceDir = "src/lib/data/supabase";
const sorted = (values) => [...values].sort();
const same = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);

function unwrap(node) {
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
  return node;
}

export function extractApplicationContract(source, filename = applicationContractPath) {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const failures = [];
  const arrays = new Map();
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !["applicationRelations", "applicationRpcs"].includes(declaration.name.text) || !declaration.initializer) continue;
      const value = unwrap(declaration.initializer);
      if (!ts.isArrayLiteralExpression(value)) { failures.push(`${filename} ${declaration.name.text} must be a static string array`); continue; }
      const names = [];
      for (const element of value.elements) {
        if (!ts.isStringLiteral(element) && !ts.isNoSubstitutionTemplateLiteral(element)) { failures.push(`${filename} ${declaration.name.text} contains a non-static name`); continue; }
        names.push(element.text);
      }
      arrays.set(declaration.name.text, sorted(new Set(names)));
    }
  }
  for (const name of ["applicationRelations", "applicationRpcs"]) if (!arrays.has(name)) failures.push(`${filename} missing exported ${name}`);
  return { relations: arrays.get("applicationRelations") ?? [], rpcs: arrays.get("applicationRpcs") ?? [], failures };
}

export async function loadContract(base = root) {
  const schema = JSON.parse(await readFile(`${base}/${schemaContractPath}`, "utf8"));
  const application = extractApplicationContract(await readFile(`${base}/${applicationContractPath}`, "utf8"));
  return { ...schema, applicationSource, applicationContractPath, applicationRelations: application.relations, applicationRpcs: application.rpcs, applicationContractFailures: application.failures };
}

export function extractSupabaseCalls(source, filename = applicationSource) {
  const relations = new Set(); const rpcs = new Set(); const failures = [];
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ["from", "rpc"].includes(node.expression.name.text)) {
      const method = node.expression.name.text; const argument = node.arguments[0];
      if (!argument || !(ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))) {
        const position = file.getLineAndCharacterOfPosition(node.getStart(file));
        failures.push(`${filename}:${position.line + 1}:${position.character + 1} ${method} requires a static string or no-substitution template literal`);
      } else (method === "from" ? relations : rpcs).add(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file); return { relations: sorted(relations), rpcs: sorted(rpcs), failures };
}

export async function checkSchemaContract(contract, { base = root, read = readFile } = {}) {
  const failures = [...contract.applicationContractFailures];
  const parts = [await read(`${base}/${contract.applicationSource}`, "utf8")];
  for (const name of (await readdir(`${base}/${applicationSourceDir}`)).sort()) parts.push(await read(`${base}/${applicationSourceDir}/${name}`, "utf8"));
  const source = parts.join("\n");
  const calls = extractSupabaseCalls(source, contract.applicationSource); failures.push(...calls.failures);
  if (!same(calls.relations, contract.applicationRelations)) failures.push(`application relations differ from ${contract.applicationContractPath}: expected ${contract.applicationRelations.join(", ")}; found ${calls.relations.join(", ")}`);
  if (!same(calls.rpcs, contract.applicationRpcs)) failures.push(`application RPCs differ from ${contract.applicationContractPath}: expected ${contract.applicationRpcs.join(", ")}; found ${calls.rpcs.join(", ")}`);
  for (const anchor of contract.manualTypeAnchors) if (!source.includes(anchor)) failures.push(`manual type anchor missing: ${anchor}`);
  for (const assertion of contract.migrationAssertions) {
    let migration; try { migration = await read(`${base}/${assertion.file}`, "utf8"); } catch { failures.push(`migration missing: ${assertion.file}`); continue; }
    for (const anchor of assertion.mustContain) if (!migration.includes(anchor)) failures.push(`migration contract missing in ${assertion.file}: ${anchor}`);
  }
  return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failures = await checkSchemaContract(await loadContract());
  if (failures.length) { console.error(`Schema contract failed:\n- ${failures.join("\n- ")}`); process.exitCode = 1; } else console.log("Schema contract passed.");
}
