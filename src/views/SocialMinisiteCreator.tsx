import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, Link2, Loader2, Sparkles, TriangleAlert, X } from 'lucide-react';
import { InstagramLogo, TikTokLogo } from '../components/SocialIcons';
import {
  assessSocialData,
  buildDemoReviewedSocialData,
  isAllowedSocialImageUrl,
  mergeSocialProfiles,
  parseSocialProfileInput,
  parseWhatsappInput,
  rgbToHex,
  SOCIAL_PLATFORM_LABEL,
  suggestPaletteFromColors,
  validateCommercialLink,
  DEFAULT_SOCIAL_PALETTE,
  type ReviewedSocialData,
  type SocialPalette,
  type SocialPlatform,
  type SocialProfileData,
  type WeightedColor,
} from '../lib/social-profile';

interface ImportStep {
  step: string;
  status: 'done' | 'limited' | 'error';
  detail?: string;
}

interface SocialLimitation {
  code: string;
  platform: SocialPlatform;
  message: string;
  options: Array<'manual' | 'connect_owner'>;
}

interface ImportResultItem {
  platform: SocialPlatform;
  input: string;
  ok: boolean;
  profile?: SocialProfileData;
  limitation?: SocialLimitation;
  steps: ImportStep[];
}

type ApiFetch = <T = unknown>(url: string, options?: RequestInit) => Promise<T>;

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-[#10253D] placeholder:text-slate-400 focus:outline-none focus:border-[#1677F2]';
const labelClass = 'block text-[11px] font-medium text-slate-600 mb-1';

async function sampleImageColors(
  url: string,
  apiFetchBlob: (url: string) => Promise<Blob>
): Promise<WeightedColor[]> {
  let objectUrl = '';
  try {
    let src = url;
    if (isAllowedSocialImageUrl(url)) {
      const blob = await apiFetchBlob(`/api/social/image-proxy?url=${encodeURIComponent(url)}`);
      objectUrl = URL.createObjectURL(blob);
      src = objectUrl;
    }
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const buckets = new Map<string, number>();
    for (let i = 0; i < pixels.length; i += 16) {
      const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
      if (a < 128) continue;
      const key = `${r >> 4},${g >> 4},${b >> 4}`;
      buckets.set(key, (buckets.get(key) || 0) + 1);
    }
    return [...buckets.entries()].map(([key, weight]) => {
      const [r, g, b] = key.split(',').map((v) => Number(v) * 16 + 8);
      return { hex: rgbToHex(r, g, b), weight };
    });
  } catch {
    return [];
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function SocialMinisiteCreator({
  initialPlatform,
  apiFetch,
  apiFetchBlob,
  effectiveDemo,
  canCreate,
  onNavigate,
}: {
  initialPlatform: SocialPlatform;
  apiFetch: ApiFetch;
  apiFetchBlob: (url: string) => Promise<Blob>;
  effectiveDemo: boolean;
  canCreate: boolean;
  onNavigate: (path: string) => void;
}) {
  const [primaryPlatform, setPrimaryPlatform] = useState<SocialPlatform>(initialPlatform);
  const [primaryInput, setPrimaryInput] = useState('');
  const [showSecond, setShowSecond] = useState(false);
  const [secondPlatform, setSecondPlatform] = useState<SocialPlatform>(
    initialPlatform === 'instagram' ? 'tiktok' : 'instagram'
  );
  const [secondInput, setSecondInput] = useState('');
  const [sameBrandConfirmed, setSameBrandConfirmed] = useState(false);

  const [importing, setImporting] = useState(false);
  const [steps, setSteps] = useState<ImportStep[]>([]);
  const [limitations, setLimitations] = useState<SocialLimitation[]>([]);
  const [importedProfiles, setImportedProfiles] = useState<SocialProfileData[]>([]);
  const [connecting, setConnecting] = useState<SocialPlatform | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const [showManual, setShowManual] = useState(false);
  const [manual, setManual] = useState({
    brandName: '',
    category: '',
    bio: '',
    whatsapp: '',
    website: '',
    profileImageUrl: '',
  });
  const [manualFeed, setManualFeed] = useState<Array<{ url: string; caption: string }>>([]);
  const [uploading, setUploading] = useState<string | null>(null);

  // Editable review state
  const [review, setReview] = useState<ReviewedSocialData | null>(null);
  const [selectedFeed, setSelectedFeed] = useState<boolean[]>([]);
  const [palette, setPalette] = useState<SocialPalette>({ ...DEFAULT_SOCIAL_PALETTE });
  const [paletteSource, setPaletteSource] = useState<'image' | 'operator' | 'default'>('default');
  const [paletteNote, setPaletteNote] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setPrimaryPlatform(initialPlatform);
    setSecondPlatform(initialPlatform === 'instagram' ? 'tiktok' : 'instagram');
  }, [initialPlatform]);

  useEffect(
    () => () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    },
    []
  );

  const currentReviewed = useMemo<ReviewedSocialData | null>(() => {
    if (!review) return null;
    return {
      ...review,
      feedImages: review.feedImages.filter((_, idx) => selectedFeed[idx] !== false),
    };
  }, [review, selectedFeed]);

  const assessment = useMemo(
    () => (currentReviewed ? assessSocialData(currentReviewed) : null),
    [currentReviewed]
  );

  const applyReview = useCallback(
    async (data: ReviewedSocialData) => {
      setReview(data);
      setSelectedFeed(data.feedImages.map(() => true));
      setPaletteNote('Analisando as cores da foto de perfil e do feed…');
      const weighted: WeightedColor[] = [];
      if (data.profileImageUrl) {
        const colors = await sampleImageColors(data.profileImageUrl, apiFetchBlob);
        weighted.push(...colors.map((c) => ({ ...c, weight: c.weight * 3 })));
      }
      for (const img of data.feedImages.slice(0, 3)) {
        weighted.push(...(await sampleImageColors(img.url, apiFetchBlob)));
      }
      if (weighted.length > 0) {
        setPalette(suggestPaletteFromColors(weighted));
        setPaletteSource('image');
        setPaletteNote('Paleta sugerida a partir das cores recorrentes das imagens. Edite se quiser.');
      } else {
        setPalette({ ...DEFAULT_SOCIAL_PALETTE });
        setPaletteSource('default');
        setPaletteNote(
          'Não foi possível amostrar as cores aqui; a IA sugere a paleta a partir das imagens ao gerar, e você pode editar depois no editor.'
        );
      }
    },
    [apiFetchBlob]
  );

  const tryMerge = useCallback(
    async (profiles: SocialProfileData[], confirmed: boolean) => {
      if (profiles.length === 0) return;
      const merged = mergeSocialProfiles(profiles, { sameBrandConfirmed: confirmed });
      if (!merged.ok) {
        setError(merged.error);
        return;
      }
      setError(null);
      await applyReview(merged.data);
    },
    [applyReview]
  );

  const handleImport = async () => {
    setError(null);
    setLimitations([]);
    setSteps([{ step: 'Validando perfil', status: 'done' }]);
    const requests = [{ platform: primaryPlatform, input: primaryInput.trim() }];
    if (!requests[0].input) {
      setError('Informe o @usuário ou a URL do perfil.');
      return;
    }
    const parsedPrimary = parseSocialProfileInput(requests[0].input, primaryPlatform);
    if (!parsedPrimary.ok) {
      setError(parsedPrimary.error);
      return;
    }
    if (showSecond && secondInput.trim()) {
      const parsedSecond = parseSocialProfileInput(secondInput.trim(), secondPlatform);
      if (!parsedSecond.ok) {
        setError(parsedSecond.error);
        return;
      }
      requests.push({ platform: secondPlatform, input: secondInput.trim() });
    }
    setImporting(true);
    try {
      const res = await apiFetch<{ results: ImportResultItem[] }>('/api/social/import', {
        method: 'POST',
        body: JSON.stringify({ profiles: requests, isDemo: effectiveDemo }),
      });
      const allSteps = res.results.flatMap((r) => r.steps || []);
      setSteps(allSteps);
      const profiles = res.results.filter((r) => r.ok && r.profile).map((r) => r.profile!);
      const limits = res.results.filter((r) => !r.ok && r.limitation).map((r) => r.limitation!);
      setLimitations(limits);
      if (profiles.length > 0) {
        setImportedProfiles(profiles);
        await tryMerge(profiles, sameBrandConfirmed);
      }
      if (limits.length > 0 && profiles.length === 0) {
        setShowManual(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao importar o perfil.');
      setShowManual(true);
    } finally {
      setImporting(false);
    }
  };

  const handleConnectOwner = async (platform: SocialPlatform) => {
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        authorizeUrl?: string;
        state?: string;
        limitation?: SocialLimitation;
      }>('/api/social/connect/start', {
        method: 'POST',
        body: JSON.stringify({ platform }),
      });
      if (!res.ok || !res.authorizeUrl || !res.state) {
        if (res.limitation) {
          setLimitations((prev) => [
            ...prev.filter((l) => l.code !== res.limitation!.code),
            res.limitation!,
          ]);
          setShowManual(true);
        }
        return;
      }
      window.open(res.authorizeUrl, '_blank', 'noopener,noreferrer');
      setConnecting(platform);
      const state = res.state;
      const startedAt = Date.now();
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        if (Date.now() - startedAt > 10 * 60 * 1000) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          setConnecting(null);
          setError('A conexão expirou. Inicie novamente ou preencha manualmente.');
          return;
        }
        try {
          const result = await apiFetch<{
            status: 'pending' | 'ready' | 'error' | 'expired';
            profile?: SocialProfileData;
            error?: string;
          }>(`/api/social/connect/result?state=${encodeURIComponent(state)}`);
          if (result.status === 'ready' && result.profile) {
            if (pollRef.current) window.clearInterval(pollRef.current);
            setConnecting(null);
            const next = [
              ...importedProfiles.filter((p) => p.platform !== result.profile!.platform),
              result.profile,
            ].slice(0, 2);
            setImportedProfiles(next);
            setSteps((prev) => [
              ...prev,
              { step: 'Conta do titular conectada', status: 'done', detail: `@${result.profile!.username}` },
            ]);
            await tryMerge(next, sameBrandConfirmed || next.length === 1);
          } else if (result.status === 'error' || result.status === 'expired') {
            if (pollRef.current) window.clearInterval(pollRef.current);
            setConnecting(null);
            setError(result.error || 'Não foi possível conectar a conta do titular.');
            setShowManual(true);
          }
        } catch {
          // keep polling until timeout
        }
      }, 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao iniciar a conexão do titular.');
    }
  };

  const uploadImage = async (file: File, onSuccess: (url: string) => void, target: string) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Use imagens JPG, PNG ou WebP.');
      return;
    }
    setUploading(target);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, mimeType: file.type, dataBase64: dataUrl }),
      });
      onSuccess(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro no upload de imagem.');
    } finally {
      setUploading(null);
    }
  };

  const applyManual = async () => {
    setError(null);
    if (!manual.brandName.trim()) {
      setError('Informe o nome da marca para continuar manualmente.');
      return;
    }
    const whatsapp = manual.whatsapp.trim() ? parseWhatsappInput(manual.whatsapp) : null;
    if (manual.whatsapp.trim() && !whatsapp) {
      setError('WhatsApp inválido: informe um link wa.me válido ou um número com DDD.');
      return;
    }
    const profileRefs: ReviewedSocialData['profiles'] = [];
    const primary = parseSocialProfileInput(primaryInput, primaryPlatform);
    if (primary.ok) {
      profileRefs.push({
        platform: primary.platform,
        username: primary.username,
        profileUrl: primary.profileUrl,
        obtainedVia: 'manual',
      });
    }
    if (showSecond && secondInput.trim()) {
      const second = parseSocialProfileInput(secondInput, secondPlatform);
      if (second.ok && sameBrandConfirmed) {
        profileRefs.push({
          platform: second.platform,
          username: second.username,
          profileUrl: second.profileUrl,
          obtainedVia: 'manual',
        });
      }
    }
    const data: ReviewedSocialData = {
      brandName: manual.brandName.trim(),
      category: manual.category.trim(),
      bio: manual.bio.trim(),
      profileImageUrl: manual.profileImageUrl,
      feedImages: manualFeed.map((img) => ({ url: img.url, caption: img.caption })),
      whatsappUrl: whatsapp?.url || '',
      whatsappPhone: whatsapp?.phone || '',
      websiteUrl: manual.website.trim(),
      links: [],
      profiles: profileRefs,
      supportedServices: [],
      provenance: {
        brandName: { source: 'manual', detail: 'Preenchido manualmente' },
        bio: { source: 'manual', detail: 'Preenchido manualmente' },
        profileImageUrl: { source: 'manual', detail: 'Imagem enviada pelo operador' },
        whatsapp: { source: 'manual', detail: 'Informado pelo operador' },
      },
      limitations: limitations.map((l) => l.message),
    };
    await applyReview(data);
  };

  const handleGenerate = async () => {
    if (!currentReviewed) return;
    if (!canCreate) {
      setError('Para criar e persistir novos minisites, entre com sua conta autorizada.');
      return;
    }
    if (!currentReviewed.brandName.trim()) {
      setError('Confirme o nome da marca antes de gerar.');
      return;
    }
    if (currentReviewed.whatsappUrl && !parseWhatsappInput(currentReviewed.whatsappUrl)) {
      setError('WhatsApp inválido: informe um link wa.me/api.whatsapp.com válido ou número com DDD.');
      return;
    }
    if (currentReviewed.websiteUrl && !validateCommercialLink(currentReviewed.websiteUrl)) {
      setError('Site/link comercial inválido: use uma URL https válida ou deixe vazio.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{
        minisite: { id: number; slug: string; title: string };
        aiUsed: boolean;
        aiNote: string | null;
      }>('/api/minisites', {
        method: 'POST',
        body: JSON.stringify({
          useAi: true,
          isDemo: effectiveDemo,
          social: {
            data: currentReviewed,
            palette,
            paletteSource,
          },
        }),
      });
      if (!res?.minisite?.id) throw new Error('O servidor não retornou o rascunho criado.');
      onNavigate(`/minisites/${res.minisite.id}/editar`);
    } catch (err) {
      setError(
        `${err instanceof Error ? err.message : 'Falha ao gerar o rascunho.'} Os dados revisados foram mantidos — tente gerar novamente sem reimportar.`
      );
    } finally {
      setCreating(false);
    }
  };

  const platformButton = (platform: SocialPlatform, value: SocialPlatform, onPick: (p: SocialPlatform) => void) => (
    <button
      key={platform}
      type="button"
      onClick={() => onPick(platform)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
        value === platform
          ? 'bg-[#10253D] text-white border-[#10253D]'
          : 'bg-white text-[#10253D] border-slate-300 hover:bg-slate-50'
      }`}
    >
      {platform === 'instagram' ? <InstagramLogo className="w-3.5 h-3.5" /> : <TikTokLogo className="w-3.5 h-3.5" />}
      {SOCIAL_PLATFORM_LABEL[platform]}
    </button>
  );

  const paletteFields: Array<{ key: keyof SocialPalette; label: string }> = [
    { key: 'primaryColor', label: 'Principal' },
    { key: 'secondaryColor', label: 'Secundária' },
    { key: 'accentColor', label: 'Destaque' },
    { key: 'backgroundColor', label: 'Fundo' },
    { key: 'surfaceColor', label: 'Superfície' },
    { key: 'textColor', label: 'Texto' },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-600">
        Transforme um perfil comercial sem site próprio em rascunho de minisite para revisão da
        equipe. A publicação só acontece depois, com confirmação de autorização de uso da marca e
        das imagens.
      </p>

      {effectiveDemo && (
        <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            Modo Demonstração: use o perfil fictício <strong>@barbearia.aurora.demo</strong> (sem
            site, só WhatsApp na bio) para gerar uma prévia em segundos, sem credenciais.
          </span>
          <button
            type="button"
            onClick={() => {
              setPrimaryPlatform('instagram');
              setPrimaryInput('@barbearia.aurora.demo');
              setLimitations([]);
              setSteps([
                { step: 'Perfil identificado', status: 'done', detail: '@barbearia.aurora.demo' },
                { step: 'Demonstração', status: 'done', detail: 'Perfil fictício, sem credenciais' },
              ]);
              void applyReview(buildDemoReviewedSocialData());
            }}
            className="px-3 py-1.5 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Usar perfil de demonstração
          </button>
        </div>
      )}

      {/* Primary profile */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {platformButton('instagram', primaryPlatform, setPrimaryPlatform)}
          {platformButton('tiktok', primaryPlatform, setPrimaryPlatform)}
        </div>
        <label className={labelClass}>
          @usuário ou URL do perfil de {SOCIAL_PLATFORM_LABEL[primaryPlatform]}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={primaryInput}
            onChange={(e) => setPrimaryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleImport();
              }
            }}
            placeholder={
              primaryPlatform === 'instagram'
                ? '@minhaloja ou https://www.instagram.com/minhaloja/'
                : '@minhaloja ou https://www.tiktok.com/@minhaloja'
            }
            className={`${inputClass} flex-1`}
          />
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={importing}
            className="px-5 py-2.5 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {importing && <Loader2 className="w-4 h-4 animate-spin" />}
            {importing ? 'Importando…' : 'Importar perfil'}
          </button>
        </div>
        {primaryPlatform === 'tiktok' && (
          <p className="text-[11px] text-slate-500">
            O TikTok não permite consulta comercial por @ de terceiros nas APIs oficiais. A
            importação automática exige que o titular conecte a conta; sem isso, use o
            preenchimento manual.
          </p>
        )}
      </div>

      {/* Second profile */}
      {!showSecond ? (
        <button
          type="button"
          onClick={() => setShowSecond(true)}
          className="text-xs font-semibold text-[#1677F2] hover:underline cursor-pointer"
        >
          + Adicionar segundo perfil da mesma marca
        </button>
      ) : (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#10253D]">Segundo perfil</span>
            <button
              type="button"
              onClick={() => setShowSecond(false)}
              className="text-slate-500 hover:text-[#10253D] cursor-pointer"
              aria-label="Remover segundo perfil"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {platformButton('instagram', secondPlatform, setSecondPlatform)}
            {platformButton('tiktok', secondPlatform, setSecondPlatform)}
          </div>
          <input
            type="text"
            value={secondInput}
            onChange={(e) => setSecondInput(e.target.value)}
            placeholder="@usuario ou URL do segundo perfil"
            className={inputClass}
          />
          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={sameBrandConfirmed}
              onChange={(e) => setSameBrandConfirmed(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Confirmo que os dois perfis pertencem à mesma marca. (@ iguais em plataformas
              diferentes não provam que é a mesma empresa.)
            </span>
          </label>
          {importedProfiles.length > 1 && !review && (
            <button
              type="button"
              disabled={!sameBrandConfirmed}
              onClick={() => void tryMerge(importedProfiles, sameBrandConfirmed)}
              className="px-3 py-1.5 rounded-lg bg-[#10253D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Mesclar perfis confirmados
            </button>
          )}
        </div>
      )}

      {/* Progress */}
      {steps.length > 0 && (
        <ol className="space-y-1.5" aria-live="polite">
          {steps.map((step, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
              {step.status === 'done' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
              ) : (
                <TriangleAlert className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
              )}
              <span>
                <strong className="text-[#10253D]">{step.step}</strong>
                {step.detail ? ` — ${step.detail}` : ''}
              </span>
            </li>
          ))}
          {importing && (
            <li className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Consultando a plataforma…
            </li>
          )}
          {connecting && (
            <li className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Aguardando o titular concluir a
              conexão de {SOCIAL_PLATFORM_LABEL[connecting]} na aba aberta…
            </li>
          )}
        </ol>
      )}

      {/* Limitations */}
      {limitations.map((limitation) => (
        <div
          key={limitation.code}
          className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2"
        >
          <p>{limitation.message}</p>
          <div className="flex flex-wrap gap-2">
            {limitation.options.includes('connect_owner') && (
              <button
                type="button"
                onClick={() => void handleConnectOwner(limitation.platform)}
                disabled={connecting === limitation.platform}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10253D] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Link2 className="w-3.5 h-3.5" />
                Conectar conta do titular ({SOCIAL_PLATFORM_LABEL[limitation.platform]})
              </button>
            )}
            {limitation.options.includes('manual') && (
              <button
                type="button"
                onClick={() => setShowManual(true)}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 text-xs font-semibold cursor-pointer"
              >
                Preencher manualmente
              </button>
            )}
          </div>
        </div>
      ))}

      {!showManual && !review && (
        <button
          type="button"
          onClick={() => setShowManual(true)}
          className="text-xs font-semibold text-[#1677F2] hover:underline cursor-pointer"
        >
          Prefiro preencher os dados manualmente
        </button>
      )}

      {/* Manual form */}
      {showManual && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <h3 className="text-xs font-bold text-[#10253D] uppercase tracking-wider">
            Dados manuais do perfil
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Nome da marca *</label>
              <input
                value={manual.brandName}
                onChange={(e) => setManual((m) => ({ ...m, brandName: e.target.value }))}
                placeholder="Ex.: Barbearia Aurora"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Segmento</label>
              <input
                value={manual.category}
                onChange={(e) => setManual((m) => ({ ...m, category: e.target.value }))}
                placeholder="Ex.: Barbearia"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Bio</label>
              <textarea
                rows={3}
                value={manual.bio}
                onChange={(e) => setManual((m) => ({ ...m, bio: e.target.value }))}
                placeholder="Cole a bio do perfil (serviços, diferenciais, chamada para o WhatsApp…)"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>WhatsApp (link wa.me ou número com DDD)</label>
              <input
                value={manual.whatsapp}
                onChange={(e) => setManual((m) => ({ ...m, whatsapp: e.target.value }))}
                placeholder="https://wa.me/5511999999999 ou (11) 99999-9999"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Site / link comercial (opcional)</label>
              <input
                value={manual.website}
                onChange={(e) => setManual((m) => ({ ...m, website: e.target.value }))}
                placeholder="https://…"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {manual.profileImageUrl && (
              <img
                src={manual.profileImageUrl}
                alt="Foto de perfil"
                className="w-14 h-14 rounded-xl object-contain bg-white border border-slate-200"
              />
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#10253D] cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              {uploading === 'manual-profile' ? 'Enviando…' : 'Foto de perfil / logotipo'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void uploadImage(
                      file,
                      (url) => setManual((m) => ({ ...m, profileImageUrl: url })),
                      'manual-profile'
                    );
                  }
                }}
              />
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#10253D] cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              {uploading === 'manual-feed' ? 'Enviando…' : 'Imagens do feed'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files || [])].slice(0, 6 - manualFeed.length);
                  files.forEach((file) => {
                    void uploadImage(
                      file,
                      (url) => setManualFeed((prev) => [...prev, { url, caption: '' }].slice(0, 6)),
                      'manual-feed'
                    );
                  });
                }}
              />
            </label>
          </div>
          {manualFeed.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {manualFeed.map((img, idx) => (
                <img
                  key={idx}
                  src={img.url}
                  alt={`Feed ${idx + 1}`}
                  className="w-20 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void applyManual()}
            className="px-4 py-2 rounded-lg bg-[#10253D] hover:bg-[#193556] text-white text-xs font-semibold cursor-pointer"
          >
            Revisar dados manuais
          </button>
        </div>
      )}

      {/* Review */}
      {review && assessment && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#10253D] uppercase tracking-wider">
              Revisão dos dados importados
            </h3>
            {review.profiles.length > 0 && (
              <span className="text-[11px] text-slate-600">
                Origem:{' '}
                {review.profiles
                  .map((p) => `${SOCIAL_PLATFORM_LABEL[p.platform]} @${p.username}`)
                  .join(' · ')}
              </span>
            )}
          </div>

          {review.limitations.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
              {review.limitations.map((item, idx) => (
                <p key={idx}>{item}</p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>
                Nome da marca
                {review.provenance.brandName?.detail ? ` · ${review.provenance.brandName.detail}` : ''}
              </label>
              <input
                value={review.brandName}
                onChange={(e) => setReview((r) => (r ? { ...r, brandName: e.target.value } : r))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Segmento</label>
              <input
                value={review.category}
                onChange={(e) => setReview((r) => (r ? { ...r, category: e.target.value } : r))}
                placeholder="Ex.: Barbearia, confeitaria, loja de roupas…"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>
                Bio / descrição
                {review.provenance.bio?.detail ? ` · ${review.provenance.bio.detail}` : ''}
              </label>
              <textarea
                rows={3}
                value={review.bio}
                onChange={(e) => setReview((r) => (r ? { ...r, bio: e.target.value } : r))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>
                WhatsApp (link validado ou número)
                {review.provenance.whatsapp?.detail ? ` · ${review.provenance.whatsapp.detail}` : ''}
              </label>
              <input
                value={review.whatsappUrl}
                onChange={(e) => {
                  const parsed = parseWhatsappInput(e.target.value);
                  setReview((r) =>
                    r
                      ? {
                          ...r,
                          whatsappUrl: parsed ? parsed.url : e.target.value,
                          whatsappPhone: parsed ? parsed.phone : '',
                        }
                      : r
                  );
                }}
                placeholder="https://wa.me/55…"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Site / link comercial</label>
              <input
                value={review.websiteUrl}
                onChange={(e) => setReview((r) => (r ? { ...r, websiteUrl: e.target.value } : r))}
                placeholder="https://… (vazio se só tiver WhatsApp)"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-start gap-4">
            <div className="space-y-1.5">
              <span className={labelClass}>Foto de perfil (imagem principal da capa)</span>
              {review.profileImageUrl ? (
                <img
                  src={review.profileImageUrl}
                  alt={review.brandName}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-xl object-contain bg-white border border-slate-200"
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-500 text-center px-1">
                  Sem imagem
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-[#10253D] cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                {uploading === 'review-profile' ? 'Enviando…' : 'Substituir imagem'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void uploadImage(
                        file,
                        (url) => setReview((r) => (r ? { ...r, profileImageUrl: url } : r)),
                        'review-profile'
                      );
                    }
                  }}
                />
              </label>
            </div>

            {review.feedImages.length > 0 && (
              <div className="flex-1 min-w-[220px] space-y-1.5">
                <span className={labelClass}>Imagens do feed (selecione as que entram na galeria)</span>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {review.feedImages.map((img, idx) => (
                    <label key={idx} className="shrink-0 w-24 cursor-pointer space-y-1">
                      <img
                        src={img.url}
                        alt={img.caption || `Publicação ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className={`w-24 h-16 rounded-lg object-cover border-2 ${
                          selectedFeed[idx] !== false ? 'border-[#1677F2]' : 'border-slate-200 opacity-50'
                        }`}
                      />
                      <span className="flex items-start gap-1 text-[10px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={selectedFeed[idx] !== false}
                          onChange={(e) =>
                            setSelectedFeed((prev) =>
                              prev.map((v, i) => (i === idx ? e.target.checked : v))
                            )
                          }
                        />
                        <span className="line-clamp-2">{img.caption || 'Publicação recente'}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {review.links.length > 0 && (
            <div className="text-[11px] text-slate-600">
              <span className="font-semibold text-[#10253D]">Links validados: </span>
              {review.links.map((link) => link.url).join(' · ')}
            </div>
          )}

          {/* Palette */}
          <div className="space-y-2">
            <span className={labelClass}>Paleta sugerida (editável antes e depois da geração)</span>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {paletteFields.map((field) => (
                <label key={field.key} className="space-y-1">
                  <span
                    className="block h-9 rounded-lg border border-slate-300"
                    style={{ backgroundColor: palette[field.key] }}
                  />
                  <span className="flex items-center gap-1 text-[10px] text-slate-600">
                    <input
                      type="color"
                      value={palette[field.key]}
                      onChange={(e) => {
                        setPalette((p) => ({ ...p, [field.key]: e.target.value.toUpperCase() }));
                        setPaletteSource('operator');
                      }}
                      className="w-5 h-5 cursor-pointer bg-transparent"
                      aria-label={`Cor ${field.label}`}
                    />
                    {field.label}
                  </span>
                </label>
              ))}
            </div>
            {paletteNote && <p className="text-[11px] text-slate-500">{paletteNote}</p>}
          </div>

          {/* Imported vs needs confirmation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
              <div className="font-bold text-[#10253D] mb-1.5">Importado / confirmado</div>
              {assessment.importedFields.length === 0 && <p className="text-slate-500">Nada ainda.</p>}
              <ul className="space-y-1">
                {assessment.importedFields.map((item) => (
                  <li key={item.field} className="flex items-start gap-1.5 text-slate-700">
                    <Check className="w-3 h-3 text-emerald-600 mt-0.5 shrink-0" />
                    <span>
                      {item.label}
                      {item.detail ? <span className="text-slate-500"> — {item.detail}</span> : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
              <div className="font-bold text-[#10253D] mb-1.5">Precisa de confirmação</div>
              <ul className="space-y-1">
                {assessment.needsConfirmation.map((item) => (
                  <li key={item.field} className="flex items-start gap-1.5 text-slate-700">
                    <TriangleAlert className="w-3 h-3 text-amber-600 mt-0.5 shrink-0" />
                    <span>
                      {item.label}
                      {item.detail ? <span className="text-slate-500"> — {item.detail}</span> : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500">
              {assessment.sufficient
                ? 'Dados suficientes: gere o rascunho em um clique e ajuste no editor.'
                : 'Dados parciais: o rascunho é gerado só com o que está sustentado; o restante fica para revisão.'}{' '}
              Salvo como {effectiveDemo ? 'demonstração' : 'rascunho'} em Minisites, com prévia
              para a equipe.
            </p>
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {creating ? 'Gerando rascunho…' : 'Gerar rascunho com IA'}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}
    </div>
  );
}
