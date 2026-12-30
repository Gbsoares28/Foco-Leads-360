/**
 * O HTML público do minisite (/:slug) é montado pelo backend Express
 * (AI Studio) para injetar título/OG do negócio, mas quem serve /assets/*
 * é a Vercel, com o build do front. Como os dois builds são separados,
 * os hashes dos bundles divergem: o HTML do backend apontava para um
 * /assets/index-<hash>.js inexistente na Vercel (404) e a página pública
 * ficava em branco. Esta função alinha as referências de script/css do
 * HTML do backend com as do index.html atual do front, preservando todo
 * o restante (título, metas OG, etc.).
 */
export function extractAssetRefs(html: string): { scripts: string[]; styles: string[] } {
  const scripts = [...html.matchAll(/<script[^>]+src="(\/assets\/[^"]+\.js)"[^>]*><\/script>/g)].map(
    (m) => m[0]
  );
  const styles = [...html.matchAll(/<link[^>]+href="(\/assets\/[^"]+\.css)"[^>]*>/g)].map(
    (m) => m[0]
  );
  return { scripts, styles };
}

export function alignMinisiteHtmlAssets(backendHtml: string, frontHtml: string): string {
  const front = extractAssetRefs(frontHtml);
  if (!front.scripts.length) return backendHtml;

  let html = backendHtml;
  // Remove as referências de bundle do build do backend.
  html = html.replace(/<script[^>]+src="\/assets\/[^"]+\.js"[^>]*><\/script>/g, '');
  html = html.replace(/<link[^>]+href="\/assets\/[^"]+\.css"[^>]*>/g, '');
  // Injeta as referências do build atual do front antes de </head>.
  const tags = [...front.scripts, ...front.styles].join('\n    ');
  if (html.includes('</head>')) {
    html = html.replace('</head>', `    ${tags}\n  </head>`);
  } else {
    html = `${tags}\n${html}`;
  }
  return html;
}
