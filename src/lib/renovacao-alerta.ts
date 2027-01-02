// Alerta de renovação com script de cobrança pronto, no estilo do Gabriel
// (sem travessão). Nada é enviado automaticamente: ele revisa e aprova.

export interface RenewalContractLike {
  businessName?: string | null;
  contact?: string | null;
  planLabel?: string | null;
  periodicity?: string | null;
  amountCents?: number | null;
  nextDueAt?: string | null;
  derived?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysUntilDue(nextDueAt: string | null | undefined, now = new Date()): number | null {
  if (!nextDueAt) return null;
  const due = new Date(nextDueAt);
  if (Number.isNaN(due.getTime())) return null;
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOf(due) - startOf(now)) / DAY_MS);
}

export function isRenewalAlert(contract: RenewalContractLike, now = new Date(), leadDays = 7): boolean {
  if (contract.derived === 'cancelado' || contract.derived === 'aguardando_primeiro_pagamento') return false;
  const days = daysUntilDue(contract.nextDueAt, now);
  return days != null && days <= Math.max(1, leadDays);
}

export function formatBRLCents(cents: number | null | undefined): string {
  return ((Number(cents) || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function renewalDueLabel(days: number | null): string {
  if (days == null) return 'sem vencimento definido';
  if (days < 0) return `vencida há ${Math.abs(days)} ${Math.abs(days) === 1 ? 'dia' : 'dias'}`;
  if (days === 0) return 'vence hoje';
  if (days === 1) return 'vence amanhã';
  return `vence em ${days} dias`;
}

export function renewalChargeScript(
  contract: RenewalContractLike,
  opts: { checkoutUrl?: string | null; now?: Date } = {},
): string {
  const empresa = String(contract.businessName || 'sua empresa').trim();
  const plano = [contract.planLabel, contract.periodicity].filter(Boolean).join(' ');
  const valor = formatBRLCents(contract.amountCents);
  const days = daysUntilDue(contract.nextDueAt, opts.now || new Date());
  const vencimento = contract.nextDueAt
    ? new Date(contract.nextDueAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    : '';
  const quando = days != null && days < 0
    ? `venceu no dia ${vencimento}`
    : days === 0
      ? 'vence hoje'
      : `vence no dia ${vencimento}`;
  const linhas = [
    'Oi, tudo bem? Aqui é o Gabriel, da LinkFoco 🙂',
    '',
    `Passando pra avisar que a renovação do plano ${plano || 'LinkFoco'} da ${empresa} ${quando}, no valor de ${valor}.`,
    'Renovando agora, a página de vocês continua no ar sem interrupção, com o mesmo link e os mesmos QR Codes.',
  ];
  if (opts.checkoutUrl) {
    linhas.push('', `Pra renovar é só pagar por aqui: ${opts.checkoutUrl}`, 'No Pix tem 5% de desconto e no cartão dá pra parcelar.');
  } else {
    linhas.push('', 'Quer que eu te mande o link de pagamento pra renovar? No Pix tem 5% de desconto e no cartão dá pra parcelar.');
  }
  linhas.push('', 'Qualquer dúvida me chama por aqui mesmo.');
  return linhas.join('\n').replace(/\s*—\s*/g, ', ');
}

export function whatsappChargeUrl(contract: RenewalContractLike, script: string): string | null {
  const digits = String(contract.contact || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(script)}`;
}
