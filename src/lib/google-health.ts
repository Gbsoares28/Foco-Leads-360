/**
 * Pure Google Business Profile ("ficha do Google") health analysis.
 *
 * Everything here is computed only from data the Places API actually
 * returned. Items the API does not expose (posts, videos, 360º photos,
 * owner replies to reviews) are reported as "nao_verificavel" — never as
 * absent — with a link to check the listing manually.
 */

export type GoogleHealthStatus = 'ok' | 'atencao' | 'critico' | 'nao_verificavel';

export interface GoogleHealthItem {
  id: string;
  label: string;
  status: GoogleHealthStatus;
  /** Real datum behind the verdict (never invented). */
  evidence: string;
  /** Why it matters for showing up in Google searches. */
  impact: string;
  /** Sellable service that fixes it. */
  recommendation: string;
  /** Weight in the 0-100 score; 0 for non-verifiable items. */
  weight: number;
  /** 0..1 fraction of the weight earned. */
  earnedRatio: number;
}

export interface GoogleHealthInput {
  name: string;
  category?: string;
  rating?: number | null;
  userRatingCount?: number | null;
  photosCount?: number | null;
  weekdayDescriptions?: string[];
  phone?: string;
  whatsapp?: string;
  website?: string;
  description?: string;
  address?: string;
  businessStatus?: string;
  googleMapsUrl?: string;
  /** Reviews of the local leader in the same search, when known. */
  competitorName?: string;
  competitorReviews?: number | null;
}

export interface GoogleHealthReport {
  score: number;
  grade: 'forte' | 'razoavel' | 'fraca' | 'critica';
  gradeLabel: string;
  items: GoogleHealthItem[];
  /** Ids of items that are attention/critical (pre-selected in the UI). */
  suggestedItemIds: string[];
}

function item(partial: GoogleHealthItem): GoogleHealthItem {
  return partial;
}

export function analyzeGoogleHealth(input: GoogleHealthInput): GoogleHealthReport {
  const items: GoogleHealthItem[] = [];
  const rating = typeof input.rating === 'number' ? input.rating : null;
  const reviews = typeof input.userRatingCount === 'number' ? input.userRatingCount : null;
  const photos = typeof input.photosCount === 'number' ? input.photosCount : null;
  const hours = (input.weekdayDescriptions || []).filter((h) => h && h.trim());
  const competitorReviews =
    typeof input.competitorReviews === 'number' && input.competitorReviews > 0
      ? input.competitorReviews
      : null;

  // Nota média
  if (rating === null) {
    items.push(item({
      id: 'nota', label: 'Nota média', status: 'critico', weight: 15, earnedRatio: 0,
      evidence: 'A ficha ainda não tem nota no Google.',
      impact: 'Sem nota, a empresa aparece sem estrelas e perde cliques para concorrentes avaliados.',
      recommendation: 'Placa/QR de avaliações no balcão e pedido ativo de avaliação aos clientes.',
    }));
  } else if (rating >= 4.5) {
    items.push(item({
      id: 'nota', label: 'Nota média', status: 'ok', weight: 15, earnedRatio: 1,
      evidence: `Nota ${rating.toFixed(1)}★ no Google.`,
      impact: 'Nota alta aumenta a confiança e a taxa de clique na busca.',
      recommendation: 'Manter o fluxo de novas avaliações para sustentar a nota.',
    }));
  } else if (rating >= 4.0) {
    items.push(item({
      id: 'nota', label: 'Nota média', status: 'atencao', weight: 15, earnedRatio: 0.6,
      evidence: `Nota ${rating.toFixed(1)}★ no Google.`,
      impact: 'Notas abaixo de 4,5★ costumam perder destaque para concorrentes próximos.',
      recommendation: 'Placa/QR de avaliações e resposta às avaliações recentes para recuperar a média.',
    }));
  } else {
    items.push(item({
      id: 'nota', label: 'Nota média', status: 'critico', weight: 15, earnedRatio: 0.25,
      evidence: `Nota ${rating.toFixed(1)}★ no Google.`,
      impact: 'Nota baixa reduz fortemente a escolha da empresa nas buscas locais.',
      recommendation: 'Plano de recuperação: responder avaliações, corrigir causas e gerar novas avaliações.',
    }));
  }

  // Número de avaliações
  const gap = competitorReviews !== null && reviews !== null
    ? Math.max(0, competitorReviews - reviews)
    : null;
  if (reviews === null || reviews === 0) {
    items.push(item({
      id: 'avaliacoes', label: 'Número de avaliações', status: 'critico', weight: 20, earnedRatio: 0,
      evidence: 'Nenhuma avaliação registrada na ficha.',
      impact: 'O Google prioriza empresas com prova social; sem avaliações a ficha quase não compete.',
      recommendation: 'Placa de avaliações com QR Code na empresa e link direto de avaliação no WhatsApp.',
    }));
  } else if (reviews < 20 || (gap !== null && gap >= 50)) {
    items.push(item({
      id: 'avaliacoes', label: 'Número de avaliações', status: 'atencao', weight: 20,
      earnedRatio: reviews < 20 ? 0.35 : 0.55,
      evidence: gap !== null && gap > 0 && input.competitorName
        ? `${reviews} avaliações, ${gap} atrás de ${input.competitorName} (${competitorReviews}).`
        : `${reviews} avaliações na ficha.`,
      impact: 'Volume de avaliações é um dos sinais mais fortes de relevância local no Google.',
      recommendation: 'Placa de avaliações com QR Code na empresa para acelerar novas avaliações.',
    }));
  } else {
    items.push(item({
      id: 'avaliacoes', label: 'Número de avaliações', status: 'ok', weight: 20, earnedRatio: 1,
      evidence: `${reviews} avaliações na ficha.`,
      impact: 'Bom volume de prova social para competir nas buscas do bairro.',
      recommendation: 'Manter o pedido de avaliação como rotina da equipe.',
    }));
  }

  // Fotos
  if (photos === null || photos === 0) {
    items.push(item({
      id: 'fotos', label: 'Fotos da empresa', status: 'critico', weight: 15, earnedRatio: 0,
      evidence: 'A API não retornou fotos da ficha.',
      impact: 'Fichas com fotos recebem muito mais pedidos de rota e cliques.',
      recommendation: 'Sessão de fotos profissionais da fachada, ambiente e equipe na ficha.',
    }));
  } else if (photos < 5) {
    items.push(item({
      id: 'fotos', label: 'Fotos da empresa', status: 'atencao', weight: 15, earnedRatio: 0.45,
      evidence: `${photos} foto(s) retornada(s) pela API.`,
      impact: 'Poucas fotos passam menos confiança do que concorrentes com galeria completa.',
      recommendation: 'Completar a galeria com fotos de fachada, interior, produtos/serviços e equipe.',
    }));
  } else {
    items.push(item({
      id: 'fotos', label: 'Fotos da empresa', status: 'ok', weight: 15, earnedRatio: 1,
      evidence: `${photos} fotos retornadas pela API.`,
      impact: 'Galeria presente ajuda o cliente a reconhecer e escolher a empresa.',
      recommendation: 'Atualizar as fotos periodicamente com novidades da empresa.',
    }));
  }

  // Horário de funcionamento
  if (hours.length === 0) {
    items.push(item({
      id: 'horario', label: 'Horário de funcionamento', status: 'critico', weight: 12, earnedRatio: 0,
      evidence: 'Horário não informado na ficha.',
      impact: 'Sem horário, o Google não mostra "Aberto agora" e o cliente pode desistir ou ir no horário errado.',
      recommendation: 'Atualização completa da ficha com horários regulares e de feriados.',
    }));
  } else if (hours.length < 7) {
    items.push(item({
      id: 'horario', label: 'Horário de funcionamento', status: 'atencao', weight: 12, earnedRatio: 0.6,
      evidence: `Horário informado para ${hours.length} dia(s) da semana.`,
      impact: 'Dias sem horário geram dúvida e podem esconder a empresa em buscas "aberto agora".',
      recommendation: 'Completar os horários de todos os dias, incluindo feriados.',
    }));
  } else {
    items.push(item({
      id: 'horario', label: 'Horário de funcionamento', status: 'ok', weight: 12, earnedRatio: 1,
      evidence: 'Horário informado para os 7 dias da semana.',
      impact: 'O selo "Aberto agora" aparece corretamente nas buscas.',
      recommendation: 'Revisar horários em feriados e datas especiais.',
    }));
  }

  // Telefone / WhatsApp
  const phone = (input.phone || '').trim();
  const whatsapp = (input.whatsapp || '').trim();
  if (!phone && !whatsapp) {
    items.push(item({
      id: 'telefone', label: 'Telefone de contato', status: 'critico', weight: 10, earnedRatio: 0,
      evidence: 'Nenhum telefone cadastrado na ficha.',
      impact: 'Sem telefone, o botão de ligar some e o cliente precisa procurar outro canal.',
      recommendation: 'Cadastrar telefone/WhatsApp comercial na ficha.',
    }));
  } else if (!whatsapp) {
    items.push(item({
      id: 'telefone', label: 'Telefone de contato', status: 'atencao', weight: 10, earnedRatio: 0.65,
      evidence: `Telefone cadastrado: ${phone}.`,
      impact: 'Telefone fixo/sem WhatsApp identificado reduz contatos de quem prefere mensagem.',
      recommendation: 'Confirmar um número de WhatsApp comercial na ficha e no minisite.',
    }));
  } else {
    items.push(item({
      id: 'telefone', label: 'Telefone de contato', status: 'ok', weight: 10, earnedRatio: 1,
      evidence: `Telefone/WhatsApp identificado: ${phone || whatsapp}.`,
      impact: 'Contato direto disponível a um toque na busca.',
      recommendation: 'Manter o número atualizado em todos os canais.',
    }));
  }

  // Site
  const website = (input.website || '').trim();
  if (!website) {
    items.push(item({
      id: 'site', label: 'Site na ficha', status: 'critico', weight: 12, earnedRatio: 0,
      evidence: 'Nenhum site cadastrado na ficha do Google.',
      impact: 'Sem site, a ficha perde o botão de visita e um sinal importante de relevância.',
      recommendation: 'Minisite profissional no link da ficha e da bio do Instagram.',
    }));
  } else {
    items.push(item({
      id: 'site', label: 'Site na ficha', status: 'ok', weight: 12, earnedRatio: 1,
      evidence: `Site cadastrado: ${website.replace(/^https?:\/\//, '')}.`,
      impact: 'O botão de site está ativo para quem encontra a empresa.',
      recommendation: 'Garantir que o site abre rápido no celular e tem WhatsApp visível.',
    }));
  }

  // Descrição
  const description = (input.description || '').trim();
  if (!description) {
    items.push(item({
      id: 'descricao', label: 'Descrição da empresa', status: 'atencao', weight: 8, earnedRatio: 0.2,
      evidence: 'A API não retornou descrição da empresa.',
      impact: 'Descrição com serviços e bairro ajuda o Google a entender para quais buscas mostrar a ficha.',
      recommendation: 'Texto de descrição otimizado com serviços, diferenciais e região atendida.',
    }));
  } else {
    items.push(item({
      id: 'descricao', label: 'Descrição da empresa', status: 'ok', weight: 8, earnedRatio: 1,
      evidence: 'Descrição presente na ficha.',
      impact: 'Ajuda o Google e o cliente a entenderem o que a empresa oferece.',
      recommendation: 'Revisar a descrição com palavras que os clientes realmente buscam.',
    }));
  }

  // Endereço e status
  const address = (input.address || '').trim();
  const status = (input.businessStatus || '').trim().toUpperCase();
  if (status && status !== 'OPERATIONAL') {
    items.push(item({
      id: 'status', label: 'Status da empresa', status: 'critico', weight: 8, earnedRatio: 0,
      evidence: `Status retornado pelo Google: ${status}.`,
      impact: 'Status diferente de "em funcionamento" pode esconder ou penalizar a ficha.',
      recommendation: 'Corrigir o status e os dados cadastrais na ficha com urgência.',
    }));
  } else if (!address) {
    items.push(item({
      id: 'endereco', label: 'Endereço', status: 'atencao', weight: 8, earnedRatio: 0.3,
      evidence: 'Endereço não retornado pela API.',
      impact: 'Endereço completo é essencial para aparecer nas buscas "perto de mim" e no mapa.',
      recommendation: 'Conferir e completar o endereço e o marcador no mapa.',
    }));
  } else {
    items.push(item({
      id: 'endereco', label: 'Endereço e status', status: 'ok', weight: 8, earnedRatio: 1,
      evidence: address,
      impact: 'Endereço presente para buscas locais e rotas.',
      recommendation: 'Conferir se o marcador do mapa cai na porta certa.',
    }));
  }

  // Categoria / segmento
  const category = (input.category || '').trim();
  if (!category) {
    items.push(item({
      id: 'categoria', label: 'Categoria da empresa', status: 'atencao', weight: 6, earnedRatio: 0.2,
      evidence: 'Categoria não retornada pela API.',
      impact: 'A categoria principal define para quais buscas ("pet shop perto de mim") a ficha pode aparecer.',
      recommendation: 'Revisar categoria principal e secundárias da ficha conforme os serviços reais.',
    }));
  } else {
    items.push(item({
      id: 'categoria', label: 'Categoria da empresa', status: 'ok', weight: 6, earnedRatio: 1,
      evidence: `Categoria identificada: ${category}.`,
      impact: 'Ajuda o Google a mostrar a ficha nas buscas do segmento.',
      recommendation: 'Conferir categorias secundárias dos serviços oferecidos.',
    }));
  }

  // Itens que a Places API não expõe — nunca afirmar ausência.
  const notVerifiable: Array<[string, string, string, string]> = [
    ['postagens', 'Postagens na ficha',
      'Postagens recentes mostram atividade e podem aparecer na busca com ofertas e novidades.',
      'Rotina de postagens na ficha (novidades, ofertas e bastidores).'],
    ['videos', 'Vídeos na ficha',
      'Vídeos do ambiente e do trabalho aumentam o tempo de permanência na ficha.',
      'Vídeos curtos do ambiente/serviço publicados na ficha e no Instagram.'],
    ['fotos360', 'Fotos 360º / tour virtual',
      'O tour 360º deixa o cliente "entrar" na empresa antes de sair de casa.',
      'Implementação de fotos 360º / tour virtual na ficha.'],
    ['respostas', 'Respostas às avaliações',
      'Responder avaliações mostra cuidado e influencia quem está decidindo.',
      'Resposta profissional a todas as avaliações, positivas e negativas.'],
  ];
  for (const [id, label, impact, recommendation] of notVerifiable) {
    items.push(item({
      id, label, status: 'nao_verificavel', weight: 0, earnedRatio: 0,
      evidence: 'Não deu para verificar pela API, vale conferir direto na ficha do Google.',
      impact, recommendation,
    }));
  }

  const totalWeight = items.reduce((sum, i) => sum + i.weight, 0);
  const earned = items.reduce((sum, i) => sum + i.weight * i.earnedRatio, 0);
  const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : 0;
  const grade = score >= 80 ? 'forte' : score >= 60 ? 'razoavel' : score >= 40 ? 'fraca' : 'critica';
  const gradeLabel =
    grade === 'forte' ? 'Ficha forte' :
    grade === 'razoavel' ? 'Ficha razoável' :
    grade === 'fraca' ? 'Ficha fraca' : 'Ficha crítica';

  return {
    score,
    grade,
    gradeLabel,
    items,
    suggestedItemIds: items
      .filter((i) => i.status === 'critico' || i.status === 'atencao')
      .map((i) => i.id),
  };
}

const STATUS_ICON: Record<GoogleHealthStatus, string> = {
  ok: '✅',
  atencao: '⚠️',
  critico: '🔴',
  nao_verificavel: '🔎',
};

/**
 * WhatsApp-ready report text containing ONLY the selected items.
 */
export function buildGoogleHealthReportText(params: {
  businessName: string;
  score: number;
  gradeLabel: string;
  items: GoogleHealthItem[];
  selectedIds: string[];
  googleMapsUrl?: string;
  instagramHandle?: string;
  senderName?: string;
}): string {
  const selected = params.items.filter((i) => params.selectedIds.includes(i.id));
  const lines: string[] = [];
  lines.push('Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro 🙂');
  lines.push('');
  lines.push(`Dei uma olhada na ficha da ${params.businessName} no Google e preparei um diagnóstico rápido pra você. Hoje a saúde da ficha está em ${params.score} de 100 (${params.gradeLabel.toLowerCase()}).`);
  if (selected.length > 0) {
    lines.push('');
    lines.push('Separei os pontos que mais vale ajustar para aparecer melhor nas buscas e passar mais confiança pra quem ainda está conhecendo:');
    for (const i of selected) {
      lines.push('');
      lines.push(`${STATUS_ICON[i.status]} ${i.label}: ${i.evidence}`);
      lines.push(i.impact);
      lines.push(`Como resolvemos: ${i.recommendation}`);
    }
  }
  lines.push('');
  lines.push('Eu monto uma página simples e bonita pra colocar no link da ficha e do Instagram, reunindo serviços, fotos, avaliações, horário e endereço num lugar só, com botão direto pro seu WhatsApp. Os planos começam em R$ 34,90 por mês, com hospedagem, SSL e manutenção incluídos.');
  if (params.googleMapsUrl) {
    lines.push('');
    lines.push(`Ficha atual: ${params.googleMapsUrl}`);
  }
  lines.push('');
  lines.push('Posso montar uma prévia sem compromisso pra você ver como ficaria?');
  return lines.join('\n');
}

/** wa.me link with prefilled text, or null when the phone is not usable. */
export function buildWhatsappSendUrl(phoneRaw: string, text: string): string | null {
  let digits = String(phoneRaw || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.length < 12 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
