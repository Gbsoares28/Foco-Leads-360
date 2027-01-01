import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p: string) => fs.readFileSync(p, 'utf8');

test('CRM: sem DDL em runtime, deleted_at no schema e erro amigável', () => {
  const crm = read('src/db/crm-repositories.ts');
  assert.doesNotMatch(crm, /ALTER TABLE|CREATE TABLE/);
  assert.match(crm, /information_schema\.columns/);
  assert.match(read('src/db/schema.ts'), /deletedAt: timestamp\('deleted_at'\)/);
  const server = read('server.ts');
  assert.match(server, /alter table\|add column/);
  assert.match(server, /safeServerError\(error, 'Erro ao listar leads\.'\)/);
});

test('nenhum ALTER/CREATE em runtime fora do ensure operacional protegido', () => {
  for (const f of ['server.ts', 'src/db/crm-repositories.ts', 'src/db/repositories.ts', 'src/db/central-repositories.ts']) {
    assert.doesNotMatch(read(f), /ALTER TABLE|CREATE TABLE/, f);
  }
  const ops = read('src/db/operations-repositories.ts');
  assert.match(ops, /information_schema\.tables/);
});

test('exclusão em massa: seleção, selecionar todas, confirmação, desfazer', () => {
  const view = read('src/views/BusinessesView.tsx');
  assert.match(view, /Selecionar todas as empresas exibidas/);
  assert.match(view, /Excluir selecionadas/);
  assert.match(view, /bulk-delete/);
  assert.match(view, /bulk-restore/);
  assert.match(view, /Desfazer exclusão/);
  const server = read('server.ts');
  assert.match(server, /\/api\/businesses\/bulk-delete'.*business:delete/);
  assert.match(server, /\/api\/businesses\/bulk-restore'.*business:delete/);
  const repo = read('src/db/repositories.ts');
  assert.match(repo, /bulkDeleteBusinesses/);
  assert.match(repo, /eq\(businesses\.isDemo, params\.isDemo\)/);
  assert.doesNotMatch(repo, /db\.delete\(businesses\)/);
});
