// Pix BR Code (EMV) — gera o payload "copia e cola" a partir da chave Pix.
// Padrão Banco Central: payload estático reutilizável (point of initiation 11)
// ou com valor. QR dinâmico de PSP é colado pelo operador (payload pronto).

function emv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

function normalizeText(value: string, max: number): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, max);
}

export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface PixPayloadInput {
  key: string;
  receiverName?: string;
  city?: string;
  /** Valor em reais (ex.: 49.9). Ausente = pagador informa. */
  amount?: number | null;
  description?: string;
  txid?: string;
}

export function buildPixPayload(input: PixPayloadInput): string {
  const key = String(input.key || '').trim();
  if (!key) return '';
  const merchantAccount = emv(
    '26',
    emv('00', 'br.gov.bcb.pix') +
      emv('01', key) +
      (input.description ? emv('02', normalizeText(input.description, 40)) : '')
  );
  const amount =
    input.amount && Number.isFinite(input.amount) && input.amount > 0
      ? emv('54', input.amount.toFixed(2))
      : '';
  const txid = normalizeText(input.txid || '***', 25).replace(/ /g, '') || '***';
  const payload =
    emv('00', '01') +
    emv('01', '11') +
    merchantAccount +
    emv('52', '0000') +
    emv('53', '986') +
    amount +
    emv('58', 'BR') +
    emv('59', normalizeText(input.receiverName || 'RECEBEDOR', 25) || 'RECEBEDOR') +
    emv('60', normalizeText(input.city || 'BRASIL', 15) || 'BRASIL') +
    emv('62', emv('05', txid)) +
    '6304';
  return payload + crc16Ccitt(payload);
}

/** Payload colado pelo operador (QR dinâmico/estático do banco) tem prioridade. */
export function resolvePixPayload(pix?: {
  key?: string;
  receiverName?: string;
  city?: string;
  amount?: number | null;
  description?: string;
  qrPayload?: string;
} | null): string {
  if (!pix) return '';
  const pasted = String(pix.qrPayload || '').trim();
  if (pasted) return pasted;
  return buildPixPayload({
    key: pix.key || '',
    receiverName: pix.receiverName,
    city: pix.city,
    amount: pix.amount,
    description: pix.description,
  });
}

export function isLikelyPixPayload(value: string): boolean {
  const v = String(value || '').trim();
  return v.startsWith('000201') && v.includes('br.gov.bcb.pix');
}
