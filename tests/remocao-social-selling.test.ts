import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
let passed=0; const test=(n:string,f:()=>void)=>{f();passed++;console.log(`ok - ${n}`)};
test('Social Selling removido: navegação, rota, tela, motor e rotas do servidor', () => {
  for (const f of ['src/views/SocialSellingView.tsx','src/lib/social-intelligence.ts','src/lib/people-search.ts','src/lib/people-terms.ts','src/db/social-repositories.ts'])
    assert.equal(existsSync(f), false, f);
  const app=readFileSync('src/App.tsx','utf8'), shell=readFileSync('src/components/AppShell.tsx','utf8'),
    slug=readFileSync('src/lib/slug-utils.ts','utf8'), server=readFileSync('server.ts','utf8'),
    vercel=readFileSync('vercel.json','utf8');
  for (const src of [app,shell,slug,vercel]) assert.ok(!src.includes('social-selling'));
  assert.ok(!server.includes("'/api/social/people/search'") && !server.includes("'/api/social/:entity'"));
  assert.ok(server.includes("'/api/social/import'"), 'importação Instagram p/ minisite preservada');
});
test('dados preservados: tabelas social_* continuam no schema', () => {
  const schema=readFileSync('src/db/schema.ts','utf8');
  for (const t of ['social_services','social_leads','social_campaigns','social_searches'])
    assert.ok(schema.includes(`'${t}'`), t);
});
console.log(`\n${passed} testes passaram`);
