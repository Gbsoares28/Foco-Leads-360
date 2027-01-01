import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  manualCandidate,
  matchBioKeywords,
  matchHashtags,
  normalizeUsername,
  rankPeopleCandidates,
  sanitizeWebCandidate,
  type PeopleSearchInput,
} from '../src/lib/people-search.ts';
import type { LeadInput } from '../src/lib/social-intelligence.ts';

const NOW = new Date('2027-01-01T12:00:00-03:00');
const input: PeopleSearchInput = {
  service: 'adestramento de cães',
  bioKeywords: ['mãe de pet', 'tutor'],
  hashtags: ['#adestramento', '#maedepet'],
  city: 'Rio de Janeiro',
  neighborhood: 'Tijuca',
  manualHandles: [],
  limit: 20,
};

describe('busca de pessoas físicas', () => {
  it('normaliza @ e URL do Instagram, rejeita inválido', () => {
    assert.equal(normalizeUsername('@Maria.Pet'), 'maria.pet');
    assert.equal(normalizeUsername('https://www.instagram.com/maria.pet/'), 'maria.pet');
    assert.equal(normalizeUsername('nome com espaço'), null);
    assert.equal(normalizeUsername(''), null);
  });

  it('casa palavras da bio e hashtags sem acento/caixa', () => {
    assert.deepEqual(matchBioKeywords('Mae de pet e tutora do Thor', input.bioKeywords), ['mãe de pet', 'tutor']);
    assert.deepEqual(matchHashtags('passeio #MaeDePet #outra', input.hashtags), ['#maedepet']);
  });

  it('descarta candidato web sem fonte ou sem evidência', () => {
    assert.equal(sanitizeWebCandidate({ username: 'maria.pet', evidenceText: 'mãe de pet' }, input), null);
    assert.equal(
      sanitizeWebCandidate({ username: 'maria.pet', sourceUrl: 'https://exemplo.com/p' }, input),
      null,
    );
    const ok = sanitizeWebCandidate(
      {
        username: '@maria.pet',
        displayName: 'Maria',
        sourceUrl: 'https://exemplo.com/perfil',
        bioText: 'Mãe de pet na Tijuca #maedepet',
        evidenceText: 'Meu cachorro puxa muito no passeio, preciso de adestramento',
        region: 'Tijuca',
      },
      input,
    );
    assert.equal(ok?.username, 'maria.pet');
    assert.equal(ok?.personCheck, 'confirmar_ao_abrir');
    assert.deepEqual(ok?.matchedBioKeywords, ['mãe de pet']);
    assert.deepEqual(ok?.matchedHashtags, ['#maedepet']);
  });

  it('ranqueia por nota 0-100, deduplica e respeita não-contatar', () => {
    const forte = sanitizeWebCandidate(
      {
        username: 'maria.pet',
        sourceUrl: 'https://exemplo.com/a',
        bioText: 'Mãe de pet, tutora do Thor · Tijuca #maedepet',
        evidenceText: 'Alguém conhece um bom adestrador na Tijuca? Meu cachorro puxa muito no passeio',
        region: 'Tijuca',
        dateISO: NOW.toISOString(),
      },
      input,
    )!;
    const fraco = manualCandidate('@joao.seminfo', input)!;
    const bloqueado = manualCandidate('@nao.contatar', input)!;
    const ranked = rankPeopleCandidates({
      candidates: [fraco, forte, forte, bloqueado],
      input,
      blockedUsernames: ['nao.contatar'],
      now: NOW,
    });
    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].candidate.username, 'maria.pet');
    assert.ok(ranked[0].priorityScore > ranked[1].priorityScore);
    assert.ok(ranked[0].priorityScore >= 0 && ranked[0].priorityScore <= 100);
    assert.ok(ranked[0].explanation.length > 0);
  });

  it('marca quem já está na base e exclui cliente/não-contatar da base', () => {
    const existing: LeadInput[] = [
      {
        id: '1',
        displayName: 'Maria',
        username: 'maria.pet',
        region: 'Tijuca',
        evidences: [
          {
            id: 'e1',
            type: 'comment',
            text: 'Preciso de ajuda, meu cachorro late para outros cães',
            dateISO: NOW.toISOString(),
            source: 'comentario_canal_proprio',
          },
        ],
      },
      { id: '2', displayName: 'Cliente', username: 'ja.cliente', evidences: [], alreadyClient: true },
    ];
    const ranked = rankPeopleCandidates({
      candidates: [manualCandidate('@maria.pet', input)!, manualCandidate('@ja.cliente', input)!],
      input,
      existingLeads: existing,
      now: NOW,
    });
    assert.equal(ranked.length, 1);
    assert.equal(ranked[0].alreadyInBase, true);
  });
});
