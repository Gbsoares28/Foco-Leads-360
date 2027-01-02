import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { verifyAdminCredentialsServer } from '../src/lib/admin-session.ts';

const ADMIN_EMAIL = 'gabrieltreinadordeanimais@gmail.com';

function withEnv(env: Record<string, string | undefined>, run: () => void) {
  const previous = {
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH,
  };
  for (const key of ['ADMIN_PASSWORD', 'ADMIN_PASSWORD_HASH'] as const) {
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  try {
    run();
  } finally {
    for (const key of ['ADMIN_PASSWORD', 'ADMIN_PASSWORD_HASH'] as const) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('login admin aceita a senha do Secret ADMIN_PASSWORD e recusa a errada', () => {
  withEnv({ ADMIN_PASSWORD: 'senha-simulada-de-teste', ADMIN_PASSWORD_HASH: undefined }, () => {
    assert.equal(verifyAdminCredentialsServer(ADMIN_EMAIL, 'senha-simulada-de-teste').ok, true);
    assert.equal(verifyAdminCredentialsServer(ADMIN_EMAIL, 'senha-errada').ok, false);
    assert.equal(verifyAdminCredentialsServer('outro@gmail.com', 'senha-simulada-de-teste').ok, false);
  });
});

test('login admin aceita ADMIN_PASSWORD_HASH scrypt e recusa a errada', () => {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync('senha-simulada-de-teste', salt, 32);
  const spec = `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
  withEnv({ ADMIN_PASSWORD: undefined, ADMIN_PASSWORD_HASH: spec }, () => {
    assert.equal(verifyAdminCredentialsServer(ADMIN_EMAIL, 'senha-simulada-de-teste').ok, true);
    assert.equal(verifyAdminCredentialsServer(ADMIN_EMAIL, 'senha-errada').ok, false);
  });
});

test('sem Secret configurado, o login admin falha fechado', () => {
  withEnv({ ADMIN_PASSWORD: undefined, ADMIN_PASSWORD_HASH: undefined }, () => {
    assert.equal(verifyAdminCredentialsServer(ADMIN_EMAIL, 'qualquer-senha').ok, false);
    assert.equal(verifyAdminCredentialsServer(ADMIN_EMAIL, '').ok, false);
  });
});

test('nenhuma senha admin embutida no código do front ou da política de login', () => {
  for (const path of ['src/lib/auth-policy.ts', 'src/contexts/AuthContext.tsx']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /ALLOWED_ADMIN_PASSWORD/);
    assert.doesNotMatch(source, /(?:PASSWORD|SENHA)[A-Z_]*\s*=\s*['"][^'"]+['"]/);
  }
});
