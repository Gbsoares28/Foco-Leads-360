import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backendUploadUrl, needsDirectUpload, uploadSizeError, UPLOAD_PROXY_SAFE_BYTES } from '../src/lib/upload-media.ts';
import { generateSectionTexts, resolveSectionTexts } from '../src/lib/section-texts.ts';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`ok - ${name}`); };
const editor = readFileSync('src/views/MinisiteEditorPreview.tsx', 'utf8');
const renderer = readFileSync('src/components/MinisiteRenderer.tsx', 'utf8');
const plans = readFileSync('src/views/editor/PlansTypographyEditor.tsx', 'utf8');
const auth = readFileSync('src/contexts/AuthContext.tsx', 'utf8');
const server = readFileSync('server.ts', 'utf8');

test('capa: payload grande não passa pelo proxy da Vercel (causa do não-responde)', () => {
  assert.equal(needsDirectUpload(UPLOAD_PROXY_SAFE_BYTES + 1), true);
  assert.equal(needsDirectUpload(1024), false);
  assert.equal(backendUploadUrl('linkfoco.vercel.app'), 'https://foco-leads-360.ai.studio/api/uploads');
  assert.equal(backendUploadUrl('localhost'), null);
  assert.ok(auth.includes('apiUploadMedia') && auth.includes('needsDirectUpload'));
  assert.ok(server.includes('UPLOAD_CORS_ORIGINS') && server.includes("app.use('/api/uploads'"));
  assert.ok(server.includes("requirePermission('minisite:edit')"), 'upload continua autenticado');
});

test('capa/logo: validação de tamanho, redução de imagem e feedback no campo', () => {
  assert.ok(uploadSizeError('video/mp4', 31 * 1024 * 1024)?.includes('30 MB'));
  assert.ok(uploadSizeError('image/png', 9 * 1024 * 1024)?.includes('8 MB'));
  assert.equal(uploadSizeError('image/jpeg', 1024), null);
  assert.ok(editor.includes('prepareImageForUpload') && editor.includes('apiUploadMedia'));
  assert.ok(editor.includes('uploadFeedback') && editor.includes("uploadFeedback['cover']") && editor.includes("uploadFeedback['logo']"));
  assert.ok(editor.includes("e.target.value = '';"), 'escolher o mesmo arquivo de novo dispara o envio');
  assert.ok(editor.includes('Capa removida') && editor.includes('Logo removida'));
});

test('clique no texto da prévia aponta para o campo de texto, não para a imagem', () => {
  assert.ok(renderer.includes('editTargetPrefix="tiles-text"'));
  assert.ok(renderer.includes('`${editTargetPrefix}:eyebrow`'));
  assert.ok(renderer.includes('`${editTargetPrefix}:title`'));
  assert.ok(renderer.includes('`${editTargetPrefix}:subtitle`'));
  assert.ok(editor.includes("kind === 'tiles-text'"));
  assert.ok(editor.includes("goToSection('editor-section-texts', 'conteudo', a || 'title')"));
  assert.ok(plans.includes('id="editor-section-texts"'));
  for (const f of ['eyebrow', 'title', 'subtitle']) assert.ok(plans.includes(`data-editor-field="${f}"`), f);
});

test('texto editável: campo mostra o atual da IA e edição manual é preservada', () => {
  assert.ok(plans.includes('resolveSectionTexts(theme.sectionTexts'));
  assert.ok(plans.includes('manual: true'));
  assert.ok(plans.includes('Regenerar textos a partir do negócio'));
  const generated = generateSectionTexts({ name: 'Gabriel Soares', category: 'Adestrador de cães', services: ['adestramento comportamental'] });
  const manual = { ...generated, tilesTitle: 'Título do Gabriel', manual: true };
  const resolved = resolveSectionTexts(manual, { name: 'Outro nome', category: 'Adestrador de cães', services: ['x'] });
  assert.equal(resolved.tilesTitle, 'Título do Gabriel', 'manual nunca é sobrescrito pela geração');
  const emptySubtitle = resolveSectionTexts({ ...manual, tilesSubtitle: '' }, { name: 'Gabriel', category: 'Adestrador' });
  assert.equal(emptySubtitle.tilesSubtitle, '', 'subtítulo apagado manualmente continua oculto');
});

console.log(`\n${passed} testes passaram`);

test('publicação automática: sem caixa de confirmação de direitos nem bloqueio 422', () => {
  const list = readFileSync('src/views/MinisitesView.tsx', 'utf8');
  const creator = readFileSync('src/views/SocialMinisiteCreator.tsx', 'utf8');
  for (const src of [editor, list, creator]) {
    assert.ok(!src.includes('Confirmo a autorização de uso da marca'));
    assert.ok(!src.includes('Origem rede social. Confirmo'));
  }
  assert.ok(!editor.includes('rightsConfirmedCheck') && !list.includes('rightsConfirmedById'));
  assert.ok(!server.includes('RIGHTS_CONFIRMATION_REQUIRED'));
  assert.ok(server.includes('recordMinisiteRightsConfirmation'), 'auditoria de quem publicou/quando preservada');
});
