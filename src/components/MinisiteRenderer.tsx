import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Baby,
  Calendar,
  Camera,
  Car,
  Check,
  Clapperboard,
  Clock,
  Copy,
  Dumbbell,
  ExternalLink,
  Globe,
  GraduationCap,
  Hammer,
  HeartPulse,
  LayoutGrid,
  Link2,
  MapPin,
  Navigation,
  PawPrint,
  PenTool,
  Phone,
  QrCode,
  Scale,
  Scissors,
  Send,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Utensils,
  UtensilsCrossed,
  Wifi,
  X,
  Mail,
  Image as ImageIcon,
  Play,
  Heart,
  Gift,
  Tag,
  Menu,
  Diamond,
} from 'lucide-react';
import {
  FONT_STYLE_OPTIONS,
  getRelativeLuminance,
  mixHexColors,
  pickReadableTextColor,
  resolveCreditUrl,
  type GalleryPhotoItem,
  type GoogleReviewItem,
  type MinisiteBlockData,
  type MinisiteTheme,
  type VideoItem,
} from '../lib/minisite-types';
import { groupWeekdayHours } from '../lib/minisite-builder';
import {
  buildQuickTiles,
  buildScheduleDayOptions,
  buildScheduleMessage,
  computeOpenStatus,
  displayFontForSegment,
  GALLERY_SECTION_SUBTITLE,
  GALLERY_SECTION_TITLE,
  nicheForBusiness,
  buildMinisiteMediaPools,
  resolveButtonLabels,
  resolveMinisiteMedia,
  resolveServicesSubtitle,
  resolveVideosSubtitle,
  resolveVideosTitle,
  selectGoogleReviews,
  showRatingAverage,
  onlyFiveStars,
  tileIconPalette,
  servicesTileLabel,
  splitBrandTitle,
  tileIconKeyFor,
  withWhatsappMessage,
  type QuickTileKind,
} from '../lib/minisite-layout';
import { validateCommercialLink, validateWhatsappUrl } from '../lib/social-profile';
import { ResilientImage } from './ResilientImage';
import {
  FacebookLogo,
  InstagramLogo,
  KwaiLogo,
  LinkedInLogo,
  normalizeSocialUrl,
  PinterestLogo,
  renderSocialBrandLogo,
  SpotifyLogo,
  ThreadsLogo,
  TikTokLogo,
  WhatsAppLogo,
  XLogo,
  YouTubeLogo,
  type SocialNetworkKey,
} from './SocialIcons';
import { resolvePixPayload } from '../lib/pix-brcode';
import QRCode from 'qrcode';
import { buildCatalogOrderMessage, buildContactWhatsappMessage, clampToPlan, planFeatures, resolveBadge, safeTypographyStyle, TYPOGRAPHY_ROLES } from '../lib/plans';
import { computeHoursStatus, isUsableHours, resolveBusinessHours } from '../lib/business-hours';
import { resolveSectionTexts } from '../lib/section-texts';
import { PlaceMap } from './PlaceMap';

export interface RenderableMinisite {
  id?: number;
  title: string;
  slug: string;
  status?: string;
  templateId?: string;
  theme: MinisiteTheme;
  seo?: {
    title?: string;
    description?: string;
    noIndex?: boolean;
    image?: string;
  };
  business: {
    name?: string;
    category?: string;
    address?: string;
    phone?: string;
    whatsapp?: string;
    website?: string;
    instagram?: string;
    googleMapsUrl?: string | null;
  };
  blocks: MinisiteBlockData[];
}

const WHATSAPP_GREEN = '#1FA855';

function isDarkHex(hex?: string): boolean {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return false;
  return getRelativeLuminance(hex) < 0.35;
}

function getResolvedFontStack(fontFamily?: string) {
  if (!fontFamily) return undefined;
  const found = FONT_STYLE_OPTIONS.find(
    (f) =>
      f.id.toLowerCase() === fontFamily.toLowerCase() ||
      f.label.toLowerCase() === fontFamily.toLowerCase()
  );
  return found ? found.cssValue : `'${fontFamily}', sans-serif`;
}

/**
 * Bloco "QR codes dinâmicos": QR criado na aba QR Codes anexado ao
 * minisite. O código aponta para /q/:code (redirect com contagem de
 * leituras); o destino pode mudar sem trocar o código impresso/exibido.
 */
function DynamicQrBlock({
  code,
  title,
  description,
  label,
  cardStyle,
  textColor,
  mutedTextColor,
  primaryColor,
  buttonTextColor,
}: {
  code: string;
  title: string;
  description: string;
  label: string;
  cardStyle: React.CSSProperties;
  textColor: string;
  mutedTextColor: string;
  primaryColor: string;
  buttonTextColor: string;
}) {
  const [qrImage, setQrImage] = useState('');
  const href = code ? `/q/${code}` : '';
  useEffect(() => {
    let cancelled = false;
    if (!code) {
      setQrImage('');
      return;
    }
    const absolute =
      typeof window !== 'undefined' ? `${window.location.origin}/q/${code}` : `/q/${code}`;
    QRCode.toDataURL(absolute, { width: 360, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrImage(url);
      })
      .catch(() => {
        if (!cancelled) setQrImage('');
      });
    return () => {
      cancelled = true;
    };
  }, [code]);
  if (!code) return null;
  return (
    <div className="rounded-[24px] p-5 text-center" style={cardStyle}>
      <div
        className="flex items-center justify-center gap-2 text-base font-extrabold"
        style={{ color: textColor }}
      >
        <QrCode className="w-5 h-5" style={{ color: primaryColor }} />
        {title || 'Aponte a câmera'}
      </div>
      {description && (
        <p className="mt-1 text-sm" style={{ color: mutedTextColor }}>
          {description}
        </p>
      )}
      {qrImage && (
        <img
          src={qrImage}
          alt={label ? `QR Code dinâmico ${label}` : 'QR Code dinâmico'}
          className="mx-auto mt-4 w-52 h-52 rounded-2xl bg-white p-2"
        />
      )}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-extrabold"
        style={{ backgroundColor: primaryColor, color: buttonTextColor }}
      >
        <QrCode className="w-4 h-4" />
        {label || 'Abrir pelo QR Code'}
      </a>
    </div>
  );
}

function renderLinkIcon(iconName?: string) {
  switch (iconName) {
    case 'whatsapp':
      return <WhatsAppLogo className="w-4 h-4 shrink-0" />;
    case 'instagram':
      return <InstagramLogo className="w-4 h-4 shrink-0" />;
    case 'tiktok':
      return <TikTokLogo className="w-4 h-4 shrink-0" />;
    case 'youtube':
      return <YouTubeLogo className="w-4 h-4 shrink-0" />;
    case 'facebook':
      return <FacebookLogo className="w-4 h-4 shrink-0" />;
    case 'globe':
      return <Globe className="w-4 h-4 shrink-0" />;
    case 'calendar':
      return <Calendar className="w-4 h-4 shrink-0" />;
    case 'shopping_bag':
      return <ShoppingBag className="w-4 h-4 shrink-0" />;
    case 'utensils':
      return <Utensils className="w-4 h-4 shrink-0" />;
    case 'services':
    case 'servicos':
      return <Sparkles className="w-4 h-4 shrink-0" />;
    case 'videos':
      return <Clapperboard className="w-4 h-4 shrink-0" />;
    case 'gallery':
    case 'galeria':
    case 'fotos':
      return <Camera className="w-4 h-4 shrink-0" />;
    default:
      return <Link2 className="w-4 h-4 shrink-0" />;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function SectionHeader({
  eyebrow,
  title,
  subtitle,
  titleAccent,
  primaryColor,
  textColor,
  mutedTextColor,
  displayFontStack,
  onPrev,
  onNext,
  editTargetPrefix,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  titleAccent?: string;
  primaryColor: string;
  textColor: string;
  mutedTextColor: string;
  displayFontStack: string;
  onPrev?: () => void;
  onNext?: () => void;
  /** No editor, cada linha do cabeçalho aponta para o seu campo de texto. */
  editTargetPrefix?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div
          data-edit-target={editTargetPrefix ? `${editTargetPrefix}:eyebrow` : undefined}
          className="text-[11px] font-extrabold uppercase tracking-[0.18em]"
          style={{ color: primaryColor }}
        >
          {eyebrow}
        </div>
        <h2
          data-edit-target={editTargetPrefix ? `${editTargetPrefix}:title` : undefined}
          data-typo="sectionTitle" className="mt-1 text-[28px] leading-[1.05] font-extrabold tracking-tight"
          style={{ color: textColor, fontFamily: displayFontStack }}
        >
          {title}
          {titleAccent ? (
            <>
              {' '}
              <span style={{ color: primaryColor }}>{titleAccent}</span>
            </>
          ) : null}
        </h2>
        {subtitle ? (
          <p data-edit-target={editTargetPrefix ? `${editTargetPrefix}:subtitle` : undefined} data-typo="sectionSubtitle" className="mt-1.5 text-sm leading-relaxed" style={{ color: mutedTextColor }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {onPrev && onNext ? (
        <div className="flex gap-2 shrink-0 pt-1">
          <button
            type="button"
            aria-label="Anterior"
            onClick={onPrev}
            className="w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer"
            style={{ borderColor: `${primaryColor}55`, color: primaryColor }}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Próximo"
            onClick={onNext}
            className="w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer"
            style={{ borderColor: `${primaryColor}55`, color: primaryColor }}
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function scrollCarousel(ref: React.RefObject<HTMLDivElement | null>, direction: 1 | -1) {
  const el = ref.current;
  if (!el) return;
  el.scrollBy({ left: direction * Math.round(el.clientWidth * 0.82), behavior: 'smooth' });
}

function AutoplayVideo({
  src,
  poster,
  label,
  className,
  reducedMotion,
}: {
  src: string;
  poster?: string;
  label: string;
  className: string;
  reducedMotion: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || reducedMotion) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            void video.play().catch(() => undefined);
          } else {
            video.pause();
          }
        }
      },
      { threshold: 0.35 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [reducedMotion]);
  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster || undefined}
      autoPlay={!reducedMotion}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={label}
      className={className}
    />
  );
}

interface LightboxState {
  images: Array<{ url: string; caption?: string }>;
  index: number;
}

export function MinisiteRenderer({
  minisite,
  compact = false,
  publicPage = false,
  onEditTarget,
}: {
  minisite: RenderableMinisite;
  compact?: boolean;
  publicPage?: boolean;
  /**
   * Modo editor (pré-visualização de construção/publicação): clicar num
   * elemento chama onEditTarget com o alvo (ex.: 'cover', 'logo',
   * 'block:produto_servico:0:name', 'tiles:whatsapp', 'credit') em vez de
   * seguir links/botões. Ausente no minisite público — visual intacto.
   */
  onEditTarget?: (target: string) => void;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [formState, setFormState] = useState({ name: '', phone: '', service: '', message: '' });
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDay, setScheduleDay] = useState(0);
  const [scheduleTime, setScheduleTime] = useState('');
  const [pixQrImage, setPixQrImage] = useState('');
  const [catalogSelection, setCatalogSelection] = useState<Record<string, number>>({});
  const [scheduleName, setScheduleName] = useState('');
  const servicesRef = useRef<HTMLDivElement | null>(null);
  const videosRef = useRef<HTMLDivElement | null>(null);
  const galleryRef = useRef<HTMLDivElement | null>(null);
  const reviewsRef = useRef<HTMLDivElement | null>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement | null>(null);
  const scheduleCloseRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (lightbox) lightboxCloseRef.current?.focus();
  }, [lightbox]);
  useEffect(() => {
    if (scheduleOpen) scheduleCloseRef.current?.focus();
  }, [scheduleOpen]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightbox(null);
        setScheduleOpen(false);
      }
      if (lightbox && event.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : prev
        );
      }
      if (lightbox && event.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
            : prev
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const theme: MinisiteTheme = minisite.theme || {};
  const primaryColor = theme.primaryColor || '#C2410C';
  const secondaryColor = theme.secondaryColor || '#FACC15';
  const backgroundColor = theme.backgroundColor || '#FAF5ED';
  const surfaceColor = theme.surfaceColor || '#FFFFFF';
  const darkTheme = isDarkHex(backgroundColor);
  const textColor = theme.textColor || (darkTheme ? '#F8FAFC' : '#1E1B18');
  const buttonTextColor = theme.buttonTextColor || pickReadableTextColor(primaryColor);
  const mutedTextColor = darkTheme ? 'rgba(248,250,252,0.72)' : '#64748B';
  const borderColor = darkTheme ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.10)';
  const serviceCardBg =
    theme.serviceCardBg && /^#[0-9a-fA-F]{6}$/.test(theme.serviceCardBg)
      ? theme.serviceCardBg
      : mixHexColors(surfaceColor, primaryColor, darkTheme ? 0.16 : 0.14);
  const cardStyle: React.CSSProperties = {
    backgroundColor: surfaceColor,
    borderColor,
    borderWidth: 1,
    borderStyle: 'solid',
    boxShadow: darkTheme ? '0 10px 28px rgba(0,0,0,0.35)' : '0 8px 24px rgba(15,23,42,0.07)',
  };
  const displayFont = displayFontForSegment(
    `${minisite.business?.category || ''} ${minisite.templateId || ''}`
  );
  const bodyFontStack = getResolvedFontStack(theme.fontFamily) || "'Plus Jakarta Sans', system-ui, sans-serif";
  const features = planFeatures(theme.planId);
  const typoCss = TYPOGRAPHY_ROLES.map(([role]) => {
    const raw = theme.typography?.[role]; if (!raw) return '';
    const t = safeTypographyStyle(raw); const sel = `.ms-root [data-typo="${role}"]`;
    const rules: string[] = [];
    if (t.fontFamily) rules.push(`font-family:${getResolvedFontStack(t.fontFamily)} !important`);
    if (t.color) rules.push(`color:${t.color} !important`);
    if (t.weight) rules.push(`font-weight:${t.weight} !important`);
    if (t.sizeScale !== 1) rules.push(`font-size:calc(1em * ${t.sizeScale}) !important`);
    return rules.length ? `${sel}{${rules.join(';')}}` : '';
  }).join('\n');
  const trackMetric = (target: string, label: string, eventType = 'click') => {
    if (!publicPage || !minisite.slug) return;
    const payload = JSON.stringify({ eventType, target, label });
    try {
      if (navigator.sendBeacon) navigator.sendBeacon(`/api/public/site/${encodeURIComponent(minisite.slug)}/events`, new Blob([payload], { type: 'application/json' }));
      else void fetch(`/api/public/site/${encodeURIComponent(minisite.slug)}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true });
    } catch { /* métrica nunca quebra o site */ }
  };
  const editMode = Boolean(onEditTarget);
  const onRootClickCapture = (event: React.MouseEvent) => {
    if (!onEditTarget) return;
    const el = (event.target as HTMLElement).closest('[data-edit-target]') as HTMLElement | null;
    if (!el?.dataset.editTarget) return;
    event.preventDefault();
    event.stopPropagation();
    onEditTarget(el.dataset.editTarget);
  };
  const onRootClick = (event: React.MouseEvent) => {
    const el = (event.target as HTMLElement).closest('a,button') as HTMLElement | null;
    if (!el || el.dataset.metricSkip) return;
    const label = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const href = el.getAttribute('href') || '';
    const target = el.dataset.metricTarget || (href.includes('wa.me') ? 'whatsapp' : href.includes('instagram') ? 'instagram' : href.startsWith('#') ? href.slice(1) : el.tagName.toLowerCase());
    trackMetric(target, label || target);
  };

  const blocks = useMemo(
    () => [...(minisite.blocks || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [minisite.blocks]
  );
  const visible = blocks.filter((b) => b.visible !== false);
  const coverBlock = visible.find((b) => b.blockType === 'capa');
  const coverImage = theme.coverImage || String(coverBlock?.content?.image || '');
  // Acervo compartilhado com o seletor do editor (mesma ordem/priorização),
  // para o publicado ser exatamente o que o editor mostra selecionado.
  const videosBlock = visible.find((b) => b.blockType === 'videos');
  const galleryBlock = visible.find((b) => b.blockType === 'galeria');
  const { videoPool, imagePool: galleryPool } = buildMinisiteMediaPools({
    blocks: visible,
    mediaPool: theme.mediaPool,
  });
  const videoItems = videoPool as VideoItem[];
  const explicitCoverVideo = theme.coverVideo || String(coverBlock?.content?.video || '');
  const coverVideo = explicitCoverVideo || videoItems[0]?.url || '';
  const logoImage = theme.logoImage || '';
  const heroTitle =
    minisite.title || String(coverBlock?.content?.title || minisite.business?.name || 'Empresa');
  const heroSubtitle = String(
    coverBlock?.content?.subtitle || minisite.business?.category || ''
  ).trim();
  const coverImageFit =
    theme.coverImageFit === 'contain' || coverBlock?.content?.imageFit === 'contain'
      ? 'contain'
      : 'cover';
  const titleLines = splitBrandTitle(heroTitle);

  const whatsappBlock = visible.find((b) => b.blockType === 'whatsapp');
  const rawWhatsappDigits = String(
    minisite.business?.whatsapp || whatsappBlock?.content?.phone || minisite.business?.phone || ''
  ).replace(/\D/g, '');
  const whatsappDefaultMessage = String(
    theme.whatsappDefaultMessage ||
      whatsappBlock?.content?.message ||
      `Olá! Vim pelo minisite de ${heroTitle}.`
  );
  const exactWhatsappUrl = validateWhatsappUrl(String(whatsappBlock?.content?.url || ''))?.url;
  const whatsappHref =
    exactWhatsappUrl ||
    (rawWhatsappDigits
      ? `https://wa.me/${rawWhatsappDigits}?text=${encodeURIComponent(whatsappDefaultMessage)}`
      : null);
  const whatsappLabel = String(whatsappBlock?.content?.label || 'Chamar no WhatsApp');

  const instagramBlock = visible.find((b) => b.blockType === 'botao_instagram');
  const redesBlock = visible.find((b) => b.blockType === 'redes_sociais');
  const instagramRaw = String(
    instagramBlock?.content?.url ||
      redesBlock?.content?.instagram ||
      minisite.business?.instagram ||
      ''
  ).trim();
  const instagramUrl = instagramRaw ? normalizeSocialUrl('instagram', instagramRaw) : '';
  const websiteRaw = String(redesBlock?.content?.website || minisite.business?.website || '').trim();
  const websiteUrl = validateCommercialLink(
    websiteRaw.startsWith('http') ? websiteRaw : websiteRaw ? `https://${websiteRaw}` : ''
  );

  const reviewsBlock = visible.find((b) => b.blockType === 'avaliacoes');
  const googleReviewsBlock = visible.find((b) => b.blockType === 'avaliacoes_google');
  const rating =
    typeof reviewsBlock?.content?.rating === 'number'
      ? (reviewsBlock.content.rating as number)
      : typeof googleReviewsBlock?.content?.rating === 'number'
        ? (googleReviewsBlock.content.rating as number)
        : null;
  const userRatingCount =
    typeof reviewsBlock?.content?.userRatingCount === 'number'
      ? (reviewsBlock.content.userRatingCount as number)
      : typeof googleReviewsBlock?.content?.userRatingCount === 'number'
        ? (googleReviewsBlock.content.userRatingCount as number)
        : null;
  const reviewsUri = String(
    reviewsBlock?.content?.reviewsUri ||
      googleReviewsBlock?.content?.reviewsUri ||
      minisite.business?.googleMapsUrl ||
      ''
  );
  const allReviewItems: GoogleReviewItem[] = Array.isArray(reviewsBlock?.content?.reviews)
    ? (reviewsBlock!.content.reviews as GoogleReviewItem[])
    : Array.isArray(googleReviewsBlock?.content?.reviews)
      ? (googleReviewsBlock!.content.reviews as GoogleReviewItem[])
      : [];
  // Controle total do operador: quais avaliações mostrar e se a média
  // geral aparece (desligada = só as avaliações, sem "4,6" em lugar nenhum).
  const reviewsControlContent =
    reviewsBlock?.content?.showRatingAverage !== undefined ||
    reviewsBlock?.content?.onlyFiveStars !== undefined ||
    Array.isArray(reviewsBlock?.content?.selectedReviewKeys)
      ? reviewsBlock?.content
      : googleReviewsBlock?.content;
  const showAverage = showRatingAverage(reviewsControlContent);
  const selectedReviewKeys = Array.isArray(reviewsControlContent?.selectedReviewKeys)
    ? (reviewsControlContent!.selectedReviewKeys as string[])
    : undefined;
  const reviewItems = selectGoogleReviews(allReviewItems, selectedReviewKeys, onlyFiveStars(reviewsControlContent));

  const hoursBlock = visible.find((b) => b.blockType === 'horarios');
  const weekdayDescriptions: string[] = Array.isArray(hoursBlock?.content?.weekdayDescriptions)
    ? (hoursBlock!.content.weekdayDescriptions as string[])
    : [];
  const businessHours = resolveBusinessHours(theme, blocks);
  const hoursStatus = computeHoursStatus(businessHours);
  const showTopHours = Boolean(businessHours && businessHours.enabled !== false && isUsableHours(businessHours));
  const openStatus = computeOpenStatus(weekdayDescriptions);
  const openPill = !showTopHours
    ? ''
    : hoursStatus.isOpen !== null
      ? hoursStatus.label
      : theme.showOpenBadge && theme.openBadgeText
        ? theme.openBadgeText
        : '';

  const addressBlock = visible.find(
    (b) => b.blockType === 'endereco_mapa' || b.blockType === 'endereco'
  );
  const directionsBlock = visible.find((b) => b.blockType === 'como_chegar');
  const address = String(addressBlock?.content?.address || minisite.business?.address || '').trim();
  const directionsUrl = String(
    directionsBlock?.content?.directionsUri ||
      addressBlock?.content?.directionsUri ||
      addressBlock?.content?.mapsUrl ||
      minisite.business?.googleMapsUrl ||
      (address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
        : '')
  );
  const phoneRaw = String(addressBlock?.content?.phone || minisite.business?.phone || '').trim();
  const phoneHref = phoneRaw ? `tel:${phoneRaw.replace(/\D/g, '')}` : '';

  const serviceBlocks = visible.filter((b) => b.blockType === 'produto_servico');
  const servicesListBlock = visible.find((b) => b.blockType === 'servicos');
  const servicesFromList = Array.isArray(servicesListBlock?.content?.items)
    ? (servicesListBlock!.content.items as Array<Record<string, unknown>>)
    : [];
  const services = [
    ...serviceBlocks.map((b) => ({
      name: String(b.content?.name || 'Serviço'),
      description: String(b.content?.description || ''),
      price: String(b.content?.price || ''),
      duration: String(b.content?.duration || ''),
      image: String(b.content?.image || ''), badge: String(b.content?.badge || ''), badgeColor: String(b.content?.badgeColor || ''),
    })),
    ...servicesFromList.map((item) => ({
      name: String(item.name || 'Serviço'),
      description: String(item.description || ''),
      price: String(item.price || ''),
      duration: String(item.duration || ''),
      image: String(item.image || ''), badge: String(item.badge || ''), badgeColor: String(item.badgeColor || ''),
    })),
  ].filter((svc) => svc.name.trim());
  const sectionTitleBlock = visible.find((b) => b.blockType === 'titulo_secao');
  const textBlocks = visible.filter(
    (b) => b.blockType === 'texto' && String(b.content?.body || '').trim()
  );

  // Mídia das seções pela mesma resolução do editor: seleção manual exata
  // (ordem e itens), automática sem repetir entre Serviços/Vídeos do perfil
  // e sem o vídeo da capa — salvo seleção manual dele.
  const {
    serviceVideos,
    profileVideos,
    galleryImages: resolvedGalleryImages,
  } = resolveMinisiteMedia({
    videoPool,
    imagePool: galleryPool,
    serviceCount: services.length,
    selection: theme.mediaSelection,
    coverVideoUrl: explicitCoverVideo,
  });
  const galleryImages = resolvedGalleryImages as GalleryPhotoItem[];

  const imagePool = [
    ...galleryImages.map((img) => img.url),
    ...services.map((svc) => svc.image).filter(Boolean),
    ...videoItems.map((v) => v.posterUrl || '').filter(Boolean),
    coverImage,
    logoImage,
  ].filter(Boolean);

  const whatsappOnlyContact = Boolean(
    whatsappHref && !instagramUrl && !websiteUrl && !address && rating === null
  );
  const businessDisplayName = String(minisite.business?.name || heroTitle || '').trim();
  const buttonLabels = resolveButtonLabels({
    businessName: businessDisplayName,
    category: `${minisite.business?.category || ''} ${minisite.templateId || ''}`,
    shortName: theme.shortName,
    overrides: theme.buttonLabels,
    whatsappOnlyContact,
    storedWhatsappLabel: whatsappLabel,
  });
  const primaryLabel = buttonLabels.primary;
  const fallbackPrimary = instagramUrl
    ? { label: buttonLabels.instagram, href: instagramUrl }
    : websiteUrl
      ? { label: 'Visitar site', href: websiteUrl }
      : phoneHref
        ? { label: 'Ligar agora', href: phoneHref }
        : directionsUrl
          ? { label: 'Como chegar', href: directionsUrl }
          : null;

  const businessNiche = nicheForBusiness(
    `${minisite.business?.category || ''} ${minisite.templateId || ''}`,
    businessDisplayName
  );
  const whatsappDigitsLocal = rawWhatsappDigits.startsWith('55')
    ? rawWhatsappDigits.slice(2)
    : rawWhatsappDigits;
  const whatsappSublabel =
    whatsappDigitsLocal.length >= 10
      ? `(${whatsappDigitsLocal.slice(0, 2)}) ${whatsappDigitsLocal.slice(2, -4)}-${whatsappDigitsLocal.slice(-4)}`
      : '';
  const instagramHandle = instagramRaw.includes('@')
    ? instagramRaw.slice(instagramRaw.indexOf('@')).split(/[\s/?#]/)[0]
    : instagramUrl
      ? `@${instagramUrl.replace(/\/+$/, '').split('/').pop() || ''}`
      : '';
  const tiles = buildQuickTiles({
    whatsappHref,
    instagramUrl,
    directionsUrl,
    reviewsUrl: reviewsUri,
    hasRating: rating !== null || reviewItems.length > 0,
    hasHours: weekdayDescriptions.length > 0,
    hasServices: services.length > 0,
    hasVideos: profileVideos.length > 0,
    hasGallery: galleryImages.length > 0,
    images: imagePool,
    servicesLabel: servicesTileLabel(businessNiche),
    socialLinks: theme.socialLinks || [],
    hasPix: Boolean(resolvePixPayload(theme.pix) && theme.pix?.showTile !== false),
    qrHref: theme.buttonQr?.showTile
      ? theme.buttonQr.code
        ? `/q/${theme.buttonQr.code}`
        : theme.buttonQr.destinationUrl || ''
      : '',
    qrLabel: theme.buttonQr?.label,
    labels: theme.tileCustomization?.labels,
    hidden: theme.tileCustomization?.hidden,
    sublabelOverrides: theme.tileCustomization?.sublabels,
    sublabels: {
      whatsapp: whatsappSublabel,
      instagram: instagramHandle,
      directions: address.split(',').slice(0, 2).join(',').trim(),
      reviews:
        showAverage && rating !== null
          ? `${rating.toFixed(1).replace('.', ',')} no Google`
          : userRatingCount
            ? `${userRatingCount} avaliações`
            : reviewItems.length > 0
              ? 'Avaliações de clientes'
              : '',
      hours: openStatus.label || weekdayDescriptions[0]?.split(':').slice(1).join(':').trim() || '',
      services: services.length > 0 ? `${services.length} opções` : '',
      videos: profileVideos.length > 0 ? `${profileVideos.length} vídeos` : '',
      gallery: galleryImages.length > 0 ? `${galleryImages.length} fotos` : '',
    },
  });

  const sectionTexts = resolveSectionTexts(theme.sectionTexts, {
    name: heroTitle,
    category: minisite.business?.category || minisite.templateId || '',
    description: heroSubtitle,
    services: services.map((svc) => svc.name),
    features: [
      ...(visible.some((b) => b.blockType === 'catalogo') ? ['cardápio', 'catálogo'] : []),
      ...(visible.some((b) => b.blockType === 'agendamento') ? ['agendamento'] : []),
      ...(directionsUrl ? ['rota'] : []),
    ],
  });
  const consumed = new Set<MinisiteBlockData>(
    [
      coverBlock,
      whatsappBlock,
      instagramBlock,
      reviewsBlock,
      googleReviewsBlock,
      hoursBlock,
      addressBlock,
      directionsBlock,
      galleryBlock,
      videosBlock,
      servicesListBlock,
      sectionTitleBlock,
      ...serviceBlocks,
      ...textBlocks,
    ].filter(Boolean) as MinisiteBlockData[]
  );
  const extraBlocks = visible.filter((b) => !consumed.has(b));

  const scheduleDays = useMemo(
    () => buildScheduleDayOptions(weekdayDescriptions, new Date(), 7),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekdayDescriptions.join('|')]
  );
  const selectedDay = scheduleDays[scheduleDay] || scheduleDays[0];
  const scheduleMessage =
    selectedDay && scheduleName.trim() && scheduleTime.trim()
      ? buildScheduleMessage({
          brandName: heroTitle,
          customerName: scheduleName,
          dayLabel: selectedDay.label,
          dateLabel: selectedDay.dateLabel,
          timeLabel: scheduleTime,
        })
      : '';
  const scheduleHref =
    whatsappHref && scheduleMessage ? withWhatsappMessage(whatsappHref, scheduleMessage) : null;

  const handleCopy = (id: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const heroBadges: string[] = [];
  if (showAverage && rating !== null) {
    heroBadges.push(
      `${rating.toFixed(1).replace('.', ',')} no Google${userRatingCount ? ` · ${userRatingCount} avaliações` : ''}`
    );
  }
  if (minisite.business?.category) heroBadges.push(minisite.business.category);
  if (instagramUrl && instagramRaw.includes('@')) heroBadges.push(instagramRaw);

  const primaryButton = (className: string, label = primaryLabel) =>
    whatsappHref && !whatsappOnlyContact ? (
      <button
        type="button"
        onClick={() => setScheduleOpen(true)}
        className={className}
        style={{ backgroundColor: primaryColor, color: buttonTextColor }}
      >
        <Calendar className="w-4 h-4 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
    ) : whatsappHref ? (
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        style={{ backgroundColor: primaryColor, color: buttonTextColor }}
      >
        <WhatsAppLogo className="w-4 h-4 shrink-0" />
        <span className="truncate">{label}</span>
      </a>
    ) : fallbackPrimary ? (
      <a
        href={fallbackPrimary.href}
        target={fallbackPrimary.href.startsWith('tel:') ? undefined : '_blank'}
        rel="noopener noreferrer"
        className={className}
        style={{ backgroundColor: primaryColor, color: buttonTextColor }}
      >
        <span className="truncate">{fallbackPrimary.label}</span>
      </a>
    ) : null;

  const whatsappButton = (className: string, label = 'Chamar no WhatsApp') =>
    whatsappHref && !whatsappOnlyContact ? (
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        style={{ backgroundColor: WHATSAPP_GREEN, color: '#FFFFFF' }}
      >
        <WhatsAppLogo className="w-4 h-4 shrink-0" />
        <span className="truncate">{label}</span>
      </a>
    ) : null;

  // Tile limpo: só ícone correspondente + palavra completa abaixo.
  // Estilo e ícone são customizáveis no editor (banco de ícones); sem
  // ajuste manual, o sistema escolhe por nicho/rede/paleta (IA primeiro).
  const pixPayload = resolvePixPayload(theme.pix);
  useEffect(() => {
    let cancelled = false;
    if (!pixPayload) { setPixQrImage(''); return; }
    QRCode.toDataURL(pixPayload, { width: 320, margin: 1 })
      .then((url) => { if (!cancelled) setPixQrImage(url); })
      .catch(() => { if (!cancelled) setPixQrImage(''); });
    return () => { cancelled = true; };
  }, [pixPayload]);

  const tileIcon = (kind: QuickTileKind) => {
    const customIcon = theme.tileCustomization?.icons?.[kind];
    const key = (customIcon || tileIconKeyFor(kind, businessNiche)) as ReturnType<typeof tileIconKeyFor>;
    const palette = tileIconPalette(key);
    const style = theme.tileCustomization?.style || '3d';
    const brand = renderSocialBrandLogo(key, 'w-[58%] h-[58%]');
    const lucideMap: Record<string, typeof Sparkles> = {
      pin: MapPin, stars: Star, clock: Clock, clapper: Clapperboard, camera: Camera,
      paw: PawPrint, scissors: Scissors, tattoo: PenTool, car: Car, health: HeartPulse,
      food: UtensilsCrossed, fitness: Dumbbell, education: GraduationCap, home: Hammer,
      fashion: Shirt, kids: Baby, scale: Scale, sparkles: Sparkles, calendar: Calendar,
      phone: Phone, mail: Mail, globe: Globe, image: ImageIcon, play: Play, heart: Heart,
      gift: Gift, tag: Tag, shopping: ShoppingBag, menu: Menu, qrcode: QrCode, pix: Diamond,
      generic: LayoutGrid,
    };
    const Icon = lucideMap[key] || LayoutGrid;
    const glyph = brand || (
      <Icon className="w-[58%] h-[58%]" strokeWidth={2.1}
        fill={['pin','stars','paw','heart','play'].includes(key) ? 'currentColor' : 'none'}
        style={{ filter: style === '3d' ? 'drop-shadow(0 3px 6px rgba(0,0,0,0.4))' : undefined }} />
    );
    if (style === 'minimalista') {
      return <span className="flex items-center justify-center w-[62%] max-w-[72px] aspect-square text-white">{glyph}</span>;
    }
    if (style === 'vetorial') {
      return (
        <span className="flex items-center justify-center w-[56%] max-w-[68px] aspect-square rounded-full bg-white"
          style={{ color: palette.to, boxShadow: '0 8px 20px rgba(0,0,0,0.25)' }}>
          {glyph}
        </span>
      );
    }
    // 3d (padrão) e colorido: disco em gradiente vivo; 3D ganha profundidade.
    return (
      <span className="relative flex items-center justify-center w-[56%] max-w-[68px] aspect-square rounded-full text-white"
        style={{
          background: style === '3d'
            ? `radial-gradient(circle at 32% 26%, ${palette.from}, ${palette.to} 74%)`
            : `linear-gradient(145deg, ${palette.from}, ${palette.to})`,
          boxShadow: style === '3d'
            ? `inset 0 0 0 1.5px rgba(255,255,255,0.45), inset 0 -10px 18px rgba(0,0,0,0.28), inset 0 8px 14px rgba(255,255,255,0.25), 0 12px 26px rgba(0,0,0,0.42), 0 0 28px ${palette.glow}`
            : `0 10px 24px rgba(0,0,0,0.35), 0 0 24px ${palette.glow}`,
        }}>
        {glyph}
      </span>
    );
  };

  const sectionClass = compact ? 'px-5 py-8' : 'px-6 py-12';
  const hasFixedBar = Boolean((whatsappHref || fallbackPrimary) && (!theme.planId || features.fixedAction !== 'none'));

  return (
    <div
      className="ms-root relative flex flex-col min-h-full w-full max-w-[480px] mx-auto" onClick={onRootClick} onClickCapture={editMode ? onRootClickCapture : undefined}
      style={{ backgroundColor, color: textColor, fontFamily: bodyFontStack }}
    >
{typoCss && <style>{typoCss}</style>}
      {editMode && (
        <style>{`.ms-root [data-edit-target]{cursor:pointer}.ms-root [data-edit-target]:hover{outline:2px dashed rgba(22,119,242,.85);outline-offset:-2px}`}</style>
      )}
      {features.announcementBar && theme.announcement?.text && (
        <div className="relative z-40 flex items-center justify-center gap-3 px-4 py-2.5 text-center text-[13px] font-bold" style={{ backgroundColor: secondaryColor, color: pickReadableTextColor(secondaryColor) }}>
          <span>{theme.announcement.text}</span>
          {features.announcementAction && theme.announcement.actionLabel && theme.announcement.actionUrl && (
            <a href={theme.announcement.actionUrl} target="_blank" rel="noopener noreferrer" data-metric-target="announcement" className="shrink-0 rounded-full bg-black/15 px-3 py-1 underline">{theme.announcement.actionLabel}</a>
          )}
        </div>
      )}
      {/* ---------- Hero ---------- */}
      <header
        data-edit-target="cover"
        className={`relative overflow-hidden flex flex-col ${
          compact ? 'min-h-[600px]' : 'min-h-[92svh]'
        }`}
        style={{
          background: `linear-gradient(160deg, ${mixHexColors(primaryColor, '#000000', 0.25)} 0%, ${primaryColor} 55%, ${mixHexColors(primaryColor, secondaryColor, 0.35)} 100%)`,
        }}
      >
        {coverVideo ? (
          <AutoplayVideo
            src={coverVideo}
            poster={coverImage || undefined}
            label={`Vídeo de ${heroTitle}`}
            reducedMotion={reducedMotion}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : coverImage ? (
          coverImageFit === 'contain' ? (
            <div className="absolute inset-0 flex items-start justify-center pt-14 px-8" aria-hidden="true">
              <ResilientImage
                src={coverImage}
                alt={heroTitle}
                variant="cover"
                fallbackLabel="Imagem indisponível"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[52%] w-auto h-auto object-contain rounded-[28px]"
              />
            </div>
          ) : (
            <ResilientImage
              src={coverImage}
              alt={heroTitle}
              variant="cover"
              fallbackLabel="Imagem indisponível"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )
        ) : null}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0) 32%, rgba(0,0,0,0.18) 55%, rgba(0,0,0,0.82) 100%)',
          }}
        />

        <div data-edit-target="hero-badges" className="relative z-10 flex flex-wrap items-center gap-2 px-5 pt-5">
          {minisite.status === 'demonstracao' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold text-white bg-white/20 backdrop-blur-md border border-white/30">
              Demonstração
            </span>
          )}
          {openPill && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold text-white bg-white/20 backdrop-blur-md border border-white/30">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: openStatus.isOpen === false ? '#F87171' : '#4ADE80' }}
              />
              {openPill}
            </span>
          )}
        </div>

        <div className="relative z-10 mt-auto px-6 pb-8 pt-24 text-center flex flex-col items-center">
          {logoImage && (
            <span data-edit-target="logo" className="inline-flex">
            <ResilientImage
              src={logoImage}
              alt={heroTitle}
              variant="avatar"
              referrerPolicy="no-referrer"
              className={`w-14 h-14 rounded-xl border-2 border-white shrink-0 bg-white shadow-md mb-4 ${
                coverImageFit === 'contain' ? 'object-contain p-0.5' : 'object-cover'
              }`}
              fallback={<span className="hidden" />}
            />
            </span>
          )}
          <h1 data-edit-target="hero-title" data-typo="heroTitle"
            className="text-[44px] leading-[0.98] font-extrabold text-white"
            style={{
              fontFamily: displayFont.cssStack,
              fontWeight: displayFont.weight,
              letterSpacing: displayFont.letterSpacing,
              textTransform: displayFont.textTransform,
              textShadow: '0 2px 18px rgba(0,0,0,0.35)',
            }}
          >
            <span className="block">{titleLines.first}</span>
            {titleLines.second && (
              <span className="block" style={{ color: secondaryColor }}>
                {titleLines.second}
              </span>
            )}
          </h1>
          {heroSubtitle && (
            <p data-edit-target="hero-subtitle" data-typo="heroSubtitle" className="mt-3 text-[15px] leading-relaxed text-white/92 max-w-[340px]">
              {heroSubtitle}
            </p>
          )}
          {heroBadges.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {heroBadges.slice(0, 3).map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold text-white bg-white/18 backdrop-blur-md border border-white/25"
                >
                  <Check className="w-3 h-3 shrink-0" />
                  {badge}
                </span>
              ))}
            </div>
          )}
          <div data-edit-target="hero-buttons" className="mt-6 w-full flex flex-col gap-2.5">
            {primaryButton(
              'w-full min-w-0 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-[15px] font-extrabold shadow-lg cursor-pointer overflow-hidden'
            )}
            {whatsappButton(
              'w-full min-w-0 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-[15px] font-extrabold shadow-lg overflow-hidden',
              buttonLabels.whatsapp
            )}
          </div>
        </div>
      </header>

      {/* ---------- Horário de funcionamento (nativo, no topo) ---------- */}
      {showTopHours && businessHours && (
        <section data-edit-target="business-hours" aria-label="Horário de funcionamento" className="px-5 pt-5">
          <div className="rounded-[20px] px-4 py-3.5" style={cardStyle}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="inline-flex items-center gap-2 text-sm font-extrabold" style={{ color: textColor }}>
                <Clock className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
                {hoursStatus.isOpen === null ? 'Horário de funcionamento' : hoursStatus.label}
              </span>
              {hoursStatus.isOpen !== null && (
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: hoursStatus.isOpen ? '#22C55E' : '#EF4444' }} />
              )}
              {hoursStatus.todayLabel && (
                <span className="text-sm font-semibold tabular-nums" style={{ color: mutedTextColor }}>{hoursStatus.todayLabel}</span>
              )}
              {hoursStatus.isSpecialDay && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: primaryColor, color: buttonTextColor }}>Horário especial hoje</span>
              )}
            </div>
            {(businessHours.weekdayDescriptions?.length || 0) > 0 && (
              <details className="mt-1.5">
                <summary className="cursor-pointer text-sm font-bold focus:outline-none focus-visible:ring-2 rounded" style={{ color: primaryColor }}>
                  Ver todos os horários
                </summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {groupWeekdayHours(businessHours.weekdayDescriptions || [], new Date().getDay()).map((row, i) => (
                    <li key={i} className="flex flex-wrap justify-between gap-x-4">
                      <span className={row.isToday ? 'font-extrabold' : 'font-medium'} style={{ color: textColor }}>{row.label}</span>
                      <span className="font-bold tabular-nums" style={{ color: row.isClosed ? mutedTextColor : primaryColor }}>{row.hours}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </section>
      )}

      {/* ---------- Atalhos do negócio ---------- */}
      {tiles.length > 0 && (
        <section data-edit-target="tiles" className={sectionClass} aria-label={sectionTexts.tilesTitle}>
          <SectionHeader
            editTargetPrefix="tiles-text"
            eyebrow={sectionTexts.tilesEyebrow}
            title={sectionTexts.tilesTitle}
            subtitle={sectionTexts.tilesSubtitle || undefined}
            primaryColor={primaryColor}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            displayFontStack={displayFont.cssStack}
          />
          <div className="mt-6">
            {whatsappHref && !whatsappOnlyContact ? (
              <button
                type="button"
                onClick={() => setScheduleOpen(true)}
                className="w-full flex items-center justify-between gap-3 px-5 py-4 rounded-[20px] text-left cursor-pointer"
                style={{ backgroundColor: primaryColor, color: buttonTextColor }}
              >
                <span>
                  <span className="block text-base font-extrabold">{primaryLabel}</span>
                  <span className="block text-xs opacity-85 mt-0.5">
                    Escolha dia e horário e confirme no WhatsApp.
                  </span>
                </span>
                <Calendar className="w-6 h-6 shrink-0" />
              </button>
            ) : whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between gap-3 px-5 py-4 rounded-[20px]"
                style={{ backgroundColor: WHATSAPP_GREEN, color: '#FFFFFF' }}
              >
                <span>
                  <span className="block text-base font-extrabold">Falar pelo WhatsApp</span>
                  <span className="block text-xs opacity-90 mt-0.5">
                    Resposta direta da marca, sem cadastro.
                  </span>
                </span>
                <WhatsAppLogo className="w-6 h-6 shrink-0" />
              </a>
            ) : fallbackPrimary ? (
              <a
                href={fallbackPrimary.href}
                target={fallbackPrimary.href.startsWith('tel:') ? undefined : '_blank'}
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between gap-3 px-5 py-4 rounded-[20px]"
                style={{ backgroundColor: primaryColor, color: buttonTextColor }}
              >
                <span className="text-base font-extrabold">{fallbackPrimary.label}</span>
                <ArrowRight className="w-6 h-6 shrink-0" />
              </a>
            ) : null}

            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              {tiles.map((tile, tileIdx) => (
                <a
                  data-edit-target={`tiles:${tile.kind}`}
                  key={tile.kind}
                  href={tile.href}
                  target={tile.external ? '_blank' : undefined}
                  rel={tile.external ? 'noopener noreferrer' : undefined}
                  aria-label={tile.label}
                  className="relative block aspect-[3/4] rounded-[18px] overflow-hidden"
                  style={{
                    // Fundo na identidade do negócio: gradiente da paleta do
                    // tema (alternando o ângulo entre tiles), foto do perfil
                    // só como textura esmaecida — o ícone domina.
                    background: `linear-gradient(${tileIdx % 2 === 0 ? 165 : 195}deg, ${mixHexColors(primaryColor, '#000000', 0.42)} 0%, ${mixHexColors(primaryColor, '#000000', 0.12)} 52%, ${mixHexColors(primaryColor, secondaryColor, 0.38)} 100%)`,
                    boxShadow:
                      'inset 0 0 0 1px rgba(255,255,255,0.16), 0 8px 20px rgba(0,0,0,0.18)',
                  }}
                >
                  {tile.imageUrl && (
                    <ResilientImage
                      src={tile.imageUrl}
                      alt=""
                      variant="thumb"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-[0.16] saturate-[0.7]"
                      fallback={<span className="absolute inset-0" />}
                    />
                  )}
                  <span
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background: `radial-gradient(ellipse 90% 55% at 50% 38%, ${secondaryColor}38 0%, transparent 70%), linear-gradient(180deg, rgba(0,0,0,0.22) 0%, transparent 30%, transparent 58%, rgba(0,0,0,0.55) 100%)`,
                    }}
                  />
                  {/* Tile limpo: apenas ícone + palavra completa abaixo.
                      Sem nome do negócio; fonte proporcional ao tamanho da
                      palavra para ela caber inteira, sem truncar. */}
                  <span className="relative grid h-full w-full min-w-0 grid-rows-[1fr_auto_auto] items-center justify-items-center px-1.5 pt-3 pb-3 text-center">
                    <span className="flex min-h-0 w-full items-center justify-center py-1">
                      {tileIcon(tile.kind)}
                    </span>
                    <span
                      data-typo="tileLabel" className="block w-full max-w-full whitespace-nowrap font-extrabold leading-tight tracking-tight"
                      style={{
                        color: '#FFFFFF',
                        fontSize: tile.label.length > 10
                          ? 'clamp(10px, 3vw, 12px)'
                          : tile.label.length > 8
                            ? 'clamp(11px, 3.3vw, 13px)'
                            : 'clamp(12px, 3.6vw, 14px)',
                        fontFamily: displayFont.cssStack,
                        textShadow: '0 2px 10px rgba(0,0,0,0.55)',
                      }}
                    >
                      {tile.label}
                    </span>
                    <span
                      data-typo="tileSublabel" className="mt-0.5 block max-w-full truncate text-[9.5px] font-semibold"
                      style={{
                        color:
                          theme.tileCustomization?.sublabelColor || 'rgba(255,255,255,0.85)',
                        fontFamily:
                          getResolvedFontStack(theme.tileCustomization?.sublabelFont) ||
                          undefined,
                      }}
                    >
                      {tile.sublabel || '\u00A0'}
                    </span>
                  </span>
                </a>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Pix (QR + copia e cola) ---------- */}
      {pixPayload && (
        <section data-edit-target="pix" id="pix" className={`${sectionClass} pt-0`} aria-label="Pagamento via Pix">
          <div className="rounded-[24px] p-5 text-center" style={cardStyle}>
            <div className="flex items-center justify-center gap-2 font-extrabold" style={{ color: textColor, fontFamily: displayFont.cssStack }}>
              <Diamond className="w-5 h-5" style={{ color: '#0F766E' }} /> Pagar com Pix
            </div>
            {theme.pix?.amount ? (
              <p className="mt-1 text-sm" style={{ color: mutedTextColor }}>
                Valor: {theme.pix.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </p>
            ) : null}
            {pixQrImage && (
              <img src={pixQrImage} alt="QR Code Pix" className="mx-auto mt-4 w-52 h-52 rounded-2xl bg-white p-2" />
            )}
            <p className="mt-3 text-xs" style={{ color: mutedTextColor }}>
              Aponte a câmera do banco ou copie o código Pix abaixo.
            </p>
            {theme.pix?.key && (
              <button type="button" onClick={() => handleCopy('pix-key', theme.pix?.key || '')}
                className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-bold cursor-pointer"
                style={{ backgroundColor: '#0F766E', color: '#FFFFFF' }}>
                {copiedKey === 'pix-key' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedKey === 'pix-key' ? 'Chave copiada' : 'Copiar chave Pix'}
              </button>
            )}
            <button type="button" onClick={() => handleCopy('pix-payload', pixPayload)}
              className="mt-2 ml-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-bold cursor-pointer border"
              style={{ color: textColor, borderColor: 'rgba(0,0,0,0.15)' }}>
              {copiedKey === 'pix-payload' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedKey === 'pix-payload' ? 'Código copiado' : 'Pix copia e cola'}
            </button>
          </div>
        </section>
      )}

      {/* ---------- Avaliações no Google ---------- */}
      {/* Média desligada pelo operador: mostra só as avaliações escolhidas. */}
      {(rating !== null || reviewItems.length > 0) && (
        <section data-edit-target="block:avaliacoes_google:0" id="avaliacoes" className={`${sectionClass} pt-0`} aria-label="Avaliações no Google">
          {showAverage && rating !== null && (
          <div className="rounded-[24px] p-5" style={cardStyle}>
            <div className="flex items-center gap-4">
              <div
                className="text-[52px] leading-none font-extrabold tabular-nums"
                style={{ color: textColor, fontFamily: displayFont.cssStack }}
              >
                {rating.toFixed(1).replace('.', ',')}
              </div>
              <div className="min-w-0">
                <div className="flex gap-0.5" aria-label={`${rating.toFixed(1)} de 5 estrelas`}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className="w-4 h-4 text-amber-500"
                      fill={i < Math.round(rating) ? '#F59E0B' : 'none'}
                    />
                  ))}
                </div>
                <p className="mt-1 text-sm font-bold" style={{ color: textColor }}>
                  Avaliações no Google
                </p>
                {userRatingCount !== null && (
                  <p className="text-xs" style={{ color: mutedTextColor }}>
                    {userRatingCount} avaliações de clientes
                  </p>
                )}
              </div>
            </div>
            {reviewsUri && (
              <a
                href={reviewsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full text-sm font-extrabold border"
                style={{ borderColor: primaryColor, color: primaryColor }}
              >
                Ver no Google
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          )}

          {reviewItems.length > 0 && (
            <>
              <div className="mt-8">
                <SectionHeader
                  eyebrow="Quem conhece"
                  title={String(reviewsBlock?.content?.title || 'Quem visita recomenda')}
                  subtitle={
                    String(reviewsBlock?.content?.subtitle || '') ||
                    'Avaliações reais de clientes no Google.'
                  }
                  primaryColor={primaryColor}
                  textColor={textColor}
                  mutedTextColor={mutedTextColor}
                  displayFontStack={displayFont.cssStack}
                  onPrev={() => scrollCarousel(reviewsRef, -1)}
                  onNext={() => scrollCarousel(reviewsRef, 1)}
                />
              </div>
              <div
                ref={reviewsRef}
                className="mt-5 flex gap-3 overflow-x-auto snap-x pb-2 -mx-6 px-6 [scrollbar-width:none]"
              >
                {reviewItems.slice(0, 10).map((rev, idx) => (
                  <article
                    key={idx}
                    className="w-[78%] shrink-0 snap-start rounded-[24px] p-5 flex flex-col gap-3"
                    style={cardStyle}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex gap-0.5">
                        {Array.from({ length: Math.max(1, Math.min(5, Math.round(rev.rating || 5))) }).map(
                          (_, sIdx) => (
                            <Star key={sIdx} className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          )
                        )}
                      </div>
                      {rev.relativeTime && (
                        <span className="text-[11px]" style={{ color: mutedTextColor }}>
                          {rev.relativeTime}
                        </span>
                      )}
                    </div>
                    {rev.text && (
                      <p className="text-sm leading-relaxed" style={{ color: textColor }}>
                        “{rev.text}”
                      </p>
                    )}
                    <div className="mt-auto flex items-center gap-2">
                      {rev.authorPhotoUri ? (
                        <ResilientImage
                          src={rev.authorPhotoUri}
                          alt={rev.authorName}
                          variant="avatar"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full object-cover"
                          fallback={
                            <span
                              className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold"
                              style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                            >
                              {(rev.authorName || 'C').charAt(0).toUpperCase()}
                            </span>
                          }
                        />
                      ) : (
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold"
                          style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                        >
                          {(rev.authorName || 'C').charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="text-sm font-bold truncate" style={{ color: textColor }}>
                        {rev.authorName}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* ---------- Serviços / Trabalhos ---------- */}
      {services.length > 0 && (
        <section data-edit-target="services" id="servicos" className={`${sectionClass} pt-0`} aria-label="Serviços">
          <SectionHeader
            eyebrow="Serviços"
            title={String(sectionTitleBlock?.content?.title || 'O que oferecemos')}
            subtitle={resolveServicesSubtitle(
              String(sectionTitleBlock?.content?.subtitle || ''),
              {
                name: businessDisplayName,
                category: minisite.business?.category || '',
                description: heroSubtitle,
              }
            )}
            primaryColor={primaryColor}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            displayFontStack={displayFont.cssStack}
            onPrev={() => scrollCarousel(servicesRef, -1)}
            onNext={() => scrollCarousel(servicesRef, 1)}
          />
          <div
            ref={servicesRef}
            className="mt-5 flex gap-3 overflow-x-auto snap-x pb-2 -mx-6 px-6 [scrollbar-width:none]"
          >
            {services.map((svc, idx) => {
              const serviceVideo = serviceVideos[idx] || null;
              const image =
                svc.image || (imagePool.length > 0 ? imagePool[idx % imagePool.length] : '');
              const lightboxImages = services
                .map((item, itemIdx) => ({
                  url: item.image || (imagePool.length > 0 ? imagePool[itemIdx % imagePool.length] : ''),
                  caption: item.name,
                }))
                .filter((item) => item.url);
              return (
                <button
                  data-edit-target={`service:${idx}:image`}
                  key={`${svc.name}-${idx}`}
                  type="button"
                  aria-label={`Ver ${svc.name}`}
                  onClick={() =>
                    !serviceVideo &&
                    image &&
                    setLightbox({
                      images: lightboxImages,
                      index: Math.max(0, lightboxImages.findIndex((item) => item.caption === svc.name)),
                    })
                  }
                  className="relative w-[78%] shrink-0 snap-start aspect-[4/5] rounded-[24px] overflow-hidden text-left cursor-pointer"
                  style={{
                    background: `linear-gradient(160deg, ${serviceCardBg}, ${mixHexColors(serviceCardBg, primaryColor, 0.35)})`,
                    boxShadow: '0 12px 30px rgba(15,23,42,0.14)',
                  }}
                >
                  {serviceVideo ? (
                    <AutoplayVideo
                      src={serviceVideo.url}
                      poster={serviceVideo.posterUrl || undefined}
                      label={serviceVideo.caption || `Vídeo de ${svc.name}`}
                      reducedMotion={reducedMotion}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : image ? (
                    <ResilientImage
                      src={image}
                      alt={svc.name}
                      variant="gallery"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                      fallback={<span className="absolute inset-0" />}
                    />
                  ) : null}
                  <span
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(0,0,0,0) 42%, rgba(0,0,0,0.82) 100%)',
                    }}
                  />
                  <span className="absolute left-0 right-0 bottom-0 p-5">
                    {(() => { const badge = resolveBadge(theme.planId, svc.badge, svc.badgeColor); return badge ? <span className="mb-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white" style={{ backgroundColor: badge.color || primaryColor }}>{badge.text}</span> : null; })()}
                    <span data-edit-target={`service:${idx}:name`} data-typo="cardTitle" className="block text-white text-xl font-extrabold leading-tight">
                      {svc.name}
                    </span>
                    {svc.description && (
                      <span data-edit-target={`service:${idx}:description`} className="mt-1 block text-white/85 text-sm leading-relaxed line-clamp-2">
                        {svc.description}
                      </span>
                    )}
                    {(svc.price || svc.duration) && (
                      <span className="mt-2 flex gap-2">
                        {svc.price && (
                          <span
                            className="px-2.5 py-1 rounded-full text-xs font-extrabold"
                            style={{ backgroundColor: secondaryColor, color: pickReadableTextColor(secondaryColor) }}
                          >
                            {svc.price}
                          </span>
                        )}
                        {svc.duration && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold text-white bg-white/20 backdrop-blur-md border border-white/25">
                            {svc.duration}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ---------- Vídeos ---------- */}
      {profileVideos.length > 0 && (
        <section data-edit-target="media:videos" id="videos" className={`${sectionClass} pt-0`} aria-label="Vídeos">
          <SectionHeader
            eyebrow="Vídeos do perfil"
            title={resolveVideosTitle(String(videosBlock?.content?.title || ''), {
              name: businessDisplayName,
              category: minisite.business?.category || '',
            })}
            subtitle={resolveVideosSubtitle(String(videosBlock?.content?.subtitle || ''), {
              name: businessDisplayName,
              category: minisite.business?.category || '',
            })}
            primaryColor={primaryColor}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            displayFontStack={displayFont.cssStack}
            onPrev={() => scrollCarousel(videosRef, -1)}
            onNext={() => scrollCarousel(videosRef, 1)}
          />
          <div
            ref={videosRef}
            className="mt-5 flex gap-3 overflow-x-auto snap-x pb-2 -mx-6 px-6 [scrollbar-width:none]"
          >
            {profileVideos.map((video, idx) => (
              <article
                data-edit-target="media:videos"
                key={`${video.url}-${idx}`}
                className="relative w-[68%] shrink-0 snap-start aspect-[3/4] rounded-[24px] overflow-hidden bg-black"
                style={{ boxShadow: '0 12px 30px rgba(15,23,42,0.18)' }}
              >
                <AutoplayVideo
                  src={video.url}
                  poster={video.posterUrl || undefined}
                  label={video.caption || `Vídeo ${idx + 1} de ${heroTitle}`}
                  reducedMotion={reducedMotion}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.78) 100%)',
                  }}
                />
                <span
                  className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-[0.14em]"
                  style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                >
                  Vídeo
                </span>
                {video.caption && (
                  <span className="absolute left-0 right-0 bottom-0 p-4 text-white text-sm font-bold leading-snug line-clamp-2">
                    {video.caption}
                  </span>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ---------- Galeria ---------- */}
      {galleryImages.length > 0 && (
        <section data-edit-target="media:gallery" id="galeria" className={`${sectionClass} pt-0`} aria-label="Galeria de fotos">
          <SectionHeader
            eyebrow="Galeria"
            title={String(galleryBlock?.content?.title || GALLERY_SECTION_TITLE)}
            subtitle={
              String(galleryBlock?.content?.subtitle || '') || GALLERY_SECTION_SUBTITLE
            }
            primaryColor={primaryColor}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            displayFontStack={displayFont.cssStack}
            onPrev={() => scrollCarousel(galleryRef, -1)}
            onNext={() => scrollCarousel(galleryRef, 1)}
          />
          <div
            ref={galleryRef}
            className="mt-5 flex gap-3 overflow-x-auto snap-x pb-2 -mx-6 px-6 [scrollbar-width:none]"
          >
            {galleryImages.map((img, idx) => (
              <button
                data-edit-target="media:gallery"
                key={`${img.url}-${idx}`}
                type="button"
                aria-label={img.caption || `Foto ${idx + 1} de ${heroTitle}`}
                onClick={() =>
                  setLightbox({
                    images: galleryImages.map((item) => ({
                      url: item.url,
                      caption: item.caption || '',
                    })),
                    index: idx,
                  })
                }
                className="relative w-[78%] shrink-0 snap-start aspect-[4/5] rounded-[24px] overflow-hidden cursor-pointer"
                style={{ boxShadow: '0 12px 30px rgba(15,23,42,0.14)' }}
              >
                <ResilientImage
                  src={img.url}
                  alt={img.caption || `${heroTitle} foto ${idx + 1}`}
                  variant="gallery"
                  loading="lazy"
                  fallbackLabel="Imagem indisponível"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                {img.caption && (
                  <>
                    <span
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.75) 100%)',
                      }}
                    />
                    <span className="absolute left-0 right-0 bottom-0 p-4 text-left text-white text-sm font-bold leading-snug line-clamp-2">
                      {img.caption}
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ---------- Sobre ---------- */}
      {textBlocks.length > 0 && (
        <section data-edit-target="block:texto:0" className={`${sectionClass} pt-0`} aria-label="Sobre">
          <SectionHeader
            eyebrow="Sobre"
            title={String(textBlocks[0].content?.title || 'Sobre nós')}
            primaryColor={primaryColor}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            displayFontStack={displayFont.cssStack}
          />
          <div className="mt-4 space-y-3">
            {textBlocks.map((block, idx) => (
              <p
                data-edit-target={`block:texto:${idx}:body`}
                key={block.id ?? block.clientKey ?? idx}
                className="text-[15px] leading-relaxed whitespace-pre-line"
                style={{ color: textColor }}
              >
                {String(block.content?.body || '')}
              </p>
            ))}
          </div>
        </section>
      )}

      {/* ---------- Horários + Onde fica ---------- */}
      {(weekdayDescriptions.length > 0 || address || directionsUrl) && (
        <section data-edit-target="hours-address" id="horarios" className={`${sectionClass} pt-0`} aria-label="Horários e localização">
          <SectionHeader
            eyebrow="Visite a gente"
            title="Horários e"
            titleAccent="onde fica"
            primaryColor={primaryColor}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            displayFontStack={displayFont.cssStack}
          />
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            {!showTopHours && weekdayDescriptions.length > 0 && (
              <div data-edit-target="block:horarios:0" className="rounded-[20px] p-4" style={cardStyle}>
                <div className="flex items-center gap-2 text-sm font-extrabold" style={{ color: textColor }}>
                  <Clock className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
                  Horários
                </div>
                {openPill && (
                  <p className="mt-1.5 text-xs font-bold" style={{ color: primaryColor }}>
                    {openPill}
                  </p>
                )}
                <ul className="mt-2.5 space-y-1.5 text-xs">
                  {groupWeekdayHours(weekdayDescriptions, new Date().getDay()).map((row, i) => (
                    <li key={i} className="flex flex-col">
                      <span className={row.isToday ? 'font-extrabold' : 'font-medium'} style={{ color: textColor }}>
                        {row.label}
                      </span>
                      {row.hours && (
                        <span
                          className="font-bold tabular-nums"
                          style={{ color: row.isClosed ? mutedTextColor : primaryColor }}
                        >
                          {row.hours}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(address || directionsUrl) && (
              <a
                data-edit-target="block:endereco_mapa:0:address"
                href={directionsUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-[20px] p-4 flex flex-col"
                style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                aria-label="Traçar rota no Google Maps"
              >
                <Navigation className="w-6 h-6" />
                <span className="mt-3 text-base font-extrabold leading-tight">Traçar rota</span>
                <span className="mt-1 text-xs opacity-90 leading-relaxed">
                  Abrir no Google Maps e chegar sem erro.
                </span>
                <span className="mt-auto pt-3 inline-flex items-center gap-1 text-xs font-extrabold">
                  Como chegar <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </a>
            )}
          </div>

          {(() => {
            const loc = (addressBlock?.content?.location || null) as { lat?: number; lng?: number } | null;
            return loc && typeof loc.lat === 'number' && typeof loc.lng === 'number' ? (
              <div data-edit-target="block:endereco_mapa:0:address" className="mt-2.5">
                <PlaceMap lat={loc.lat} lng={loc.lng} businessName={heroTitle} address={address}
                  directionsUri={directionsUrl || undefined} primaryColor={primaryColor} heightClass="h-52" />
              </div>
            ) : null;
          })()}
          {(address || directionsUrl) && (
            <a
              data-edit-target="block:endereco_mapa:0:address"
              href={directionsUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={address ? `Mapa: ${address}` : 'Abrir mapa'}
              className="relative mt-2.5 block h-44 rounded-[24px] overflow-hidden border"
              style={{
                borderColor,
                background: `linear-gradient(150deg, ${mixHexColors(backgroundColor, primaryColor, 0.16)}, ${mixHexColors(surfaceColor, secondaryColor, 0.22)})`,
              }}
            >
              <span
                className="absolute inset-0 opacity-50"
                style={{
                  backgroundImage: `linear-gradient(${borderColor} 1px, transparent 1px), linear-gradient(90deg, ${borderColor} 1px, transparent 1px)`,
                  backgroundSize: '34px 34px',
                }}
              />
              <span
                className="absolute left-[18%] right-[8%] top-[58%] h-2.5 rounded-full rotate-[-8deg]"
                style={{ backgroundColor: mixHexColors(surfaceColor, primaryColor, 0.3) }}
              />
              <span
                className="absolute left-[46%] top-[8%] bottom-[12%] w-2.5 rounded-full rotate-[10deg]"
                style={{ backgroundColor: mixHexColors(surfaceColor, primaryColor, 0.3) }}
              />
              <span className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                <span
                  className="w-11 h-11 rounded-full flex items-center justify-center shadow-lg"
                  style={{ backgroundColor: primaryColor, color: buttonTextColor }}
                >
                  <MapPin className="w-5 h-5" />
                </span>
              </span>
              {address && (
                <span
                  className="absolute left-3 right-3 bottom-3 rounded-2xl px-3.5 py-2.5 text-xs font-bold leading-snug"
                  style={{ backgroundColor: surfaceColor, color: textColor, boxShadow: '0 8px 20px rgba(15,23,42,0.14)' }}
                >
                  {address}
                </span>
              )}
            </a>
          )}
          {(phoneRaw || websiteUrl) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {phoneRaw && (
                <a
                  data-edit-target="profile:phone"
                  href={phoneHref}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold border"
                  style={{ borderColor, color: textColor, backgroundColor: surfaceColor }}
                >
                  <Phone className="w-3.5 h-3.5" style={{ color: primaryColor }} />
                  {phoneRaw}
                </a>
              )}
              {websiteUrl && (
                <a
                  data-edit-target="profile:website"
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold border"
                  style={{ borderColor, color: textColor, backgroundColor: surfaceColor }}
                >
                  <Globe className="w-3.5 h-3.5" style={{ color: primaryColor }} />
                  Site oficial
                </a>
              )}
            </div>
          )}
        </section>
      )}

      {/* ---------- Blocos extras (fora do padrão, mesmo sistema visual) ---------- */}
      {extraBlocks.length > 0 && (
        <section data-edit-target="extra-blocks" className={`${sectionClass} pt-0 space-y-3`} aria-label="Mais informações">
          {extraBlocks.map((block, idx) => {
            const editTarget = `block:${block.blockType}:${extraBlocks.slice(0, idx).filter((b) => b.blockType === block.blockType).length}`;
            const c = block.content || {};
            const key = block.id ?? block.clientKey ?? `${block.blockType}-${idx}`;
            const pillClass =
              'w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-[15px] font-extrabold';
            const softStyle: React.CSSProperties =
              theme.buttonStyle === 'soft'
                ? {
                    backgroundColor: mixHexColors(surfaceColor, primaryColor, darkTheme ? 0.25 : 0.16),
                    color: darkTheme ? '#F8FAFC' : primaryColor,
                    boxShadow: 'none',
                  }
                : theme.buttonStyle === 'outline'
                  ? {
                      backgroundColor: surfaceColor,
                      color: primaryColor,
                      border: `1.5px solid ${primaryColor}`,
                    }
                  : { backgroundColor: primaryColor, color: buttonTextColor };

            if (block.blockType === 'botao_link') {
              const url = validateCommercialLink(String(c.url || '')) || '#';
              return (
                <a
                  key={key} data-edit-target={editTarget}
                  href={url}
                  target={url !== '#' ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  className={pillClass}
                  style={softStyle}
                >
                  {renderLinkIcon(String(c.icon || 'link'))}
                  <span>{String(c.label || 'Acessar link')}</span>
                </a>
              );
            }

            if (
              block.blockType === 'botao_instagram' ||
              block.blockType === 'botao_tiktok' ||
              block.blockType === 'botao_youtube' ||
              block.blockType === 'botao_facebook'
            ) {
              const networkMap: Record<
                string,
                { key: SocialNetworkKey; defaultLabel: string; icon: React.ReactNode }
              > = {
                botao_instagram: { key: 'instagram', defaultLabel: 'Instagram', icon: <InstagramLogo className="w-4 h-4 shrink-0" /> },
                botao_tiktok: { key: 'tiktok', defaultLabel: 'TikTok', icon: <TikTokLogo className="w-4 h-4 shrink-0" /> },
                botao_youtube: { key: 'youtube', defaultLabel: 'YouTube', icon: <YouTubeLogo className="w-4 h-4 shrink-0" /> },
                botao_facebook: { key: 'facebook', defaultLabel: 'Facebook', icon: <FacebookLogo className="w-4 h-4 shrink-0" /> },
              };
              const meta = networkMap[block.blockType];
              const rawTarget = String(c.url || c.account || '').trim();
              const href = rawTarget ? normalizeSocialUrl(meta.key, rawTarget) : '#';
              return (
                <a
                  key={key} data-edit-target={editTarget}
                  href={href}
                  target={href !== '#' ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  className={pillClass}
                  style={softStyle}
                >
                  {meta.icon}
                  <span>{String(c.label || meta.defaultLabel)}</span>
                </a>
              );
            }

            if (block.blockType === 'titulo_secao') {
              return (
                <div key={key} data-edit-target={editTarget} className="pt-4">
                  <SectionHeader
                    eyebrow="Mais"
                    title={String(c.title || 'Informações')}
                    subtitle={String(c.subtitle || '') || undefined}
                    primaryColor={primaryColor}
                    textColor={textColor}
                    mutedTextColor={mutedTextColor}
                    displayFontStack={displayFont.cssStack}
                  />
                </div>
              );
            }

            if (block.blockType === 'redes_sociais') {
              const links = [
                String(c.instagram || '') && {
                  label: 'Instagram',
                  href: normalizeSocialUrl('instagram', String(c.instagram)),
                  icon: <InstagramLogo className="w-4 h-4" />,
                },
                String(c.facebook || '') && {
                  label: 'Facebook',
                  href: normalizeSocialUrl('facebook', String(c.facebook)),
                  icon: <FacebookLogo className="w-4 h-4" />,
                },
                String(c.youtube || '') && {
                  label: 'YouTube',
                  href: normalizeSocialUrl('youtube', String(c.youtube)),
                  icon: <YouTubeLogo className="w-4 h-4" />,
                },
                String(c.tiktok || '') && {
                  label: 'TikTok',
                  href: normalizeSocialUrl('tiktok', String(c.tiktok)),
                  icon: <TikTokLogo className="w-4 h-4" />,
                },
                String(c.website || '') && {
                  label: 'Site',
                  href: String(c.website).startsWith('http') ? String(c.website) : `https://${String(c.website)}`,
                  icon: <Globe className="w-4 h-4" />,
                },
              ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ReactNode }>;
              if (links.length === 0) return null;
              return (
                <div key={key} data-edit-target={editTarget} className="pt-2">
                  <p
                    className="text-center text-[11px] font-extrabold uppercase tracking-[0.18em]"
                    style={{ color: primaryColor }}
                  >
                    {String(c.title || 'Acompanhe nas redes')}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                    {links.map((item) => (
                      <a
                        key={item.label}
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={item.label}
                        aria-label={item.label}
                        className="w-11 h-11 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: serviceCardBg, color: primaryColor }}
                      >
                        {item.icon}
                      </a>
                    ))}
                  </div>
                </div>
              );
            }

            if (block.blockType === 'qr_dinamico') {
              return (
                <DynamicQrBlock
                  key={key} data-edit-target={editTarget}
                  code={String(c.code || '').trim()}
                  title={String(c.title || 'Aponte a câmera')}
                  description={String(c.description || '')}
                  label={String(c.label || '')}
                  cardStyle={cardStyle}
                  textColor={textColor}
                  mutedTextColor={mutedTextColor}
                  primaryColor={primaryColor}
                  buttonTextColor={buttonTextColor}
                />
              );
            }

            if (block.blockType === 'pix') {
              const pixKey = String(c.pixKey || '');
              return (
                <div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5 space-y-2" style={cardStyle}>
                  <div className="flex items-center gap-2 text-base font-extrabold" style={{ color: textColor }}>
                    <QrCode className="w-4 h-4" style={{ color: primaryColor }} />
                    {String(c.title || 'Pagamento via Pix')}
                  </div>
                  {Boolean(c.beneficiary) && (
                    <p className="text-xs" style={{ color: mutedTextColor }}>
                      Beneficiário: {String(c.beneficiary)}
                    </p>
                  )}
                  {pixKey && (
                    <div
                      className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl border text-xs font-mono"
                      style={{ borderColor }}
                    >
                      <span className="truncate">{pixKey}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`pix-${key}`, pixKey)}
                        className="inline-flex items-center gap-1 font-sans font-bold shrink-0 cursor-pointer"
                        style={{ color: primaryColor }}
                      >
                        {copiedKey === `pix-${key}` ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copiar
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  {Boolean(c.note) && (
                    <p className="text-xs" style={{ color: mutedTextColor }}>
                      {String(c.note)}
                    </p>
                  )}
                </div>
              );
            }

            if (block.blockType === 'wifi') {
              const network = String(c.networkName || '');
              const password = String(c.password || '');
              return (
                <div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5 space-y-2" style={cardStyle}>
                  <div className="flex items-center gap-2 text-base font-extrabold" style={{ color: textColor }}>
                    <Wifi className="w-4 h-4" style={{ color: primaryColor }} />
                    {String(c.title || 'Wi-Fi para clientes')}
                  </div>
                  <p className="text-sm">
                    <span style={{ color: mutedTextColor }}>Rede: </span>
                    <span className="font-bold">{network || 'Não informada'}</span>
                  </p>
                  {password && (
                    <p className="text-sm flex items-center justify-between gap-2">
                      <span>
                        <span style={{ color: mutedTextColor }}>Senha: </span>
                        <span className="font-mono font-bold">{password}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`wifi-${key}`, password)}
                        className="text-xs font-bold cursor-pointer"
                        style={{ color: primaryColor }}
                      >
                        {copiedKey === `wifi-${key}` ? 'Copiada' : 'Copiar'}
                      </button>
                    </p>
                  )}
                </div>
              );
            }

            if (block.blockType === 'formulario') {
              const targetPhone = String(c.destinationWhatsapp || rawWhatsappDigits).replace(/\D/g, '');
              const waMsg = buildContactWhatsappMessage({ businessName: heroTitle, service: formState.service || String(c.service || ''), name: formState.name, phone: formState.phone, message: formState.message });
              const waUrl = targetPhone
                ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(waMsg)}`
                : whatsappHref || '#';
              return (
                <div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5 space-y-3" style={cardStyle}>
                  <div className="text-base font-extrabold" style={{ color: textColor }}>
                    {String(c.title || 'Solicitar orçamento')}
                  </div>
                  {Boolean(c.subtitle) && (
                    <p className="text-sm" style={{ color: mutedTextColor }}>
                      {String(c.subtitle)}
                    </p>
                  )}
                  <input
                    type="text"
                    value={formState.name}
                    onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                    placeholder="Seu nome"
                    aria-label="Seu nome"
                    className="w-full px-4 py-3 rounded-2xl border text-sm bg-transparent"
                    style={{ borderColor, color: textColor }}
                  />
                  <input type="tel" value={formState.phone} onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))} placeholder="Telefone / WhatsApp para retorno" aria-label="Telefone para retorno" className="w-full px-4 py-3 rounded-2xl border text-sm bg-transparent" style={{ borderColor, color: textColor }} />
                  <input type="text" value={formState.service} onChange={(e) => setFormState((s) => ({ ...s, service: e.target.value }))} placeholder={String(c.servicePlaceholder || 'Serviço que você procura')} aria-label="Serviço procurado" className="w-full px-4 py-3 rounded-2xl border text-sm bg-transparent" style={{ borderColor, color: textColor }} />
                  <textarea
                    rows={2}
                    value={formState.message}
                    onChange={(e) => setFormState((s) => ({ ...s, message: e.target.value }))}
                    placeholder="Como podemos ajudar?"
                    aria-label="Como podemos ajudar?"
                    className="w-full px-4 py-3 rounded-2xl border text-sm bg-transparent"
                    style={{ borderColor, color: textColor }}
                  />
                  <a
                    href={waUrl}
                    target={waUrl !== '#' ? '_blank' : undefined}
                    rel="noopener noreferrer"
                    className={pillClass} data-metric-target="formulario" onClick={() => trackMetric('formulario', String(c.title || 'Formulário'), 'form_submit')}
                    style={{ backgroundColor: WHATSAPP_GREEN, color: '#FFFFFF' }}
                  >
                    <Send className="w-4 h-4" />
                    <span>{String(c.buttonLabel || 'Enviar no WhatsApp')}</span>
                  </a>
                </div>
              );
            }


            if (block.blockType === 'whatsapp_botoes') {
              const buttons = clampToPlan(Array.isArray(c.buttons) ? c.buttons as Array<Record<string, unknown>> : [], features.whatsappButtons);
              if (!buttons.length) return null;
              return (<div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5 space-y-2.5" style={cardStyle}>
                <div data-typo="cardTitle" className="text-base font-extrabold" style={{ color: textColor }}>{String(c.title || 'Fale com a gente')}</div>
                {buttons.map((b, i) => { const phone = String((features.whatsappSectorNumbers ? b.phone : '') || rawWhatsappDigits).replace(/\D/g, ''); const href = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(String(b.message || whatsappDefaultMessage))}` : '#';
                  return <a key={i} href={href} target="_blank" rel="noopener noreferrer" data-metric-target={`whatsapp-botao-${i+1}`} className={pillClass} style={{ backgroundColor: WHATSAPP_GREEN, color: '#fff' }}><WhatsAppLogo className="w-4 h-4" /><span>{String(b.label || 'WhatsApp')}{features.whatsappSectorNumbers && b.sector ? ` · ${String(b.sector)}` : ''}</span></a>; })}
              </div>);
            }
            if (block.blockType === 'agendamento') {
              const buttons = clampToPlan(Array.isArray(c.buttons) ? c.buttons as Array<Record<string, unknown>> : [], features.schedulingButtons);
              if (!buttons.length) return null;
              return (<div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5 space-y-2.5" style={cardStyle}>
                <div data-typo="cardTitle" className="text-base font-extrabold" style={{ color: textColor }}>{String(c.title || 'Agende seu horário')}</div>
                {buttons.map((b, i) => <a key={i} href={validateCommercialLink(String(b.url || '')) || '#'} target="_blank" rel="noopener noreferrer" data-metric-target={`agendamento-${i+1}`} className={pillClass} style={softStyle}><Calendar className="w-4 h-4" /><span>{String(b.label || 'Agendar')}</span></a>)}
              </div>);
            }
            if (block.blockType === 'faq') {
              const items = clampToPlan(Array.isArray(c.items) ? c.items as Array<Record<string, unknown>> : [], features.faqLimit);
              if (!items.length) return null;
              return (<div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5 space-y-2" style={cardStyle}>
                <div data-typo="cardTitle" className="text-base font-extrabold" style={{ color: textColor }}>{String(c.title || 'Perguntas frequentes')}</div>
                {items.map((item, i) => <details key={i} className="rounded-2xl border px-4 py-3" style={{ borderColor }}><summary className="cursor-pointer text-sm font-bold rounded focus:outline-none focus-visible:ring-2 break-words" style={{ color: textColor }}>{String(item.question || '')}</summary><p data-typo="body" className="mt-2 text-sm leading-relaxed" style={{ color: mutedTextColor }}>{String(item.answer || '')}</p></details>)}
              </div>);
            }
            if (block.blockType === 'catalogo') {
              const items = clampToPlan(Array.isArray(c.items) ? c.items as Array<Record<string, unknown>> : [], features.catalogLimit)
                .filter((item) => String(item.name || '').trim());
              if (!items.length) return null;
              const selectedItems = items
                .map((item, i) => ({ name: String(item.name || ''), price: String(item.price || ''), quantity: catalogSelection[`${key}-${i}`] || 0 }))
                .filter((item) => item.quantity > 0);
              const orderMsg = buildCatalogOrderMessage({ businessName: heroTitle, items: selectedItems });
              const orderHref = rawWhatsappDigits && selectedItems.length
                ? `https://wa.me/${rawWhatsappDigits}?text=${encodeURIComponent(orderMsg)}` : '#';
              const setQty = (i: number, delta: number) => setCatalogSelection((prev) => {
                const k = `${key}-${i}`;
                const next = Math.max(0, Math.min(99, (prev[k] || 0) + delta));
                return { ...prev, [k]: next };
              });
              return (<div key={key} data-edit-target={editTarget} id="catalogo" className="space-y-3">
                <div data-typo="cardTitle" className="text-lg font-extrabold px-1" style={{ color: textColor }}>{String(c.title || 'Catálogo')}</div>
                {items.map((item, i) => { const badge = resolveBadge(theme.planId, item.badge, item.badgeColor);
                  const available = item.available !== false && item.disponivel !== false;
                  const qty = catalogSelection[`${key}-${i}`] || 0;
                  const msg = buildCatalogOrderMessage({ businessName: heroTitle, items: [{ name: String(item.name || ''), price: String(item.price || ''), quantity: 1 }] });
                  const href = rawWhatsappDigits ? `https://wa.me/${rawWhatsappDigits}?text=${encodeURIComponent(msg)}` : '#';
                  return (<div key={i} className="rounded-[20px] p-4" style={{ ...cardStyle, opacity: available ? 1 : 0.65 }}>
                    {Boolean(item.image) && <ResilientImage src={String(item.image)} alt={String(item.name || '')} variant="gallery" className="mb-3 h-40 w-full rounded-2xl object-cover" fallback={<span className="hidden" />} />}
                    {badge && <span className="mb-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white" style={{ backgroundColor: badge.color || primaryColor }}>{badge.text}</span>}
                    {!available && <span className="mb-2 ml-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold" style={{ backgroundColor: borderColor, color: textColor }}>Indisponível no momento</span>}
                    <div data-typo="cardTitle" className="font-extrabold break-words" style={{ color: textColor }}>{String(item.name || '')}</div>
                    {Boolean(item.description) && <p data-typo="body" className="mt-1 text-sm" style={{ color: mutedTextColor }}>{String(item.description)}</p>}
                    {Boolean(item.price) && <p className="mt-1 font-extrabold" style={{ color: primaryColor }}>{String(item.price)}</p>}
                    {available && features.catalogWhatsappOrder && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border px-1.5 py-1" style={{ borderColor }}>
                          <button type="button" aria-label={`Diminuir quantidade de ${String(item.name || 'item')}`} onClick={() => setQty(i, -1)} className="w-8 h-8 rounded-full font-extrabold cursor-pointer focus:outline-none focus-visible:ring-2" style={{ color: textColor }}>−</button>
                          <span className="min-w-6 text-center text-sm font-extrabold tabular-nums" aria-live="polite">{qty}</span>
                          <button type="button" aria-label={`Aumentar quantidade de ${String(item.name || 'item')}`} onClick={() => setQty(i, 1)} className="w-8 h-8 rounded-full font-extrabold cursor-pointer focus:outline-none focus-visible:ring-2" style={{ color: textColor }}>+</button>
                        </span>
                        <a href={href} target="_blank" rel="noopener noreferrer" data-metric-target="catalogo-pedido" onClick={() => trackMetric('catalogo-pedido', String(item.name || 'Catálogo'), 'catalog_order')} className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-extrabold text-center break-words" style={{ backgroundColor: WHATSAPP_GREEN, color: '#fff' }}><WhatsAppLogo className="w-4 h-4 shrink-0" /> Pedir pelo WhatsApp</a>
                      </div>
                    )}
                  </div>); })}
                {features.catalogWhatsappOrder && selectedItems.length > 0 && (
                  <a href={orderHref} target="_blank" rel="noopener noreferrer" data-metric-target="catalogo-pedido-multiplo"
                    onClick={() => trackMetric('catalogo-pedido-multiplo', `${selectedItems.length} item(ns)`, 'catalog_order')}
                    className="flex w-full min-w-0 items-center justify-center gap-2 px-4 py-3.5 rounded-full text-sm font-extrabold text-center break-words"
                    style={{ backgroundColor: WHATSAPP_GREEN, color: '#fff' }}>
                    <WhatsAppLogo className="w-4 h-4 shrink-0" />
                    Enviar pedido com {selectedItems.reduce((a, i) => a + i.quantity, 0)} item(ns) pelo WhatsApp
                  </a>
                )}
              </div>);
            }

            if (block.blockType === 'texto') {
              const body = String(c.body || '').trim();
              if (!body) return null;
              return (
                <div key={key} data-edit-target={editTarget} className="rounded-[20px] p-5" style={cardStyle}>
                  {Boolean(c.title) && (
                    <p className="text-base font-extrabold mb-1.5" style={{ color: textColor }}>
                      {String(c.title)}
                    </p>
                  )}
                  <p className="text-sm leading-relaxed whitespace-pre-line" style={{ color: textColor }}>
                    {body}
                  </p>
                </div>
              );
            }

            return null;
          })}
        </section>
      )}

      {/* ---------- Rodapé ---------- */}
      <footer
        data-edit-target="footer"
        className="px-6 pt-2 text-center"
        style={{ paddingBottom: hasFixedBar ? 112 : 32 }}
      >
        <p data-typo="footer" className="text-sm font-extrabold" style={{ color: textColor, fontFamily: displayFont.cssStack }}>
          {heroTitle}
        </p>
        {heroSubtitle && (
          <p className="mt-1 text-xs" style={{ color: mutedTextColor }}>
            {heroSubtitle}
          </p>
        )}
        {!(features.removeCredit && theme.credit?.hidden) && (
          <a
            href={resolveCreditUrl(theme.credit?.url)}
            target="_blank"
            rel="noopener noreferrer"
            data-edit-target="credit"
            data-typo="credit"
            className="mt-3 inline-block text-[11px] font-medium hover:underline"
            style={{ color: mutedTextColor }}
          >
            {theme.credit?.text || '@feedemfoco360 - Desenvolvido e criado'}
          </a>
        )}
      </footer>

      {/* ---------- Barra fixa inferior ---------- */}
      {hasFixedBar && (
        <div data-edit-target="fixed-bar" className="sticky bottom-3 z-30 px-4 pointer-events-none">
          <div
            className="pointer-events-auto flex gap-2 p-2 rounded-[28px]"
            style={{
              backgroundColor: darkTheme ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)',
              backdropFilter: 'blur(14px)',
              border: `1px solid ${borderColor}`,
              boxShadow: '0 16px 40px rgba(15,23,42,0.22)',
            }}
          >
            {features.fixedAction === 'whatsapp' && theme.planId ? null : features.fixedAction === 'choice' && theme.fixedAction?.type && theme.fixedAction.type !== 'whatsapp' ? (
              <a data-metric-target="fixed-action" href={theme.fixedAction.url || (theme.fixedAction.type === 'route' ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || heroTitle)}` : theme.fixedAction.type === 'catalog' ? '#catalogo' : whatsappHref || '#')}
                target={theme.fixedAction.type === 'catalog' ? undefined : '_blank'} rel="noopener noreferrer"
                className="flex-1 min-w-0 h-12 inline-flex items-center justify-center gap-2 px-4 rounded-full text-sm font-extrabold overflow-hidden"
                style={{ backgroundColor: primaryColor, color: pickReadableTextColor(primaryColor) }}>
                <span className="truncate">{theme.fixedAction.label || ({ route: 'Como chegar', catalog: 'Ver catálogo', schedule: 'Agendar' } as Record<string, string>)[theme.fixedAction.type]}</span>
              </a>
            ) : primaryButton(
              'flex-1 min-w-0 h-12 inline-flex items-center justify-center gap-2 px-4 rounded-full text-sm font-extrabold cursor-pointer overflow-hidden',
              buttonLabels.fixedPrimary
            )}
            {whatsappButton(
              'flex-1 min-w-0 h-12 inline-flex items-center justify-center gap-2 px-4 rounded-full text-sm font-extrabold overflow-hidden',
              buttonLabels.fixedWhatsapp
            )}
          </div>
        </div>
      )}

      {/* ---------- Modal Agendar ---------- */}
      {scheduleOpen && whatsappHref && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Agendar horário na ${heroTitle}`}
        >
          <button
            type="button"
            aria-label="Fechar agendamento"
            onClick={() => setScheduleOpen(false)}
            className="absolute inset-0 bg-black/55 cursor-pointer"
          />
          <div
            className="relative w-full max-w-[480px] max-h-[88svh] overflow-y-auto rounded-t-[28px] p-6 pb-8"
            style={{ backgroundColor: surfaceColor, color: textColor }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p
                  className="text-[11px] font-extrabold uppercase tracking-[0.18em]"
                  style={{ color: primaryColor }}
                >
                  Agendamento
                </p>
                <h2
                  className="mt-1 text-2xl font-extrabold"
                  style={{ fontFamily: displayFont.cssStack }}
                >
                  {primaryLabel}
                </h2>
                <p className="mt-1 text-sm" style={{ color: mutedTextColor }}>
                  Escolha dia e horário; a confirmação vai pelo WhatsApp.
                </p>
              </div>
              <button
                ref={scheduleCloseRef}
                type="button"
                aria-label="Fechar"
                onClick={() => setScheduleOpen(false)}
                className="w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer shrink-0"
                style={{ borderColor, color: textColor }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-6 text-sm font-extrabold">1 · Escolha o dia</p>
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {scheduleDays.map((day, idx) => (
                <button
                  key={day.isoDate}
                  type="button"
                  aria-pressed={scheduleDay === idx}
                  onClick={() => {
                    setScheduleDay(idx);
                    setScheduleTime('');
                  }}
                  className="shrink-0 px-4 py-2.5 rounded-full text-sm font-bold border cursor-pointer"
                  style={
                    scheduleDay === idx
                      ? { backgroundColor: primaryColor, color: buttonTextColor, borderColor: primaryColor }
                      : { borderColor, color: textColor, backgroundColor: 'transparent' }
                  }
                >
                  {day.label} · {day.dateLabel}
                </button>
              ))}
            </div>

            <p className="mt-6 text-sm font-extrabold">2 · Escolha o horário</p>
            {selectedDay && selectedDay.times.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {selectedDay.times.map((time) => (
                  <button
                    key={time}
                    type="button"
                    aria-pressed={scheduleTime === time}
                    onClick={() => setScheduleTime(time)}
                    className="px-4 py-2.5 rounded-full text-sm font-bold border tabular-nums cursor-pointer"
                    style={
                      scheduleTime === time
                        ? { backgroundColor: primaryColor, color: buttonTextColor, borderColor: primaryColor }
                        : { borderColor, color: textColor, backgroundColor: 'transparent' }
                    }
                  >
                    {time}
                  </button>
                ))}
              </div>
            ) : (
              <input
                type="text"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                placeholder="Horário preferido (ex.: 15h)"
                aria-label="Horário preferido"
                className="mt-2.5 w-full px-4 py-3 rounded-2xl border text-sm bg-transparent"
                style={{ borderColor, color: textColor }}
              />
            )}

            <p className="mt-6 text-sm font-extrabold">3 · Seu nome</p>
            <input
              type="text"
              value={scheduleName}
              onChange={(e) => setScheduleName(e.target.value)}
              placeholder="Como podemos te chamar?"
              aria-label="Seu nome"
              className="mt-2.5 w-full px-4 py-3 rounded-2xl border text-sm bg-transparent"
              style={{ borderColor, color: textColor }}
            />

            {scheduleHref ? (
              <a
                href={scheduleHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-[15px] font-extrabold"
                style={{ backgroundColor: WHATSAPP_GREEN, color: '#FFFFFF' }}
              >
                <WhatsAppLogo className="w-4 h-4" />
                Confirmar no WhatsApp
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-[15px] font-extrabold opacity-45 cursor-not-allowed"
                style={{ backgroundColor: WHATSAPP_GREEN, color: '#FFFFFF' }}
              >
                <WhatsAppLogo className="w-4 h-4" />
                Confirmar no WhatsApp
              </button>
            )}
            <p className="mt-3 text-center text-xs" style={{ color: mutedTextColor }}>
              {scheduleMessage || 'Preencha dia, horário e nome para confirmar.'}
            </p>
          </div>
        </div>
      )}

      {/* ---------- Lightbox ---------- */}
      {lightbox && lightbox.images.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/94 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Foto ampliada"
        >
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-white/80 text-xs font-bold tabular-nums">
              {lightbox.index + 1} / {lightbox.images.length}
            </span>
            <button
              ref={lightboxCloseRef}
              type="button"
              aria-label="Fechar foto"
              onClick={() => setLightbox(null)}
              className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative flex-1 flex items-center justify-center px-2 pb-4 min-h-0">
            <ResilientImage
              src={lightbox.images[lightbox.index].url}
              alt={lightbox.images[lightbox.index].caption || heroTitle}
              variant="gallery"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full w-auto h-auto object-contain rounded-2xl"
            />
            {lightbox.images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Foto anterior"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
                        : prev
                    )
                  }
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Próxima foto"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : prev
                    )
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
          {lightbox.images[lightbox.index].caption && (
            <p className="px-6 pb-6 text-center text-white text-sm font-bold">
              {lightbox.images[lightbox.index].caption}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
