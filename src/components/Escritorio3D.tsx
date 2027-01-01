// Escritório 3D da Central de Operações — cena própria do LinkFoco em
// Three.js, inspirada no visual de escritório isométrico indicado pelo
// Gabriel (agent-office-3d, MIT). Nenhum código/asset de terceiros foi
// copiado: geometria, personagens e animações foram criados aqui e são
// alimentados pelos agentes/status/tarefas/repasses reais da Central.
// Vive dentro do painel, sem serviço local nem terminal aberto.
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  BEHAVIOR_LABELS, behaviorDuration, nextBehavior, type Behavior,
} from '../lib/escritorio-vivo';
import { AGENT_STATUS_LABELS, type AgentStatus } from '../lib/central-operacoes';

type Rec = Record<string, any>;

// Roupas pedidas pelo Gabriel: mulheres em rosa/lilás/roxo e variações,
// homens em azul/verde/marrom. Cabelo/pele variam para diferenciar.
export const AGENT_WARDROBE: Record<string, { clothes: string; pants: string; hair: string; skin: string; female: boolean }> = {
  arthur: { clothes: '#2563EB', pants: '#1E3A5F', hair: '#2B2118', skin: '#F2C49B', female: false },
  aurora: { clothes: '#EC4899', pants: '#F9A8D4', hair: '#3B2416', skin: '#F7CFA9', female: true },
  monique: { clothes: '#C4B5FD', pants: '#8B5CF6', hair: '#171717', skin: '#8D5A3B', female: true },
  'ana-clara': { clothes: '#7C3AED', pants: '#5B21B6', hair: '#5B3A1E', skin: '#FFDFC4', female: true },
  jocelia: { clothes: '#FBCFE8', pants: '#F472B6', hair: '#7C2D12', skin: '#C68642', female: true },
  priscila: { clothes: '#FDE2F3', pants: '#F9A8D4', hair: '#111827', skin: '#F2C49B', female: true },
  alice: { clothes: '#FF1493', pants: '#DB2777', hair: '#92400E', skin: '#FFDFC4', female: true },
  luis: { clothes: '#16A34A', pants: '#795548', hair: '#1F2937', skin: '#A9714B', female: false },
};

const STATUS_DOT: Record<string, string> = {
  disponivel: '#22C55E', executando: '#38BDF8', aguardando_resposta: '#F59E0B',
  aguardando_pagamento: '#D97706', bloqueado: '#EF4444', concluido: '#10B981', pausado: '#94A3B8',
};
const STATUS_SHORT: Record<string, string> = {
  disponivel: 'Disponível', executando: 'Trabalhando', aguardando_resposta: 'Aguardando resposta',
  aguardando_pagamento: 'Aguardando pagamento', bloqueado: 'Bloqueado', concluido: 'Concluído', pausado: 'Em pausa',
};

function deskPos(index: number) {
  const col = index % 4;
  const row = Math.floor(index / 4);
  return new THREE.Vector3(-9 + col * 3.4, 0, row === 0 ? -3.8 : 0.2);
}
const WALK_SPOTS = [
  new THREE.Vector3(6.8, 0, 1.8),   // área de convivência
  new THREE.Vector3(-7.4, 0, 4.4),  // pingue-pongue
  new THREE.Vector3(3.6, 0, 4.9),   // bebedouro
  new THREE.Vector3(3.6, 0, -6.2),  // arquivo
  new THREE.Vector3(-1, 0, 5.4),    // frente do escritório
  new THREE.Vector3(8.6, 0, -1.2),  // sofá
];

function mat(color: string, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 });
}
function box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt: number, rb: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 18) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function makeLabel(agent: Rec, bubble?: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (a: Rec, b?: string) => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 112);
    const text = b || `${a.name} · ${STATUS_SHORT[String(a.status)] || a.status}`;
    ctx.font = '600 40px system-ui, sans-serif';
    const w = Math.min(500, ctx.measureText(text).width + 86);
    const x = (512 - w) / 2;
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.beginPath(); ctx.roundRect(x, 18, w, 72, 36); ctx.fill();
    ctx.fillStyle = STATUS_DOT[String(a.status)] || '#94A3B8';
    ctx.beginPath(); ctx.arc(x + 38, 54, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 64, 56, w - 80);
    tex.needsUpdate = true;
  };
  draw(agent, bubble);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(2.9, 0.63, 1);
  sprite.position.y = 2.85;
  sprite.renderOrder = 10;
  return { sprite, draw };
}

interface Character {
  key: string; group: THREE.Group; agent: Rec;
  armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group;
  head: THREE.Group; torso: THREE.Group; label: ReturnType<typeof makeLabel>;
  behavior: Behavior; until: number; step: number;
  target: THREE.Vector3 | null; phase: 'home' | 'away' | 'returning';
  bubbleUntil: number;
}

function buildCharacter(agent: Rec, index: number): Character {
  const key = String(agent.agentKey);
  const w = AGENT_WARDROBE[key] || { clothes: String(agent.color || '#0B5FFF'), pants: '#334155', hair: '#2B2118', skin: '#F2C49B', female: false };
  const g = new THREE.Group();
  const home = deskPos(index); home.z += 1.05;
  g.position.copy(home);
  g.rotation.y = Math.PI; // sentado de frente para o monitor (-z local vira -z mundo)

  const legGeo = new THREE.BoxGeometry(0.26, 0.85, 0.3);
  const mkLeg = (side: number) => {
    const pivot = new THREE.Group(); pivot.position.set(0.17 * side, 0.88, 0);
    const leg = new THREE.Mesh(legGeo, mat(w.pants)); leg.position.y = -0.42;
    leg.castShadow = true; pivot.add(leg);
    const shoe = box(0.28, 0.12, 0.42, '#1F2937', 0, -0.84, 0.06); pivot.add(shoe);
    g.add(pivot); return pivot;
  };
  const legL = mkLeg(-1); const legR = mkLeg(1);

  const torso = new THREE.Group(); torso.position.y = 0.88; g.add(torso);
  const chest = box(0.78, 0.82, 0.44, w.clothes, 0, 0.41, 0); torso.add(chest);
  if (w.female) {
    const skirt = cyl(0.42, 0.62, 0.5, w.clothes, 0, 0.02, 0, 4);
    skirt.rotation.y = Math.PI / 4; torso.add(skirt);
  }
  const badge = box(0.3, 0.2, 0.03, '#FFFFFF', 0, 0.55, 0.24); torso.add(badge);

  const armGeo = new THREE.BoxGeometry(0.22, 0.78, 0.26);
  const mkArm = (side: number) => {
    const pivot = new THREE.Group(); pivot.position.set(0.52 * side, 0.74, 0);
    const arm = new THREE.Mesh(armGeo, mat(w.clothes)); arm.position.y = -0.34;
    arm.castShadow = true; pivot.add(arm);
    const hand = box(0.2, 0.2, 0.22, w.skin, 0, -0.78, 0); pivot.add(hand);
    torso.add(pivot); return pivot;
  };
  const armL = mkArm(-1); const armR = mkArm(1);

  const head = new THREE.Group(); head.position.y = 1.78; g.add(head);
  head.add(box(0.62, 0.6, 0.58, w.skin, 0, 0.3, 0));
  head.add(box(0.68, 0.24, 0.64, w.hair, 0, 0.62, -0.02));
  if (w.female) head.add(box(0.66, 0.85, 0.18, w.hair, 0, 0.18, -0.32));
  head.add(box(0.09, 0.12, 0.03, '#111827', -0.15, 0.32, 0.3));
  head.add(box(0.09, 0.12, 0.03, '#111827', 0.15, 0.32, 0.3));
  head.add(box(0.2, 0.05, 0.03, '#9A3412', 0, 0.12, 0.3));

  const label = makeLabel(agent);
  g.add(label.sprite);
  g.traverse((o) => { o.userData.agentKey = key; });
  return {
    key, group: g, agent, armL, armR, legL, legR, head, torso, label,
    behavior: 'pc', until: Date.now() + 2500 + index * 1400, step: index * 2,
    target: null, phase: 'home', bubbleUntil: 0,
  };
}

function buildOffice(scene: THREE.Scene, agents: Rec[]) {
  const office = new THREE.Group(); scene.add(office);
  // Piso e tapetes
  const floor = box(24, 0.3, 16, '#E8D9BE', 0, -0.15, 0); floor.receiveShadow = true; office.add(floor);
  office.add(box(15.5, 0.06, 8.6, '#2563EB', -3.9, 0.03, -1.8));
  office.add(box(15.1, 0.07, 8.2, '#EFF6FF', -3.9, 0.04, -1.8));
  office.add(box(6.4, 0.06, 5.4, '#FDE68A', 7.2, 0.03, -3.4));
  office.add(box(6, 0.07, 5, '#FFFBEB', 7.2, 0.04, -3.4));
  const round = cyl(1.7, 1.7, 0.07, '#FFFFFF', 1.8, 0.04, 3.4, 36); office.add(round);

  // Paredes com janelas (fundo e esquerda)
  const wallMat = mat('#E2E8F0');
  const back = new THREE.Mesh(new THREE.BoxGeometry(24, 5.4, 0.35), wallMat);
  back.position.set(0, 2.7, -8); back.receiveShadow = true; office.add(back);
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.4, 16), wallMat);
  left.position.set(-12, 2.7, 0); left.receiveShadow = true; office.add(left);
  const glass = new THREE.MeshStandardMaterial({ color: '#BAE6FD', roughness: 0.15, emissive: '#7DD3FC', emissiveIntensity: 0.35 });
  for (let i = 0; i < 5; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 0.1), glass);
    win.position.set(-8.8 + i * 4.4, 3.4, -7.8); office.add(win);
    office.add(box(3.4, 0.14, 0.14, '#334155', -8.8 + i * 4.4, 4.75, -7.78));
    office.add(box(0.12, 2.6, 0.12, '#334155', -8.8 + i * 4.4, 3.4, -7.78));
  }
  for (let i = 0; i < 3; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.6, 3.4), glass);
    win.position.set(-11.8, 3.4, -4.6 + i * 4.4); office.add(win);
  }
  // Quadro LinkFoco na parede
  office.add(box(4.6, 1.1, 0.12, '#0B5FFF', -3.9, 1.15, -7.78));
  office.add(box(4.2, 0.7, 0.13, '#FFFFFF', -3.9, 1.15, -7.77));

  // Estações: mesa, monitor na cor do agente, teclado, cadeira
  agents.forEach((agent, i) => {
    const d = deskPos(i);
    const desk = new THREE.Group(); desk.position.copy(d);
    desk.add(box(2.5, 0.14, 1.15, '#F8FAFC', 0, 1.02, 0));
    desk.add(box(0.14, 1, 0.14, '#475569', -1.1, 0.5, -0.42));
    desk.add(box(0.14, 1, 0.14, '#475569', 1.1, 0.5, -0.42));
    desk.add(box(0.14, 1, 0.14, '#475569', -1.1, 0.5, 0.42));
    desk.add(box(0.14, 1, 0.14, '#475569', 1.1, 0.5, 0.42));
    const w = AGENT_WARDROBE[String(agent.agentKey)];
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.85, 0.08),
      new THREE.MeshStandardMaterial({ color: '#0F172A', emissive: new THREE.Color(w?.clothes || '#0B5FFF'), emissiveIntensity: 0.55, roughness: 0.3 }),
    );
    screen.position.set(0, 1.72, -0.28); screen.castShadow = true; desk.add(screen);
    desk.add(box(0.16, 0.5, 0.16, '#334155', 0, 1.28, -0.3));
    desk.add(box(1.05, 0.06, 0.4, '#E2E8F0', 0, 1.12, 0.28));
    desk.add(box(0.55, 0.3, 0.4, '#FDE68A', -0.85, 1.24, 0.18)); // papéis
    const chair = new THREE.Group(); chair.position.set(0, 0, 1.05);
    chair.add(box(0.85, 0.14, 0.8, '#1E293B', 0, 0.62, 0));
    chair.add(box(0.85, 1, 0.14, '#1E293B', 0, 1.2, 0.42));
    chair.add(cyl(0.08, 0.08, 0.6, '#64748B', 0, 0.3, 0));
    desk.add(chair);
    desk.traverse((o) => { o.userData.agentKey = String(agent.agentKey); });
    office.add(desk);
  });

  // Área de convivência: sofá, poltronas, mesa de centro
  const sofa = new THREE.Group(); sofa.position.set(8.9, 0, -3.4); sofa.rotation.y = -Math.PI / 2;
  sofa.add(box(3.2, 0.75, 1.25, '#0F766E', 0, 0.55, 0));
  sofa.add(box(3.2, 1.15, 0.35, '#115E59', 0, 1.15, -0.5));
  sofa.add(box(0.4, 0.95, 1.25, '#115E59', -1.7, 0.8, 0));
  sofa.add(box(0.4, 0.95, 1.25, '#115E59', 1.7, 0.8, 0));
  office.add(sofa);
  const armchair = (x: number, z: number, ry: number, color: string) => {
    const a = new THREE.Group(); a.position.set(x, 0, z); a.rotation.y = ry;
    a.add(box(1.25, 0.7, 1.1, color, 0, 0.5, 0));
    a.add(box(1.25, 1.05, 0.32, color, 0, 1.05, -0.45));
    office.add(a);
  };
  armchair(5.2, -5.2, 0.7, '#F59E0B');
  armchair(5.2, -1.7, -0.7, '#FB7185');
  office.add(box(1.9, 0.14, 1.05, '#92400E', 7.1, 0.55, -3.4));
  office.add(box(0.14, 0.55, 0.14, '#78350F', 6.35, 0.27, -3.75));
  office.add(box(0.14, 0.55, 0.14, '#78350F', 7.85, 0.27, -3.05));

  // Pingue-pongue, fliperama, bebedouro, arquivo, plantas, pufes
  const ping = new THREE.Group(); ping.position.set(-7.4, 0, 4.9);
  ping.add(box(3.4, 0.14, 1.9, '#0D9488', 0, 0.95, 0));
  ping.add(box(0.06, 0.4, 1.9, '#F8FAFC', 0, 1.2, 0));
  ping.add(box(0.12, 0.95, 0.12, '#334155', -1.5, 0.47, -0.8));
  ping.add(box(0.12, 0.95, 0.12, '#334155', 1.5, 0.47, 0.8));
  office.add(ping);
  const arcade = new THREE.Group(); arcade.position.set(-10.6, 0, 2.2); arcade.rotation.y = Math.PI / 2;
  arcade.add(box(1.5, 2.6, 1, '#134E4A', 0, 1.3, 0));
  const arcScreen = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.08),
    new THREE.MeshStandardMaterial({ color: '#111827', emissive: '#A78BFA', emissiveIntensity: 0.8 }));
  arcScreen.position.set(0, 1.95, 0.53); arcade.add(arcScreen);
  office.add(arcade);
  const cooler = new THREE.Group(); cooler.position.set(3.6, 0, 5.6);
  cooler.add(box(0.7, 1.35, 0.7, '#F1F5F9', 0, 0.67, 0));
  cooler.add(cyl(0.3, 0.34, 0.75, '#7DD3FC', 0, 1.72, 0));
  office.add(cooler);
  const cabinet = new THREE.Group(); cabinet.position.set(3.6, 0, -7);
  cabinet.add(box(1.7, 2.5, 0.8, '#64748B', 0, 1.25, 0));
  for (let i = 0; i < 4; i++) cabinet.add(box(1.45, 0.08, 0.06, '#334155', 0, 0.55 + i * 0.55, 0.43));
  office.add(cabinet);
  const plant = (x: number, z: number, s = 1) => {
    const p = new THREE.Group(); p.position.set(x, 0, z); p.scale.setScalar(s);
    p.add(cyl(0.42, 0.34, 0.65, '#0F766E', 0, 0.32, 0));
    p.add(cyl(0.07, 0.09, 1.15, '#795548', 0, 1.15, 0));
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 14), mat('#22C55E'));
    crown.position.y = 2.05; crown.castShadow = true; p.add(crown);
    const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12), mat('#16A34A'));
    crown2.position.set(0.45, 1.75, 0.2); crown2.castShadow = true; p.add(crown2);
    office.add(p);
  };
  plant(-10.8, -6.8); plant(10.9, -6.9, 1.15); plant(10.9, 5.9); plant(-11, 6.6, 0.9); plant(4.9, 6.4, 0.85);
  office.add(cyl(0.55, 0.55, 0.55, '#94A3B8', 1.2, 0.28, 3.1, 24));
  office.add(cyl(0.55, 0.55, 0.55, '#FDE68A', 2.4, 0.28, 3.9, 24));
  return office;
}

export function Escritorio3D({ agents, events, demo, onSelect, onError }: {
  agents: Rec[]; events: Rec[]; demo: boolean;
  onSelect: (agent: Rec) => void; onError: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const signature = agents.map((a) => `${a.agentKey}:${a.name}:${a.status}`).join('|');

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      onError();
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#DBEAFE');
    scene.fog = new THREE.Fog('#DBEAFE', 42, 70);
    const camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 120);
    camera.position.set(15.5, 14.5, 17.5);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-1, 1, -0.6);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 10; controls.maxDistance = 42;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minPolarAngle = Math.PI * 0.16;

    scene.add(new THREE.HemisphereLight('#FFFFFF', '#FDE68A', 1.05));
    const sun = new THREE.DirectionalLight('#FFFFFF', 2.1);
    sun.position.set(12, 20, 8); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -17; sun.shadow.camera.right = 17;
    sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -15;
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#BFDBFE', 0.55);
    fill.position.set(-10, 12, 14); scene.add(fill);

    const currentAgents = agentsRef.current;
    buildOffice(scene, currentAgents);
    const chars: Character[] = currentAgents.map((a, i) => {
      const c = buildCharacter(a, i);
      scene.add(c.group);
      return c;
    });
    const byKey = new Map(chars.map((c) => [c.key, c]));
    let lastEventId = '';

    const resize = () => {
      const w = mount.clientWidth || 900;
      const h = mount.clientHeight || 560;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // Clique no personagem/estação abre o painel (sem confundir com arrastar a câmera).
    const ray = new THREE.Raycaster();
    let downAt = 0; let downX = 0; let downY = 0;
    const onDown = (e: PointerEvent) => { downAt = Date.now(); downX = e.clientX; downY = e.clientY; };
    const onUp = (e: PointerEvent) => {
      if (Date.now() - downAt > 350 || Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(scene.children, true)
        .find((h) => h.object.userData.agentKey);
      if (!hit) return;
      const agent = agentsRef.current.find((a) => String(a.agentKey) === hit.object.userData.agentKey);
      if (agent) onSelectRef.current(agent);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.03 });
    io.observe(mount);

    const clock = new THREE.Clock();
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const now = Date.now();
      controls.update();
      if (!visible || document.hidden) { renderer.render(scene, camera); return; }

      // Repasse real: quem repassou caminha até a mesa do colega.
      const ev = (eventsRef.current || []).find((e) => e.fromAgent && e.toAgent);
      if (ev && !reduced) {
        const id = String(ev.id || `${ev.fromAgent}-${ev.toAgent}-${ev.createdAt}`);
        if (lastEventId && lastEventId !== id) {
          const from = byKey.get(String(ev.fromAgent));
          const toIdx = currentAgents.findIndex((a) => String(a.agentKey) === String(ev.toAgent));
          if (from && toIdx >= 0 && !['pausado', 'bloqueado'].includes(String(from.agent.status))) {
            const target = deskPos(toIdx); target.x -= 1.7; target.z += 1.15;
            from.behavior = 'caminhando'; from.target = target; from.phase = 'away';
            from.until = now + 9000; from.bubbleUntil = now + 6500;
            from.label.draw(from.agent, `repassando para ${currentAgents[toIdx].name}`);
          }
        }
        lastEventId = id;
      }

      chars.forEach((c, i) => {
        const live = agentsRef.current.find((a) => String(a.agentKey) === c.key) || c.agent;
        if (live.status !== c.agent.status || live.name !== c.agent.name) {
          c.agent = live;
          if (now > c.bubbleUntil) c.label.draw(live);
        }
        if (c.bubbleUntil && now > c.bubbleUntil) { c.bubbleUntil = 0; c.label.draw(c.agent); }

        if (!reduced && now >= c.until && c.behavior !== 'caminhando') {
          const home = deskPos(i); home.z += 1.05;
          if (c.phase === 'away') {
            c.behavior = 'caminhando'; c.target = home; c.phase = 'returning';
          } else {
            c.step += 1;
            const next = nextBehavior(c.key, String(c.agent.status), c.step);
            if (next === 'caminhando') {
              c.behavior = 'caminhando';
              c.target = WALK_SPOTS[(i * 3 + c.step) % WALK_SPOTS.length].clone();
              c.phase = 'away';
            } else {
              c.behavior = next; c.phase = 'home';
              c.until = now + behaviorDuration(next, i + c.step);
            }
          }
        }

        const b = reduced ? 'pc' : c.behavior;
        const seated = ['pc', 'arquivos', 'pausado', 'bloqueado'].includes(b)
          || (b === 'telefone' && c.phase === 'home');
        const walking = b === 'caminhando' && c.target;

        if (walking && c.target) {
          const dir = c.target.clone().sub(c.group.position); dir.y = 0;
          const dist = dir.length();
          if (dist < 0.12) {
            c.group.position.copy(c.target);
            if (c.phase === 'returning') {
              c.phase = 'home'; c.behavior = nextBehavior(c.key, String(c.agent.status), c.step);
              if (c.behavior === 'caminhando') c.behavior = 'pc';
              c.group.rotation.y = Math.PI;
            } else {
              c.behavior = c.step % 2 ? 'smartphone' : 'parado';
            }
            c.target = null;
            c.until = now + 2600 + ((i * 977) % 1800);
          } else {
            dir.normalize();
            c.group.position.addScaledVector(dir, Math.min(dist, dt * 1.9));
            c.group.rotation.y = Math.atan2(dir.x, dir.z);
          }
        }
        if (seated) {
          const home = deskPos(i); home.z += 1.05;
          c.group.position.lerp(home, Math.min(1, dt * 6));
          c.group.rotation.y = Math.PI;
        }

        // Pose por comportamento (oscilações suaves, dessincronizadas).
        const ph = t * 6 + i * 1.7;
        const swing = walking ? Math.sin(ph * 1.6) * 0.65 : 0;
        c.legL.rotation.x = seated ? -1.35 : swing;
        c.legR.rotation.x = seated ? -1.35 : -swing;
        c.group.position.y = seated ? -0.34
          : b === 'comemorando' ? Math.abs(Math.sin(t * 7 + i)) * 0.42
          : walking ? Math.abs(Math.sin(ph * 1.6)) * 0.07 : Math.sin(t * 2 + i) * 0.02;
        c.head.rotation.x = b === 'smartphone' ? 0.42 : b === 'pausado' ? 0.3 : Math.sin(t * 1.4 + i) * 0.06;
        c.head.rotation.y = b === 'parado' ? Math.sin(t * 0.9 + i * 2) * 0.55 : 0;
        switch (b) {
          case 'pc':
            c.armL.rotation.x = -1.05 + Math.sin(ph * 2.2) * 0.22;
            c.armR.rotation.x = -1.05 + Math.cos(ph * 2.2) * 0.22;
            c.armL.rotation.z = 0.18; c.armR.rotation.z = -0.18; break;
          case 'telefone':
            c.armR.rotation.x = -2.55; c.armR.rotation.z = -0.55;
            c.armL.rotation.x = Math.sin(ph * 0.8) * 0.5 - 0.3; c.armL.rotation.z = 0.35; break;
          case 'smartphone':
            c.armL.rotation.x = -0.95; c.armR.rotation.x = -0.95;
            c.armL.rotation.z = -0.3; c.armR.rotation.z = 0.3; break;
          case 'arquivos':
            c.armL.rotation.x = -0.85 + Math.sin(ph * 1.3) * 0.35;
            c.armR.rotation.x = -0.85 + Math.cos(ph * 1.3) * 0.35;
            c.armL.rotation.z = 0.3; c.armR.rotation.z = -0.3; break;
          case 'caminhando':
            c.armL.rotation.x = -swing * 0.8; c.armR.rotation.x = swing * 0.8;
            c.armL.rotation.z = 0.12; c.armR.rotation.z = -0.12; break;
          case 'comemorando':
            c.armL.rotation.x = -3; c.armR.rotation.x = -3;
            c.armL.rotation.z = 0.5; c.armR.rotation.z = -0.5; break;
          case 'bloqueado':
            c.armL.rotation.x = -0.25; c.armR.rotation.x = -0.25;
            c.armL.rotation.z = 0.55; c.armR.rotation.z = -0.55; break;
          default:
            c.armL.rotation.x = Math.sin(t * 1.6 + i) * 0.12;
            c.armR.rotation.x = -Math.sin(t * 1.6 + i) * 0.12;
            c.armL.rotation.z = 0.14; c.armR.rotation.z = -0.14;
        }
      });
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m?.dispose?.();
      });
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // Reconstrói a cena quando agentes/status mudam de forma relevante.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const working = agents.filter((a) => a.status === 'executando').length;
  const paused = agents.filter((a) => a.status === 'pausado').length;
  return (
    <div className="ev3d-wrap">
      <div ref={mountRef} className="ev3d-canvas" role="img"
        aria-label="Escritório 3D dos agentes da Central de Operações" />
      <div className="ev3d-header">
        <h2>Escritório dos agentes</h2>
        <p>
          <span className="ev-live-dot">●</span> {agents.length} agentes no escritório · {working} trabalhando · {paused} em pausa
          · arraste para girar, role para zoom, toque num agente para ver a função dele
        </p>
        {demo && <p className="ev-demo">Demonstração — dados isolados da base real</p>}
      </div>
      <div className="ev3d-legend" aria-hidden="true">
        {agents.map((a) => (
          <span key={String(a.agentKey)}>
            <i style={{ background: STATUS_DOT[String(a.status)] || '#94A3B8' }} />
            {a.name} · {AGENT_STATUS_LABELS[a.status as AgentStatus] || a.status}
          </span>
        ))}
      </div>
    </div>
  );
}
