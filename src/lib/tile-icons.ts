// Banco de ícones dos tiles "Tudo num toque".
// A IA/sistema escolhe automaticamente por nicho/rede (prioridade); o
// operador pode trocar qualquer ícone e o estilo no editor — controle total
// sem custo novo (SVG/CSS inline).

export type TileIconStyle = '3d' | 'colorido' | 'vetorial' | 'minimalista';

export const TILE_ICON_STYLES: Array<{ id: TileIconStyle; label: string; hint: string }> = [
  { id: '3d', label: '3D', hint: 'Disco com profundidade, brilho e sombra' },
  { id: 'colorido', label: 'Colorido', hint: 'Gradiente vivo da identidade' },
  { id: 'vetorial', label: 'Vetorial', hint: 'Contorno limpo sobre fundo claro' },
  { id: 'minimalista', label: 'Minimalista', hint: 'Ícone discreto, sem disco' },
];

export interface TileIconBankItem {
  id: string;
  label: string;
  category: 'redes' | 'acao' | 'nicho' | 'geral';
}

export const TILE_ICON_BANK: TileIconBankItem[] = [
  { id: 'whatsapp', label: 'WhatsApp', category: 'redes' },
  { id: 'instagram', label: 'Instagram', category: 'redes' },
  { id: 'tiktok', label: 'TikTok', category: 'redes' },
  { id: 'youtube', label: 'YouTube', category: 'redes' },
  { id: 'facebook', label: 'Facebook', category: 'redes' },
  { id: 'linkedin', label: 'LinkedIn', category: 'redes' },
  { id: 'threads', label: 'Threads', category: 'redes' },
  { id: 'x', label: 'X', category: 'redes' },
  { id: 'pinterest', label: 'Pinterest', category: 'redes' },
  { id: 'spotify', label: 'Spotify', category: 'redes' },
  { id: 'pin', label: 'Localização', category: 'acao' },
  { id: 'stars', label: 'Avaliações', category: 'acao' },
  { id: 'clock', label: 'Horários', category: 'acao' },
  { id: 'calendar', label: 'Agendar', category: 'acao' },
  { id: 'phone', label: 'Telefone', category: 'acao' },
  { id: 'mail', label: 'E-mail', category: 'acao' },
  { id: 'globe', label: 'Site', category: 'acao' },
  { id: 'qrcode', label: 'QR Code', category: 'acao' },
  { id: 'pix', label: 'Pix', category: 'acao' },
  { id: 'clapper', label: 'Vídeos', category: 'geral' },
  { id: 'camera', label: 'Fotos', category: 'geral' },
  { id: 'image', label: 'Galeria', category: 'geral' },
  { id: 'play', label: 'Play', category: 'geral' },
  { id: 'heart', label: 'Coração', category: 'geral' },
  { id: 'sparkles', label: 'Brilho', category: 'geral' },
  { id: 'gift', label: 'Presente', category: 'geral' },
  { id: 'tag', label: 'Oferta', category: 'geral' },
  { id: 'shopping', label: 'Loja', category: 'geral' },
  { id: 'menu', label: 'Cardápio', category: 'geral' },
  { id: 'paw', label: 'Pet', category: 'nicho' },
  { id: 'scissors', label: 'Barbearia', category: 'nicho' },
  { id: 'tattoo', label: 'Tatuagem', category: 'nicho' },
  { id: 'car', label: 'Automotivo', category: 'nicho' },
  { id: 'health', label: 'Saúde', category: 'nicho' },
  { id: 'food', label: 'Alimentação', category: 'nicho' },
  { id: 'fitness', label: 'Fitness', category: 'nicho' },
  { id: 'education', label: 'Educação', category: 'nicho' },
  { id: 'home', label: 'Casa/Reformas', category: 'nicho' },
  { id: 'fashion', label: 'Moda', category: 'nicho' },
  { id: 'kids', label: 'Infantil', category: 'nicho' },
  { id: 'scale', label: 'Jurídico', category: 'nicho' },
  { id: 'generic', label: 'Grade', category: 'geral' },
];

export const TILE_ICON_IDS = new Set(TILE_ICON_BANK.map((i) => i.id));
