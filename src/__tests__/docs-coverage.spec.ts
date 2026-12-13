import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as client from '@prisma/client';
import { Prisma } from '@prisma/client';

// The reference document of the database must name everything the schema has: a model, column or enum
// value added without its documentation fails here. What the document says about each item is reviewed by
// people; this spec only checks that nothing is missing. The runtime DMMF of Prisma 7 lists no enums, so
// they are read from $Enums. A project can have no model or no enum yet, so neither list is asserted to
// be non-empty.

const root = resolve(__dirname, '../..');
// The generated client has no $Enums export while the schema has no enum
const enums = (client as unknown as { $Enums?: Record<string, Record<string, string>> }).$Enums ?? {};
const document = readFileSync(resolve(root, 'docs/DATA-MODEL.md'), 'utf8');

// The text of a `### ` section of a document, up to the next section
function section(text: string, heading: string): string | undefined {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`### ${heading}`));

  if (start === -1) return undefined;

  const end = lines.findIndex((line, index) => index > start && /^#{2,3} /.test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

describe('docs/DATA-MODEL.md', () => {
  it('should describe every model, its table and every column', () => {
    const missing = Prisma.dmmf.datamodel.models.flatMap((model) => {
      const table = model.dbName ?? model.name;
      const text = section(document, `\`${model.name}\` (\`${table}\`)`);

      if (!text) return [`${model.name}: section "### \`${model.name}\` (\`${table}\`)"`];

      return model.fields
        .filter((field) => field.kind === 'scalar' || field.kind === 'enum')
        .filter((field) => !text.includes(`| \`${field.name}\` | \`${field.dbName ?? field.name}\` |`))
        .map((field) => `${model.name}.${field.name}: row`);
    });

    expect(missing).toEqual([]);
  });

  it('should describe every enum and every value', () => {
    const missing = Object.entries(enums).flatMap(([name, values]) => {
      const row = document.split('\n').find((line) => line.startsWith(`| \`${name}\` |`));

      if (!row) return [name];

      return Object.keys(values).filter((value) => !row.includes(`\`${value}\``)).map((value) => `${name}.${value}`);
    });

    expect(missing).toEqual([]);
  });
});
