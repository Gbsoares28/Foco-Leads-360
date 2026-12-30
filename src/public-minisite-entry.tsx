import { useEffect, useState } from 'react';
import { MinisiteRenderer, type RenderableMinisite } from './components/MinisiteRenderer';
import { MinisiteErrorBoundary } from './components/MinisiteErrorBoundary';
import { buildPublicMinisitePath, buildPublicMinisiteUrl } from './lib/slug-utils';

type PublicMode = 'public' | 'demo';

export function PublicMinisiteEntry({ slug, mode }: { slug: string; mode: PublicMode }) {
  const [minisite, setMinisite] = useState<RenderableMinisite | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const visited = new Set<string>();

    async function load(currentSlug: string): Promise<{ minisite: RenderableMinisite; publicUrl?: string }> {
      const normalized = currentSlug.trim().toLowerCase();
      if (visited.has(normalized)) throw new Error('Ciclo de redirecionamento detectado para este endereço.');
      visited.add(normalized);
      const endpoint = mode === 'public'
        ? `/api/public/site/${encodeURIComponent(normalized)}`
        : `/api/public/minisite/${encodeURIComponent(normalized)}`;
      // The public page must always read the last snapshot created by
      // “Publicar/Republicar”. A forced browser cache could keep a previous
      // block (such as an old Instagram URL/icon) visible after publication.
      // The cache-busting version also protects against intermediary caches
      // that do not honor the API's no-store response header.
      const separator = endpoint.includes('?') ? '&' : '?';
      const response = await fetch(`${endpoint}${separator}published=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Minisite não encontrado ou não publicado.');

      if (mode === 'public' && data.redirect && data.targetSlug) {
        const target = String(data.targetSlug).trim().toLowerCase();
        const path = `${buildPublicMinisitePath(target)}${window.location.search || ''}`;
        if (`${window.location.pathname}${window.location.search}` !== path) {
          window.history.replaceState({}, '', path);
        }
        return load(target);
      }
      return data;
    }

    load(slug)
      .then((data) => {
        if (!active) return;
        setMinisite(data.minisite);
        const editableShare = ['negocio','pro'].includes(String((data.minisite.theme as any)?.planId || ''));
        document.title = editableShare && data.minisite.seo?.title ? data.minisite.seo.title : data.minisite.title;
        const setMeta = (selector: string, attr: string, value?: string) => { if (!value) return; let el = document.head.querySelector(selector); if (!el) { el = document.createElement('meta'); const [k, v] = selector.replace('meta[','').replace(']','').split('='); el.setAttribute(k, v.replace(/"/g,'')); document.head.appendChild(el); } el.setAttribute(attr, value); };
        setMeta('meta[property="og:title"]', 'content', document.title);
        setMeta('meta[property="og:description"]', 'content', editableShare ? data.minisite.seo?.description : undefined);
        setMeta('meta[property="og:image"]', 'content', editableShare && data.minisite.seo?.image ? data.minisite.seo.image : (data.minisite.theme as any)?.coverImage || (data.minisite.theme as any)?.logoImage);
        if (mode === 'public') {
          const canonicalHref = data.publicUrl || buildPublicMinisiteUrl(data.minisite.slug);
          let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
          if (!canonical) {
            canonical = document.createElement('link');
            canonical.rel = 'canonical';
            document.head.appendChild(canonical);
          }
          canonical.href = canonicalHref;
        }
      })
      .catch((reason) => active && setError(reason instanceof Error ? reason.message : 'Minisite não encontrado.'))
      .finally(() => active && setLoading(false));

    return () => { active = false; };
  }, [mode, slug]);

  if (loading) {
    return <div className="min-h-screen bg-[#F1F5F9] flex justify-center sm:py-6 sm:px-4"><div className="w-full max-w-[480px] min-h-screen bg-white animate-pulse" /></div>;
  }
  if (error || !minisite) {
    return <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-6"><main className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm"><p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">404 · Página indisponível</p><h1 className="text-lg font-bold text-[#10253D]">Minisite não encontrado ou não publicado</h1><p className="mt-2 text-sm text-slate-600">{error || 'O endereço solicitado não corresponde a um minisite ativo no momento.'}</p></main></div>;
  }
  return <div className="min-h-screen w-full flex justify-center sm:py-6 sm:px-4" style={{ backgroundColor: minisite.theme?.backgroundColor || '#FAF5ED' }}><main className="w-full max-w-[480px] min-h-screen sm:min-h-0 sm:rounded-3xl overflow-hidden flex flex-col"><MinisiteErrorBoundary><MinisiteRenderer minisite={minisite} publicPage /></MinisiteErrorBoundary></main></div>;
}
