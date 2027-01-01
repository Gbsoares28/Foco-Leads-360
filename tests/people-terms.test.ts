import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { sanitizePeopleTerms, suggestPeopleTermsLocal } from '../src/lib/people-terms.ts';

describe('sugestão de palavras/hashtags por ramo', () => {
  it('adestramento sugere termos de tutor, não de prestador', () => {
    const terms = suggestPeopleTermsLocal('adestramento de cães');
    assert.ok(terms);
    assert.ok(terms.bioKeywords.some((k) => /tutor|mãe de pet/.test(k)));
    assert.ok(terms.hashtags.every((h) => h.startsWith('#')));
    assert.ok(!terms.bioKeywords.some((k) => /adestrador|comportamentalista/.test(k)));
  });

  it('trocar o nicho troca os termos', () => {
    const dentista = suggestPeopleTermsLocal('dentista');
    const barbearia = suggestPeopleTermsLocal('barbearia');
    const personal = suggestPeopleTermsLocal('personal trainer');
    assert.ok(dentista && barbearia && personal);
    assert.notDeepEqual(dentista.bioKeywords, barbearia.bioKeywords);
    assert.ok(personal.hashtags.includes('#treino'));
  });

  it('nicho desconhecido retorna null (IA cobre)', () => {
    assert.equal(suggestPeopleTermsLocal('xilofone artesanal'), null);
    assert.equal(suggestPeopleTermsLocal(''), null);
  });

  it('sanitize limpa saída da IA', () => {
    const terms = sanitizePeopleTerms({
      bioKeywords: [' mãe de pet ', 'mãe de pet', '', 42, 'tutor'],
      hashtags: ['maedepet', '#meu cachorro', '#maedepet'],
    });
    assert.deepEqual(terms, {
      bioKeywords: ['mãe de pet', 'tutor'],
      hashtags: ['#maedepet', '#meucachorro'],
    });
    assert.equal(sanitizePeopleTerms({ bioKeywords: [], hashtags: [] }), null);
    assert.equal(sanitizePeopleTerms(null), null);
  });
});
