import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BEHAVIOR_LABELS, behaviorDuration, nextBehavior, type Behavior,
} from '../lib/escritorio-vivo';
import { AGENT_STATUS_LABELS, type AgentStatus } from '../lib/central-operacoes';

type Rec = Record<string, any>;

interface AgentMotion {
  behavior: Behavior;
  x: number; y: number;          // posição no piso (% da cena)
  facing: 1 | -1;
  step: number;
  until: number;                  // quando troca de comportamento
  walkMs: number;                 // duração da transição de caminhada
  phase: 'home' | 'away' | 'returning';
  bubble?: string;
}

const STATUS_DOT: Record<string, string> = {
  disponivel: '#22C55E', executando: '#0B5FFF', aguardando_resposta: '#F59E0B',
  aguardando_pagamento: '#D97706', bloqueado: '#DC2626', concluido: '#059669', pausado: '#94A3B8',
};

// Estações: 4 colunas × 2 fileiras sobre o tapete.
function deskPos(index: number) {
  const col = index % 4;
  const row = Math.floor(index / 4);
  return { x: 13.5 + col * 24.3, y: row === 0 ? 40 : 74 };
}
function homePos(index: number) {
  const d = deskPos(index);
  return { x: d.x - 4.6, y: d.y + 7 };
}
// Pontos de circulação: corredor central, frente do escritório, bebedouro e arquivo.
const WALK_SPOTS = [
  { x: 24, y: 58 }, { x: 50, y: 57 }, { x: 76, y: 58 },
  { x: 18, y: 92 }, { x: 50, y: 93 }, { x: 82, y: 92 },
  { x: 5.5, y: 60 }, { x: 94.5, y: 60 },
];

function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

function BlockyPerson({ agent, motion }: { agent: Rec; motion: AgentMotion }) {
  const b = motion.behavior;
  const seated = ['pc', 'arquivos', 'pausado', 'bloqueado'].includes(b)
    || (b === 'telefone' && motion.phase === 'home');
  const walking = b === 'caminhando';
  return (
    <span
      className={`ev-person ev-${b} ${seated ? 'ev-seated' : 'ev-standing'}`}
      style={{ ['--ev-color' as string]: agent.color, transform: `scaleX(${motion.facing})` }}
      aria-hidden="true"
    >
      <span className="ev-shadow" />
      <span className="ev-leg ev-leg-l" />
      <span className="ev-leg ev-leg-r" />
      <span className="ev-torso">
        <span className="ev-badge">{initials(String(agent.name))}</span>
      </span>
      <span className="ev-arm ev-arm-l" />
      <span className="ev-arm ev-arm-r" />
      <span className="ev-head">
        <span className="ev-hair" />
        <span className="ev-eye ev-eye-l" />
        <span className="ev-eye ev-eye-r" />
        <span className="ev-mouth" />
      </span>
      {b === 'telefone' && <span className="ev-prop ev-prop-phone" />}
      {b === 'smartphone' && <span className="ev-prop ev-prop-smart" />}
      {b === 'arquivos' && <span className="ev-prop ev-prop-papers" />}
      {walking && <span className="ev-prop ev-prop-folder" />}
      {b === 'bloqueado' && <span className="ev-alert">!</span>}
      {b === 'pausado' && <span className="ev-zzz">z z</span>}
      {b === 'comemorando' && <span className="ev-party">★ ★</span>}
    </span>
  );
}

export function EscritorioVivo({ agents, events, demo, onSelect }: {
  agents: Rec[]; events: Rec[]; demo: boolean; onSelect: (agent: Rec) => void;
}) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [motion, setMotion] = useState<Record<string, AgentMotion>>({});
  const lastEventId = useRef<string>('');

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = sceneRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Estado inicial: cada agente sentado na sua estação, ritmos dessincronizados.
  useEffect(() => {
    setMotion((prev) => {
      const next = { ...prev };
      agents.forEach((agent, i) => {
        const key = String(agent.agentKey);
        if (!next[key]) {
          const home = homePos(i);
          const behavior = nextBehavior(key, String(agent.status), i * 2);
          next[key] = {
            behavior: behavior === 'caminhando' ? 'pc' : behavior,
            x: home.x, y: home.y, facing: 1, step: i * 2,
            until: Date.now() + 2500 + i * 1400, walkMs: 0, phase: 'home',
          };
        }
      });
      return next;
    });
  }, [agents]);

  const agentIndex = useMemo(() => {
    const map: Record<string, number> = {};
    agents.forEach((a, i) => { map[String(a.agentKey)] = i; });
    return map;
  }, [agents]);

  // Repasse real entre agentes: quem repassou caminha até a estação do colega.
  useEffect(() => {
    const ev = (events || []).find((e) => e.fromAgent && e.toAgent);
    if (!ev || reduced) return;
    const id = String(ev.id || `${ev.fromAgent}-${ev.toAgent}-${ev.createdAt}`);
    if (lastEventId.current === id) return;
    const first = lastEventId.current === '';
    lastEventId.current = id;
    if (first) return; // não encenar repasse antigo ao abrir
    const fromKey = String(ev.fromAgent);
    const toIdx = agentIndex[String(ev.toAgent)];
    const from = agents[agentIndex[fromKey]];
    if (toIdx === undefined || !from || ['pausado', 'bloqueado'].includes(String(from.status))) return;
    const target = deskPos(toIdx);
    setMotion((prev) => {
      const cur = prev[fromKey];
      if (!cur) return prev;
      const dx = target.x - 8 - cur.x;
      const dy = target.y + 8 - cur.y;
      const walkMs = Math.min(4200, Math.max(1400, Math.hypot(dx, dy) * 55));
      return {
        ...prev,
        [fromKey]: {
          ...cur, behavior: 'caminhando', x: target.x - 8, y: target.y + 8,
          facing: dx >= 0 ? 1 : -1, walkMs, phase: 'away',
          until: Date.now() + walkMs + 2600,
          bubble: `repassando para ${agents[toIdx].name}`,
        },
      };
    });
  }, [events, agents, agentIndex, reduced]);

  // Relógio de comportamentos (pausa fora da tela, aba oculta ou reduced-motion).
  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => {
      if (!visible || document.hidden) return;
      const now = Date.now();
      setMotion((prev) => {
        let changed = false;
        const next = { ...prev };
        agents.forEach((agent, i) => {
          const key = String(agent.agentKey);
          const cur = next[key];
          if (!cur || now < cur.until) return;
          changed = true;
          const home = homePos(i);
          // Voltando para a estação depois de circular/repassar.
          if (cur.phase === 'away') {
            const dx = home.x - cur.x;
            const dy = home.y - cur.y;
            const walkMs = Math.min(4200, Math.max(1200, Math.hypot(dx, dy) * 55));
            next[key] = {
              ...cur, behavior: 'caminhando', x: home.x, y: home.y,
              facing: dx >= 0 ? 1 : -1, walkMs, phase: 'returning',
              until: now + walkMs, bubble: undefined,
            };
            return;
          }
          const step = cur.step + 1;
          const behavior = nextBehavior(key, String(agent.status), step);
          if (behavior === 'caminhando') {
            const spot = WALK_SPOTS[(i * 3 + step) % WALK_SPOTS.length];
            const dx = spot.x - cur.x;
            const dy = spot.y - cur.y;
            const walkMs = Math.min(4500, Math.max(1500, Math.hypot(dx, dy) * 58));
            next[key] = {
              ...cur, behavior, x: spot.x, y: spot.y, step,
              facing: dx >= 0 ? 1 : -1, walkMs, phase: 'away',
              until: now + walkMs + 1600 + ((i * 977) % 1800), bubble: undefined,
            };
          } else {
            next[key] = {
              ...cur, behavior, x: home.x, y: home.y, step,
              facing: 1, walkMs: 0, phase: 'home', bubble: undefined,
              until: now + behaviorDuration(behavior, i + step),
            };
          }
        });
        return changed ? next : prev;
      });
    }, 450);
    return () => window.clearInterval(timer);
  }, [agents, visible, reduced]);

  const working = agents.filter((a) => a.status === 'executando').length;
  const paused = agents.filter((a) => a.status === 'pausado').length;

  return (
    <div ref={sceneRef} className="ev-scene">
      {/* janelas com cidade */}
      <div className="ev-windows" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="ev-window">
            <span className="ev-building" style={{ left: 4, height: '55%' }} />
            <span className="ev-building" style={{ left: 26, height: '75%' }} />
            <span className="ev-building" style={{ right: 4, height: '45%' }} />
            <span className="ev-sun" />
          </div>
        ))}
      </div>
      <div className="ev-header">
        <h2>Escritório dos agentes</h2>
        <p>
          <span className="ev-live-dot">●</span> {agents.length} agentes no escritório · {working} trabalhando · {paused} em pausa · toque num agente para ver a função dele
        </p>
        {demo && <p className="ev-demo">Demonstração — dados isolados da base real</p>}
      </div>

      {/* piso + tapete */}
      <div className="ev-floor" aria-hidden="true">
        <div className="ev-rug" />
        <div className="ev-cooler"><span /></div>
        <div className="ev-cabinet"><span /><span /><span /></div>
        <div className="ev-plant"><span /></div>
      </div>

      {/* estações de trabalho */}
      {agents.map((agent, i) => {
        const d = deskPos(i);
        const m = motion[String(agent.agentKey)];
        return (
          <button
            key={`desk-${agent.id}`}
            onClick={() => onSelect(agent)}
            className="ev-desk"
            style={{ left: `${d.x}%`, top: `${d.y}%`, zIndex: Math.round(d.y) }}
            aria-label={`Abrir ${agent.name}, ${agent.role}`}
          >
            <span className="ev-desk-label">
              {agent.name} <em>· {String(agent.role).split(' e ')[0]}</em>
            </span>
            <span className="ev-monitor">
              <span style={{ background: `linear-gradient(135deg, ${agent.color}, #7DD3FC)` }} />
            </span>
            <span className="ev-table" />
            <span className="ev-chair" />
            <span className="ev-desk-status" style={{ color: STATUS_DOT[String(agent.status)] || '#64748B' }}>
              ● {AGENT_STATUS_LABELS[agent.status as AgentStatus] || agent.status}
              {m && !reduced ? ` · ${BEHAVIOR_LABELS[m.behavior]}` : ''}
            </span>
            <span className="ev-desk-task">{agent.currentTask || agent.nextStep || agent.desk}</span>
          </button>
        );
      })}

      {/* funcionários blocky circulando */}
      {agents.map((agent, i) => {
        const key = String(agent.agentKey);
        const home = homePos(i);
        const m: AgentMotion = reduced
          ? { behavior: 'pc', x: home.x, y: home.y, facing: 1, step: 0, until: 0, walkMs: 0, phase: 'home' }
          : motion[key] || { behavior: 'pc', x: home.x, y: home.y, facing: 1, step: 0, until: 0, walkMs: 0, phase: 'home' };
        const depth = 0.78 + (m.y / 100) * 0.38;
        return (
          <button
            key={`person-${agent.id}`}
            onClick={() => onSelect(agent)}
            className="ev-person-wrap"
            style={{
              left: `${m.x}%`, top: `${m.y}%`, zIndex: 100 + Math.round(m.y),
              transitionDuration: `${m.behavior === 'caminhando' ? m.walkMs : 350}ms`,
              ['--ev-depth' as string]: depth,
            }}
            aria-label={`${agent.name}, ${agent.role}, ${AGENT_STATUS_LABELS[agent.status as AgentStatus] || agent.status}, ${BEHAVIOR_LABELS[m.behavior]}`}
            title={`${agent.name} — ${BEHAVIOR_LABELS[m.behavior]}`}
          >
            <span className="ev-name-tag">
              <i style={{ background: STATUS_DOT[String(agent.status)] || '#94A3B8' }} />
              {agent.name}
            </span>
            {!reduced && (m.bubble || m.behavior === 'telefone' || m.behavior === 'comemorando') && (
              <span className="ev-bubble">{m.bubble || (m.behavior === 'telefone' ? 'alô, tudo bem?' : 'concluído!')}</span>
            )}
            <BlockyPerson agent={agent} motion={m} />
          </button>
        );
      })}
    </div>
  );
}
