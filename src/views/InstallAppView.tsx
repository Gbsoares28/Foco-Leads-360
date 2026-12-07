import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, MonitorDown, Share2, Smartphone } from 'lucide-react';

type DeferredInstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export function InstallAppView() {
  const [installPrompt, setInstallPrompt] = useState<DeferredInstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIsIos(/iPad|iPhone|iPod/.test(window.navigator.userAgent));
    const onBeforeInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as DeferredInstallPrompt); };
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onBeforeInstall); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setInstallPrompt(null);
  };

  return <div className="max-w-4xl space-y-6">
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="relative bg-gradient-to-br from-[#10253D] via-[#12385A] to-[#1677F2] px-6 py-8 text-white sm:px-9 sm:py-10">
        <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
          <img src="/brand/foco-leads-360-logo.png" alt="Logo Foco Leads 360" className="h-20 w-20 rounded-2xl bg-white p-2 object-contain shadow-xl" />
          <div className="max-w-xl"><p className="text-sm font-semibold text-emerald-300">Foco Leads 360 no seu dispositivo</p><h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Instale como aplicativo</h1><p className="mt-2 text-sm leading-6 text-slate-200">Acesse o painel mais rápido, com o ícone oficial e experiência de aplicativo no celular ou computador.</p></div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-9"><div className="flex items-center gap-2 text-sm text-slate-600"><CheckCircle2 className="h-5 w-5 text-emerald-600" />{installed ? 'Este dispositivo já está usando o aplicativo instalado.' : 'A instalação não exige download pela loja de aplicativos.'}</div>{installPrompt && !installed && <button type="button" onClick={handleInstall} className="inline-flex items-center gap-2 rounded-xl bg-[#1677F2] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1262CA] active:scale-[.98]"><Download className="h-4 w-4" />Instalar agora</button>}</div>
    </section>
    <section className="grid gap-5 md:grid-cols-2">
      <article className={`rounded-2xl border p-6 shadow-sm ${isIos ? 'border-[#1677F2] bg-blue-50/30' : 'border-slate-200 bg-white'}`}><div className="flex items-center gap-3"><div className="rounded-xl bg-slate-100 p-3 text-[#10253D]"><Smartphone className="h-6 w-6" /></div><div><h2 className="font-bold text-[#10253D]">iPhone e iPad</h2><p className="text-xs text-slate-500">Safari no iOS</p></div></div><ol className="mt-5 space-y-3 text-sm leading-6 text-slate-600"><li><strong className="text-[#10253D]">1.</strong> Abra o Foco Leads 360 no <strong>Safari</strong>.</li><li className="flex gap-2"><Share2 className="mt-1 h-4 w-4 shrink-0 text-[#1677F2]" /><span><strong className="text-[#10253D]">2.</strong> Toque em <strong>Compartilhar</strong> na barra do navegador.</span></li><li><strong className="text-[#10253D]">3.</strong> Selecione <strong>Adicionar à Tela de Início</strong> e confirme em <strong>Adicionar</strong>.</li></ol></article>
      <article className={`rounded-2xl border p-6 shadow-sm ${!isIos ? 'border-[#1677F2] bg-blue-50/30' : 'border-slate-200 bg-white'}`}><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><MonitorDown className="h-6 w-6" /></div><div><h2 className="font-bold text-[#10253D]">Android e computador</h2><p className="text-xs text-slate-500">Chrome ou Edge</p></div></div><ol className="mt-5 space-y-3 text-sm leading-6 text-slate-600"><li><strong className="text-[#10253D]">1.</strong> Abra o painel no <strong>Chrome</strong> ou <strong>Edge</strong>.</li><li><strong className="text-[#10253D]">2.</strong> Toque no menu <strong>⋮</strong> e escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</li><li><strong className="text-[#10253D]">3.</strong> Confirme a instalação. Quando disponível, use o botão <strong>Instalar agora</strong> acima.</li></ol></article>
    </section>
  </div>;
}
