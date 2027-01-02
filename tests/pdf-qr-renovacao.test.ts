import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildDiagnosticPdf } from '../src/lib/report-pdf.ts';
import { defaultReportSelection } from '../src/lib/report-premium.ts';
import { filterQrCodes, groupQrCodesByBusiness } from '../src/lib/qr-groups.ts';
import {
  daysUntilDue, isRenewalAlert, renewalChargeScript, whatsappChargeUrl,
} from '../src/lib/renovacao-alerta.ts';

const longAnalysis = {
  businessName: 'Pet Shop na Tijuca Dog Lândia Banho Tosa e Rações',
  place: { name: 'Pet Shop na Tijuca Dog Lândia', category: 'Pet Shop', neighborhood: 'Tijuca', city: 'Rio de Janeiro', rating: 4.7, userRatingCount: 214 },
  audit: {
    healthScore: 61,
    problems: Array.from({ length: 8 }, (_, i) => ({
      label: `Ponto de melhoria número ${i + 1} da ficha`,
      priority: i < 3 ? 'alta' : 'media',
      evidence: 'A ficha não mostra essa informação de forma clara para quem está pesquisando agora no celular e comparando com os concorrentes da região.',
      recommendation: 'Ajustar o item com texto simples, foto real e chamada direta para o WhatsApp da loja.',
    })),
  },
  opportunity: { score: 72, label: 'Oportunidade alta', criteria: [{ label: 'Sem site próprio', earned: 90 }] },
  competitors: [{ name: 'Concorrente Exemplo', rating: 4.9, reviews: 300, hasWebsite: true }],
  services: [{ service: 'Página própria LinkFoco', priceLabel: 'R$ 59,90/mês', problem: 'link da bio só com WhatsApp' }],
  proposals: [{
    tier: 'Intermediária', planLabel: 'Negócio', priceLabel: 'R$ 59,90/mês',
    pixLabel: 'R$ 56,91/mês no Pix (5% OFF)', annualLabel: 'R$ 599,00/ano no anual, que sai por 10 meses',
    benefits: [
      '1 página comercial, até 20 blocos',
      'Catálogo com até 10 produtos ou serviços, com pedido no WhatsApp',
      'Formulário de contato e sem assinatura LinkFoco no rodapé',
      '2 QR Codes dinâmicos ativos incluídos',
      '1 solicitação simples de edição por mês pela equipe',
      'Hospedagem, SSL e manutenção técnica incluídos',
    ],
  }],
};

test('PDF longo gera arquivo válido, intro Gabriel da LinkFoco, sem Rio de Janeiro', () => {
  const pdf = buildDiagnosticPdf({
    analysis: longAnalysis,
    selection: defaultReportSelection(),
    proposalTier: 'Intermediária',
    dateLabel: '02/01/2027',
  });
  const raw = Buffer.from(pdf).toString('latin1');
  assert.ok(raw.startsWith('%PDF'));
  assert.match(raw, /Gabriel, da LinkFoco/);
  assert.doesNotMatch(raw, /Gabriel Soares, de Rio de Janeiro/);
  assert.match(raw, /wa\.me\/5521966916592/);
  assert.ok((raw.match(/\/Type \/Page[^s]/g) || []).length >= 2);
});

test('logo oficial LinkFoco embutida no codigo, sem asset em cache, e bloco do login removido', () => {
  const pdf = buildDiagnosticPdf({ analysis: longAnalysis, selection: defaultReportSelection(), proposalTier: 'Intermediária' });
  const raw = Buffer.from(pdf).toString('latin1');
  assert.match(raw, /\/Subtype \/Image/);
  assert.ok(pdf.length > 40000, 'logo embutida presente no arquivo');
  for (const file of ['src/views/DiagnosticosView.tsx', 'src/views/LocalIntelligencePanel.tsx', 'src/lib/report-pdf.ts']) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /foco-leads-360-logo\.png/);
    assert.doesNotMatch(src, /loadLogoJpeg/);
  }
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /linkfoco-v4/);
  const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
  assert.match(main, /updateViaCache: 'none'/);
  assert.match(main, /controllerchange/);
  const login = readFileSync(new URL('../src/components/LoginScreen.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(login, /Fluxo principal de operação interna/);
});

test('QR Codes agrupados por empresa com busca e filtro', () => {
  const items = [
    { businessId: 1, businessName: 'Pet do Toco', label: 'Placa Balcão', minisiteSlug: 'pet-do-toco', scansCount: 3 },
    { businessId: 1, businessName: 'Pet do Toco', label: 'Placa Mesa', minisiteSlug: 'pet-do-toco', scansCount: 2 },
    { businessId: 2, businessName: 'Belay Pet Shop', label: 'Vitrine', minisiteSlug: 'belay', scansCount: 5 },
    { businessId: null, businessName: null, label: 'Avulso', minisiteSlug: null, scansCount: 1 },
  ];
  const groups = groupQrCodesByBusiness(items);
  assert.equal(groups.length, 3);
  assert.equal(groups.find((g) => g.businessName === 'Pet do Toco')?.totalScans, 5);
  assert.equal(groups.at(-1)?.businessName, 'Sem empresa vinculada');
  assert.equal(filterQrCodes(items, 'balcão', 'todas').length, 1);
  assert.equal(filterQrCodes(items, '', 'empresa-2').length, 1);
});

test('alerta de renovação com script de cobrança sem travessão', () => {
  const now = new Date('2027-01-02T12:00:00-03:00');
  const contract = {
    businessName: 'Pet do Toco', contact: '(21) 99999-0000', planLabel: 'Negócio',
    periodicity: 'mensal', amountCents: 5990, nextDueAt: '2027-01-05T12:00:00-03:00', derived: 'proximo_do_vencimento',
  };
  assert.equal(daysUntilDue(contract.nextDueAt, now), 3);
  assert.equal(isRenewalAlert(contract, now, 7), true);
  assert.equal(isRenewalAlert({ ...contract, nextDueAt: '2027-02-01T12:00:00-03:00' }, now, 7), false);
  const script = renewalChargeScript(contract, { checkoutUrl: 'https://pay.exemplo/abc', now });
  assert.match(script, /Gabriel, da LinkFoco/);
  assert.match(script, /Pet do Toco/);
  assert.match(script, /R\$\s?59,90/);
  assert.match(script, /pay\.exemplo\/abc/);
  assert.doesNotMatch(script, /—/);
  assert.match(whatsappChargeUrl(contract, script) || '', /wa\.me\/5521999990000/);
});
