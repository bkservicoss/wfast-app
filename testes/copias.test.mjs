// As funções sobem cada pasta sozinha; por isso o código comum é copiado. Este teste confere que as cópias são iguais à fonte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const base = new URL('../supabase/functions/', import.meta.url);
const ler = (p) => readFileSync(new URL(p, base), 'utf8');

test('cópias do código compartilhado', () => {
  for (const [arquivo, pastas] of [['comum.ts', ['webhook', 'painel']], ['motor.ts', ['webhook']]]) {
    for (const pasta of pastas) assert.equal(ler(`${pasta}/${arquivo}`), ler(`_compartilhado/${arquivo}`), `${pasta}/${arquivo} difere de _compartilhado/${arquivo}`);
  }
});
