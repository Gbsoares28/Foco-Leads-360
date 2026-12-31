import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { FONT_STYLE_OPTIONS, type MinisiteTheme } from '../../lib/minisite-types';
import { TILE_ICON_BANK, TILE_ICON_STYLES, type TileIconStyle } from '../../lib/tile-icons';
import { SOCIAL_PLATFORM_LABELS, type SocialPlatform } from '../../lib/social-links';
import { buildPixPayload, isLikelyPixPayload } from '../../lib/pix-brcode';
import type { ResearchField, ResearchResult } from '../../lib/business-research';

export type { ResearchField, ResearchResult } from '../../lib/business-research';

const TILE_KINDS: Array<{ kind: string; label: string }> = [
  { kind: 'whatsapp', label: 'WhatsApp' },
  { kind: 'instagram', label: 'Instagram' },
  { kind: 'services', label: 'Serviços' },
  { kind: 'videos', label: 'Vídeos' },
  { kind: 'gallery', label: 'Fotos' },
  { kind: 'directions', label: 'Como chegar' },
  { kind: 'reviews', label: 'Avaliações' },
  { kind: 'hours', label: 'Horários' },
  { kind: 'tiktok', label: 'TikTok' },
  { kind: 'youtube', label: 'YouTube' },
  { kind: 'facebook', label: 'Facebook' },
  { kind: 'linkedin', label: 'LinkedIn' },
  { kind: 'threads', label: 'Threads' },
  { kind: 'x', label: 'X' },
  { kind: 'pinterest', label: 'Pinterest' },
  { kind: 'spotify', label: 'Spotify' },
  { kind: 'kwai', label: 'Kwai' },
  { kind: 'pix', label: 'Pix' },
  { kind: 'qrcode', label: 'QR Code' },
];

interface QrItem { id: number; label: string; code?: string; destinationUrl: string; active?: boolean }

export function TilesPixSocialEditor({
  theme,
  setTheme,
  markDirty,
  apiFetch,
  minisiteId,
  website,
  onApplyResearchField,
  onResearchResult,
}: {
  theme: MinisiteTheme;
  setTheme: (updater: (t: MinisiteTheme) => MinisiteTheme) => void;
  markDirty: () => void;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  minisiteId: number;
  website: string;
  /** Aplica no editor um campo em conflito aprovado pelo operador. */
  onApplyResearchField?: (field: ResearchField) => void;
  /** Resultado completo da pesquisa, para sincronizar os campos já
   *  importados automaticamente no servidor com o estado do editor. */
  onResearchResult?: (research: ResearchResult) => void;
}) {
  const [detecting, setDetecting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [bioLink, setBioLink] = useState('');
  const [qrItems, setQrItems] = useState<QrItem[]>([]);
  const [googleCandidates, setGoogleCandidates] = useState<
    Array<{ placeId: string; name: string; address?: string; rating?: number | null }>
  >([]);
  const [importingPlace, setImportingPlace] = useState('');
  const [researchAuto, setResearchAuto] = useState<ResearchField[]>([]);
  const [researchConflicts, setResearchConflicts] = useState<ResearchField[]>([]);
  const [newPlatform, setNewPlatform] = useState<SocialPlatform>('tiktok');
  const [newUrl, setNewUrl] = useState('');

  useEffect(() => {
    apiFetch<{ items: QrItem[] }>('/api/qr-codes')
      .then((r) => setQrItems(r.items || []))
      .catch(() => setQrItems([]));
  }, [apiFetch]);

  const patch = (partial: Partial<MinisiteTheme>) => {
    setTheme((t) => ({ ...t, ...partial }));
    markDirty();
  };
  const customization = theme.tileCustomization || {};
  const patchCustom = (partial: NonNullable<MinisiteTheme['tileCustomization']>) =>
    patch({ tileCustomization: { ...customization, ...partial } });

  const detectNetworks = async () => {
    setDetecting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        socialLinks: MinisiteTheme['socialLinks'];
        research?: ResearchResult;
        summary: {
          found: string[];
          limitation: string;
          google?: {
            found: boolean;
            name?: string;
            rating?: number | null;
            reviewsImported?: number;
            candidates?: Array<{ placeId: string; name: string; address?: string; rating?: number | null }>;
          };
        };
      }>(`/api/minisites/${minisiteId}/detect-networks`, {
        method: 'POST',
        body: JSON.stringify({ website, bioLink }),
      });
      patch({ socialLinks: res.socialLinks });
      if (res.research) {
        onResearchResult?.(res.research);
        setResearchAuto(res.research.fields.filter((f) => f.status === 'auto'));
        setResearchConflicts(res.research.conflicts || []);
      }
      setGoogleCandidates(res.summary.google?.candidates || []);
      const googleMsg = res.summary.google?.found
        ? ` Ficha do Google integrada: ${res.summary.google.name || 'empresa'}${
            res.summary.google.reviewsImported
              ? ` com ${res.summary.google.reviewsImported} avaliação(ões) importada(s)`
              : ''
          }. Recarregue o editor para ver as avaliações no bloco.`
        : res.summary.google?.candidates?.length
          ? ' Possíveis fichas do Google encontradas abaixo — confirme qual é a da empresa para integrar as avaliações.'
          : '';
      const autoCount = res.research?.autoApplied.length || 0;
      const conflictCount = res.research?.conflicts.length || 0;
      const researchMsg =
        (autoCount ? ` ${autoCount} dado(s) importado(s) automaticamente.` : '') +
        (conflictCount
          ? ` ${conflictCount} dado(s) diferente(s) do cadastro aguardando sua aprovação abaixo.`
          : '');
      setFeedback({
        type: 'success',
        message:
          (res.summary.found.length
            ? `Redes encontradas: ${res.summary.found.join(', ')}. ${res.summary.limitation}`
            : res.summary.limitation) +
          researchMsg +
          googleMsg,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao pesquisar a empresa na internet.' });
    } finally {
      setDetecting(false);
    }
  };

  const importGooglePlace = async (placeId: string) => {
    setImportingPlace(placeId);
    try {
      const res = await apiFetch<{ place: { name: string }; reviewsImported: number }>(
        `/api/minisites/${minisiteId}/google-reviews/import`,
        { method: 'POST', body: JSON.stringify({ placeId }) }
      );
      setGoogleCandidates([]);
      setFeedback({
        type: 'success',
        message: `Ficha do Google integrada: ${res.place.name} com ${res.reviewsImported} avaliação(ões). Recarregue o editor para ver e selecionar as avaliações no bloco.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao importar a ficha do Google.' });
    } finally {
      setImportingPlace('');
    }
  };

  const pix = theme.pix || {};
  const pixPayloadPreview = pix.qrPayload?.trim()
    ? pix.qrPayload.trim()
    : buildPixPayload({ key: pix.key || '', receiverName: pix.receiverName, city: pix.city, amount: pix.amount });

  const inputCls = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10253D]';
  const labelCls = 'block text-xs font-semibold text-[#10253D] mb-1';

  return (
    <div className="space-y-6 pt-2 border-t border-slate-100">
      {/* Tiles */}
      <div className="space-y-3.5">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Miniaturas (Tudo num toque)
          </h2>
          <p className="text-[11px] text-slate-500 mt-1">
            O sistema já escolhe ícone, texto e estilo pelo nicho e pela identidade — ajuste só se
            quiser controle total. Tile limpo: ícone + palavra completa abaixo.
          </p>
        </div>
        <div>
          <label className={labelCls}>Estilo dos ícones</label>
          <div className="flex flex-wrap gap-2">
            {TILE_ICON_STYLES.map((s) => (
              <button key={s.id} type="button" title={s.hint}
                onClick={() => patchCustom({ style: s.id as TileIconStyle })}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                  (customization.style || '3d') === s.id
                    ? 'bg-[#10253D] text-white border-[#10253D]'
                    : 'bg-white text-[#10253D] border-slate-300'
                }`}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Cor da fonte do subtexto (abaixo do nome)</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(customization.sublabelColor || '') ? customization.sublabelColor : '#ffffff'}
                onChange={(e) => patchCustom({ sublabelColor: e.target.value })}
                className="h-9 w-12 rounded-lg border border-slate-300 bg-white cursor-pointer"
                aria-label="Cor do subtexto"
              />
              <input
                type="text"
                value={customization.sublabelColor || ''}
                placeholder="Automática (branco)"
                onChange={(e) => patchCustom({ sublabelColor: e.target.value })}
                className={inputCls}
              />
              {customization.sublabelColor && (
                <button type="button" onClick={() => patchCustom({ sublabelColor: '' })}
                  className="shrink-0 text-[11px] font-bold text-[#1677F2] hover:underline cursor-pointer">
                  Automática
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={labelCls}>Fonte do subtexto</label>
            <select
              value={customization.sublabelFont || ''}
              onChange={(e) => patchCustom({ sublabelFont: e.target.value })}
              className={inputCls}
            >
              <option value="">Automática (tema)</option>
              {FONT_STYLE_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>{f.label} — {f.id}</option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Subtexto é a linha abaixo do nome do tile (número do WhatsApp, @ do Instagram,
          "3 opções", "3 vídeos", "5 fotos"…). Edite, apague tudo para deixar sem subtexto,
          ou volte ao automático — controle total dessa área.
        </p>
        <div className="space-y-2">
          {TILE_KINDS.map(({ kind, label }) => {
            const hidden = (customization.hidden || []).includes(kind);
            const hasSublabelOverride =
              customization.sublabels != null &&
              Object.prototype.hasOwnProperty.call(customization.sublabels, kind);
            return (
              <div key={kind} className="space-y-1.5 rounded-xl border border-slate-100 p-2">
              <div className="grid grid-cols-[92px_1fr_1fr_auto] items-end gap-2">
                <span className="text-xs font-bold text-[#10253D] pb-2">{label}</span>
                <div>
                  <label className={labelCls}>Texto</label>
                  <input type="text" value={customization.labels?.[kind] || ''} placeholder={label}
                    onChange={(e) => patchCustom({ labels: { ...(customization.labels || {}), [kind]: e.target.value } })}
                    className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Ícone (banco)</label>
                  <select value={customization.icons?.[kind] || ''}
                    onChange={(e) => patchCustom({ icons: { ...(customization.icons || {}), [kind]: e.target.value } })}
                    className={inputCls}>
                    <option value="">Automático (IA)</option>
                    {TILE_ICON_BANK.map((icon) => (
                      <option key={icon.id} value={icon.id}>{icon.label}</option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 pb-2.5 cursor-pointer">
                  <input type="checkbox" checked={!hidden}
                    onChange={(e) => {
                      const next = new Set(customization.hidden || []);
                      if (e.target.checked) next.delete(kind); else next.add(kind);
                      patchCustom({ hidden: [...next] });
                    }} />
                  Mostrar
                </label>
              </div>
              <div className="grid grid-cols-[92px_1fr_auto] items-end gap-2">
                <span className="text-[11px] font-semibold text-slate-500 pb-2">Subtexto</span>
                <input
                  type="text"
                  value={hasSublabelOverride ? customization.sublabels?.[kind] ?? '' : ''}
                  placeholder="Automático (número, @, contagem…)"
                  onChange={(e) =>
                    patchCustom({
                      sublabels: { ...(customization.sublabels || {}), [kind]: e.target.value },
                    })
                  }
                  className={inputCls}
                  aria-label={`Subtexto do tile ${label}`}
                />
                {hasSublabelOverride ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...(customization.sublabels || {}) };
                      delete next[kind];
                      patchCustom({ sublabels: next });
                    }}
                    className="pb-2 text-[11px] font-bold text-[#1677F2] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Voltar ao automático
                  </button>
                ) : (
                  <span className="pb-2 text-[11px] text-slate-400 whitespace-nowrap">automático</span>
                )}
              </div>
              {hasSublabelOverride && !(customization.sublabels?.[kind] || '').trim() && (
                <p className="pl-[100px] text-[11px] text-slate-500">Sem subtexto neste tile.</p>
              )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Pesquisa na internet e outras redes */}
      <div className="space-y-3.5 pt-2 border-t border-slate-100">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Pesquisa na internet e outras redes</h2>
          <p className="text-[11px] text-slate-500 mt-1">
            Um clique pesquisa a empresa na internet: ficha do Google (Places), site
            oficial e link da bio públicos e busca na web. Outras redes, endereço,
            telefone/WhatsApp, horários e categoria encontrados com fonte são
            importados automaticamente quando o campo está vazio. Se um dado
            encontrado for diferente do cadastro atual, nada é sobrescrito: você
            compara lado a lado e aprova ou mantém o atual. Dados não divulgados
            publicamente podem ser adicionados manualmente.
          </p>
        </div>
        <div className="flex gap-2">
          <input type="text" value={bioLink} onChange={(e) => setBioLink(e.target.value)}
            placeholder="Link da bio (opcional): linktr.ee/…" className={inputCls} />
          <button type="button" onClick={detectNetworks} disabled={detecting}
            className="inline-flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-lg bg-[#10253D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${detecting ? 'animate-spin' : ''}`} />
            {detecting ? 'Pesquisando…' : 'Pesquisar na internet'}
          </button>
        </div>
        {feedback && (
          <p className={`text-[11px] font-medium ${feedback.type === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>
            {feedback.message}
          </p>
        )}
        {researchAuto.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-[11px] font-bold text-emerald-800">Importado automaticamente</p>
            {researchAuto.map((field) => (
              <p key={field.field} className="text-xs text-slate-700">
                <strong className="text-[#10253D]">{field.label}:</strong>{' '}
                <span className="whitespace-pre-line break-words">{field.value}</span>{' '}
                <span className="text-slate-500">
                  ·{' '}
                  {field.sourceUrl ? (
                    <a href={field.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                      {field.source}
                    </a>
                  ) : (
                    field.source
                  )}
                </span>
              </p>
            ))}
          </div>
        )}
        {researchConflicts.map((field) => (
          <div key={field.field} className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-[11px] font-bold text-amber-800">
              {field.label}: dado encontrado diferente do cadastro — nada foi sobrescrito
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Atual</p>
                <p className="text-xs text-[#10253D] whitespace-pre-line break-words mt-1">
                  {field.currentValue || '—'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Encontrado (
                  {field.sourceUrl ? (
                    <a href={field.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                      {field.source}
                    </a>
                  ) : (
                    field.source
                  )}
                  )
                </p>
                <p className="text-xs text-[#10253D] whitespace-pre-line break-words mt-1">{field.value}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button"
                onClick={() => {
                  onApplyResearchField?.(field);
                  setResearchConflicts((prev) => prev.filter((f) => f.field !== field.field));
                }}
                className="px-3 py-1.5 rounded-lg bg-[#10253D] text-white text-[11px] font-bold cursor-pointer">
                Usar encontrado
              </button>
              <button type="button"
                onClick={() =>
                  setResearchConflicts((prev) => prev.filter((f) => f.field !== field.field))
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-[#10253D] cursor-pointer">
                Manter atual
              </button>
            </div>
          </div>
        ))}
        {googleCandidates.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-[11px] font-bold text-amber-800">
              Ficha do Google: confirme qual é a empresa para integrar as avaliações
            </p>
            {googleCandidates.map((cand) => (
              <div key={cand.placeId} className="flex items-center gap-2 text-xs">
                <span className="flex-1 min-w-0">
                  <strong className="text-[#10253D]">{cand.name}</strong>
                  {cand.rating != null && <span className="text-slate-600"> · {String(cand.rating).replace('.', ',')}★</span>}
                  {cand.address && <span className="block truncate text-slate-500">{cand.address}</span>}
                </span>
                <button type="button" disabled={importingPlace === cand.placeId}
                  onClick={() => importGooglePlace(cand.placeId)}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-[#10253D] text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer">
                  {importingPlace === cand.placeId ? 'Integrando…' : 'Usar esta ficha'}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-1.5">
          {(theme.socialLinks || []).map((link) => (
            <div key={link.platform} className="flex items-center gap-2 text-xs">
              <span className="font-bold text-[#10253D] w-24">
                {SOCIAL_PLATFORM_LABELS[link.platform as SocialPlatform] || link.platform}
              </span>
              <span className="truncate text-slate-600 flex-1">{link.url}</span>
              <button type="button" aria-label={`Remover ${link.platform}`}
                onClick={() => patch({ socialLinks: (theme.socialLinks || []).filter((l) => l.platform !== link.platform) })}
                className="text-rose-600 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {(theme.socialLinks || []).length === 0 && (
            <p className="text-[11px] text-slate-500">Nenhuma rede extra ainda — pesquise na internet ou adicione manualmente.</p>
          )}
        </div>
        <div className="grid grid-cols-[130px_1fr_auto] gap-2">
          <select value={newPlatform} onChange={(e) => setNewPlatform(e.target.value as SocialPlatform)} className={inputCls}>
            {(Object.keys(SOCIAL_PLATFORM_LABELS) as SocialPlatform[])
              .filter((p) => p !== 'instagram')
              .map((p) => <option key={p} value={p}>{SOCIAL_PLATFORM_LABELS[p]}</option>)}
          </select>
          <input type="text" value={newUrl} onChange={(e) => setNewUrl(e.target.value)}
            placeholder="https://tiktok.com/@negocio" className={inputCls} />
          <button type="button"
            onClick={() => {
              const url = newUrl.trim();
              if (!/^https?:\/\//i.test(url)) return;
              const handle = `@${url.replace(/\/+$/, '').split('/').pop()?.replace(/^@/, '') || ''}`;
              patch({
                socialLinks: [
                  ...(theme.socialLinks || []).filter((l) => l.platform !== newPlatform),
                  { platform: newPlatform, url, handle, source: 'manual' },
                ],
              });
              setNewUrl('');
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-[#10253D] cursor-pointer">
            Adicionar
          </button>
        </div>
      </div>

      {/* Pix + QR */}
      <div className="space-y-3.5 pt-2 border-t border-slate-100">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Pix e QR Code nos botões</h2>
          <p className="text-[11px] text-slate-500 mt-1">
            Informe só a chave Pix e o QR é gerado automaticamente (BR Code), ou cole o código
            Pix copia e cola do banco (QR dinâmico/estático). O QR dinâmico da aba QR Codes pode
            virar botão no minisite.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Chave Pix</label>
            <input type="text" value={pix.key || ''} placeholder="e-mail, telefone, CPF/CNPJ ou aleatória"
              onChange={(e) => patch({ pix: { ...pix, key: e.target.value, showTile: true } })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Nome do recebedor</label>
            <input type="text" value={pix.receiverName || ''}
              onChange={(e) => patch({ pix: { ...pix, receiverName: e.target.value } })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Cidade</label>
            <input type="text" value={pix.city || ''}
              onChange={(e) => patch({ pix: { ...pix, city: e.target.value } })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Valor fixo (opcional)</label>
            <input type="number" min="0" step="0.01" value={pix.amount ?? ''}
              onChange={(e) => patch({ pix: { ...pix, amount: e.target.value ? Number(e.target.value) : null } })}
              className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Ou cole o Pix copia e cola (QR dinâmico/estático do banco)</label>
          <textarea value={pix.qrPayload || ''} rows={2}
            onChange={(e) => patch({ pix: { ...pix, qrPayload: e.target.value, showTile: true } })}
            placeholder="00020126…br.gov.bcb.pix…" className={inputCls} />
          {pix.qrPayload && !isLikelyPixPayload(pix.qrPayload) && (
            <p className="text-[11px] text-amber-700 mt-1">Esse código não parece um Pix copia e cola válido — confira antes de publicar.</p>
          )}
          {pixPayloadPreview && (
            <p className="text-[11px] text-emerald-700 mt-1 break-all">QR Pix pronto: {pixPayloadPreview.slice(0, 72)}…</p>
          )}
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-[#10253D] cursor-pointer">
          <input type="checkbox" checked={pix.showTile !== false && Boolean(pix.key || pix.qrPayload)}
            onChange={(e) => patch({ pix: { ...pix, showTile: e.target.checked } })} />
          Mostrar tile Pix no minisite
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>QR Code dinâmico (aba QR Codes)</label>
            <select
              value={theme.buttonQr?.qrCodeId ? String(theme.buttonQr.qrCodeId) : ''}
              onChange={(e) => {
                const item = qrItems.find((q) => q.id === Number(e.target.value));
                patch({
                  buttonQr: item
                    ? { qrCodeId: item.id, code: item.code || '', destinationUrl: item.destinationUrl, label: theme.buttonQr?.label || 'QR Code', showTile: true }
                    : { ...theme.buttonQr, qrCodeId: null, code: '', showTile: false },
                });
              }}
              className={inputCls}>
              <option value="">Nenhum</option>
              {qrItems.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
            </select>
            {qrItems.length === 0 && (
              <p className="text-[11px] text-slate-500 mt-1">Nenhum QR criado ainda — crie na aba QR Codes e ele aparece aqui.</p>
            )}
          </div>
          <div>
            <label className={labelCls}>Texto do botão QR</label>
            <input type="text" value={theme.buttonQr?.label || ''} placeholder="QR Code"
              onChange={(e) => patch({ buttonQr: { ...theme.buttonQr, label: e.target.value, showTile: true } })}
              className={inputCls} />
          </div>
        </div>
      </div>
    </div>
  );
}
