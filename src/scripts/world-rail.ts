// The Shinkansen line = Kafka, on plain Canvas 2D (no WebGL needed, so it runs on old phones).
// Loaded on demand by src/components/WorldPage.astro; nothing here is on the home page.
//
// One deterministic simulation drives the canvas, the counters and the live-region text:
// - lines are partitions; a key always maps to the same line, so order holds per key
// - two stations are a consumer group (range assignment: A gets lines 0+1, B gets line 2)
// - lag = trains on the track not handled yet; a full platform pauses fetching (backpressure)
// - failed stops retry with backoff (0.5 s, 1 s, 2 s) and block their line; then the post office (DLQ)
// - replay sends post-office messages back to the end of their own line
// - at-least-once: a crash or a lost commit redelivers, and the idempotent store ignores the duplicate;
//   exactly-once: no duplicates, but each stop is slower (transaction overhead)
// Every number is a simulation count, never a production figure.
import type { Delivery, Horizon, Partitions, Policy, WorldCanvasText } from '../i18n/world';
import type { FullscreenCtl } from './zen-garden-fullscreen';

export interface WorldConfig {
  partitions: Partitions;
  policy: Policy;
  delivery: Delivery;
  horizon: Horizon;
}

export interface WorldStats {
  produced: number;
  processed: number;
  lag: number;
  retries: number;
  dlq: number;
  replayed: number;
  dupes: number;
  order: number;
}

export interface WorldCtl {
  set: (c: Partial<WorldConfig>, announce?: string) => void;
  rush: () => void;
  poison: () => void;
  toggleStation: () => boolean;
  replay: () => number;
  togglePlay: () => boolean;
  step: () => void;
  stats: () => WorldStats;
  destroy: () => void;
}

interface Ev {
  id: number;
  key: number;
  seq: number;
  p: number;
  age: number;
  attempts: number;
  wait: number;
  poison: boolean;
  replay: boolean;
  written: boolean;
  s: number;
  flash: number;
}
interface Flying {
  ev: Ev;
  t: number;
  kind: 'out' | 'dlq';
  from: number;
  lane: number;
}
interface Part {
  log: Ev[];
  plat: Ev[];
  paused: boolean;
}
interface Cons {
  id: 'A' | 'B';
  up: boolean;
  parts: number[];
  cur: Ev | null;
  curP: number;
  prog: number;
  rr: number;
}

// Simulation constants (simulation units, not measurements)
const BASE_RATE = 1.6; // events per second today
const LATER_RATE = 3; // a year later: 3x the traffic
const BASE_KEYS = 8;
const LATER_KEYS = 32; // a year later: 4x the keys
const SERVICE = 0.3; // seconds per stop (at-least-once)
const EOS_COST = 1.35; // exactly-once: transactions make each stop slower
const FAULT = 0.04; // chance a stop hits a transient downstream error
const LOST_ACK = 0.025; // at-least-once: write done, commit lost -> redelivered
const BACKOFF = [0.5, 1, 2];
const CAP = 4; // trains a platform holds before fetching pauses
const TRAVEL = 2.4; // seconds from departure to the platform
const REBALANCE = 1.2; // seconds the group pauses while it rebalances
const RUSH_MULT = 2.5;
const RUSH_TIME = 6;

// Track layout along s (0 = departures, 1 = store)
const S_DEP = 0.1;
const S_PLAT = 0.6;
const S_HEAD = 0.78;
const S_STATION = 0.83;
const S_STORE = 0.95;

const LINE_COLORS = ['#2f6fb5', '#2e8b57', '#c8642a'];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fill = (s: string, n: string | number) =>
  s.replace('{n}', String(n)).replace('{line}', String(n));
const keyHash = (k: number) => (Math.imul(k + 1, 2654435761) >>> 0) % 997;

export function mountWorld(
  root: HTMLElement,
  opts: {
    text: WorldCanvasText;
    status: HTMLElement | null;
    config: WorldConfig;
    reduced: boolean;
  }
): WorldCtl {
  const T = opts.text;
  const wrap = root.querySelector<HTMLElement>('[data-world-canvas-wrap]')!;
  const canvas = wrap.querySelector('canvas')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  const html = document.documentElement;
  const cfg: WorldConfig = { ...opts.config };

  // ---------- live region ----------
  let lastSay = -1e9;
  const say = (msg: string, force = false) => {
    if (!opts.status) return;
    const now = performance.now();
    if (!force && now - lastSay < 2500) return;
    lastSay = now;
    opts.status.textContent = '';
    // a fresh text node so repeated messages are announced again
    requestAnimationFrame(() => {
      if (opts.status) opts.status.textContent = msg;
    });
  };

  // ---------- simulation state ----------
  let rng = mulberry32(20261206);
  let t = 0;
  let nextId = 1;
  let produceAcc = 0;
  let rushUntil = -1;
  let rebalanceUntil = -1;
  let parts: Part[] = [];
  let seqs: number[] = [];
  let store = new Set<string>();
  let lastSeq = new Map<number, number>();
  let post: Ev[] = [];
  let flying: Flying[] = [];
  let lastBpSay = -1e9;
  let lastDupSay = -1e9;
  const stats: WorldStats = {
    produced: 0,
    processed: 0,
    lag: 0,
    retries: 0,
    dlq: 0,
    replayed: 0,
    dupes: 0,
    order: 0,
  };
  const cons: Cons[] = [
    { id: 'A', up: true, parts: [], cur: null, curP: -1, prog: 0, rr: 0 },
    { id: 'B', up: true, parts: [], cur: null, curP: -1, prog: 0, rr: 0 },
  ];

  const P = () => Number(cfg.partitions);
  const later = () => cfg.horizon === 'later';

  function assign() {
    const ups = cons.filter((c) => c.up);
    for (const c of cons) c.parts = [];
    if (!ups.length) return;
    const per = Math.ceil(P() / ups.length);
    for (let p = 0; p < P(); p++) ups[Math.min(ups.length - 1, Math.floor(p / per))].parts.push(p);
  }

  function reset() {
    rng = mulberry32(20261206 + Number(cfg.partitions));
    t = 0;
    produceAcc = 0;
    rushUntil = -1;
    rebalanceUntil = -1;
    parts = Array.from({ length: P() }, () => ({ log: [], plat: [], paused: false }));
    seqs = [];
    store = new Set();
    lastSeq = new Map();
    post = [];
    flying = [];
    for (const k of Object.keys(stats) as (keyof WorldStats)[]) stats[k] = 0;
    for (const c of cons) {
      c.cur = null;
      c.prog = 0;
      c.curP = -1;
    }
    assign();
  }

  function produce(poison = false, key?: number) {
    const keys = later() ? LATER_KEYS : BASE_KEYS;
    const k = key ?? Math.floor(rng() * keys);
    seqs[k] = (seqs[k] ?? 0) + 1;
    const p = keyHash(k) % P();
    const ev: Ev = {
      id: nextId++,
      key: k,
      seq: seqs[k],
      p,
      age: 0,
      attempts: 0,
      wait: 0,
      poison,
      replay: false,
      written: false,
      s: S_DEP * 0.4,
      flash: 0,
    };
    parts[p].log.push(ev);
    stats.produced++;
    return ev;
  }

  function finish(c: Cons, ev: Ev) {
    const part = parts[ev.p];
    const failed = ev.poison || rng() < FAULT;
    if (failed) {
      if (cfg.policy === 'retry' && ev.attempts < BACKOFF.length) {
        ev.wait = BACKOFF[ev.attempts];
        ev.attempts++;
        stats.retries++;
      } else {
        part.plat.shift();
        post.push(ev);
        stats.dlq = post.length;
        flying.push({ ev, t: 0, kind: 'dlq', from: ev.s, lane: ev.p });
        say(fill(T.sayDlq, post.length));
      }
      c.cur = null;
      return;
    }
    const id = `${ev.key}:${ev.seq}`;
    if (store.has(id)) {
      stats.dupes++;
      ev.flash = 1;
      if (t - lastDupSay > 12) {
        lastDupSay = t;
        say(T.sayDuplicate);
      }
    } else {
      store.add(id);
      if (!ev.replay) {
        const last = lastSeq.get(ev.key) ?? 0;
        if (ev.seq < last) stats.order++;
        else lastSeq.set(ev.key, ev.seq);
      }
    }
    if (cfg.delivery === 'alo' && !ev.written && rng() < LOST_ACK) {
      // the write landed but the offset commit was lost: Kafka redelivers the same event
      ev.written = true;
      c.cur = null;
      return;
    }
    part.plat.shift();
    stats.processed++;
    flying.push({ ev, t: 0, kind: 'out', from: ev.s, lane: ev.p });
    c.cur = null;
  }

  function tick(dt: number) {
    t += dt;
    // producers
    const rate = BASE_RATE * (later() ? LATER_RATE : 1) * (t < rushUntil ? RUSH_MULT : 1);
    produceAcc += rate * dt;
    while (produceAcc >= 1) {
      produceAcc -= 1;
      produce();
    }
    const rebalancing = t < rebalanceUntil;
    if (!rebalancing && rebalanceUntil > 0) {
      rebalanceUntil = -1;
      assign();
    }
    // fetch into platforms (backpressure: a full platform pauses fetching)
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      for (const ev of part.log) ev.age += dt;
      const owned = !rebalancing && cons.some((c) => c.up && c.parts.includes(p));
      while (owned && part.plat.length < CAP && part.log.length && part.log[0].age >= TRAVEL) {
        part.plat.push(part.log.shift()!);
      }
      const wasPaused = part.paused;
      part.paused = owned && part.plat.length >= CAP && part.log.some((e) => e.age >= TRAVEL);
      if (part.paused && !wasPaused && t - lastBpSay > 15) {
        lastBpSay = t;
        say(fill(T.sayBackpressure, p));
      }
      const head = part.plat[0];
      if (head && head.wait > 0) head.wait = Math.max(0, head.wait - dt);
    }
    // stations
    const service = SERVICE * (cfg.delivery === 'eos' ? EOS_COST : 1);
    for (const c of cons) {
      if (!c.up) continue;
      if (c.cur) {
        c.prog += dt / service;
        if (c.prog >= 1) finish(c, c.cur);
        continue;
      }
      if (rebalancing || !c.parts.length) continue;
      for (let i = 0; i < c.parts.length; i++) {
        const p = c.parts[(c.rr + i) % c.parts.length];
        const head = parts[p]?.plat[0];
        if (head && head.wait <= 0) {
          c.cur = head;
          c.curP = p;
          c.prog = 0;
          c.rr = (c.rr + i + 1) % c.parts.length;
          break;
        }
      }
    }
    stats.lag = parts.reduce((n, part) => n + part.log.length + part.plat.length, 0);
    for (const f of flying) f.t += dt;
    flying = flying.filter((f) => f.t < 1);
  }

  function advance(seconds: number) {
    const n = Math.ceil(seconds / 0.05);
    for (let i = 0; i < n; i++) {
      tick(0.05);
      settle(0.05);
    }
  }

  // ---------- drawing ----------
  let W = 0,
    H = 0,
    dpr = 1,
    portrait = false;
  function resize() {
    const r = wrap.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    portrait = H > W * 1.05;
    root.dataset.layout = portrait ? 'portrait' : 'landscape';
    draw();
  }

  // lanes run along the long side; the post office sits beside the stations
  const geo = () => {
    const pad = Math.min(W, H) * 0.06;
    if (!portrait) {
      const x0 = pad + 8,
        x1 = W - pad;
      const yTop = H * 0.16,
        yBot = H * 0.7;
      return { x0, x1, yTop, yBot, len: x1 - x0, cross: yBot - yTop };
    }
    const y0 = pad + 56,
      y1 = H - pad - 10;
    const xL = W * 0.08,
      xR = W * 0.66;
    return { x0: y0, x1: y1, yTop: xL, yBot: xR, len: y1 - y0, cross: xR - xL };
  };
  function pt(s: number, lane: number, nLanes = P()): [number, number] {
    const g = geo();
    const along = g.x0 + s * g.len;
    const across = g.yTop + ((lane + 0.5) / nLanes) * g.cross;
    return portrait ? [across, along] : [along, across];
  }
  function postPt(): [number, number] {
    const g = geo();
    const along = g.x0 + 0.7 * g.len;
    if (!portrait) return [along, H * 0.86];
    return [W * 0.84, along];
  }
  const trainLen = () => Math.max(18, Math.min(40, geo().len * 0.055));
  const gapS = () => (trainLen() * 1.25) / geo().len;

  // ease every train toward where it belongs
  function settle(dt: number) {
    const gap = gapS();
    const k = Math.min(1, dt * 7);
    for (const part of parts) {
      part.plat.forEach((ev, j) => {
        const target = S_HEAD - j * gap;
        ev.s += (target - ev.s) * k;
        ev.flash = Math.max(0, ev.flash - dt * 1.5);
      });
      const queueStart = S_HEAD - CAP * gap;
      part.log.forEach((ev, j) => {
        const travel = S_DEP + Math.min(1, ev.age / TRAVEL) * (queueStart - S_DEP);
        const queued = queueStart - j * gap;
        const target = Math.min(travel, queued);
        ev.s += (target - ev.s) * k;
      });
    }
  }

  const theme = () => {
    const dark = html.classList.contains('dark');
    return dark
      ? {
          bg: '#171b2c',
          ground: '#1f2438',
          rail: '#8d8aa0',
          sleeper: '#3a3f58',
          text: '#ece6d6',
          sub: '#b9b3c9',
          paper: 'rgba(30,34,52,0.92)',
          edge: 'rgba(255,240,210,0.28)',
          fuji: 'rgba(160,170,210,0.10)',
          store: '#2c3350',
          dark: true,
        }
      : {
          bg: '#f3eee2',
          ground: '#ebe4d3',
          rail: '#6b5d4d',
          sleeper: '#cfc4ad',
          text: '#2a2318',
          sub: '#5b5040',
          paper: 'rgba(252,249,240,0.95)',
          edge: 'rgba(70,55,35,0.25)',
          fuji: 'rgba(90,110,150,0.10)',
          store: '#e2d9c3',
          dark: false,
        };
  };

  const font = (px: number, weight = 600) =>
    `${weight} ${px}px system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif`;

  function label(
    x: number,
    y: number,
    s: string,
    th: ReturnType<typeof theme>,
    px = 12,
    align: CanvasTextAlign = 'center'
  ) {
    ctx!.font = font(px);
    ctx!.textAlign = align;
    ctx!.textBaseline = 'middle';
    const w = ctx!.measureText(s).width;
    const bx = align === 'center' ? x - w / 2 : align === 'left' ? x : x - w;
    ctx!.fillStyle = th.paper;
    ctx!.beginPath();
    ctx!.roundRect(bx - 5, y - px * 0.75, w + 10, px * 1.5, 5);
    ctx!.fill();
    ctx!.strokeStyle = th.edge;
    ctx!.lineWidth = 1;
    ctx!.stroke();
    ctx!.fillStyle = th.text;
    ctx!.fillText(s, x, y + 0.5);
  }

  function train(
    x: number,
    y: number,
    color: string,
    ev: Ev | null,
    th: ReturnType<typeof theme>,
    alpha = 1
  ) {
    const L = trainLen();
    const Wd = Math.max(9, Math.min(16, (geo().cross / Math.max(1, P())) * 0.26));
    ctx!.save();
    ctx!.globalAlpha = alpha;
    ctx!.translate(x, y);
    if (portrait) ctx!.rotate(Math.PI / 2);
    // body with a pointed nose toward the stations
    ctx!.beginPath();
    ctx!.moveTo(-L / 2, -Wd / 2);
    ctx!.lineTo(L / 2 - Wd * 0.6, -Wd / 2);
    ctx!.quadraticCurveTo(L / 2 + Wd * 0.2, 0, L / 2 - Wd * 0.6, Wd / 2);
    ctx!.lineTo(-L / 2, Wd / 2);
    ctx!.closePath();
    ctx!.fillStyle = ev?.poison ? '#8f1d2c' : th.dark ? '#e9e6df' : '#fbfaf6';
    ctx!.fill();
    ctx!.lineWidth = ev && ev.wait > 0 ? 2.2 : 1;
    ctx!.strokeStyle = ev && ev.wait > 0 ? '#d08a12' : th.edge;
    if (ev?.replay) ctx!.setLineDash([3, 2]);
    ctx!.stroke();
    ctx!.setLineDash([]);
    // line-colour stripe
    ctx!.fillStyle = color;
    ctx!.fillRect(-L / 2 + 1, -1.5, L - Wd * 0.8, 3);
    if (ev?.poison) {
      ctx!.fillStyle = '#fff';
      ctx!.font = font(Wd, 700);
      ctx!.textAlign = 'center';
      ctx!.textBaseline = 'middle';
      ctx!.fillText('!', 0, 0.5);
    }
    if (ev && ev.flash > 0) {
      ctx!.globalAlpha = ev.flash * alpha;
      ctx!.strokeStyle = th.dark ? '#fff4c8' : '#b8860b';
      ctx!.lineWidth = 2;
      ctx!.strokeRect(-L / 2 - 3, -Wd / 2 - 3, L + 6, Wd + 6);
    }
    ctx!.restore();
  }

  function draw() {
    if (!W || !H) return;
    const th = theme();
    const c = ctx!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = th.bg;
    c.fillRect(0, 0, W, H);
    // a quiet Fuji in the far corner
    const fs = Math.min(W, H) * (portrait ? 0.13 : 0.11);
    const fx = portrait ? W * 0.84 : W * 0.72,
      fy = portrait ? H * 0.2 : H * 0.11;
    c.fillStyle = th.fuji;
    c.beginPath();
    c.moveTo(fx - fs, fy + fs * 0.45);
    c.lineTo(fx - fs * 0.2, fy - fs * 0.3);
    c.lineTo(fx + fs * 0.2, fy - fs * 0.3);
    c.lineTo(fx + fs, fy + fs * 0.45);
    c.closePath();
    c.fill();
    // snow cap
    c.fillStyle = th.dark ? 'rgba(230,235,255,0.16)' : 'rgba(255,255,255,0.75)';
    c.beginPath();
    c.moveTo(fx - fs * 0.42, fy);
    c.lineTo(fx - fs * 0.2, fy - fs * 0.3);
    c.lineTo(fx + fs * 0.2, fy - fs * 0.3);
    c.lineTo(fx + fs * 0.42, fy);
    c.lineTo(fx + fs * 0.15, fy - fs * 0.08);
    c.lineTo(fx, fy + fs * 0.02);
    c.lineTo(fx - fs * 0.15, fy - fs * 0.08);
    c.closePath();
    c.fill();

    const n = P();
    const g = geo();
    // tracks
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pt(0.02, i);
      const [bx, by] = pt(S_STORE, i);
      const off = 3.2;
      c.strokeStyle = th.sleeper;
      c.lineWidth = 2;
      const steps = Math.floor(g.len / 9);
      for (let k = 0; k <= steps; k++) {
        const s = 0.02 + (k / steps) * (S_STORE - 0.02);
        const [x, y] = pt(s, i);
        c.beginPath();
        if (portrait) {
          c.moveTo(x - 7, y);
          c.lineTo(x + 7, y);
        } else {
          c.moveTo(x, y - 7);
          c.lineTo(x, y + 7);
        }
        c.stroke();
      }
      c.strokeStyle = th.rail;
      c.lineWidth = 1.4;
      for (const o of [-off, off]) {
        c.beginPath();
        if (portrait) {
          c.moveTo(ax + o, ay);
          c.lineTo(bx + o, by);
        } else {
          c.moveTo(ax, ay + o);
          c.lineTo(bx, by + o);
        }
        c.stroke();
      }
      // line colour band at the start, name tag
      c.strokeStyle = LINE_COLORS[i];
      c.lineWidth = 4;
      const [sx, sy] = pt(0.02, i);
      const [ex, ey] = pt(S_DEP - 0.02, i);
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(ex, ey);
      c.stroke();
      const [lx, ly] = portrait ? pt(0.02, i) : pt(S_DEP + 0.06, i);
      label(lx, ly + (portrait ? -18 : -17), fill(T.line, i), th, 11);
      // platform edge + signal
      const [px0, py0] = pt(S_PLAT, i);
      const part = parts[i];
      c.fillStyle = part?.paused ? '#c0392b' : '#2e9b5a';
      c.beginPath();
      c.arc(px0 + (portrait ? 11 : 0), py0 + (portrait ? 0 : -11), 4, 0, Math.PI * 2);
      c.fill();
      if (part?.paused) {
        label(px0 + (portrait ? 0 : 0), py0 + (portrait ? -16 : 17), T.paused, th, 10);
      }
    }
    // platforms
    c.fillStyle = th.ground;
    for (let i = 0; i < n; i++) {
      const [a1, b1] = pt(S_PLAT, i);
      const [a2, b2] = pt(S_HEAD + 0.02, i);
      c.globalAlpha = 0.6;
      if (portrait) c.fillRect(a1 - 11, b1, 22, b2 - b1);
      else c.fillRect(a1, b1 - 11, a2 - a1, 22);
      c.globalAlpha = 1;
    }
    // departures and store
    const [dx, dy] = portrait ? [(g.yTop + g.yBot) / 2, g.x0 - 44] : [g.x0 + 2, g.yTop - 28];
    label(dx, dy, T.producers, th, 12, portrait ? 'center' : 'left');
    // the store at the end of the line: one building across every line
    {
      const a = pt(S_STORE, 0, n);
      const b = pt(S_STORE, n - 1, n);
      const span = Math.abs(portrait ? b[0] - a[0] : b[1] - a[1]) + 30;
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2;
      c.fillStyle = th.store;
      c.strokeStyle = th.edge;
      c.lineWidth = 1;
      c.beginPath();
      if (portrait) c.roundRect(mx - span / 2, my - 8, span, 16, 4);
      else c.roundRect(mx - 8, my - span / 2, 16, span, 4);
      c.fill();
      c.stroke();
      if (portrait) label(mx, my + 20, T.store, th, 11);
      else label(mx, my - span / 2 - 12, T.store, th, 11);
    }
    // stations: one building per consumer, spanning the lines it owns
    const rebalancing = t < rebalanceUntil;
    cons.forEach((cn, ci) => {
      const lanes = cn.parts.length ? cn.parts : [];
      const status = !cn.up ? T.down : rebalancing ? T.rebalancing : !lanes.length ? T.idle : '';
      let mid: [number, number];
      if (lanes.length) {
        const a = pt(S_STATION, Math.min(...lanes));
        const b = pt(S_STATION, Math.max(...lanes));
        mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const span = Math.abs(portrait ? b[0] - a[0] : b[1] - a[1]) + 26;
        c.fillStyle = cn.up ? (th.dark ? '#3b3350' : '#efe2c8') : th.sleeper;
        c.strokeStyle = th.edge;
        c.lineWidth = 1;
        c.beginPath();
        if (portrait) c.roundRect(mid[0] - span / 2, mid[1] - 9, span, 18, 4);
        else c.roundRect(mid[0] - 9, mid[1] - span / 2, 18, span, 4);
        c.fill();
        c.stroke();
        // vermilion roof line
        c.fillStyle = '#b5452f';
        if (portrait) c.fillRect(mid[0] - span / 2, mid[1] + 7, span, 2);
        else c.fillRect(mid[0] + 7, mid[1] - span / 2, 2, span);
      } else {
        // idle or stopped station, parked beside the last line
        const base = pt(S_STATION, n - 1 + 0.9 + ci * 0.0);
        mid = portrait ? [base[0], base[1]] : [base[0], base[1]];
        c.fillStyle = th.sleeper;
        c.beginPath();
        c.roundRect(mid[0] - 9, mid[1] - 9, 18, 18, 4);
        c.fill();
      }
      const name = fill(T.station, cn.id) + (status ? ` · ${status}` : '');
      const lx = portrait ? mid[0] : Math.min(W - 60, mid[0] + 54);
      const ly = portrait ? mid[1] + 24 : mid[1];
      label(lx, ly, name, th, 11);
      // in-progress ring
      if (cn.cur && cn.up) {
        const [hx, hy] = pt(cn.cur.s, cn.cur.p);
        c.strokeStyle = LINE_COLORS[cn.cur.p];
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(
          hx,
          hy,
          trainLen() * 0.55,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.min(1, cn.prog)
        );
        c.stroke();
      }
    });
    // trains
    const minS = S_DEP * 0.4;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      let hidden = 0;
      for (const ev of part.log) {
        if (ev.s < S_DEP - 0.005 && ev.age >= TRAVEL * 0.2) {
          hidden++;
          continue;
        }
        const [x, y] = pt(Math.max(minS, ev.s), i);
        train(x, y, LINE_COLORS[i], ev, th);
      }
      if (hidden) {
        const [x, y] = pt(S_DEP * 0.5, i);
        label(x, y + (portrait ? 0 : 0), fill(T.more, hidden), th, 10);
      }
      for (const ev of part.plat) {
        const [x, y] = pt(ev.s, i);
        train(x, y, LINE_COLORS[i], ev, th);
        if (ev.attempts > 0 && ev === part.plat[0]) {
          label(
            x + (portrait ? 34 : 0),
            y + (portrait ? 0 : 17),
            fill(T.retry, ev.attempts),
            th,
            10
          );
        }
      }
    }
    // post office
    const [ox, oy] = postPt();
    c.fillStyle = th.dark ? '#3a2f34' : '#f6e4dc';
    c.strokeStyle = '#b5452f';
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(ox - 34, oy - 16, 68, 32, 6);
    c.fill();
    c.stroke();
    c.fillStyle = '#b5452f';
    c.font = font(14, 700);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('〒', ox - 20, oy + 1);
    c.fillStyle = th.text;
    c.font = font(13, 700);
    c.fillText(String(post.length), ox + 10, oy + 1);
    label(ox, oy + (portrait ? 32 : -30), T.postOffice, th, 11);
    // stacked letters
    for (let k = 0; k < Math.min(post.length, 8); k++) {
      c.fillStyle = th.dark ? '#d9cfb8' : '#fffdf6';
      c.strokeStyle = th.edge;
      const lx = ox + 40 + (k % 4) * 9,
        ly = oy - 8 + Math.floor(k / 4) * 9;
      c.fillRect(lx, ly, 8, 6);
      c.strokeRect(lx, ly, 8, 6);
    }
    // flying: handled trains roll into the store, failed ones fly to the post office
    for (const f of flying) {
      const e = f.t;
      if (f.kind === 'out') {
        const s = f.from + (S_STORE - f.from) * e;
        const [x, y] = pt(s, f.lane);
        train(x, y, LINE_COLORS[f.lane] ?? '#888', null, th, 1 - e);
      } else {
        const [ax, ay] = pt(f.from, f.lane);
        const x = ax + (ox - ax) * e,
          y = ay + (oy - ay) * e - Math.sin(e * Math.PI) * 20;
        train(x, y, LINE_COLORS[f.lane] ?? '#888', f.ev, th, 1 - e * 0.6);
      }
    }
  }

  // ---------- loop ----------
  let playing = !opts.reduced;
  let visible = true;
  let onScreen = true;
  let raf = 0;
  let lastFrame = 0;
  let lastHud = 0;
  const counters = root.querySelectorAll<HTMLElement>('[data-world-stat]');
  function hud() {
    stats.dlq = post.length;
    counters.forEach((el) => {
      const k = el.dataset.worldStat as keyof WorldStats;
      el.textContent = String(stats[k]);
    });
    root.dataset.dlq = String(post.length);
    root.dataset.lag = String(stats.lag);
    root.dataset.partitions = cfg.partitions;
    root.dataset.policy = cfg.policy;
    root.dataset.delivery = cfg.delivery;
    root.dataset.horizon = cfg.horizon;
    root.dataset.stationB = cons[1].up ? 'up' : 'down';
  }
  function frame(now: number) {
    raf = 0;
    if (!playing || !visible || !onScreen) return;
    const dt = Math.min(0.1, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    // fixed steps keep the simulation deterministic
    let left = dt;
    while (left > 1e-6) {
      const step = Math.min(0.05, left);
      tick(step);
      left -= step;
    }
    settle(dt);
    draw();
    if (now - lastHud > 250) {
      lastHud = now;
      hud();
    }
    raf = requestAnimationFrame(frame);
  }
  const kick = () => {
    if (!raf && playing && visible && onScreen) {
      lastFrame = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  // reduced motion: a still frame that jumps ahead only when something is done
  const still = (seconds = 1.5) => {
    if (playing) return;
    advance(seconds);
    draw();
    hud();
  };

  const ro = new ResizeObserver(() => resize());
  ro.observe(wrap);
  const mo = new MutationObserver(() => draw());
  mo.observe(html, { attributes: true, attributeFilter: ['class'] });
  const onVis = () => {
    visible = document.visibilityState !== 'hidden';
    kick();
  };
  document.addEventListener('visibilitychange', onVis);
  const io =
    'IntersectionObserver' in window
      ? new IntersectionObserver((es) => {
          onScreen = es.some((e) => e.isIntersecting);
          kick();
        })
      : null;
  io?.observe(root);

  reset();
  // start from a settled scene so the first frame already shows trains on every line
  advance(opts.reduced ? 7 : 3);
  resize();
  hud();
  kick();

  // ---------- controls ----------
  const q = <E extends HTMLElement>(sel: string) => root.querySelector<E>(sel);
  const playBtn = q<HTMLButtonElement>('[data-world-action="play"]');
  const stationBtn = q<HTMLButtonElement>('[data-world-action="station"]');
  const stepBtn = q<HTMLButtonElement>('[data-world-action="step"]');
  const fsBtn = q<HTMLButtonElement>('[data-world-action="fullscreen"]');
  const setPlayLabel = () => {
    if (!playBtn) return;
    playBtn.textContent = playing ? T.pause : T.play;
    playBtn.setAttribute('aria-pressed', String(!playing));
  };
  const setStationLabel = () => {
    if (stationBtn) stationBtn.textContent = cons[1].up ? T.stop : T.restart;
  };
  setPlayLabel();
  setStationLabel();
  if (stepBtn) stepBtn.hidden = playing;

  const ctl: WorldCtl = {
    set(c, announce) {
      const repartition = c.partitions && c.partitions !== cfg.partitions;
      Object.assign(cfg, c);
      if (repartition) {
        reset();
        advance(2);
      }
      if (announce) say(announce, true);
      still();
      draw();
      hud();
    },
    rush() {
      rushUntil = t + RUSH_TIME;
      say(T.sayRush, true);
      still(2.5);
    },
    poison() {
      const keys = later() ? LATER_KEYS : BASE_KEYS;
      const ev = produce(true, Math.floor(rng() * keys));
      say(fill(T.sayPoison, ev.p), true);
      still(4);
    },
    toggleStation() {
      const b = cons[1];
      if (b.up) {
        b.up = false;
        const ev = b.cur;
        if (ev && cfg.delivery === 'alo' && b.prog > 0.5 && !ev.poison) {
          // crashed after the write, before the commit: the event will be delivered again
          const id = `${ev.key}:${ev.seq}`;
          if (!store.has(id)) store.add(id);
          ev.written = true;
        }
        b.cur = null;
        b.prog = 0;
        say(T.sayRebalance, true);
      } else {
        b.up = true;
        say(T.sayBack, true);
      }
      rebalanceUntil = t + REBALANCE;
      for (const c of cons) c.parts = [];
      setStationLabel();
      still(2.5);
      hud();
      return b.up;
    },
    replay() {
      const n = post.length;
      if (!n) {
        say(T.sayReplayNone, true);
        return 0;
      }
      for (const ev of post) {
        ev.attempts = 0;
        ev.wait = 0;
        ev.poison = false; // the cause was fixed before replaying
        ev.replay = true;
        ev.age = 0;
        ev.s = S_DEP * 0.4;
        parts[ev.p]?.log.push(ev);
      }
      stats.replayed += n;
      post = [];
      say(fill(T.sayReplay, n), true);
      still(3);
      hud();
      return n;
    },
    togglePlay() {
      playing = !playing;
      if (stepBtn) stepBtn.hidden = playing;
      setPlayLabel();
      say(playing ? T.sayPlaying : T.sayPaused, true);
      kick();
      return playing;
    },
    step() {
      advance(1.5);
      draw();
      hud();
    },
    stats: () => ({ ...stats, dlq: post.length }),
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      fsLive?.destroy();
    },
  };

  // buttons
  let fsLive: FullscreenCtl | null = null;
  let fsLoad: Promise<unknown> | null = null;
  root.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-world-action]');
    if (!btn || !root.contains(btn)) return;
    switch (btn.dataset.worldAction) {
      case 'play':
        ctl.togglePlay();
        break;
      case 'rush':
        ctl.rush();
        break;
      case 'poison':
        ctl.poison();
        break;
      case 'station':
        ctl.toggleStation();
        break;
      case 'replay':
        ctl.replay();
        break;
      case 'step':
        ctl.step();
        break;
      case 'fullscreen':
        if (fsLive) {
          if (fsLive.isOpen()) fsLive.close();
          else fsLive.open();
          break;
        }
        fsLoad ??= import('./zen-garden-fullscreen').then((m) => {
          fsLive = m.createFullscreen({
            root,
            html,
            T,
            say: (s: string) => say(s, true),
            btn: fsBtn!,
            ready: () => true,
          });
          fsLive.open();
        });
        break;
    }
  });

  root.dataset.ready = 'true';
  return ctl;
}
