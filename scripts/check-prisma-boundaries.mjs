#!/usr/bin/env node
// B6 (docs/PROJECT_STRUCTURE.md §3.4): a backend module reaches only the Prisma models of its own schema
// file. One Prisma Client sees every model, so the compiler cannot enforce this — this script does.
//
// The schema (apps/api/prisma/schema, ARCHITECTURE §5.5):
//   - base.prisma holds only the generator and the datasource — no model, enum or view;
//   - every other file is named after a schema listed in the datasource (`schemas = [...]`);
//   - every model, enum and view in <name>.prisma carries @@schema("<name>");
//   - a relation between models of different modules exists only to give PostgreSQL a foreign key to a
//     reference entity (ARCHITECTURE §5.5: User, Track): the referencing side holds `fields:` and points at
//     the reference model, deletes never cascade (onDelete: Restrict | NoAction, written out), and both
//     relation fields are named `fk_*` — a prefix reserved for exactly these fields.
// The code (apps/api/src, parsed with the TypeScript compiler, comments ignored): a file of
// modules/<module>/ may use only models of <module>.prisma; platform/, shared/ and start-up code — none.
// "Use" is any of:
//   - a model delegate call:        prisma.user.findMany(…), tx['user'].create(…)
//   - a model type of the client:   Prisma.UserWhereInput, import { User } from '…/generated/prisma/client.js'
//   - the generated model file:     '…/generated/prisma/models/User.js'
//   - raw SQL naming another module's schema: FROM chat.messages, JOIN "rooms"."rooms" …
//   - a cross-module relation field (`fk_*`), by any module and any code: an identifier or a string with its
//     name — include / select / where / nested writes / _count all have to name it. Such a field exists for
//     the foreign key alone; code uses the plain id (`userId`).
// Tables always live in their module's schema, so raw SQL cannot reach another module's table without
// naming its schema. Not detected (documented limits): delegates reached through destructuring or
// dynamic keys, and SQL assembled from separate strings.
//
// Usage: node scripts/check-prisma-boundaries.mjs   (part of `npm run check:arch`)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DEFAULT_SCHEMA_DIR = join(REPO_ROOT, 'apps/api/prisma/schema');
export const DEFAULT_SOURCE_DIR = join(REPO_ROOT, 'apps/api/src');

const BASE_FILE = 'base.prisma';
/** Reference entities other modules may hold a foreign key to (ARCHITECTURE §5.5). */
export const REFERENCE_MODELS = new Set(['User', 'Track']);
/** Prefix reserved for relation fields between modules (foreign keys only, never navigated). */
const CROSS_MODULE_FIELD = /^fk_\w+$/;
const NON_CASCADING = new Set(['Restrict', 'NoAction']);
/** Generated client code is Prisma's, not a module's: never scanned. */
const IGNORED_DIRS = new Set(['generated', 'node_modules', 'dist']);
/** Model delegate operations of Prisma 7. */
const DELEGATE_OPERATIONS = new Set([
  'aggregate', 'count', 'create', 'createMany', 'createManyAndReturn', 'delete', 'deleteMany', 'findFirst',
  'findFirstOrThrow', 'findMany', 'findUnique', 'findUniqueOrThrow', 'groupBy', 'update', 'updateMany',
  'updateManyAndReturn', 'upsert', 'fields',
]);
const GENERATED_CLIENT = /(^|\/)generated\/prisma(\/|$)|^@prisma\/client(\/|$)/;
const GENERATED_MODEL_FILE = /(^|\/)generated\/prisma\/models\/(\w+)(\.[cm]?[jt]s)?$/;
const SQL_QUALIFIED_NAME = /\b(?:FROM|JOIN|INTO|UPDATE|TABLE|REFERENCES)\s+(?:ONLY\s+)?(?:"(\w+)"|(\w+))\s*\.\s*(?:"\w+"|\w+)/gi;

/**
 * Reads prisma/schema: which module owns which model / enum / view, and what is wrong with the files.
 * @returns {{ schemas: string[], owners: Map<string, string>, models: Set<string>, crossModuleFields: Map<string, string[]>,
 *   problems: Problem[] }}
 */
export function readSchema(schemaDir) {
  /** @type {Problem[]} */
  const problems = [];
  const owners = new Map();
  const models = new Set();
  /** @type {{ path: string, model: string, field: PrismaField }[]} */
  const fields = [];
  const files = readdirSync(schemaDir).filter((name) => name.endsWith('.prisma')).toSorted();
  const schemas = files.includes(BASE_FILE) ? datasourceSchemas(readFileSync(join(schemaDir, BASE_FILE), 'utf8')) : [];
  if (!files.includes(BASE_FILE)) problems.push({ file: join(schemaDir, BASE_FILE), line: 1, message: 'base.prisma is missing' });

  for (const file of files) {
    const path = join(schemaDir, file);
    const name = basename(file, '.prisma');
    const blocks = prismaBlocks(readFileSync(path, 'utf8'));
    if (file === BASE_FILE) {
      for (const block of blocks) {
        problems.push({ file: path, line: block.line, message: `${block.kind} ${block.name} belongs in its module's schema file, not in base.prisma` });
      }
      continue;
    }
    if (!schemas.includes(name)) {
      problems.push({ file: path, line: 1, message: `${file} is not named after a schema of the datasource (${schemas.join(', ')})` });
    }
    for (const block of blocks) {
      if (block.schema !== name) {
        const found = block.schema === undefined ? 'no @@schema' : `@@schema("${block.schema}")`;
        problems.push({ file: path, line: block.line, message: `${block.kind} ${block.name} must have @@schema("${name}") — found ${found}` });
      }
      const owner = owners.get(block.name);
      if (owner !== undefined) {
        problems.push({ file: path, line: block.line, message: `${block.kind} ${block.name} is also declared in ${owner}.prisma` });
        continue;
      }
      owners.set(block.name, name);
      if (block.kind === 'model') models.add(block.name);
      for (const field of block.fields) fields.push({ path, model: block.name, field });
    }
  }
  return { schemas, owners, models, crossModuleFields: crossModuleRelations(fields, owners, models, problems), problems };
}

/**
 * Relation fields between models of different modules, checked against the rules in the header.
 * @returns {Map<string, string[]>} field name → the `Model.field` places that declare it
 */
function crossModuleRelations(fields, owners, models, problems) {
  const found = new Map();
  for (const { path, model, field } of fields) {
    const crosses = models.has(field.type) && owners.get(field.type) !== owners.get(model);
    const place = `${model}.${field.name}`;
    const problem = (message) => problems.push({ file: path, line: field.line, message: `relation field ${place} ${message}` });
    if (!crosses) {
      if (CROSS_MODULE_FIELD.test(field.name)) problem('uses the fk_ prefix, reserved for relations between modules');
      continue;
    }
    found.set(field.name, [...(found.get(field.name) ?? []), place]);
    if (!CROSS_MODULE_FIELD.test(field.name)) problem(`crosses into module ${owners.get(field.type)} — name it fk_* (foreign key only)`);
    const referencing = /@relation\([^)]*\bfields\s*:/.test(field.attributes);
    if (referencing && !REFERENCE_MODELS.has(field.type)) problem(`refers to ${field.type}, which is not a reference entity (${[...REFERENCE_MODELS].join(', ')})`);
    if (!referencing && !REFERENCE_MODELS.has(model)) problem(`is a back-relation on ${model}, which is not a reference entity`);
    const onDelete = /\bonDelete\s*:\s*(\w+)/.exec(field.attributes)?.[1];
    if (referencing && !NON_CASCADING.has(onDelete)) problem(`must not cascade — write onDelete: Restrict or NoAction (found ${onDelete ?? 'none'})`);
  }
  return found;
}

/**
 * Checks the TypeScript under `sourceDir` against the model owners of `schemaDir`.
 * @returns {{ violations: Problem[], files: number, owners: Map<string, string>, crossModuleFields: Map<string, string[]> }}
 */
export function checkPrismaBoundaries({ schemaDir = DEFAULT_SCHEMA_DIR, sourceDir = DEFAULT_SOURCE_DIR } = {}) {
  const schema = readSchema(schemaDir);
  const violations = [...schema.problems];
  const files = typeScriptFiles(sourceDir);
  // Longest names first, so that UserProfileWhereInput is attributed to UserProfile, not to User.
  const names = [...schema.owners.keys()].toSorted((a, b) => b.length - a.length);

  for (const file of files) {
    const module = moduleOf(relative(sourceDir, file));
    const allowed = (owner) => module !== undefined && owner === module;
    const where = module === undefined ? 'code outside modules/' : `module ${module}`;
    const named = new Set();
    for (const use of usesIn(file, schema, names)) {
      if (use.kind === 'relation') {
        // `({ fk_x }) => fk_x` names it twice on one line: one report is enough.
        if (named.has(`${use.line}:${use.name}`)) continue;
        named.add(`${use.line}:${use.name}`);
        const places = schema.crossModuleFields.get(use.name).join(', ');
        violations.push({ file, line: use.line, message: `${where} names the cross-module relation field ${places} — foreign key only, use the plain id` });
        continue;
      }
      const owner = use.kind === 'schema' ? use.name : schema.owners.get(use.name);
      if (owner === undefined || allowed(owner)) continue;
      const what = use.kind === 'schema' ? `raw SQL on schema "${use.name}"` : `${use.what} of model ${use.name} (schema ${owner})`;
      violations.push({ file, line: use.line, message: `${where} uses ${what}` });
    }
  }
  return { violations, files: files.length, owners: schema.owners, crossModuleFields: schema.crossModuleFields };
}

/** @typedef {{ file: string, line: number, message: string }} Problem */
/** @typedef {{ name: string, type: string, attributes: string, line: number }} PrismaField */

function datasourceSchemas(base) {
  const datasource = /datasource\s+\w+\s*\{([\s\S]*?)\n\}/.exec(stripPrismaComments(base));
  const list = datasource && /\bschemas\s*=\s*\[([^\]]*)\]/.exec(datasource[1]);
  return list ? [...list[1].matchAll(/"(\w+)"/g)].map((match) => match[1]) : [];
}

function prismaBlocks(source) {
  const lines = stripPrismaComments(source).split('\n');
  const blocks = [];
  for (let index = 0; index < lines.length; index += 1) {
    const header = /^\s*(model|enum|view)\s+(\w+)\s*\{/.exec(lines[index]);
    if (!header) continue;
    const start = index;
    let schema;
    /** @type {PrismaField[]} */
    const fields = [];
    while (index < lines.length && !/^\s*\}/.test(lines[index])) {
      schema ??= /@@schema\(\s*"(\w+)"\s*\)/.exec(lines[index])?.[1];
      const field = header[1] === 'model' && index > start ? /^\s*(\w+)\s+(\w+)(?:\[\]|\?)?(.*)$/.exec(lines[index]) : null;
      if (field) fields.push({ name: field[1], type: field[2], attributes: field[3], line: index + 1 });
      index += 1;
    }
    blocks.push({ kind: header[1], name: header[2], schema, fields, line: start + 1 });
  }
  return blocks;
}

/** Removes `//` and `///` comments outside string literals, keeping line numbers. */
function stripPrismaComments(source) {
  return source
    .split('\n')
    .map((line) => {
      let quoted = false;
      for (let i = 0; i < line.length; i += 1) {
        if (line[i] === '"' && line[i - 1] !== '\\') quoted = !quoted;
        if (!quoted && line[i] === '/' && line[i + 1] === '/') return line.slice(0, i);
      }
      return line;
    })
    .join('\n');
}

function typeScriptFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir).toSorted()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (!IGNORED_DIRS.has(name)) found.push(...typeScriptFiles(path));
    } else if (/\.[cm]?tsx?$/.test(name) && !name.endsWith('.d.ts')) {
      found.push(path);
    }
  }
  return found;
}

function moduleOf(pathInSource) {
  const parts = pathInSource.split(sep);
  return parts[0] === 'modules' && parts.length > 2 ? parts[1] : undefined;
}

/**
 * Every use of a model or of a module schema in one file.
 * @returns {{ kind: 'model' | 'schema' | 'relation', name: string, what?: string, line: number }[]}
 */
function usesIn(file, schema, names) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const delegates = new Map([...schema.models].map((model) => [model[0].toLowerCase() + model.slice(1), model]));
  const uses = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const model = (node, name, what) => uses.push({ kind: 'model', name, what, line: lineOf(node) });

  const visit = (node) => {
    // prisma.user.findMany(…), this.prisma.client.user.create(…), tx['user'].count()
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && isDelegateOperation(node.parent)) {
      const key = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined;
      if (key !== undefined && delegates.has(key)) model(node, delegates.get(key), 'the delegate');
    }
    // Prisma.UserWhereInput — in a type (QualifiedName) or a value (PropertyAccessExpression)
    if (ts.isQualifiedName(node) && ts.isIdentifier(node.left) && node.left.text === 'Prisma') {
      const name = modelInTypeName(node.right.text, names);
      if (name !== undefined) model(node, name, `the type Prisma.${node.right.text}`);
    }
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Prisma') {
      const name = modelInTypeName(node.name.text, names);
      if (name !== undefined) model(node, name, `Prisma.${node.name.text}`);
    }
    // import / export … from the generated client or a generated model file
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      const file = GENERATED_MODEL_FILE.exec(specifier);
      if (file !== null && schema.owners.has(file[2])) model(node, file[2], 'the generated model file');
      else if (GENERATED_CLIENT.test(specifier)) {
        for (const imported of importedNames(node)) {
          const name = modelInTypeName(imported, names);
          if (name !== undefined) model(node, name, `the generated type ${imported}`);
        }
      }
    }
    // a cross-module relation field: include: { fk_user: true }, row.fk_user, ['fk_user'], { fk_user }
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && schema.crossModuleFields.has(node.text)) {
      uses.push({ kind: 'relation', name: node.text, line: lineOf(node) });
    }
    // SQL in string and template literals
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      for (const match of node.text.matchAll(SQL_QUALIFIED_NAME)) {
        const name = match[1] ?? match[2];
        if (schema.schemas.includes(name)) uses.push({ kind: 'schema', name, line: lineOf(node) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return uses;
}

function isDelegateOperation(parent) {
  return parent !== undefined && ts.isPropertyAccessExpression(parent) && DELEGATE_OPERATIONS.has(parent.name.text);
}

/** The model a generated type name is about: User, UserWhereInput, $UserPayload, AggregateUser, GetUserGroupByPayload… */
function modelInTypeName(typeName, names) {
  for (const name of names) {
    if (new RegExp(`^\\$?(?:Aggregate|Get)?${name}(?=[A-Z_]|$)`).test(typeName)) return name;
  }
  return undefined;
}

function importedNames(node) {
  const bindings = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : node.exportClause;
  if (bindings === undefined || ts.isNamespaceImport(bindings) || ts.isNamespaceExport(bindings)) return [];
  return bindings.elements.map((element) => (element.propertyName ?? element.name).text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { violations, files, owners, crossModuleFields } = checkPrismaBoundaries();
  const show = (path) => relative(REPO_ROOT, path);
  if (violations.length > 0) {
    for (const { file, line, message } of violations) console.error(`B6 ${show(file)}:${line} — ${message}`);
    console.error(`check-prisma-boundaries: ${violations.length} violation(s)`);
    process.exit(1);
  }
  const perModule = new Map();
  for (const [name, owner] of owners) perModule.set(owner, [...(perModule.get(owner) ?? []), name]);
  const summary = [...perModule].map(([owner, list]) => `${owner}: ${list.join(', ')}`).join('; ') || 'no models';
  const relations = [...crossModuleFields.values()].flat().join(', ') || 'none';
  console.log(`check-prisma-boundaries: ${files} files of apps/api/src checked against prisma/schema (${summary}; foreign-key-only relations, never named: ${relations}) — no violations`);
}
