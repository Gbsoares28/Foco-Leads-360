import React from 'react';

export type SocialNetworkKey = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'whatsapp' | 'linkedin' | 'threads' | 'x' | 'pinterest' | 'spotify' | 'kwai';

/** Logo do Instagram com o gradiente oficial (SVG inline, sem imagem externa). */
export function InstagramLogo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  const gradientId = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#feda75" />
          <stop offset="35%" stopColor="#fa7e1e" />
          <stop offset="60%" stopColor="#d62976" />
          <stop offset="85%" stopColor="#962fbf" />
          <stop offset="100%" stopColor="#4f5bd5" />
        </linearGradient>
      </defs>
      <rect width="20" height="20" x="2" y="2" rx="5.5" ry="5.5" fill={`url(#${gradientId})`} />
      <circle cx="12" cy="12" r="4.2" fill="none" stroke="#fff" strokeWidth={1.9} />
      <circle cx="17.4" cy="6.6" r="1.35" fill="#fff" />
    </svg>
  );
}

/** Logo oficial do WhatsApp (SVG inline, sem imagem externa). */
export function WhatsAppLogo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413" />
    </svg>
  );
}

export function TikTokLogo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.04-.1z" />
    </svg>
  );
}

export function YouTubeLogo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.54 12 3.54 12 3.54s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.19 31.2 31.2 0 0 0 0 12a31.2 31.2 0 0 0 .5 5.81 3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14A31.2 31.2 0 0 0 24 12a31.2 31.2 0 0 0-.5-5.81zM9.75 15.62V8.38L16 12l-6.25 3.62z" />
    </svg>
  );
}

export function FacebookLogo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M13.5 22v-8.2h2.75l.41-3.2H13.5V8.56c0-.93.26-1.56 1.59-1.56h1.7V4.14c-.29-.04-1.31-.14-2.49-.14-2.46 0-4.15 1.5-4.15 4.26v2.34H7.35v3.2h2.8V22h3.35z" />
    </svg>
  );
}


function simpleLogo(path: string) {
  return function Logo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d={path} />
      </svg>
    );
  };
}
export const LinkedInLogo = simpleLogo('M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.55C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.72C24 .77 23.2 0 22.22 0z');
export const XLogo = simpleLogo('M18.9 2.1h3.68l-8.04 9.19L24 23.9h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 2.1h7.59l5.24 6.93L18.9 2.1zm-1.29 19.6h2.04L6.49 4.16H4.3l13.31 17.54z');
export const ThreadsLogo = simpleLogo('M12.19 2.1c3.14 0 5.9 1.15 7.92 3.28l-1.7 1.64c-1.62-1.73-3.73-2.62-6.2-2.62-4.6 0-7.72 3.24-7.72 7.6s3.12 7.6 7.72 7.6c2.15 0 4.03-.68 5.44-1.97l1.7 1.64c-1.84 1.68-4.33 2.63-7.14 2.63C6.02 21.9 2 17.85 2 12S6.02 2.1 12.19 2.1zm4.4 7.02c-.62-1.34-1.9-2.13-3.5-2.13-2.06 0-3.58 1.4-3.58 3.33 0 1.99 1.44 3.36 3.42 3.36 1.42 0 2.54-.72 3.04-1.92h-3.02V9.6h5.38c.05.35.08.72.08 1.1 0 3.9-2.42 6.5-5.94 6.5-3.66 0-6.36-2.6-6.36-6.18 0-3.65 2.8-6.28 6.62-6.28 2.58 0 4.6 1.28 5.55 3.5l-1.69.88z');
export const PinterestLogo = simpleLogo('M12 2C6.48 2 2 6.48 2 12c0 4.08 2.46 7.58 5.96 9.1-.08-.78-.16-1.97.03-2.82l1.2-5.06s-.3-.61-.3-1.51c0-1.42.82-2.47 1.84-2.47.87 0 1.29.65 1.29 1.43 0 .87-.56 2.18-.84 3.39-.24 1.01.5 1.83 1.5 1.83 1.8 0 3.19-1.9 3.19-4.64 0-2.43-1.74-4.12-4.24-4.12a4.4 4.4 0 0 0-4.58 4.41c0 .87.34 1.81.76 2.32.08.1.09.19.07.29l-.28 1.16c-.05.19-.15.23-.35.14-1.31-.61-2.13-2.53-2.13-4.07 0-3.31 2.41-6.36 6.94-6.36 3.64 0 6.47 2.6 6.47 6.07 0 3.62-2.28 6.54-5.45 6.54-1.06 0-2.07-.55-2.41-1.21l-.66 2.5c-.24.92-.88 2.07-1.31 2.77.98.3 2.03.47 3.11.47 5.52 0 10-4.48 10-10S17.52 2 12 2z');
export const SpotifyLogo = simpleLogo('M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zm5.12 15.86a.87.87 0 0 1-1.2.29c-3.28-2-7.4-2.46-12.26-1.35a.87.87 0 1 1-.4-1.7c5.32-1.22 9.86-.7 13.57 1.56.4.25.53.79.29 1.2zm1.6-3.56a1.09 1.09 0 0 1-1.5.36c-3.75-2.3-9.47-2.97-13.9-1.63a1.09 1.09 0 0 1-.63-2.08c5.07-1.54 11.36-.79 15.67 1.85.51.31.67 1 .36 1.5zm.13-3.7C14.4 6.95 7.06 6.65 2.83 7.94a1.31 1.31 0 1 1-.77-2.5c4.83-1.47 12.86-1.14 17.93 1.87a1.31 1.31 0 0 1-1.14 2.29z');
export const KwaiLogo = simpleLogo('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2.2 5.2v9.6l8-4.8-8-4.8z');

export function renderSocialBrandLogo(
  network: SocialNetworkKey | string,
  className = 'w-4 h-4 shrink-0'
) {
  switch (network) {
    case 'whatsapp':
    case 'botao_whatsapp':
      return <WhatsAppLogo className={className} />;
    case 'instagram':
    case 'botao_instagram':
      return <InstagramLogo className={className} />;
    case 'tiktok':
    case 'botao_tiktok':
      return <TikTokLogo className={className} />;
    case 'youtube':
    case 'botao_youtube':
      return <YouTubeLogo className={className} />;
    case 'facebook':
    case 'botao_facebook':
      return <FacebookLogo className={className} />;
    case 'linkedin':
      return <LinkedInLogo className={className} />;
    case 'threads':
      return <ThreadsLogo className={className} />;
    case 'x':
      return <XLogo className={className} />;
    case 'pinterest':
      return <PinterestLogo className={className} />;
    case 'spotify':
      return <SpotifyLogo className={className} />;
    case 'kwai':
      return <KwaiLogo className={className} />;
    default:
      return null;
  }
}

export function normalizeSocialUrl(network: SocialNetworkKey, rawValue: string): string {
  const val = rawValue.trim();
  if (!val) return '#';
  if (/^https?:\/\//i.test(val)) return val;
  if (/^(www\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.com)\//i.test(val)) {
    return `https://${val}`;
  }
  const handle = val.replace(/^@+/, '').replace(/^\/+/, '');
  if (!handle) return '#';
  switch (network) {
    case 'whatsapp':
      return `https://wa.me/${handle.replace(/\D/g, '')}`;
    case 'instagram':
      return `https://instagram.com/${handle}`;
    case 'tiktok':
      return `https://tiktok.com/@${handle}`;
    case 'youtube':
      return handle.startsWith('channel/') || handle.startsWith('c/')
        ? `https://youtube.com/${handle}`
        : `https://youtube.com/@${handle}`;
    case 'facebook':
      return `https://facebook.com/${handle}`;
    case 'linkedin':
      return `https://linkedin.com/in/${handle}`;
    case 'threads':
      return `https://threads.net/@${handle}`;
    case 'x':
      return `https://x.com/${handle}`;
    case 'pinterest':
      return `https://pinterest.com/${handle}`;
    case 'spotify':
      return `https://open.spotify.com/artist/${handle}`;
    case 'kwai':
      return `https://kwai.com/@${handle}`;
  }
}
