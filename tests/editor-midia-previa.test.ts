import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const editor = readFileSync('src/views/MinisiteEditorPreview.tsx', 'utf8');
const renderer = readFileSync('src/components/MinisiteRenderer.tsx', 'utf8');
const picker = readFileSync('src/views/editor/MediaPickerField.tsx', 'utf8');

test('seletor de mídia: clicar no campo abre o acervo e colar URL continua', () => {
  assert.ok(picker.includes('onFocus={() => setOpen(true)}'));
  assert.ok(picker.includes('Do acervo'));
  assert.ok(picker.includes("accept === 'image'"), 'campo só-foto mostra só fotos');
  assert.ok(picker.includes("accept === 'video'"), 'campo só-vídeo mostra só vídeos');
  assert.ok(picker.includes('mediaSourceLabel'), 'fonte da mídia identificada');
  assert.ok(picker.includes("'Google'") && picker.includes("'Instagram'"));
});

test('seletor aplicado em logo, capa, produto/serviço, galeria, vídeos e itens de serviços', () => {
  const uses = editor.split('<MediaPickerField').length - 1;
  assert.ok(uses >= 6, `esperado >=6 usos, achou ${uses}`);
  assert.ok(editor.includes('accept="both"'), 'capa aceita foto ou vídeo do acervo');
  assert.ok(editor.includes('Foto do produto/serviço (opcional) — cole a URL ou escolha do acervo'));
  assert.ok(editor.includes('Adicionar foto do acervo (Instagram/Google) ou colar URL'));
  assert.ok(editor.includes('Adicionar vídeo do acervo (Instagram/redes) ou colar URL'));
  assert.ok(editor.includes('images={editorImagePool}') && editor.includes('videos={editorVideoPool}'));
});

test('clicar na prévia: modo editor intercepta e direciona; público intacto', () => {
  assert.ok(renderer.includes('onEditTarget'));
  assert.ok(renderer.includes('onClickCapture={editMode ? onRootClickCapture : undefined}'));
  assert.ok(renderer.includes('event.preventDefault()'));
  for (const target of [
    'data-edit-target="cover"',
    'data-edit-target="logo"',
    'data-edit-target="hero-title"',
    'data-edit-target="hero-subtitle"',
    'data-edit-target={`tiles:${tile.kind}`}',
    'data-edit-target={`service:${idx}:image`}',
    'data-edit-target={`service:${idx}:name`}',
    'data-edit-target="media:videos"',
    'data-edit-target="media:gallery"',
    'data-edit-target="block:horarios:0"',
    'data-edit-target="credit"',
    'data-edit-target="fixed-bar"',
  ]) {
    assert.ok(renderer.includes(target), `alvo ausente: ${target}`);
  }
  assert.ok(editor.includes('onEditTarget={handlePreviewEditTarget}'));
  assert.ok(editor.includes('data-editor-block={index}'));
  assert.ok(editor.includes('scrollIntoView'));
  assert.ok(editor.includes('highlightedBlock'));
  assert.ok(editor.includes('toque num elemento para ir direto ao campo dele'));
});

test('pesquisa: editor aplica campo aprovado e sincroniza automáticos', () => {
  assert.ok(editor.includes('onApplyResearchField={applyResearchField}'));
  assert.ok(editor.includes('onResearchResult={syncResearchResult}'));
  assert.ok(editor.includes("field.field.startsWith('social:')"));
  assert.ok(editor.includes("field.field === 'hours'"));
});

console.log(`\n${passed} testes passaram`);
