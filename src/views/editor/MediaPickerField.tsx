import { useMemo, useState } from 'react';
import { Images, Play, X } from 'lucide-react';
import { ResilientImage } from '../../components/ResilientImage';
import type { MinisiteMediaPoolItem } from '../../lib/minisite-layout';

export interface MediaPickItem {
  url: string;
  kind: 'image' | 'video';
  posterUrl?: string;
  caption?: string;
  source: string;
}

/** Origem legível da mídia do acervo, pela URL/proveniência salva. */
export function mediaSourceLabel(item: MinisiteMediaPoolItem): string {
  const url = item.url || '';
  const origin = `${item.originUri || ''} ${item.permalink || ''}`;
  if (url.includes('/api/google/place-photo') || /google/i.test(origin)) return 'Google';
  if (/instagram/i.test(origin) || /cdninstagram|fbcdn/i.test(url)) return 'Instagram';
  if (url.includes('/uploads/')) return 'Enviado por você';
  if (/tiktok/i.test(origin)) return 'TikTok';
  if (/facebook/i.test(origin)) return 'Facebook';
  return 'Acervo da empresa';
}

/**
 * Campo de foto/vídeo com liberdade total: colar URL continua funcionando e,
 * ao clicar no campo (ou no botão), abre o acervo já carregado da empresa
 * (Instagram, Google e outras redes importadas) para escolher com um toque.
 * accept='image' mostra só fotos; 'video' só vídeos; 'both' os dois.
 */
export function MediaPickerField({
  value,
  onChange,
  onPick,
  onUrlCommit,
  images,
  videos,
  accept = 'image',
  placeholder,
  inputClassName,
  ariaLabel,
}: {
  value: string;
  onChange: (url: string) => void;
  /** Quando presente, recebe o item completo (ex.: capa aceita foto ou vídeo). */
  onPick?: (item: MediaPickItem) => void;
  /** URL colada confirmada (Enter ou sair do campo) — para campos de adicionar. */
  onUrlCommit?: (url: string) => void;
  images: MinisiteMediaPoolItem[];
  videos: MinisiteMediaPoolItem[];
  accept?: 'image' | 'video' | 'both';
  placeholder?: string;
  inputClassName?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'image' | 'video'>('all');

  const items = useMemo<MediaPickItem[]>(() => {
    const imgs: MediaPickItem[] =
      accept === 'video'
        ? []
        : images.map((img) => ({
            url: img.url,
            kind: 'image' as const,
            caption: img.caption,
            source: mediaSourceLabel(img),
          }));
    const vids: MediaPickItem[] =
      accept === 'image'
        ? []
        : videos.map((vid) => ({
            url: vid.url,
            kind: 'video' as const,
            posterUrl: vid.posterUrl,
            caption: vid.caption,
            source: mediaSourceLabel(vid),
          }));
    const seen = new Set<string>();
    return [...imgs, ...vids].filter((item) => {
      if (!item.url || seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    });
  }, [accept, images, videos]);

  const visibleItems = items.filter((item) => filter === 'all' || item.kind === filter);
  const photoCount = items.filter((i) => i.kind === 'image').length;
  const videoCount = items.filter((i) => i.kind === 'video').length;

  const pick = (item: MediaPickItem) => {
    if (onPick) onPick(item);
    else onChange(item.url);
    setOpen(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <input
          type="text"
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={(e) => onUrlCommit?.(e.target.value.trim())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onUrlCommit?.((e.target as HTMLInputElement).value.trim());
          }}
          placeholder={placeholder}
          className={
            inputClassName ||
            'flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-[#10253D]'
          }
        />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#10253D] cursor-pointer"
          title="Escolher das fotos e vídeos já carregados da empresa"
        >
          <Images className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Do acervo</span>
        </button>
      </div>

      {open && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-[#10253D]">
              {accept === 'image'
                ? `Fotos carregadas da empresa (${photoCount})`
                : accept === 'video'
                  ? `Vídeos carregados da empresa (${videoCount})`
                  : `Fotos e vídeos carregados da empresa (${photoCount} fotos · ${videoCount} vídeos)`}
            </p>
            <button
              type="button"
              aria-label="Fechar seletor de mídia"
              onClick={() => setOpen(false)}
              className="p-1 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {accept === 'both' && items.length > 0 && (
            <div className="flex gap-1.5">
              {(
                [
                  ['all', 'Tudo'],
                  ['image', 'Fotos'],
                  ['video', 'Vídeos'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                    filter === id
                      ? 'bg-[#10253D] text-white border-[#10253D]'
                      : 'bg-white text-[#10253D] border-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {visibleItems.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Nenhuma {accept === 'video' ? 'mídia de vídeo' : 'foto'} no acervo ainda. Atualize o
              acervo do perfil (Instagram/Google) na seção “Mídia do perfil” ou cole a URL acima.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-0.5">
              {visibleItems.map((item) => {
                const selected = item.url === value;
                return (
                  <button
                    key={`${item.kind}-${item.url}`}
                    type="button"
                    onClick={() => pick(item)}
                    title={`${item.source}${item.caption ? ` · ${item.caption}` : ''}`}
                    className={`relative rounded-lg overflow-hidden border-2 text-left cursor-pointer aspect-[4/5] bg-black/5 ${
                      selected ? 'border-[#1677F2]' : 'border-transparent hover:border-slate-300'
                    }`}
                  >
                    {item.kind === 'video' && !item.posterUrl ? (
                      <video
                        src={item.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <ResilientImage
                        src={item.kind === 'video' ? item.posterUrl || item.url : item.url}
                        alt={item.caption || ''}
                        variant="thumb"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    {item.kind === 'video' && (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="rounded-full bg-black/55 text-white p-1.5">
                          <Play className="w-3.5 h-3.5" fill="currentColor" />
                        </span>
                      </span>
                    )}
                    <span className="absolute bottom-0 inset-x-0 bg-black/55 text-white text-[9px] font-semibold px-1.5 py-0.5 truncate">
                      {item.source}
                      {selected ? ' · em uso' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-[10px] text-slate-500">
            Toque numa mídia para usar neste campo. Colar uma URL no campo acima também continua
            funcionando.
          </p>
        </div>
      )}
    </div>
  );
}
