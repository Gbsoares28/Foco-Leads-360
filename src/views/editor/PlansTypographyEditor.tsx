import { useState } from 'react';
import QRCode from 'qrcode';
import { CREDIT_DEFAULT_URL, FONT_STYLE_OPTIONS, resolveCreditUrl, type MinisiteSeo, type MinisiteTheme } from '../../lib/minisite-types';
import { PLANS, TYPOGRAPHY_ROLES, metricsCsv, planDefinition, type PlanId } from '../../lib/plans';
import { manualHoursConfig, type BusinessHoursConfig } from '../../lib/business-hours';
import { generateSectionTexts, resolveSectionTexts } from '../../lib/section-texts';
import { buildQrArtSvg, QR_ART_TEMPLATES, type QrArtTemplate } from '../../lib/qr-art';

const inputCls = 'w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs';
const labelCls = 'block text-[11px] font-medium text-slate-600 mb-1';

export function PlansTypographyEditor({ theme, setTheme, markDirty, seo, setSeo, minisiteId, slug, apiFetch, businessName = '', businessCategory = '', sectionTextServices = [] }: {
  theme: MinisiteTheme;
  setTheme: (u: (t: MinisiteTheme) => MinisiteTheme) => void;
  markDirty: () => void;
  seo: MinisiteSeo;
  setSeo: (u: (s: MinisiteSeo) => MinisiteSeo) => void;
  minisiteId: number; slug: string;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  businessName?: string; businessCategory?: string; sectionTextServices?: string[];
}) {
  const plan = planDefinition(theme.planId);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [metrics, setMetrics] = useState<any>(null);
  const [metricsMsg, setMetricsMsg] = useState('');
  const patch = (partial: Partial<MinisiteTheme>) => { setTheme((t) => ({ ...t, ...partial })); markDirty(); };
  const patchTypo = (role: string, partial: Record<string, unknown>) =>
    patch({ typography: { ...(theme.typography || {}), [role]: { ...(theme.typography?.[role] || {}), ...partial } } });
  const hours: BusinessHoursConfig = theme.businessHours || { enabled: true, source: 'manual', periods: [], weekdayDescriptions: [] };
  const [hoursMsg, setHoursMsg] = useState('');
  const [hoursBusy, setHoursBusy] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeCandidates, setPlaceCandidates] = useState<Array<{ placeId: string; name: string; formattedAddress?: string }>>([]);
  const [kitTemplate, setKitTemplate] = useState<QrArtTemplate>('divulgacao');
  const [regenState, setRegenState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [regenMsg, setRegenMsg] = useState('');
  const patchHours = (next: BusinessHoursConfig) => patch({ businessHours: next });
  const syncHours = async (placeId?: string, force = false) => {
    setHoursBusy(true); setHoursMsg('');
    try {
      const res = await apiFetch<{ businessHours: BusinessHoursConfig; placeName?: string }>(
        `/api/minisites/${minisiteId}/hours/sync`,
        { method: 'POST', body: JSON.stringify({ placeId, force }) }
      );
      patchHours(res.businessHours);
      setHoursMsg(`Horário sincronizado${res.placeName ? ` de ${res.placeName}` : ''} (${new Date().toLocaleString('pt-BR')}).`);
    } catch (e) {
      setHoursMsg(e instanceof Error ? e.message : 'Não foi possível sincronizar. O último horário salvo foi preservado.');
    } finally { setHoursBusy(false); }
  };
  const searchPlace = async () => {
    if (!placeQuery.trim()) return;
    setHoursBusy(true); setHoursMsg('');
    try {
      const res = await apiFetch<{ places?: Array<{ placeId: string; name: string; formattedAddress?: string }> }>(
        '/api/google/resolve-link',
        { method: 'POST', body: JSON.stringify({ input: placeQuery.trim() }) }
      );
      setPlaceCandidates(res.places || []);
      if (!res.places?.length) setHoursMsg('Nenhum estabelecimento encontrado. Confira o link/nome ou cadastre o horário manualmente abaixo.');
    } catch (e) {
      setHoursMsg(e instanceof Error ? e.message : 'Busca indisponível. Cadastre o horário manualmente abaixo.');
    } finally { setHoursBusy(false); }
  };
  const downloadKitArt = async () => {
    const url = `${window.location.origin}/${slug}`;
    const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 4, errorCorrectionLevel: 'H' });
    const art = buildQrArtSvg({
      qrSvg,
      businessName: businessName || slug,
      callToAction: theme.promoKit?.callToAction || 'Veja o cardápio',
      template: kitTemplate,
      plan: theme.planId,
      brandColor: theme.primaryColor,
      logoUrl: theme.logoImage,
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([art], { type: 'image/svg+xml' }));
    a.download = `arte-qr-${kitTemplate}-${slug}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const loadMetrics = async () => {
    try {
      const res = await apiFetch<any>(`/api/minisites/${minisiteId}/metrics?month=${month}`);
      setMetrics(res); setMetricsMsg('');
    } catch (e) { setMetricsMsg(e instanceof Error ? e.message : 'Erro ao carregar métricas.'); }
  };
  const downloadCsv = () => {
    if (!metrics?.summary) return;
    const blob = new Blob(['\ufeff' + metricsCsv(metrics.summary, metrics.businessName || slug, month)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `metricas-${slug}-${month}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const whatsappReport = () => {
    if (!metrics?.summary) return;
    const s = metrics.summary;
    const text = `Relatório mensal do seu minisite (${month})\nVisualizações: ${s.views}\nCliques: ${s.clicks}\nFormulários enviados: ${s.forms}\nPedidos pelo catálogo: ${s.orders}\n` +
      s.byTarget.map((r: any) => `• ${r.label}: ${r.clicks} clique(s)`).join('\n');
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };
  const downloadQr = async (format: 'png' | 'svg') => {
    const url = `${window.location.origin}/${slug}`;
    const dark = plan.features.qrBranding === 'download' ? '#10253D' : (theme.primaryColor || '#10253D');
    let href = '';
    if (format === 'svg') {
      let svg = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark, light: '#FFFFFF' } });
      if (plan.features.qrBranding === 'colors-logo' && theme.logoImage) {
        svg = svg.replace('</svg>', `<image href="${theme.logoImage}" x="38%" y="38%" width="24%" height="24%"/></svg>`);
      }
      href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    } else {
      href = await QRCode.toDataURL(url, { width: 1024, margin: 2, color: { dark, light: '#FFFFFF' }, errorCorrectionLevel: 'H' });
      if (plan.features.qrBranding === 'colors-logo' && theme.logoImage) {
        // Logo central sobre o PNG (correção H mantém a leitura).
        const img = new Image(); const logo = new Image(); logo.crossOrigin = 'anonymous';
        await Promise.all([new Promise((r) => { img.onload = r; img.src = href; }), new Promise((r) => { logo.onload = r; logo.onerror = r; logo.src = theme.logoImage!; })]);
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
        const ctx = canvas.getContext('2d')!; ctx.drawImage(img, 0, 0, 1024, 1024);
        ctx.fillStyle = '#fff'; ctx.fillRect(392, 392, 240, 240); ctx.drawImage(logo, 412, 412, 200, 200);
        href = canvas.toDataURL('image/png');
      }
    }
    const a = document.createElement('a'); a.href = href; a.download = `qr-${slug}.${format}`; a.click();
    if (format === 'svg') URL.revokeObjectURL(href);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-[#10253D]">Plano do cliente</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {PLANS.map((p) => (
            <button key={p.id} type="button" onClick={() => patch({ planId: p.id as PlanId })}
              className={`rounded-2xl border p-3 text-left cursor-pointer ${plan.id === p.id ? 'border-[#1677F2] bg-blue-50' : 'border-slate-200 bg-white'}`}>
              <span className="block text-sm font-extrabold">{p.label} · {p.priceLabel}<span className="text-[11px] font-medium text-slate-500">/mês</span></span>
              <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">{p.benefits.map((b) => <li key={b}>• {b}</li>)}</ul>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Os limites do plano são aplicados no editor e no site publicado. Recurso fora do plano não aparece para o visitante.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => downloadQr('png')} className="px-3 py-2 rounded-lg bg-[#10253D] text-white text-xs font-bold cursor-pointer">Baixar QR do minisite (PNG)</button>
          <button type="button" onClick={() => downloadQr('svg')} className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer">Baixar QR (SVG)</button>
          <span className="text-[11px] text-slate-500 self-center">{plan.features.qrBranding === 'download' ? 'Essencial: QR padrão.' : plan.features.qrBranding === 'colors' ? 'Negócio: QR nas cores da marca.' : 'Pro: QR nas cores da marca com logotipo.'}</span>
        </div>
        {plan.features.announcementBar && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div><label className={labelCls}>Faixa de aviso no topo</label><input className={inputCls} value={theme.announcement?.text || ''} onChange={(e) => patch({ announcement: { ...theme.announcement, text: e.target.value } })} placeholder="Ex.: Promoção esta semana" /></div>
            {plan.features.announcementAction && <>
              <div><label className={labelCls}>Texto do botão do aviso</label><input className={inputCls} value={theme.announcement?.actionLabel || ''} onChange={(e) => patch({ announcement: { ...theme.announcement, actionLabel: e.target.value } })} /></div>
              <div><label className={labelCls}>Link do botão do aviso</label><input className={inputCls} value={theme.announcement?.actionUrl || ''} onChange={(e) => patch({ announcement: { ...theme.announcement, actionUrl: e.target.value } })} placeholder="https://" /></div>
            </>}
          </div>
        )}
        {plan.features.fixedAction === 'choice' && (
          <div><label className={labelCls}>Botão fixo no celular (Pro)</label>
            <select className={inputCls} value={theme.fixedAction?.type || 'whatsapp'} onChange={(e) => patch({ fixedAction: { ...theme.fixedAction, type: e.target.value as any } })}>
              <option value="whatsapp">WhatsApp</option><option value="route">Rota / Como chegar</option><option value="catalog">Catálogo</option><option value="schedule">Agendamento</option>
            </select>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div><label className={labelCls}>Texto do botão fixo</label><input className={inputCls} value={theme.fixedAction?.label || ''} onChange={(e) => patch({ fixedAction: { ...theme.fixedAction, label: e.target.value } })} /></div>
              <div><label className={labelCls}>Link (rota/agendamento)</label><input className={inputCls} value={theme.fixedAction?.url || ''} onChange={(e) => patch({ fixedAction: { ...theme.fixedAction, url: e.target.value } })} placeholder="https://" /></div>
            </div></div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div><label className={labelCls}>Prévia ao compartilhar — título{plan.features.sharePreviewEditable ? '' : ' (Essencial: título do negócio)'}</label>
            <input className={inputCls} disabled={!plan.features.sharePreviewEditable} value={seo.title || ''} onChange={(e) => { setSeo((s) => ({ ...s, title: e.target.value })); markDirty(); }} /></div>
          <div><label className={labelCls}>Prévia — descrição</label>
            <input className={inputCls} disabled={!plan.features.sharePreviewEditable} value={seo.description || ''} onChange={(e) => { setSeo((s) => ({ ...s, description: e.target.value })); markDirty(); }} /></div>
          <div><label className={labelCls}>Prévia — imagem (URL)</label>
            <input className={inputCls} disabled={!plan.features.sharePreviewEditable} value={seo.image || ''} onChange={(e) => { setSeo((s) => ({ ...s, image: e.target.value })); markDirty(); }} placeholder="https://" /></div>
        </div>
      </section>


      <section id="editor-business-hours" className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-[#10253D]">Horário de funcionamento (topo do minisite)</h3>
        <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
          <input type="checkbox" checked={hours.enabled !== false}
            onChange={(e) => patchHours({ ...hours, enabled: e.target.checked })} />
          Mostrar horário de funcionamento
          <span className="font-medium text-slate-500">(desativar não apaga a configuração)</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div><label className={labelCls}>Fonte do horário</label>
            <select className={inputCls} value={hours.source || 'manual'}
              onChange={(e) => {
                const source = e.target.value as 'google' | 'manual';
                if (source === 'google') { void syncHours(hours.placeId || theme.googlePlace?.placeId, true); }
                else patchHours({ ...hours, source: 'manual', manualEditedAt: new Date().toISOString() });
              }}>
              <option value="google">Google (ficha vinculada)</option>
              <option value="manual">Manual (editado aqui)</option>
            </select></div>
          <div className="text-[11px] text-slate-500 self-end pb-1">
            {hours.source === 'google'
              ? `Última sincronização: ${hours.lastSyncedAt ? new Date(hours.lastSyncedAt).toLocaleString('pt-BR') : 'nunca'} · atualização automática semanal, sem consultar o Google a cada visita.`
              : 'Edição manual ativa: a sincronização automática nunca sobrescreve.'}
          </div>
          <button type="button" disabled={hoursBusy} onClick={() => syncHours(hours.placeId || theme.googlePlace?.placeId, hours.source === 'manual')}
            className="self-end px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer disabled:opacity-60 break-words">
            {hoursBusy ? 'Sincronizando…' : 'Ressincronizar com o Google'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input className={`${inputCls} flex-1 min-w-[220px]`} value={placeQuery} onChange={(e) => setPlaceQuery(e.target.value)}
            placeholder="Localizar/vincular estabelecimento: nome + cidade ou link do Google" />
          <button type="button" disabled={hoursBusy || !placeQuery.trim()} onClick={searchPlace}
            className="px-3 py-2 rounded-lg bg-[#1677F2] text-white text-xs font-bold cursor-pointer disabled:opacity-60">Buscar no Google</button>
        </div>
        {placeCandidates.length > 0 && (
          <ul className="space-y-1.5">
            {placeCandidates.map((place) => (
              <li key={place.placeId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <span className="text-xs min-w-0 break-words"><b>{place.name}</b>{place.formattedAddress ? ` · ${place.formattedAddress}` : ''}</span>
                <button type="button" disabled={hoursBusy} onClick={() => syncHours(place.placeId, true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0">Vincular esta unidade</button>
              </li>
            ))}
          </ul>
        )}
        <div>
          <label className={labelCls}>Horário manual (uma linha por dia; editar aqui muda a fonte para manual)</label>
          <textarea rows={7} className={`${inputCls} font-mono`} value={(hours.weekdayDescriptions || []).join('\n')}
            placeholder={'segunda-feira: 09:00 – 18:00\nterça-feira: 09:00 – 18:00\ndomingo: Fechado'}
            onChange={(e) => patchHours(manualHoursConfig(hours, e.target.value.split('\n')))} />
          <p className="text-[11px] text-slate-500 mt-1">Intervalos no mesmo dia separados por vírgula; fechamento após a meia-noite (ex.: 18:00 – 02:00) e “Aberto 24 horas” são aceitos. Sem horário confiável, o status some do site.</p>
        </div>
        {hoursMsg && <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-words">{hoursMsg}</p>}
      </section>

      <section id="editor-section-texts" className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-[#10253D]">Texto da apresentação (chamada, título e subtítulo)</h3>
        <p className="text-[11px] text-slate-500">É o texto exibido acima dos atalhos no minisite. A IA preenche pelos critérios do negócio; altere aqui quando quiser — sua edição manual é preservada e só muda se você regenerar.</p>
        {(() => {
          // Mostra o texto ATUAL exibido (gerado pela IA quando ainda não
          // salvo), para ele editar em cima do que vê na prévia.
          const resolved = resolveSectionTexts(theme.sectionTexts, {
            name: businessName || slug,
            category: businessCategory,
            services: sectionTextServices,
          });
          const patchText = (partial: Record<string, string>) =>
            patch({
              sectionTexts: {
                tilesEyebrow: resolved.tilesEyebrow,
                tilesTitle: resolved.tilesTitle,
                tilesSubtitle: resolved.tilesSubtitle,
                generatedFrom: theme.sectionTexts?.generatedFrom,
                ...partial,
                manual: true,
              },
            });
          return (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div><label className={labelCls}>Chamada curta</label>
                <input data-editor-field="eyebrow" className={inputCls} value={resolved.tilesEyebrow}
                  onChange={(e) => patchText({ tilesEyebrow: e.target.value })} /></div>
              <div><label className={labelCls}>Título</label>
                <input data-editor-field="title" className={inputCls} value={resolved.tilesTitle}
                  onChange={(e) => patchText({ tilesTitle: e.target.value })} /></div>
              <div><label className={labelCls}>Subtítulo (vazio oculta)</label>
                <input data-editor-field="subtitle" className={inputCls} value={resolved.tilesSubtitle}
                  onChange={(e) => patchText({ tilesSubtitle: e.target.value })} /></div>
            </div>
          );
        })()}
        <button type="button" disabled={regenState === 'loading'}
          onClick={() => {
            setRegenState('loading'); setRegenMsg('');
            try {
              const current = Number(String(theme.sectionTexts?.generatedFrom || '').split(':')[1] || 0);
              const next = generateSectionTexts({ name: businessName || slug, category: businessCategory, services: sectionTextServices, variant: current + 1 });
              patch({ sectionTexts: next });
              setRegenState('success');
              setRegenMsg(`Textos regenerados: “${next.tilesTitle}”. Confira na prévia e salve para publicar. Clique de novo para outra variação.`);
            } catch {
              setRegenState('error');
              setRegenMsg('Não foi possível regenerar agora. Tente novamente; seu texto atual foi preservado.');
            }
          }}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer break-words disabled:opacity-60">
          {regenState === 'loading' ? 'Regenerando…' : 'Regenerar textos a partir do negócio'}
        </button>
        <span className="text-[11px] text-slate-500 ml-2">Texto editado manualmente é preservado até você regenerar.</span>
        {regenMsg && (
          <p className={`text-xs rounded-lg px-3 py-2 break-words ${regenState === 'error' ? 'text-rose-700 bg-rose-50 border border-rose-200' : 'text-emerald-700 bg-emerald-50 border border-emerald-200'}`}>{regenMsg}</p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-[#10253D]">Kit de divulgação (arte com QR)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div><label className={labelCls}>Chamada da arte</label>
            <input className={inputCls} value={theme.promoKit?.callToAction || ''}
              placeholder="Ex.: Veja o cardápio / Avalie sua visita"
              onChange={(e) => patch({ promoKit: { ...theme.promoKit, callToAction: e.target.value } })} /></div>
          <div><label className={labelCls}>Modelo</label>
            <select className={inputCls} value={kitTemplate} onChange={(e) => setKitTemplate(e.target.value as QrArtTemplate)}>
              {QR_ART_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select></div>
          <button type="button" onClick={downloadKitArt}
            className="self-end px-3 py-2 rounded-lg bg-[#10253D] text-white text-xs font-bold cursor-pointer break-words">
            Baixar arte com QR (SVG)
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          {plan.features.qrBranding === 'download' ? 'Essencial: arte padrão.' : plan.features.qrBranding === 'colors' ? 'Negócio: arte nas cores da marca.' : 'Pro: arte nas cores da marca com logotipo.'}
          {' '}Contraste e margem do QR preservados para leitura.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-[#10253D]">Tipografia — controle total</h3>
        <p className="text-[11px] text-slate-500">Fonte, tamanho, cor e peso de cada tipo de texto do minisite. Vazio/automático mantém o padrão do tema.</p>
        {TYPOGRAPHY_ROLES.map(([role, label]) => {
          const t = theme.typography?.[role] || {};
          return (
            <div key={role} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
              <span className="text-xs font-bold text-slate-700">{label}</span>
              <div><label className={labelCls}>Fonte</label>
                <select className={inputCls} value={t.fontFamily || ''} onChange={(e) => patchTypo(role, { fontFamily: e.target.value })}>
                  <option value="">Automática</option>{FONT_STYLE_OPTIONS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select></div>
              <div><label className={labelCls}>Tamanho ({Math.round((t.sizeScale || 1) * 100)}%)</label>
                <input type="range" min={0.5} max={2.5} step={0.05} value={t.sizeScale || 1} onChange={(e) => patchTypo(role, { sizeScale: Number(e.target.value) })} className="w-full" /></div>
              <div><label className={labelCls}>Cor</label>
                <div className="flex gap-1"><input type="color" value={t.color || '#10253D'} onChange={(e) => patchTypo(role, { color: e.target.value })} className="h-8 w-10 cursor-pointer" />
                <button type="button" onClick={() => patchTypo(role, { color: '' })} className="text-[11px] font-bold text-[#1677F2] cursor-pointer">Automática</button></div></div>
              <div><label className={labelCls}>Peso</label>
                <select className={inputCls} value={t.weight || 0} onChange={(e) => patchTypo(role, { weight: Number(e.target.value) })}>
                  <option value={0}>Automático</option><option value={400}>Normal</option><option value={600}>Semibold</option><option value={700}>Negrito</option><option value={800}>Extra negrito</option>
                </select></div>
            </div>
          );
        })}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end border-t border-slate-100 pt-3">
          <div><label className={labelCls}>Texto do crédito/propaganda</label>
            <input className={inputCls} value={theme.credit?.text ?? '@feedemfoco360 - Desenvolvido e criado'} onChange={(e) => patch({ credit: { ...theme.credit, text: e.target.value } })} /></div>
          <div><label className={labelCls}>Link do crédito</label>
            <input className={inputCls} value={theme.credit?.url ? resolveCreditUrl(theme.credit.url) : ''} onChange={(e) => patch({ credit: { ...theme.credit, url: e.target.value } })} placeholder={CREDIT_DEFAULT_URL} /></div>
          <label className={`flex items-center gap-2 text-xs font-bold ${plan.features.removeCredit ? '' : 'opacity-50'}`}>
            <input type="checkbox" disabled={!plan.features.removeCredit} checked={Boolean(theme.credit?.hidden)} onChange={(e) => patch({ credit: { ...theme.credit, hidden: e.target.checked } })} />
            Ocultar propaganda (plano sem propaganda{plan.features.removeCredit ? '' : ' — Negócio/Pro'})
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-[#10253D]">Métricas do minisite</h3>
        <div className="flex flex-wrap items-end gap-2">
          <div><label className={labelCls}>Mês do relatório</label><input type="month" className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)} /></div>
          <button type="button" onClick={loadMetrics} className="px-3 py-2 rounded-lg bg-[#1677F2] text-white text-xs font-bold cursor-pointer">Carregar métricas</button>
          <button type="button" disabled={!metrics} onClick={downloadCsv} className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50">Exportar relatório (CSV)</button>
          <button type="button" disabled={!metrics} onClick={whatsappReport} className="px-3 py-2 rounded-lg bg-[#1FA855] text-white text-xs font-bold cursor-pointer disabled:opacity-50">Enviar relatório no WhatsApp</button>
        </div>
        {metricsMsg && <p className="text-xs text-red-600">{metricsMsg}</p>}
        {metrics?.summary && (
          <div className="text-xs text-slate-700 space-y-1">
            <p><b>{metrics.summary.views}</b> visualizações · <b>{metrics.summary.clicks}</b> cliques · <b>{metrics.summary.forms}</b> formulários · <b>{metrics.summary.orders}</b> pedidos pelo catálogo</p>
            {metrics.summary.byTarget.map((r: any) => <p key={r.target}>• {r.label}: <b>{r.clicks}</b> clique(s)</p>)}
            {metrics.summary.total === 0 && <p className="text-slate-500">Nenhum evento neste mês ainda. Cliques e visualizações do site publicado são contados automaticamente.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
