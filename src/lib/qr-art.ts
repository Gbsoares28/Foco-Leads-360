// Kit de divulgação + arte do QR dinâmico (SVG para baixar/imprimir).
// Essencial: arte padrão; Negócio: cores da marca; Pro: cores + logotipo.
// Contraste do QR garantido (cor escura o bastante sobre branco) e margem
// de respiro (quiet zone) preservada ao redor do código.

import { getContrastRatio } from './minisite-types.ts';
import { planFeatures } from './plans.ts';

export type QrArtTemplate = 'mesa' | 'vitrine' | 'balcao' | 'embalagem' | 'divulgacao';

export const QR_ART_TEMPLATES: Array<{ id: QrArtTemplate; label: string }> = [
  { id: 'divulgacao', label: 'Divulgação' },
  { id: 'mesa', label: 'Mesa' },
  { id: 'vitrine', label: 'Vitrine' },
  { id: 'balcao', label: 'Balcão' },
  { id: 'embalagem', label: 'Embalagem' },
];

const esc = (v: string) =>
  String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Cor do QR: marca só se contrastar com branco; senão azul-marinho. */
export function qrDarkColor(plan: unknown, brandColor?: string): string {
  if (planFeatures(plan).qrBranding === 'download') return '#10253D';
  const color = /^#[0-9a-fA-F]{6}$/.test(String(brandColor || '')) ? String(brandColor) : '#10253D';
  return getContrastRatio(color, '#FFFFFF') >= 4.5 ? color : '#10253D';
}

/**
 * Monta a arte SVG a partir do SVG do QR (gerado pela lib qrcode) embutido
 * como grupo escalado, com chamada editável, nome do negócio e modelo.
 * `qrSvgInner` deve ser o conteúdo interno do SVG do QR com viewBox próprio;
 * aqui recebemos o SVG completo e extraímos paths + viewBox.
 */
export function buildQrArtSvg(params: {
  qrSvg: string;
  businessName: string;
  callToAction: string;
  template: QrArtTemplate;
  plan: unknown;
  brandColor?: string;
  logoUrl?: string;
}): string {
  const features = planFeatures(params.plan);
  const dark = qrDarkColor(params.plan, params.brandColor);
  const accent = features.qrBranding === 'download' ? '#1677F2' : dark;
  const viewBoxMatch = params.qrSvg.match(/viewBox="([\d.\s-]+)"/);
  const vb = (viewBoxMatch?.[1] || '0 0 100 100').split(/\s+/).map(Number);
  const qrSize = vb[2] || 100;
  const inner = params.qrSvg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    // Recolore o QR para a cor resolvida (contraste garantido).
    .replace(/fill="#[0-9a-fA-F]{3,8}"/g, `fill="${dark}"`)
    .replace(/stroke="#[0-9a-fA-F]{3,8}"/g, `stroke="${dark}"`);

  const W = 800;
  const H = params.template === 'embalagem' ? 800 : 1060;
  const qrBox = 520;
  const qrX = (W - qrBox) / 2;
  const qrY = params.template === 'embalagem' ? 150 : 300;
  const scale = qrBox / qrSize;
  const logo =
    features.qrBranding === 'colors-logo' && params.logoUrl
      ? `<rect x="${W / 2 - 62}" y="${qrY + qrBox / 2 - 62}" width="124" height="124" rx="24" fill="#FFFFFF"/><image href="${esc(params.logoUrl)}" x="${W / 2 - 52}" y="${qrY + qrBox / 2 - 52}" width="104" height="104" preserveAspectRatio="xMidYMid slice"/>`
      : '';
  const templateLabel = QR_ART_TEMPLATES.find((t) => t.id === params.template)?.label || '';
  const name = esc(params.businessName || 'Minisite');
  const cta = esc(params.callToAction || 'Aponte a câmera e acesse');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#FFFFFF"/>
<rect width="${W}" height="18" fill="${accent}"/>
<text x="${W / 2}" y="110" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="bold" fill="#10253D">${name}</text>
<text x="${W / 2}" y="178" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="bold" fill="${accent}">${cta}</text>
<text x="${W / 2}" y="228" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" fill="#475569">Aponte a câmera do celular para o código</text>
<rect x="${qrX - 28}" y="${qrY - 28}" width="${qrBox + 56}" height="${qrBox + 56}" rx="28" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="3"/>
<g transform="translate(${qrX} ${qrY}) scale(${scale})">${inner}</g>
${logo}
<text x="${W / 2}" y="${H - 92}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#64748B">${esc(templateLabel)} · ${name}</text>
<text x="${W / 2}" y="${H - 52}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="20" fill="#94A3B8">@feedemfoco360 - Desenvolvido e criado</text>
</svg>`;
}
