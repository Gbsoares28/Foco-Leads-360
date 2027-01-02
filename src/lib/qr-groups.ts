// Organização dos QR Codes dinâmicos por empresa.

export interface QrGroupItem {
  businessId?: number | null;
  businessName?: string | null;
  minisiteId?: number | null;
  minisiteSlug?: string | null;
  label?: string | null;
  scansCount?: number | null;
}

export interface QrBusinessGroup<T extends QrGroupItem> {
  key: string;
  businessName: string;
  minisiteSlug: string | null;
  items: T[];
  totalScans: number;
}

export function qrBusinessName(item: QrGroupItem): string {
  return String(item.businessName || '').trim() || 'Sem empresa vinculada';
}

export function groupQrCodesByBusiness<T extends QrGroupItem>(items: T[]): QrBusinessGroup<T>[] {
  const groups = new Map<string, QrBusinessGroup<T>>();
  for (const item of items) {
    const name = qrBusinessName(item);
    const key = item.businessId != null ? `empresa-${item.businessId}` : `nome-${name.toLowerCase()}`;
    const group = groups.get(key) || {
      key,
      businessName: name,
      minisiteSlug: item.minisiteSlug || null,
      items: [],
      totalScans: 0,
    };
    group.items.push(item);
    group.totalScans += Number(item.scansCount) || 0;
    if (!group.minisiteSlug && item.minisiteSlug) group.minisiteSlug = item.minisiteSlug;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.businessName === 'Sem empresa vinculada') return 1;
    if (b.businessName === 'Sem empresa vinculada') return -1;
    return a.businessName.localeCompare(b.businessName, 'pt-BR');
  });
}

export function filterQrCodes<T extends QrGroupItem>(items: T[], query: string, businessKey: string): T[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    const name = qrBusinessName(item);
    const key = item.businessId != null ? `empresa-${item.businessId}` : `nome-${name.toLowerCase()}`;
    if (businessKey && businessKey !== 'todas' && key !== businessKey) return false;
    if (!q) return true;
    return [name, item.label || '', item.minisiteSlug || '']
      .join(' ')
      .toLowerCase()
      .includes(q);
  });
}
