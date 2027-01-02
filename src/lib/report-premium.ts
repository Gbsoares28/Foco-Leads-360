// Relatório premium LinkFoco — montagem com controle total de seções.
// Gera HTML autocontido (capa, gauge, cartões, tabelas) para prévia e
// impressão/PDF pelo navegador. Só entra o que ele selecionar.
export type ReportSectionId = 'capa' | 'resumo' | 'saude' | 'oportunidade' | 'problemas' | 'concorrentes' | 'geogrid' | 'reputacao' | 'servicos' | 'proposta' | 'plano' | 'metodologia' | 'contato';
export const REPORT_SECTIONS: Array<{ id: ReportSectionId; label: string }> = [
  { id: 'capa', label: 'Capa com logo' }, { id: 'resumo', label: 'Resumo executivo' },
  { id: 'saude', label: 'Saúde digital (medidor)' }, { id: 'oportunidade', label: 'Oportunidade comercial' },
  { id: 'problemas', label: 'Problemas e evidências' }, { id: 'concorrentes', label: 'Concorrentes' },
  { id: 'geogrid', label: 'Posicionamento geográfico' }, { id: 'reputacao', label: 'Reputação' },
  { id: 'servicos', label: 'Serviços recomendados' }, { id: 'proposta', label: 'Proposta e valores' },
  { id: 'plano', label: 'Plano de ação' }, { id: 'metodologia', label: 'Metodologia' },
  { id: 'contato', label: 'Contato LinkFoco' },
];
export const defaultReportSelection = (): Record<ReportSectionId, boolean> =>
  Object.fromEntries(REPORT_SECTIONS.map((s) => [s.id, s.id !== 'metodologia'])) as Record<ReportSectionId, boolean>;

export const healthLabel = (score: number) => score >= 75 ? 'Bom' : score >= 50 ? 'Razoável' : 'Fraco';
export const healthColor = (score: number) => score >= 75 ? '#16a34a' : score >= 50 ? '#f59e0b' : '#F43F3F';

const esc = (v: unknown) => String(v ?? '').replace(/\s*—\s*/g, ', ').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function gaugeSvg(score: number, size = 220): string {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  const r = 84, cx = 110, cy = 104, len = Math.PI * r;
  const filled = (s / 100) * len;
  return `<svg viewBox="0 0 220 124" width="${size}" role="img" aria-label="Saúde ${s} de 100">
  <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#e2e8f0" stroke-width="17" stroke-linecap="round"/>
  <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${healthColor(s)}" stroke-width="17" stroke-linecap="round" stroke-dasharray="${filled.toFixed(1)} ${len.toFixed(1)}"/>
  <text x="${cx}" y="${cy - 16}" text-anchor="middle" font-size="40" font-weight="800" fill="#10253D" font-family="inherit">${s}</text>
  <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" fill="#64748b" font-family="inherit">de 100 · ${healthLabel(s)}</text></svg>`;
}

export interface ReportBuildInput {
  analysis: any; geo?: any; selection: Record<ReportSectionId, boolean>;
  proposalTier?: string; edits?: { title?: string; summary?: string; contact?: string };
  logoUrl: string; dateLabel?: string;
}

export function buildPremiumReportHtml(input: ReportBuildInput): string {
  const a = input.analysis || {}; const sel = input.selection;
  const place = a.place || {}; const problems = (a.audit?.problems || []).filter((p: any) => p.priority !== 'conforme');
  const attention = problems.filter((p: any) => ['critico', 'alta'].includes(p.priority)).length;
  const improve = problems.filter((p: any) => ['media', 'baixa', 'oportunidade'].includes(p.priority)).length;
  const excellent = (a.audit?.problems || []).filter((p: any) => p.priority === 'conforme').length;
  const proposal = (a.proposals || []).find((p: any) => p.tier === input.proposalTier) || (a.proposals || [])[1] || (a.proposals || [])[0];
  const title = input.edits?.title || `Diagnóstico digital da ${a.businessName || place.name || 'Empresa'}`;
  const summary = input.edits?.summary || `Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro. Dei uma olhada na presença digital da ${a.businessName || 'empresa'} e preparei este diagnóstico com o que já está funcionando, o que vale ajustar e o caminho mais simples para transformar quem encontra vocês na internet em cliente no WhatsApp.`;
  const sec = (id: ReportSectionId, html: string) => sel[id] ? html : '';
  const card = (inner: string) => `<section style="background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:22px 24px;margin:0 0 16px;box-shadow:0 8px 24px rgba(16,37,61,.06)">${inner}</section>`;
  const h2 = (t: string) => `<h2 style="margin:0 0 12px;font-size:19px;color:#10253D">${esc(t)}</h2>`;
  const metric = (v: unknown, l: string) => `<div style="flex:1;min-width:120px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:14px;text-align:center"><div style="font-size:24px;font-weight:800;color:#10253D">${esc(v)}</div><div style="font-size:11px;color:#64748b">${esc(l)}</div></div>`;

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>@page{size:A4;margin:14mm}body{margin:0;background:#f1f5f9;font-family:'DM Sans',system-ui,sans-serif;color:#10253D}*{box-sizing:border-box}@media print{body{background:#fff}section{break-inside:avoid;box-shadow:none!important}}</style></head>
<body><div style="max-width:820px;margin:0 auto;padding:28px 20px 40px">
${sec('capa', `<header style="background:linear-gradient(135deg,#10253D,#0B5FFF);border-radius:22px;padding:34px 30px;color:#fff;margin-bottom:16px">
  <div style="background:#fff;border-radius:14px;display:inline-block;padding:10px 16px"><img src="${esc(input.logoUrl)}" alt="LinkFoco" style="height:44px;display:block"></div>
  <h1 style="margin:22px 0 6px;font-size:30px;line-height:1.15">${esc(title)}</h1>
  <p style="margin:0;opacity:.88;font-size:14px">${esc(place.category || '')}${place.city ? ` · ${esc(place.neighborhood ? `${place.neighborhood}, ` : '')}${esc(place.city)}` : ''}${input.dateLabel ? ` · ${esc(input.dateLabel)}` : ''}</p>
  <div style="height:5px;width:74px;background:#F43F3F;border-radius:99px;margin-top:18px"></div></header>`)}
${sec('resumo', card(`${h2('Resumo executivo')}<p style="margin:0;line-height:1.65;color:#334155">${esc(summary)}</p>
  <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">${metric(`${place.rating ?? '-'}★`, `${place.userRatingCount ?? 0} avaliações no Google`)}${metric(a.audit?.healthScore ?? '-', 'Saúde digital /100')}${metric(a.opportunity?.score ?? '-', 'Oportunidade /100')}</div>`))}
${sec('saude', card(`${h2('Saúde digital da empresa')}<div style="text-align:center">${gaugeSvg(Number(a.audit?.healthScore) || 0, 260)}</div>
  <div style="display:flex;gap:10px;flex-wrap:wrap">${metric(attention, 'Métricas que precisam de atenção')}${metric(improve, 'Potencial de melhoria')}${metric(excellent, 'Em excelente estado')}</div>`))}
${sec('oportunidade', card(`${h2('Oportunidade comercial')}<p style="margin:0 0 10px;color:#334155"><b>${esc(a.opportunity?.label || '')}</b>, nota ${esc(a.opportunity?.score ?? '-')}/100.</p>
  ${(a.opportunity?.criteria || []).map((c: any) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid #f1f5f9;font-size:13px"><span>${esc(c.label)}</span><b>${esc(c.earned)}/100</b></div>`).join('')}`))}
${sec('problemas', card(`${h2('Problemas identificados e recomendações')}
  ${problems.length ? problems.map((p: any) => `<div style="border:1px solid #e2e8f0;border-left:5px solid ${p.priority === 'critico' || p.priority === 'alta' ? '#F43F3F' : '#f59e0b'};border-radius:12px;padding:12px 14px;margin-bottom:10px"><b>${esc(p.label)}</b><div style="font-size:13px;color:#475569;margin-top:4px;line-height:1.55">${esc(p.evidence)}<br><b>Recomendação:</b> ${esc(p.recommendation)}</div></div>`).join('') : '<p>Nenhum problema relevante identificado.</p>'}`))}
${sec('concorrentes', card(`${h2('Concorrentes na região')}
  ${(a.competitors || []).length ? `<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="text-align:left;color:#64748b"><th style="padding:8px">Empresa</th><th>Nota</th><th>Avaliações</th><th>Site</th></tr>${a.competitors.map((c: any) => `<tr style="border-top:1px solid #f1f5f9"><td style="padding:8px"><b>${esc(c.name)}</b></td><td>${esc(c.rating ?? '-')}★</td><td>${esc(c.reviews ?? 0)}</td><td>${c.hasWebsite ? 'Sim' : 'Não'}</td></tr>`).join('')}</table>` : '<p>Sem concorrentes retornados nesta análise.</p>'}`))}
${sec('geogrid', card(`${h2('Posicionamento geográfico')}${input.geo?.indicators ? `<div style="display:flex;gap:10px;flex-wrap:wrap">${metric(input.geo.indicators.top3 + '%', 'Pontos no Top 3')}${metric(input.geo.indicators.coverage + '%', 'Cobertura da região')}${metric(input.geo.indicators.average ?? '-', 'Posição média')}</div><p style="font-size:13px;color:#475569">Palavra-chave: <b>${esc(input.geo.keyword || '')}</b> · grade ${esc(input.geo.size)}×${esc(input.geo.size)} · raio ${esc(input.geo.radiusKm)} km.</p>` : '<p>Gere o GeoGrid na Central para anexar o mapa de posicionamento.</p>'}`))}
${sec('reputacao', card(`${h2('Reputação')}<p style="margin:0;color:#334155">Nota <b>${esc(place.rating ?? '-')}★</b> com <b>${esc(place.userRatingCount ?? 0)} avaliações</b> no Google. Responder avaliações e pedir novas aos clientes atendidos fortalece a confiança de quem está escolhendo.</p>`))}
${sec('servicos', card(`${h2('Serviços recomendados')}${(a.services || []).map((s: any) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #f1f5f9;font-size:14px"><span><b>${esc(s.service)}</b><br><small style="color:#64748b">Resolve: ${esc(s.problem)}</small></span><b style="color:#0B5FFF;white-space:nowrap">${esc(s.priceLabel)}</b></div>`).join('') || '<p>Serviços definidos na proposta.</p>'}`))}
${sec('proposta', proposal ? card(`<div style="border:2px solid #0B5FFF;border-radius:16px;padding:20px"><div style="font-size:12px;font-weight:800;letter-spacing:.08em;color:#F43F3F">PROPOSTA ${esc(String(proposal.tier).toUpperCase())}</div>
  <h2 style="margin:8px 0 4px;font-size:24px;color:#10253D">Plano ${esc(proposal.planLabel)} por ${esc(proposal.priceLabel)}</h2>
  <p style="margin:0 0 12px;color:#64748b">${proposal.pixLabel ? esc(proposal.pixLabel) + ' · ' : ''}ou ${esc(proposal.annualLabel)}. Hospedagem, SSL e manutenção técnica incluídos.</p>
  <ul style="margin:0;padding-left:18px;line-height:1.8;color:#334155">${(proposal.benefits || []).map((b: string) => `<li>${esc(b)}</li>`).join('')}</ul></div>`) : '')}
${sec('plano', card(`${h2('Plano de ação')}<ol style="margin:0;padding-left:20px;line-height:1.9;color:#334155"><li>Publicar/otimizar a página própria com WhatsApp, horários e rota.</li><li>Corrigir os itens prioritários da ficha do Google.</li><li>Pedir avaliações aos clientes e responder todas.</li><li>Manter o Instagram ativo direcionando para a página própria.</li><li>Acompanhar resultados e ajustar mensalmente.</li></ol>`))}
${sec('metodologia', card(`${h2('Metodologia')}<p style="margin:0;font-size:13px;line-height:1.65;color:#475569">Dados públicos da ficha do Google, cadastro da empresa e página pública do site, analisados pela LinkFoco. Itens que não puderam ser verificados são sinalizados e nunca tratados como ausência.</p>`))}
${sec('contato', `<footer style="background:#10253D;border-radius:18px;text-align:center;padding:28px 24px;color:#fff">
  <div style="background:#fff;border-radius:12px;display:inline-block;padding:8px 14px"><img src="${esc(input.logoUrl)}" alt="LinkFoco" style="height:38px;display:block"></div>
  <h2 style="margin:16px 0 6px;font-size:20px;color:#fff">Quer ver a prévia pronta?</h2>
  <p style="margin:0 auto 16px;max-width:520px;color:#dbeafe;font-size:14px;line-height:1.6">${esc(input.edits?.contact || 'Me chama no WhatsApp que eu monto uma prévia sem compromisso pra você ver como ficaria. Atendo Rio de Janeiro e Região Metropolitana.')}</p>
  <a href="https://wa.me/5521966916592?text=${encodeURIComponent(`Oi, aqui é da ${a.businessName || place.name || 'minha empresa'}. Recebi o diagnóstico da LinkFoco e quero conversar sobre a prévia.`)}" target="_blank" rel="noreferrer" style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;font-weight:800;padding:14px 28px;border-radius:999px;font-size:15px">Falar no WhatsApp</a>
  <p style="margin:14px 0 0;color:#dbeafe;font-size:13px">Gabriel Soares · (21) 96691-6592 · @feedemfoco360</p></footer>`)}
</div></body></html>`;
}
