// Escritório vivo da Central de Operações — motor puro de comportamentos.
// Os agentes ganham corpo blocky (estilo Roblox) e um ciclo de atividades
// ligado ao status real: trabalhando, no telefone, no smartphone, mexendo
// em arquivos e circulando pelo escritório.

export type Behavior =
  | 'pc' | 'telefone' | 'smartphone' | 'arquivos'
  | 'caminhando' | 'parado' | 'comemorando' | 'bloqueado' | 'pausado';

export const BEHAVIOR_LABELS: Record<Behavior, string> = {
  pc: 'mexendo no PC',
  telefone: 'falando no telefone',
  smartphone: 'mexendo no smartphone',
  arquivos: 'mexendo em arquivos',
  caminhando: 'circulando pelo escritório',
  parado: 'aguardando',
  comemorando: 'concluiu!',
  bloqueado: 'bloqueado',
  pausado: 'em pausa',
};

// Comportamento de trabalho preferido de cada função quando está executando.
export const WORK_BEHAVIOR: Record<string, Behavior[]> = {
  arthur: ['pc', 'pc', 'arquivos', 'smartphone'],
  aurora: ['telefone', 'smartphone', 'pc', 'telefone'],
  monique: ['telefone', 'pc', 'telefone', 'smartphone'],
  'ana-clara': ['smartphone', 'pc', 'telefone', 'arquivos'],
  jocelia: ['pc', 'pc', 'pc', 'smartphone'],
  priscila: ['pc', 'arquivos', 'smartphone', 'pc'],
  alice: ['arquivos', 'pc', 'arquivos', 'smartphone'],
  luis: ['pc', 'smartphone', 'pc', 'telefone'],
};

// Ciclo leve de quem está disponível: alterna tarefas e circula.
export const IDLE_CYCLE: Behavior[] = [
  'pc', 'smartphone', 'arquivos', 'caminhando', 'telefone', 'pc', 'caminhando', 'smartphone',
];

// Próximo comportamento conforme o status real do agente.
// `step` dessincroniza os agentes (cada um avança no seu ritmo).
export function nextBehavior(agentKey: string, status: string, step: number): Behavior {
  switch (status) {
    case 'executando': {
      const list = WORK_BEHAVIOR[agentKey] || ['pc'];
      return list[step % list.length];
    }
    case 'aguardando_resposta':
    case 'aguardando_pagamento':
      return step % 3 === 2 ? 'parado' : 'smartphone';
    case 'bloqueado':
      return 'bloqueado';
    case 'pausado':
      return 'pausado';
    case 'concluido':
      return step === 0 ? 'comemorando' : 'pc';
    case 'disponivel':
    default:
      return IDLE_CYCLE[step % IDLE_CYCLE.length];
  }
}

// Duração (ms) de cada comportamento antes de trocar — variação por agente
// para ninguém se mover em sincronia.
export function behaviorDuration(behavior: Behavior, seed: number): number {
  const base: Record<Behavior, number> = {
    pc: 7000, telefone: 6500, smartphone: 5500, arquivos: 6000,
    caminhando: 0, parado: 4000, comemorando: 3200, bloqueado: 9000, pausado: 12000,
  };
  return base[behavior] + ((seed * 1373) % 3500);
}
