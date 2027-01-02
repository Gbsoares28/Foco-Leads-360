// Textos específicos por negócio (nunca genéricos tipo "Acesso rápido" /
// "Tudo num toque"). Gerados ao criar a partir de nome, segmento, serviços
// confirmados e recursos ativos; salvos no tema; editáveis/regeneráveis no
// editor. Texto manual é preservado até pedirem a troca. Só cita o que foi
// confirmado: sem dado, título factual com o nome e subtítulo oculto.

export interface SectionTexts {
  tilesEyebrow?: string;
  tilesTitle?: string;
  tilesSubtitle?: string;
  /** true = editado manualmente (não regenerar por cima). */
  manual?: boolean;
  generatedFrom?: string;
}

export interface SectionTextInput {
  name: string;
  category?: string;
  description?: string;
  services?: string[];
  /** Recursos ativos confirmados (ex.: 'cardápio', 'agendamento', 'rota'). */
  features?: string[];
  neighborhood?: string;
  city?: string;
  /** Variação da regeneração: cada clique avança e traz textos novos. */
  variant?: number;
}

export type SegmentKey =
  | 'veterinaria' | 'adestramento' | 'pet' | 'restaurante' | 'beleza'
  | 'saude' | 'comercio' | 'academia' | 'educacao' | 'servicos' | 'geral';

export function detectSegment(category?: string, description?: string): SegmentKey {
  const text = `${category || ''} ${description || ''}`.toLowerCase();
  if (/veterin|cl[íi]nica vet|hospital vet/.test(text)) return 'veterinaria';
  if (/adestrad|comportamento (canino|animal)|treinador de (c[ãa]es|animais)/.test(text)) return 'adestramento';
  if (/pet ?shop|banho e tosa|pet\b/.test(text)) return 'pet';
  if (/restaurante|pizzaria|hamburgueria|lancheria|cafeteria|padaria|bistr[ôo]|bar\b|a[çc]a[íi]|marmita|delivery de comida/.test(text)) return 'restaurante';
  if (/sal[ãa]o|barbearia|beleza|est[ée]tica|manicure|unhas|cabelo|sobrancelha|maquiagem/.test(text)) return 'beleza';
  if (/cl[íi]nica|consult[óo]rio|dentista|odontolog|fisioterap|psicolog|m[ée]dic|sa[úu]de/.test(text)) return 'saude';
  if (/loja|com[ée]rcio|mercado|roupa|moda|cal[çc]ados|papelaria|farm[áa]cia/.test(text)) return 'comercio';
  if (/academia|pilates|crossfit|treino|yoga|esporte/.test(text)) return 'academia';
  if (/escola|curso|aulas|educa[çc][ãa]o|idiomas/.test(text)) return 'educacao';
  if (/servi[çc]o|oficina|assist[êe]ncia|reforma|limpeza|consultoria/.test(text)) return 'servicos';
  return 'geral';
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const clean = (v?: string) => String(v || '').replace(/\s+/g, ' ').trim();

/**
 * Gera os textos da seção de atalhos. Varia dentro do mesmo segmento
 * conforme nome/serviços confirmados (seed determinística), sem inventar
 * serviço, plantão ou promessa.
 */
export function generateSectionTexts(input: SectionTextInput): SectionTexts {
  const name = clean(input.name);
  const segment = detectSegment(input.category, input.description);
  const services = (input.services || []).map(clean).filter(Boolean);
  const features = new Set((input.features || []).map((f) => clean(f).toLowerCase()));
  const place = clean(input.neighborhood) || clean(input.city);
  const variant = Math.max(0, Math.floor(input.variant || 0));
  const seed = hashSeed(`${name}|${segment}|${services.join(',')}|${place}`) + variant * 7919;
  const pick = <T,>(options: T[]): T => options[seed % options.length];

  const serviceList = services.slice(0, 3).join(', ');
  const eyebrowBase: Record<SegmentKey, string[]> = {
    veterinaria: ['Cuidado com seu pet', 'Saúde do seu pet', 'Atendimento veterinário'],
    adestramento: ['Comportamento e rotina', 'Treino sem força', 'Para você e seu cão'],
    pet: ['Para o seu pet', 'Cuidado e carinho', 'Seu pet bem cuidado'],
    restaurante: ['Peça do seu jeito', 'Sabores da casa', 'Direto da cozinha'],
    beleza: ['Seu momento de cuidado', 'Beleza e autoestima', 'Cuide de você'],
    saude: ['Sua saúde em primeiro lugar', 'Cuidado e atenção', 'Atendimento humanizado'],
    comercio: ['Compre com facilidade', 'Novidades da loja', 'Escolha e peça'],
    academia: ['Seu treino começa aqui', 'Movimento e saúde', 'Treine com a gente'],
    educacao: ['Aprenda no seu ritmo', 'Conhecimento que transforma', 'Estude com a gente'],
    servicos: ['Resolva sem complicação', 'Atendimento de confiança', 'Peça seu orçamento'],
    geral: [name ? `Conheça ${name}` : 'Conheça a casa', 'Fale com a gente', 'Atendimento próximo'],
  };

  let title: string;
  switch (segment) {
    case 'veterinaria':
      title = pick([
        'Como podemos cuidar do seu pet?',
        `Cuidado veterinário na ${name || 'clínica'}`,
        'Seu pet em boas mãos',
      ]);
      break;
    case 'adestramento':
      title = pick([
        'Encontre orientação para a rotina do seu cão',
        'Mais equilíbrio para você e seu cão',
        `Treino e comportamento com ${name || 'a gente'}`,
      ]);
      break;
    case 'pet':
      title = pick([
        'Tudo para o bem-estar do seu pet',
        `Seu pet merece o cuidado da ${name || 'casa'}`,
        'Banho, cuidado e carinho em um só lugar',
      ]);
      break;
    case 'restaurante':
      title = pick([
        'Escolha o que vai pedir hoje',
        features.has('cardápio') ? 'Veja o cardápio e peça' : 'Peça pelo WhatsApp',
        `Os sabores da ${name || 'casa'} a um toque`,
      ]);
      break;
    case 'beleza':
      title = pick([
        'Escolha seu próximo atendimento',
        features.has('agendamento') ? 'Agende seu horário' : 'Reserve seu momento',
        `Realce sua beleza na ${name || 'casa'}`,
      ]);
      break;
    case 'saude':
      title = pick([
        'Agende sua avaliação',
        `Cuidado e atenção na ${name || 'clínica'}`,
        'Cuide da sua saúde com a gente',
      ]);
      break;
    case 'comercio':
      title = pick([
        features.has('catálogo') ? 'Veja a vitrine e peça' : 'Escolha e peça pelo WhatsApp',
        `Novidades da ${name || 'loja'}`,
        'Compre sem sair de casa',
      ]);
      break;
    case 'academia':
      title = pick(['Comece a treinar hoje', `Treine na ${name || 'academia'}`, 'Sua melhor versão começa aqui']);
      break;
    case 'educacao':
      title = pick(['Escolha o que quer aprender', `Estude na ${name || 'escola'}`, 'Comece sua próxima conquista']);
      break;
    case 'servicos':
      title = pick([
        serviceList ? `${services[0]} e muito mais` : 'Peça seu orçamento',
        `Atendimento da ${name || 'equipe'}`,
        'Resolva hoje mesmo',
      ]);
      break;
    default:
      title = name ? `Fale com ${name}` : 'Fale com a gente';
  }

  // Subtítulo só com dado confirmado; poucos dados = sem subtítulo.
  let subtitle = '';
  if (serviceList) {
    subtitle = pick([
      `${serviceList}${place ? ` · ${place}` : ''}. Toque e fale direto com a equipe.`,
      `Aqui você encontra ${serviceList.toLowerCase()}. Escolha o caminho e fale com a gente.`,
    ]);
  } else if (clean(input.description).length >= 30) {
    subtitle = clean(input.description).slice(0, 140);
  } else if (place && segment !== 'geral') {
    subtitle = `${name || 'A casa'} em ${place}: atendimento, rota e contato em um só lugar.`;
  }

  return {
    tilesEyebrow: pick(eyebrowBase[segment]),
    tilesTitle: title,
    tilesSubtitle: subtitle,
    manual: false,
    generatedFrom: `${segment}:${variant}`,
  };
}

/** Resolve os textos exibidos: manual salvo manda; senão gera dos dados. */
export function resolveSectionTexts(
  saved: SectionTexts | null | undefined,
  input: SectionTextInput
): Required<Pick<SectionTexts, 'tilesEyebrow' | 'tilesTitle' | 'tilesSubtitle'>> {
  const generated = generateSectionTexts(input);
  return {
    tilesEyebrow: clean(saved?.tilesEyebrow) || generated.tilesEyebrow || '',
    tilesTitle: clean(saved?.tilesTitle) || generated.tilesTitle || '',
    tilesSubtitle:
      saved && saved.tilesSubtitle !== undefined && (saved.manual || clean(saved.tilesSubtitle))
        ? clean(saved.tilesSubtitle)
        : generated.tilesSubtitle || '',
  };
}
