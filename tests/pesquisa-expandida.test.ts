import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildResearchField,
  classifyResearchField,
  extractBusinessDataFromHtml,
  normalizeForCompare,
  researchFieldLabel,
} from '../src/lib/business-research.ts';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const htmlComJsonLd = `
<html><head>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "PetStore",
  "name": "Pet Shop AuAu",
  "telephone": "+55 21 3333-4444",
  "url": "https://petshopauau.com.br",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "Rua das Flores, 100",
    "addressLocality": "Rio de Janeiro",
    "addressRegion": "RJ",
    "postalCode": "20000-000"
  },
  "openingHoursSpecification": [
    { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday", "Tuesday"], "opens": "09:00", "closes": "18:00" },
    { "@type": "OpeningHoursSpecification", "dayOfWeek": "Saturday", "opens": "09:00", "closes": "13:00" }
  ],
  "sameAs": [
    "https://www.instagram.com/petshopauau",
    "https://www.tiktok.com/@petshopauau",
    "https://wa.me/5521999990000"
  ]
}
</script>
</head><body>
<a href="https://youtube.com/@petshopauau">YouTube</a>
<a href="tel:+552133334444">Ligar</a>
</body></html>`;

test('extração JSON-LD: nome, endereço, telefone, site, horários e sameAs', () => {
  const data = extractBusinessDataFromHtml(htmlComJsonLd, 'https://petshopauau.com.br');
  assert.equal(data.name, 'Pet Shop AuAu');
  assert.equal(data.address, 'Rua das Flores, 100, Rio de Janeiro - RJ, 20000-000');
  assert.equal(data.phone, '+55 21 3333-4444');
  assert.equal(data.website, 'https://petshopauau.com.br');
  assert.deepEqual(data.hours, [
    'Segunda-feira, Terça-feira: 09:00–18:00',
    'Sábado: 09:00–13:00',
  ]);
  assert.equal(data.instagram, '@petshopauau');
  assert.equal(data.whatsapp, '5521999990000');
  const platforms = data.socialLinks.map((l) => l.platform).sort();
  assert.deepEqual(platforms, ['instagram', 'tiktok', 'youtube']);
});

test('extração sem JSON-LD: tel:, wa.me e api.whatsapp.com', () => {
  const html = `
    <a href="tel:(21) 2222-3333">Telefone</a>
    <a href="https://api.whatsapp.com/send?phone=5521988887777&text=Oi">WhatsApp</a>
    <a href="https://facebook.com/petshopauau">Facebook</a>`;
  const data = extractBusinessDataFromHtml(html, 'https://linktr.ee/petshopauau');
  assert.equal(data.phone, '(21) 2222-3333');
  assert.equal(data.whatsapp, '5521988887777');
  assert.deepEqual(data.socialLinks.map((l) => l.platform), ['facebook']);
  assert.equal(data.name, undefined);
});

test('extração: openingHours em texto e @graph com Organization', () => {
  const html = `<script type="application/ld+json">
    {"@graph":[{"@type":"WebSite","name":"Site"},
    {"@type":"Organization","name":"Clínica Vet Vida","openingHours":["Mo-Fr 08:00-20:00","Sa 08:00-12:00"],
     "sameAs":"https://www.linkedin.com/company/vetvida"}]}
  </script>`;
  const data = extractBusinessDataFromHtml(html, 'https://vetvida.com.br');
  assert.equal(data.name, 'Clínica Vet Vida');
  assert.deepEqual(data.hours, ['Mo-Fr 08:00-20:00', 'Sa 08:00-12:00']);
  assert.deepEqual(data.socialLinks.map((l) => l.platform), ['linkedin']);
});

test('classificação: campo vazio importa automático', () => {
  assert.equal(classifyResearchField('address', '', 'Rua A, 100'), 'auto');
  assert.equal(classifyResearchField('social:tiktok', '', 'https://tiktok.com/@negocio'), 'auto');
  assert.equal(classifyResearchField('hours', '', 'Segunda: 09:00–18:00'), 'auto');
});

test('classificação: telefone formatado igual é same, não conflito', () => {
  assert.equal(classifyResearchField('phone', '(21) 99999-0000', '+55 21 99999-0000'), 'same');
  assert.equal(classifyResearchField('whatsapp', '5521999990000', '(21) 99999-0000'), 'same');
  assert.equal(classifyResearchField('phone', '(21) 99999-0000', '(21) 98888-0000'), 'conflict');
});

test('classificação: endereço diferente é conflito; acento/caixa não é', () => {
  assert.equal(
    classifyResearchField('address', 'Rua das Flores, 100', 'Rua das Flores, 200'),
    'conflict'
  );
  assert.equal(
    classifyResearchField('address', 'Rua São José, 100 - Centro', 'rua sao jose 100 centro'),
    'same'
  );
  assert.equal(classifyResearchField('name', 'Pet Shop AuAu', 'PET SHOP AUAU'), 'same');
});

test('classificação: URL e Instagram normalizados', () => {
  assert.equal(
    classifyResearchField('website', 'https://www.petshopauau.com.br/', 'http://petshopauau.com.br'),
    'same'
  );
  assert.equal(
    classifyResearchField('social:tiktok', 'https://tiktok.com/@negocio', 'https://www.tiktok.com/@outro'),
    'conflict'
  );
  assert.equal(classifyResearchField('instagram', '@petshopauau', 'https://instagram.com/petshopauau/'), 'same');
  assert.equal(classifyResearchField('instagram', '@petshopauau', '@outropet'), 'conflict');
});

test('classificação: horários iguais em outra ordem são same', () => {
  const atual = 'Segunda-feira: 09:00–18:00\nSábado: 09:00–13:00';
  const encontrado = 'Sábado: 09:00–13:00\nSegunda-feira: 09:00–18:00';
  assert.equal(classifyResearchField('hours', atual, encontrado), 'same');
  assert.equal(normalizeForCompare('hours', atual), normalizeForCompare('hours', encontrado));
});

test('buildResearchField monta o contrato com label e status', () => {
  const field = buildResearchField({
    field: 'social:youtube',
    value: 'https://youtube.com/@negocio',
    currentValue: '',
    source: 'Site oficial',
    sourceUrl: 'https://negocio.com.br',
  });
  assert.equal(field.label, 'YouTube');
  assert.equal(field.status, 'auto');
  assert.equal(field.sourceUrl, 'https://negocio.com.br');
  assert.equal(researchFieldLabel('hours'), 'Horários de funcionamento');
});

test('contrato na rota detect-networks (server.ts)', () => {
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  // Resposta com research completo
  assert.match(server, /research: ResearchResult/);
  assert.match(server, /autoApplied: autoFields\.map/);
  assert.match(server, /conflicts,/);
  assert.match(server, /sources,/);
  // Fontes: ficha Google, HTML público e Gemini com grounding
  assert.match(server, /extractBusinessDataFromHtml/);
  assert.match(server, /googleSearch: \{\}/);
  assert.match(server, /GEMINI_API_KEY/);
  // Só campo com sourceUrl válido entra da pesquisa web
  assert.match(server, /if \(!isHttpUrl\(sourceUrl\)\) return null;/);
  // Conflito não entra no merge de redes nem é persistido
  assert.match(server, /detected\.filter\(\(l\) => !conflictedPlatforms\.has\(l\.platform\)\)/);
  assert.match(server, /businessPatch\[field\.field\] = field\.value/);
  // integrateGooglePlaceIntoMinisite repassa businessPatch e horários
  assert.match(server, /businessPatch\?: BusinessPatch/);
  assert.match(server, /hoursWeekdayDescriptions: hoursDescriptions/);
  assert.match(server, /applyHoursToBlocks/);
});

test('UI: bloco renomeado, aprovação lado a lado e props do contrato', () => {
  const ui = readFileSync(
    new URL('../src/views/editor/TilesPixSocialEditor.tsx', import.meta.url),
    'utf8'
  );
  assert.match(ui, /Pesquisa na internet e outras redes/);
  assert.match(ui, /Pesquisar na internet/);
  assert.match(ui, /Importado automaticamente/);
  assert.match(ui, /Usar encontrado/);
  assert.match(ui, /Manter atual/);
  assert.match(ui, /onApplyResearchField\?: \(field: ResearchField\) => void/);
  assert.match(ui, /onResearchResult\?: \(research: ResearchResult\) => void/);
  assert.match(ui, /onResearchResult\?\.\(res\.research\)/);
});

console.log(`\n${passed} testes passaram`);
