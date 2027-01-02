// Diagnóstico LinkFoco em PDF de verdade, gerado no navegador sem
// biblioteca nova: identidade visual LinkFoco, logo, telefone visível e
// botão de WhatsApp clicável (anotação de link no PDF) com mensagem
// personalizada citando a empresa que recebeu o documento.
import type { ReportSectionId } from './report-premium.ts';

export const LINKFOCO_CONTACT = {
  name: 'Gabriel Soares',
  phoneLabel: '(21) 96691-6592',
  whatsapp: '5521966916592',
  instagram: '@feedemfoco360',
  region: 'Rio de Janeiro e Região Metropolitana',
  site: 'agenciafeedemfoco360.vercel.app',
};

/** Textos comerciais sem travessão, do jeito que o Gabriel pediu. */
export function semTravessao(text: unknown): string {
  return String(text ?? '')
    .replace(/\s*—\s*/g, ', ')
    .replace(/,\s*,/g, ',')
    .replace(/\s+,/g, ',')
    .trim();
}

export function whatsappReturnMessage(businessName: string): string {
  const name = semTravessao(businessName) || 'minha empresa';
  return `Oi, aqui é da ${name}. Recebi o diagnóstico da LinkFoco e quero conversar sobre a prévia.`;
}
export function whatsappReturnUrl(businessName: string): string {
  return `https://wa.me/${LINKFOCO_CONTACT.whatsapp}?text=${encodeURIComponent(whatsappReturnMessage(businessName))}`;
}

export interface DiagnosticPdfInput {
  analysis: any;
  geo?: any;
  selection: Record<ReportSectionId, boolean>;
  proposalTier?: string;
  edits?: { title?: string; summary?: string; contact?: string };
  dateLabel?: string;
  logoJpeg?: { bytes: Uint8Array; width: number; height: number } | null;
}

const NAVY = [0.06, 0.15, 0.24];
const BLUE = [0.04, 0.37, 1];
const RED = [0.96, 0.25, 0.25];
const GREEN = [0.07, 0.65, 0.35];
const SLATE = [0.28, 0.36, 0.46];
const LIGHT = [0.97, 0.98, 1];
const BORDER = [0.89, 0.92, 0.96];
const AMBER = [0.96, 0.62, 0.04];

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;

function pdfText(value: unknown): string {
  const clean = semTravessao(value)
    .replace(/★/g, '*')
    .replace(/[🙂😀-🙏]/gu, '')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff•]/g, '');
  const bytes: number[] = [];
  for (const ch of clean) bytes.push(ch === '•' ? 0x95 : ch.charCodeAt(0) & 0xff);
  return bytes.map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? '\\' + String.fromCharCode(b) : String.fromCharCode(b))).join('');
}
const rgb = (c: number[]) => c.map((v) => v.toFixed(3)).join(' ');

interface Annot { rect: [number, number, number, number]; url: string }
interface Page { ops: string[]; annots: Annot[] }

export function buildDiagnosticPdf(input: DiagnosticPdfInput): Uint8Array {
  const a = input.analysis || {};
  const place = a.place || {};
  const businessName = semTravessao(a.businessName || place.name || 'Empresa');
  const sel = input.selection;
  const problems = (a.audit?.problems || []).filter((p: any) => p.priority !== 'conforme');
  const attention = problems.filter((p: any) => ['critico', 'alta'].includes(p.priority)).length;
  const improve = problems.filter((p: any) => ['media', 'baixa', 'oportunidade'].includes(p.priority)).length;
  const excellent = (a.audit?.problems || []).filter((p: any) => p.priority === 'conforme').length;
  const proposal = (a.proposals || []).find((p: any) => p.tier === input.proposalTier) || (a.proposals || [])[1] || (a.proposals || [])[0];
  const title = semTravessao(input.edits?.title) || `Diagnóstico digital da ${businessName}`;
  const summary = semTravessao(input.edits?.summary) ||
    `Oi, tudo bem? Aqui é o Gabriel, da LinkFoco. Dei uma olhada na presença digital da ${businessName} e preparei este diagnóstico com o que já está funcionando, o que vale ajustar e o caminho mais simples para transformar quem encontra vocês na internet em cliente no WhatsApp.`;
  const waUrl = whatsappReturnUrl(businessName);

  const pages: Page[] = [];
  let page: Page = { ops: [], annots: [] };
  pages.push(page);
  let y = MARGIN; // distância do topo

  const footer = (p: Page) => {
    const fy = 30;
    p.ops.push(`${rgb(BORDER)} RG 0.7 w ${MARGIN} ${fy + 14} m ${PAGE_W - MARGIN} ${fy + 14} l S`);
    p.ops.push(`BT /F1 8 Tf ${rgb(SLATE)} rg ${MARGIN} ${fy} Td (${pdfText(`LinkFoco, um produto da Feed em Foco 360 · ${LINKFOCO_CONTACT.instagram}`)}) Tj ET`);
    const right = `Gabriel · ${LINKFOCO_CONTACT.phoneLabel}`;
    p.ops.push(`BT /F2 8 Tf ${rgb(BLUE)} rg ${PAGE_W - MARGIN - right.length * 4.4} ${fy} Td (${pdfText(right)}) Tj ET`);
    p.annots.push({ rect: [PAGE_W - MARGIN - right.length * 4.4, fy - 2, PAGE_W - MARGIN, fy + 10], url: waUrl });
  };
  const newPage = () => { footer(page); page = { ops: [], annots: [] }; pages.push(page); y = MARGIN; };
  const ensure = (height: number) => { if (y + height > PAGE_H - 58) newPage(); };

  const rect = (x: number, top: number, w: number, h: number, fill: number[] | null, stroke: number[] | null, radius = 0) => {
    const yy = PAGE_H - top - h;
    const r = Math.min(radius, w / 2, h / 2);
    const path = r > 0
      ? `${x + r} ${yy} m ${x + w - r} ${yy} l ${x + w} ${yy} ${x + w} ${yy} ${x + w} ${yy + r} c ${x + w} ${yy + h - r} l ${x + w} ${yy + h} ${x + w} ${yy + h} ${x + w - r} ${yy + h} c ${x + r} ${yy + h} l ${x} ${yy + h} ${x} ${yy + h} ${x} ${yy + h - r} c ${x} ${yy + r} l ${x} ${yy} ${x} ${yy} ${x + r} ${yy} c h`
      : `${x} ${yy} ${w} ${h} re`;
    if (fill) page.ops.push(`${rgb(fill)} rg`);
    if (stroke) page.ops.push(`${rgb(stroke)} RG 0.8 w`);
    page.ops.push(`${path} ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
  };
  const text = (value: unknown, x: number, top: number, size: number, bold: boolean, color: number[]) => {
    page.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${x.toFixed(1)} ${(PAGE_H - top - size).toFixed(1)} Td (${pdfText(value)}) Tj ET`);
  };
  const wrap = (value: unknown, width: number, size: number, bold = false): string[] => {
    const maxChars = Math.max(8, Math.floor(width / (size * (bold ? 0.56 : 0.5))));
    const words = semTravessao(value).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      if ((line + ' ' + word).trim().length > maxChars && line) { lines.push(line); line = word; }
      else line = (line + ' ' + word).trim();
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  const paragraph = (value: unknown, x: number, width: number, size = 10.5, color = SLATE, bold = false, leading = 1.45) => {
    for (const line of wrap(value, width, size, bold)) {
      ensure(size * leading);
      text(line, x, y, size, bold, color);
      y += size * leading;
    }
  };
  // Desenha em posicao fixa (dentro de cartao ja reservado) e devolve a altura usada.
  const paragraphAt = (value: unknown, x: number, top: number, width: number, size = 10.5, color = SLATE, bold = false, leading = 1.45) => {
    const lines = wrap(value, width, size, bold);
    lines.forEach((line, i) => text(line, x, top + i * size * leading, size, bold, color));
    return lines.length * size * leading;
  };
  const paragraphHeight = (value: unknown, width: number, size = 10.5, bold = false, leading = 1.45) =>
    wrap(value, width, size, bold).length * size * leading;
  const heading = (value: string) => {
    ensure(64);
    rect(MARGIN, y + 2, 5, 17, RED, null, 2);
    text(value, MARGIN + 13, y, 14, true, NAVY);
    y += 28;
  };
  const cardStart = (height: number) => { ensure(Math.min(height, 220)); rect(MARGIN, y, CONTENT_W, height, [1, 1, 1], BORDER, 12); };
  const metrics = (items: Array<[unknown, string]>) => {
    ensure(64);
    const gap = 10;
    const w = (CONTENT_W - gap * (items.length - 1)) / items.length;
    items.forEach(([v, l], i) => {
      const x = MARGIN + i * (w + gap);
      rect(x, y, w, 56, LIGHT, BORDER, 10);
      const value = semTravessao(v ?? '-');
      text(value, x + w / 2 - value.length * 6.2, y + 8, 17, true, NAVY);
      const labelLines = wrap(l, w - 12, 8);
      labelLines.slice(0, 2).forEach((line, li) => text(line, x + w / 2 - line.length * 2, y + 34 + li * 10, 8, false, SLATE));
    });
    y += 70;
  };
  const whatsappButtonAt = (top: number, label = 'Falar no WhatsApp') => {
    const w = 250;
    const x = MARGIN + (CONTENT_W - w) / 2;
    rect(x, top, w, 42, GREEN, null, 21);
    text(label, x + w / 2 - label.length * 3.4, top + 12, 12.5, true, [1, 1, 1]);
    page.annots.push({ rect: [x, PAGE_H - top - 42, x + w, PAGE_H - top], url: waUrl });
  };
  const whatsappButton = (label = 'Falar no WhatsApp') => {
    ensure(84);
    whatsappButtonAt(y, label);
    y += 54;
    const phoneLine = `Gabriel · LinkFoco · ${LINKFOCO_CONTACT.phoneLabel} · ${LINKFOCO_CONTACT.instagram}`;
    text(phoneLine, MARGIN + CONTENT_W / 2 - phoneLine.length * 2.5, y, 9.5, false, SLATE);
    y += 20;
  };

  // Capa: altura calculada pelo conteudo, logo oficial proporcional,
  // titulo inteiro dentro da faixa (nada cortado entre cores).
  if (sel.capa) {
    const titleSize = title.length > 52 ? 19 : 22;
    const titleLines = wrap(title, CONTENT_W - 48, titleSize, true).slice(0, 3);
    const sub = [place.category, [place.neighborhood, place.city].filter(Boolean).join(', '), input.dateLabel].filter(Boolean).join(' · ');
    const logoH = 44;
    const logoW = input.logoJpeg
      ? Math.min(190, logoH * (input.logoJpeg.width / Math.max(1, input.logoJpeg.height)))
      : 168;
    const coverH = 24 + (logoH + 16) + 18 + titleLines.length * (titleSize + 6) + (sub ? 22 : 6) + 20;
    ensure(coverH + 18);
    const top = y;
    rect(MARGIN, top, CONTENT_W, coverH, NAVY, null, 18);
    rect(MARGIN + 24, top + 24, logoW + 24, logoH + 16, [1, 1, 1], null, 12);
    if (input.logoJpeg) {
      page.ops.push(`q ${logoW.toFixed(1)} 0 0 ${logoH} ${(MARGIN + 36).toFixed(1)} ${(PAGE_H - top - 24 - 8 - logoH).toFixed(1)} cm /Logo Do Q`);
    } else {
      text('Link', MARGIN + 40, top + 38, 24, true, BLUE);
      text('Foco', MARGIN + 92, top + 38, 24, true, RED);
      text('Um produto da Feed em Foco 360', MARGIN + 40, top + 64, 8, false, SLATE);
    }
    let ty = top + 24 + logoH + 16 + 18;
    titleLines.forEach((line) => { text(line, MARGIN + 24, ty, titleSize, true, [1, 1, 1]); ty += titleSize + 6; });
    if (sub) { text(sub, MARGIN + 24, ty + 2, 10, false, [0.85, 0.9, 1]); ty += 22; }
    rect(MARGIN + 24, ty + 2, 64, 5, RED, null, 2);
    y = top + coverH + 18;
  } else {
    heading(title);
  }

  if (sel.resumo) {
    heading('Resumo');
    paragraph(summary, MARGIN, CONTENT_W, 11, SLATE);
    y += 6;
    metrics([
      [place.rating != null ? `${place.rating}*` : '-', `${place.userRatingCount ?? 0} avaliações no Google`],
      [a.audit?.healthScore ?? '-', 'Saúde digital de 100'],
      [a.opportunity?.score ?? '-', 'Oportunidade de 100'],
    ]);
  }

  if (sel.saude) {
    heading('Saúde digital da empresa');
    const score = Math.max(0, Math.min(100, Math.round(Number(a.audit?.healthScore) || 0)));
    ensure(118);
    const cx = PAGE_W / 2;
    const cyTop = y + 92;
    const r = 74;
    const arc = (from: number, to: number, color: number[], width: number) => {
      const pts: string[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = from + ((to - from) * i) / 40;
        const ang = Math.PI * (1 - t);
        pts.push(`${(cx + r * Math.cos(ang)).toFixed(1)} ${(PAGE_H - cyTop + r * Math.sin(ang)).toFixed(1)} ${i === 0 ? 'm' : 'l'}`);
      }
      page.ops.push(`${rgb(color)} RG ${width} w 1 J ${pts.join(' ')} S`);
    };
    arc(0, 1, BORDER, 15);
    arc(0, score / 100, score >= 75 ? GREEN : score >= 50 ? AMBER : RED, 15);
    text(String(score), cx - String(score).length * 11, y + 34, 34, true, NAVY);
    const label = `de 100 · ${score >= 75 ? 'Bom' : score >= 50 ? 'Razoável' : 'Fraco'}`;
    text(label, cx - label.length * 2.6, y + 76, 10, false, SLATE);
    y += 112;
    metrics([[attention, 'Precisam de atenção'], [improve, 'Potencial de melhoria'], [excellent, 'Em excelente estado']]);
  }

  if (sel.oportunidade && a.opportunity) {
    heading('Oportunidade comercial');
    paragraph(`${a.opportunity.label || ''}. Nota ${a.opportunity.score}/100, olhando o quanto dá pra melhorar e captar mais clientes na região.`, MARGIN, CONTENT_W);
    y += 4;
    for (const c of a.opportunity.criteria || []) {
      ensure(18);
      text(semTravessao(c.label), MARGIN, y, 10, false, SLATE);
      text(`${c.earned}/100`, PAGE_W - MARGIN - 44, y, 10, true, NAVY);
      y += 17;
    }
    y += 8;
  }

  if (sel.problemas) {
    heading('O que vale ajustar');
    if (!problems.length) paragraph('Não encontrei problema relevante nesta análise. O caminho agora é manter a presença ativa e acompanhar os resultados.', MARGIN, CONTENT_W);
    for (const p of problems) {
      const body = `${semTravessao(p.evidence)} Como resolvemos: ${semTravessao(p.recommendation)}`;
      const lines = wrap(body, CONTENT_W - 28, 10);
      const h = 30 + lines.length * 14.5;
      if (h > PAGE_H - 140) {
        paragraph(semTravessao(p.label), MARGIN, CONTENT_W, 11, NAVY, true);
        paragraph(body, MARGIN, CONTENT_W, 10, SLATE);
        y += 8;
        continue;
      }
      ensure(h + 10);
      rect(MARGIN, y, CONTENT_W, h, [1, 1, 1], BORDER, 10);
      rect(MARGIN, y, 5, h, ['critico', 'alta'].includes(p.priority) ? RED : AMBER, null, 2);
      text(semTravessao(p.label), MARGIN + 14, y + 8, 11, true, NAVY);
      lines.forEach((line, i) => text(line, MARGIN + 14, y + 28 + i * 14.5, 10, false, SLATE));
      y += h + 10;
    }
  }

  if (sel.concorrentes && (a.competitors || []).length) {
    heading('Concorrentes na região');
    for (const c of a.competitors) {
      ensure(20);
      text(semTravessao(c.name), MARGIN, y, 10.5, true, NAVY);
      const info = `${c.rating ?? '-'}* · ${c.reviews ?? 0} avaliações · site: ${c.hasWebsite ? 'sim' : 'não'}`;
      text(info, PAGE_W - MARGIN - info.length * 5, y, 10, false, SLATE);
      y += 19;
    }
    y += 8;
  }

  if (sel.geogrid && input.geo?.indicators) {
    heading('Posicionamento na região');
    metrics([[`${input.geo.indicators.top3}%`, 'Pontos no Top 3'], [`${input.geo.indicators.coverage}%`, 'Cobertura da região'], [input.geo.indicators.average ?? '-', 'Posição média']]);
    paragraph(`Busca analisada: ${input.geo.keyword || ''}, grade ${input.geo.size}x${input.geo.size}, raio de ${input.geo.radiusKm} km ao redor da empresa.`, MARGIN, CONTENT_W);
    y += 8;
  }

  if (sel.reputacao) {
    heading('Reputação');
    paragraph(`Hoje a empresa tem nota ${place.rating ?? '-'} com ${place.userRatingCount ?? 0} avaliações no Google. Responder as avaliações e pedir novas para quem já foi atendido ajuda muito quem está escolhendo agora.`, MARGIN, CONTENT_W);
    y += 8;
  }

  if (sel.servicos && (a.services || []).length) {
    heading('Serviços recomendados');
    for (const s of a.services) {
      ensure(34);
      text(semTravessao(s.service), MARGIN, y, 11, true, NAVY);
      text(semTravessao(s.priceLabel), PAGE_W - MARGIN - String(s.priceLabel).length * 5.6, y, 11, true, BLUE);
      y += 16;
      paragraph(`Resolve: ${s.problem}`, MARGIN, CONTENT_W, 9.5, SLATE);
      y += 6;
    }
  }

  if (sel.proposta && proposal) {
    heading('Proposta');
    const benefits: string[] = proposal.benefits || [];
    const planTitle = `Plano ${semTravessao(proposal.planLabel)} por ${semTravessao(proposal.priceLabel)}`;
    const priceText = `${semTravessao(proposal.pixLabel || '')}${proposal.pixLabel ? ' · ' : ''}ou ${semTravessao(proposal.annualLabel)}. Hospedagem, SSL e manutenção técnica já estão incluídos.`;
    const titleH = paragraphHeight(planTitle, CONTENT_W - 40, 17, true, 1.25);
    const priceH = paragraphHeight(priceText, CONTENT_W - 40, 10, false, 1.45);
    const benefitLines = benefits.map((b) => wrap(b, CONTENT_W - 66, 10.5));
    const benefitsH = benefitLines.reduce((sum, lines) => sum + Math.max(17, lines.length * 15), 0);
    const h = 16 + 20 + titleH + 6 + priceH + 10 + benefitsH + 16;
    ensure(h + 14);
    const top = y;
    rect(MARGIN, top, CONTENT_W, h, LIGHT, BLUE, 14);
    let cy = top + 16;
    text(`PROPOSTA ${String(proposal.tier).toUpperCase()}`, MARGIN + 20, cy, 10, true, RED);
    cy += 20;
    cy += paragraphAt(planTitle, MARGIN + 20, cy, CONTENT_W - 40, 17, NAVY, true, 1.25) + 6;
    cy += paragraphAt(priceText, MARGIN + 20, cy, CONTENT_W - 40, 10, SLATE) + 10;
    benefitLines.forEach((lines) => {
      text('•', MARGIN + 22, cy, 10, true, BLUE);
      lines.forEach((line, i) => text(line, MARGIN + 38, cy + i * 15, 10.5, false, SLATE));
      cy += Math.max(17, lines.length * 15);
    });
    y = top + h + 14;
  }

  if (sel.plano) {
    heading('Plano de ação');
    const steps = [
      'Publicar a página própria com WhatsApp, horários, fotos e rota.',
      'Ajustar os pontos prioritários da ficha do Google.',
      'Pedir avaliações para os clientes e responder todas.',
      'Manter o Instagram ativo, sempre apontando para a página própria.',
      'Acompanhar os cliques e ajustar o que for preciso todo mês.',
    ];
    steps.forEach((step, i) => {
      ensure(22);
      rect(MARGIN, y, 20, 20, BLUE, null, 10);
      text(String(i + 1), MARGIN + 6.5, y + 4, 10, true, [1, 1, 1]);
      const lines = wrap(step, CONTENT_W - 34, 10.5);
      lines.forEach((line, li) => text(line, MARGIN + 30, y + 3 + li * 15, 10.5, false, SLATE));
      y += Math.max(26, lines.length * 15 + 8);
    });
    y += 6;
  }

  if (sel.metodologia) {
    heading('Metodologia');
    paragraph('Usei os dados públicos da ficha do Google, o cadastro da empresa e a página pública do site, quando existe. O que não deu para verificar aparece sinalizado e nunca foi tratado como se não existisse.', MARGIN, CONTENT_W, 10);
    y += 8;
  }

  if (sel.contato) {
    const contactTitle = 'Quer ver a prévia pronta?';
    const contactText = semTravessao(input.edits?.contact) ||
      `Me chama no WhatsApp que eu monto uma prévia sem compromisso pra você ver como ficaria. Atendo ${LINKFOCO_CONTACT.region}.`;
    const textLines = wrap(contactText, CONTENT_W - 70, 10.5).slice(0, 3);
    const h = 20 + 28 + textLines.length * 15 + 16 + 42 + 14 + 16 + 18;
    ensure(h + 10);
    const top = y;
    rect(MARGIN, top, CONTENT_W, h, NAVY, null, 16);
    text(contactTitle, MARGIN + CONTENT_W / 2 - contactTitle.length * 5.4, top + 20, 16, true, [1, 1, 1]);
    textLines.forEach((line, i) =>
      text(line, MARGIN + CONTENT_W / 2 - line.length * 2.65, top + 52 + i * 15, 10.5, false, [0.85, 0.9, 1]));
    const btnTop = top + 52 + textLines.length * 15 + 14;
    whatsappButtonAt(btnTop, 'Falar no WhatsApp');
    const phoneLine = `Gabriel · LinkFoco · ${LINKFOCO_CONTACT.phoneLabel} · ${LINKFOCO_CONTACT.instagram}`;
    text(phoneLine, MARGIN + CONTENT_W / 2 - phoneLine.length * 2.5, btnTop + 56, 9.5, false, [0.85, 0.9, 1]);
    y = top + h + 10;
  } else {
    whatsappButton('Falar no WhatsApp');
  }

  footer(page);

  // Montagem do arquivo PDF (objetos, xref, anotações de link).
  const objects: Array<string | Uint8Array> = [];
  const addObject = (body: string | Uint8Array) => { objects.push(body); return objects.length; };
  const fontRegular = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  let logoObject = 0;
  if (input.logoJpeg) {
    const header = `<< /Type /XObject /Subtype /Image /Width ${input.logoJpeg.width} /Height ${input.logoJpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${input.logoJpeg.bytes.length} >>\nstream\n`;
    const merged = new Uint8Array(header.length + input.logoJpeg.bytes.length + 10);
    merged.set([...header].map((c) => c.charCodeAt(0)), 0);
    merged.set(input.logoJpeg.bytes, header.length);
    merged.set([...'\nendstream'].map((c) => c.charCodeAt(0)), header.length + input.logoJpeg.bytes.length);
    logoObject = addObject(merged);
  }
  const pageObjectIds: number[] = [];
  const contentIds: number[] = [];
  for (const p of pages) {
    const stream = p.ops.join('\n');
    contentIds.push(addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`));
    pageObjectIds.push(0);
  }
  const pagesId = objects.length + pages.length + 1;
  pages.forEach((p, i) => {
    const annots = p.annots.map((ann) =>
      `<< /Type /Annot /Subtype /Link /Rect [${ann.rect.map((v) => v.toFixed(1)).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${ann.url.replace(/[()\\]/g, '\\$&')}) >> >>`).join(' ');
    pageObjectIds[i] = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >>${logoObject ? ` /XObject << /Logo ${logoObject} 0 R >>` : ''} >> /Contents ${contentIds[i]} 0 R${annots ? ` /Annots [${annots}]` : ''} >>`);
  });
  const pagesObject = addObject(`<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesObject} 0 R >>`);
  const infoId = addObject(`<< /Title (${pdfText(title)}) /Author (LinkFoco) /Creator (LinkFoco) >>`);

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? Uint8Array.from([...data].map((c) => c.charCodeAt(0) & 0xff)) : data;
    chunks.push(bytes);
    offset += bytes.length;
  };
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const offsets: number[] = [0];
  objects.forEach((body, i) => {
    offsets.push(offset);
    push(`${i + 1} 0 obj\n`);
    push(body);
    push('\nendobj\n');
  });
  const xrefAt = offset;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF`);
  const out = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}

/** Logo oficial convertida para JPEG sobre branco, pronta para embutir no PDF. */
export async function loadLogoJpeg(url: string): Promise<DiagnosticPdfInput['logoJpeg']> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('logo')); img.src = url; });
    const width = 900;
    const height = Math.max(1, Math.round((width * img.naturalHeight) / Math.max(1, img.naturalWidth)));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const base64 = canvas.toDataURL('image/jpeg', 0.92).split(',')[1] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { bytes, width, height };
  } catch {
    return null;
  }
}

export function diagnosticPdfFilename(businessName: string): string {
  const slug = semTravessao(businessName).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'empresa';
  return `diagnostico-linkfoco-${slug}.pdf`;
}
