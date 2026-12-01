import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ManifestSchema } from './manifest.ts';

const schema = { ...z.toJSONSchema(ManifestSchema), title: 'PlainBytes project manifest (plainbytes.yml)' };
const out = new URL('../../templates/plainbytes.schema.json', import.meta.url);
writeFileSync(out, JSON.stringify(schema, null, 2) + '\n');
console.log(`wrote ${out.pathname}`);
