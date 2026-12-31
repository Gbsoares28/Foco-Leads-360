// Estruturas iniciais por segmento (todos os planos), aplicadas na criação
// sem inventar conteúdo: blocos vazios não aparecem no site público até o
// operador preencher; limites de plano valem na renderização/gravação.

import { detectSegment, type SegmentKey } from './section-texts.ts';

export interface StarterBlock {
  blockType: string;
  visible: boolean;
  content: Record<string, unknown>;
}

const catalog = (title: string): StarterBlock => ({
  blockType: 'catalogo', visible: true,
  content: { title, items: [], starter: true },
});
const faq = (): StarterBlock => ({
  blockType: 'faq', visible: true,
  content: { title: 'Perguntas frequentes', items: [], starter: true },
});
const scheduling = (label: string): StarterBlock => ({
  blockType: 'agendamento', visible: true,
  content: { title: 'Agende seu horário', buttons: [], starterLabel: label, starter: true },
});

export function starterBlocksForSegment(segment: SegmentKey): StarterBlock[] {
  switch (segment) {
    case 'restaurante':
      // Cardápio + horário (nativo no topo) + pedidos pelo WhatsApp do catálogo.
      return [catalog('Cardápio'), faq()];
    case 'beleza':
      return [scheduling('Agendar atendimento'), faq()];
    case 'saude':
    case 'veterinaria':
      return [scheduling('Agendar consulta'), faq()];
    case 'comercio':
      return [catalog('Vitrine'), faq()];
    case 'pet':
      return [scheduling('Agendar banho e tosa'), catalog('Produtos e serviços'), faq()];
    case 'adestramento':
      return [scheduling('Agendar avaliação'), faq()];
    case 'academia':
      return [scheduling('Agendar aula experimental'), faq()];
    case 'educacao':
      return [faq()];
    default:
      return [faq()];
  }
}

/**
 * Acrescenta as estruturas do segmento que ainda não existem (sem duplicar
 * tipo já presente). Endereço/rota e horário já vêm dos blocos nativos.
 */
export function applySegmentStarters<T extends StarterBlock>(
  blocks: T[],
  category?: string,
  description?: string
): Array<T | StarterBlock> {
  const existing = new Set(blocks.map((b) => b.blockType));
  const additions = starterBlocksForSegment(detectSegment(category, description))
    .filter((b) => !existing.has(b.blockType));
  return [...blocks, ...additions];
}
