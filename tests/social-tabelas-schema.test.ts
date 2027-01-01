import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// Regressão 2027-01-01: Social Selling em Produção respondia "problema
// interno no banco de dados" porque as tabelas social_* não estavam no
// schema.ts (banco de produção é provisionado dele, com SQL_ADMIN_*) e o
// ensure tentava DDL com o usuário de runtime, sem permissão. Este teste
// trava as duas metades da correção: tabelas no schema e ensure que
// confere existência antes de tentar DDL (sequencial, sem Promise.all).
const schema = readFileSync(new URL('../src/db/schema.ts', import.meta.url), 'utf8');
const repositories = readFileSync(
  new URL('../src/db/social-repositories.ts', import.meta.url),
  'utf8',
);

const SOCIAL_TABLES = [
  'social_services',
  'social_leads',
  'social_campaigns',
  'social_searches',
  'social_library_items',
  'social_scoring_models',
  'social_blocklist',
  'social_notifications',
];

describe('tabelas sociais no schema', () => {
  it('todas as tabelas social_* estão declaradas no schema.ts', () => {
    for (const table of SOCIAL_TABLES) {
      assert.match(schema, new RegExp(`pgTable\\(\\s*'${table}'`), table);
    }
  });

  it('social_leads tem as colunas relacionais de dedupe/filtro', () => {
    for (const column of ['username', 'region', 'stage', 'score', 'do_not_contact']) {
      assert.match(schema, new RegExp(`'${column}'`), column);
    }
  });

  it('ensure confere information_schema antes de DDL e roda sequencial', () => {
    assert.match(repositories, /information_schema\.tables/);
    assert.doesNotMatch(repositories, /Promise\.all\(phase/);
    assert.match(repositories, /for \(const statement of SOCIAL_DDL_STATEMENTS\)/);
  });
});
