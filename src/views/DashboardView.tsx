import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Building2, ExternalLink, Globe, Plus, Search, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { StatusIndicator } from '../components/StatusIndicator';

interface DashboardResponse {
  isDemo: boolean;
  kpis: {
    totalMinisites: number;
    publishedMinisites: number;
    demoMinisites: number;
    disabledMinisites: number;
    totalViews: number;
    registeredBusinesses: number;
    commercialLeads: number;
    proposalsSent: number;
    clientsWon: number;
    serviceRevenue: number;
    pendingTasks: number;
  };
  periodSeries: Array<{
    date: string;
    label: string;
    minisitesCriados: number;
    visualizacoes: number;
  }>;
  recentMinisites: Array<{
    id: number;
    title: string;
    slug: string;
    status: string;
    viewsCount: number;
    updatedAt: string;
    businessName: string;
    businessCategory: string;
    businessCity: string;
  }>;
  alerts: Array<{
    id: string;
    severity: 'warning' | 'error' | 'info';
    title: string;
    description: string;
    actionPath: string;
  }>;
}

export function DashboardView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { apiFetch, showDemoData, isDemoSession } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const effectiveDemo = isDemoSession || showDemoData;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<DashboardResponse>(`/api/dashboard?demo=${effectiveDemo ? 'true' : 'false'}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erro ao carregar painel.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, effectiveDemo]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 bg-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error || 'Não foi possível carregar os indicadores.'}
      </div>
    );
  }

  const maxViews = Math.max(1, ...data.periodSeries.map((d) => d.visualizacoes));

  const kpiCards = [
    { label: 'Minisites criados', value: data.kpis.totalMinisites },
    { label: 'Publicados', value: data.kpis.publishedMinisites },
    { label: 'Em demonstração', value: data.kpis.demoMinisites },
    { label: 'Desativados', value: data.kpis.disabledMinisites },
    { label: 'Visualizações totais', value: data.kpis.totalViews },
    { label: 'Empresas cadastradas', value: data.kpis.registeredBusinesses },
    { label: 'Leads comerciais', value: data.kpis.commercialLeads },
    { label: 'Propostas enviadas', value: data.kpis.proposalsSent },
    { label: 'Clientes conquistados', value: data.kpis.clientsWon },
    {
      label: 'Receita de serviços',
      value: data.kpis.serviceRevenue.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }),
    },
    { label: 'Tarefas pendentes', value: data.kpis.pendingTasks },
  ];

  const quickActions = [
    {
      label: 'Criar com IA',
      description: 'Cole o link do Google e gere a primeira versão.',
      icon: Sparkles,
      path: '/criar-minisite',
      accent: 'from-[#1677F2] to-[#5b4cf0]',
    },
    {
      label: 'Buscar empresas',
      description: 'Encontre oportunidades e leve para o CRM.',
      icon: Search,
      path: '/prospeccao',
      accent: 'from-sky-500 to-cyan-500',
    },
    {
      label: 'Gerir empresas',
      description: 'Edite cadastros e crie um minisite manualmente.',
      icon: Building2,
      path: '/empresas',
      accent: 'from-indigo-500 to-violet-500',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header & Main CTA */}
      <div className="surface-card overflow-hidden px-5 py-5 sm:px-6 sm:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-[radial-gradient(circle_at_84%_0%,rgba(22,119,242,.14),transparent_37%)]">
        <div>
          <h1 className="text-2xl font-bold text-[#10253D] tracking-tight">
            Visão geral da operação
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Acompanhe minisites ativos, visualizações, cadastros de empresas e alertas comerciais.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/minisites')}
          className="premium-action inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1677F2] hover:bg-[#1262CA] text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>+ Criar minisite com IA</span>
        </button>
      </div>

      <section>
        <div className="flex items-end justify-between gap-3 mb-3">
          <div>
            <h2 className="text-base font-bold text-[#10253D]">Comece por aqui</h2>
            <p className="text-xs text-slate-500 mt-0.5">Três atalhos para avançar pelo celular sem procurar menus.</p>
          </div>
          <Globe className="w-5 h-5 text-[#1677F2]" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.path}
                type="button"
                onClick={() => onNavigate(action.path)}
                className="surface-card group text-left p-4 sm:p-5 cursor-pointer"
              >
                <span className={`mb-4 inline-grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br ${action.accent} text-white shadow-lg shadow-slate-300/50`}>
                  <Icon className="w-5 h-5" />
                </span>
                <span className="block text-sm font-bold text-[#10253D]">{action.label}</span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-500">{action.description}</span>
                <span className="mt-3 flex items-center gap-1 text-xs font-bold text-[#1677F2]">Abrir <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" /></span>
              </button>
            );
          })}
        </div>
      </section>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
        {kpiCards.map((item) => (
          <div
            key={item.label}
            className="surface-card p-4 flex flex-col justify-between"
          >
            <div className="text-xs font-medium text-slate-500">{item.label}</div>
            <div className="mt-2 text-2xl font-bold text-[#10253D] tabular-nums">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Chart + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="surface-card lg:col-span-2 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-semibold text-[#10253D]">
                Atividade nos últimos 7 dias
              </h2>
              <p className="text-xs text-slate-500">
                Criação de minisites e distribuição de visualizações por dia
              </p>
            </div>
          </div>

          <div className="h-48 flex items-end justify-between gap-3 pt-4 border-b border-slate-100">
            {data.periodSeries.map((point) => {
              const barHeightPct = Math.max(8, Math.round((point.visualizacoes / maxViews) * 100));
              return (
                <div key={point.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {point.visualizacoes}
                  </div>
                  <div className="w-full max-w-[44px] bg-slate-100 rounded-t-md h-32 flex items-end overflow-hidden">
                    <div
                      className="w-full bg-[#1677F2] rounded-t-md transition-all duration-300"
                      style={{ height: `${point.visualizacoes > 0 ? barHeightPct : 4}%` }}
                    />
                  </div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums pb-1">
                    {point.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Alerts */}
        <div className="surface-card p-5 sm:p-6 flex flex-col">
          <h2 className="text-base font-semibold text-[#10253D]">Alertas operacionais</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Itens que requerem revisão ou acompanhamento
          </p>

          <div className="mt-4 space-y-3 flex-1">
            {data.alerts.length === 0 ? (
              <div className="text-sm text-slate-500 py-8 text-center">
                Nenhuma pendência crítica no momento.
              </div>
            ) : (
              data.alerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onNavigate(alert.actionPath)}
                  className="w-full text-left p-3.5 rounded-lg border border-slate-200 hover:border-[#1677F2] transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        alert.severity === 'error'
                          ? 'text-red-600'
                          : alert.severity === 'warning'
                            ? 'text-amber-600'
                            : 'text-[#1677F2]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#10253D]">{alert.title}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{alert.description}</div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Minisites */}
      <div className="surface-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#10253D]">Minisites recentes</h2>
            <p className="text-xs text-slate-500">Últimas páginas criadas ou atualizadas</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/minisites')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1677F2] hover:underline cursor-pointer"
          >
            <span>Ver todos</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {data.recentMinisites.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">
              Nenhum minisite encontrado nesta base.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/minisites')}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1677F2] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Criar primeiro minisite</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.recentMinisites.map((item) => (
              <div
                key={item.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#10253D] truncate">{item.title}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{item.businessName}</span>
                    {item.businessCity && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.businessCity}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">{item?.slug || ''}</span>
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0">
                  <StatusIndicator status={item.status} />
                  <span className="text-xs font-mono text-slate-600 tabular-nums">
                    {item.viewsCount} views
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      item?.slug &&
                      onNavigate(
                        item.status === 'publicado' ? `/${item.slug}` : `/demo/${item.slug}`
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1677F2] hover:underline cursor-pointer"
                  >
                    <span>{item.status === 'publicado' ? 'Abrir site' : 'Prévia'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
