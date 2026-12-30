import { alignMinisiteHtmlAssets } from '../src/lib/minisite-html-assets.js';

/**
 * Serve o HTML público do minisite (/:slug) preservando título/OG que o
 * backend injeta, mas com os assets do build atual do front na Vercel.
 * Sem isso, o HTML do backend (build do AI Studio) referencia um bundle
 * com hash que não existe na Vercel e a página abre em branco.
 */
const BACKEND_ORIGIN = 'https://foco-leads-360.ai.studio';

type Req = {
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  url?: string;
};
type Res = {
  status: (code: number) => Res;
  setHeader: (name: string, value: string) => void;
  send: (body: string) => void;
};

async function fetchText(url: string, timeoutMs = 8000): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'FocoLeads360-PublicHtml/1.0' },
      redirect: 'manual',
    });
    return { status: response.status, text: await response.text() };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: Req, res: Res) {
  const slugParam = req.query?.slug;
  const slug = (Array.isArray(slugParam) ? slugParam[0] : slugParam || '').trim().toLowerCase();
  const hostHeader = req.headers?.['x-forwarded-host'] || req.headers?.host;
  const host = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader) || 'linkfoco.vercel.app';
  const frontOrigin = `https://${host}`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=60, stale-while-revalidate=120');

  if (!/^[a-z0-9-]{3,64}$/.test(slug)) {
    const front = await fetchText(`${frontOrigin}/`).catch(() => null);
    return res.status(404).send(front?.text || 'Página não encontrada.');
  }

  // Preserva query de origem (?src=instagram etc.) ao consultar o backend.
  const incoming = new URL(req.url || '/', frontOrigin);
  incoming.searchParams.delete('slug');
  const qs = incoming.searchParams.toString();

  const [backend, front] = await Promise.all([
    fetchText(`${BACKEND_ORIGIN}/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`).catch(() => null),
    fetchText(`${frontOrigin}/`).catch(() => null),
  ]);

  if (!backend || !backend.text.includes('<html')) {
    // Backend indisponível: entrega o SPA do front, que mostra o estado
    // de erro/carregamento em vez de tela branca.
    if (front?.text) return res.status(200).send(front.text);
    return res.status(502).send('Minisite temporariamente indisponível. Tente novamente em instantes.');
  }

  const html = front?.text ? alignMinisiteHtmlAssets(backend.text, front.text) : backend.text;
  return res.status(backend.status === 404 ? 404 : 200).send(html);
}
