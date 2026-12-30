import { Component, type ReactNode } from 'react';

/**
 * Defesa contra tela branca: se algum bloco/dado inesperado quebrar a
 * renderização do minisite, o visitante vê uma mensagem com ação de
 * recarregar em vez de uma página vazia.
 */
export class MinisiteErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Erro ao renderizar minisite:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-[#FAF5ED]">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-[#10253D]">Algo não carregou por aqui</h1>
          <p className="mt-2 text-sm text-slate-600">
            Tivemos um problema ao montar esta página. Recarregue para tentar novamente.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 px-4 py-2 rounded-lg bg-[#1677F2] text-white text-sm font-semibold cursor-pointer"
          >
            Recarregar página
          </button>
        </div>
      </main>
    );
  }
}
