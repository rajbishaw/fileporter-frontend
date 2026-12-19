/* Canvas drawing for the three hero animations (ported from fileporter-redesign.html). Pure drawing: no DOM state,
   no timers. Callers set the context transform to the scene's logical size (SCENE_SIZE) and pass the time values. */

export type HeroScene = "clean" | "organize" | "transfer";
export type HeroMode = "static" | "load" | "done" | "error";
export type HeroDirection = "send" | "receive";
export type RGB = [number, number, number];

export interface HeroFrame {
  mode: HeroMode;
  /** Storyboard time in scene seconds (already scaled by SCENE_RATE and speed). */
  t: number;
  /** Ambient clock in seconds (ring dots, bobbing, pulses); fixed for still frames. */
  now: number;
  /** Transfer only: 0..1 of bytes moved. */
  progress: number;
  direction: HeroDirection;
}

export const SCENE_SIZE: Record<HeroScene, { w: number; h: number }> = {
  clean: { w: 480, h: 330 },
  organize: { w: 480, h: 330 },
  transfer: { w: 640, h: 200 },
};

/** Storyboard speed per scene and mode (scene seconds per real second). */
export const SCENE_RATE: Record<HeroScene, Partial<Record<HeroMode, number>>> = {
  clean: { load: 1.7 },
  organize: { load: 1.3 },
  transfer: {},
};

/** Scene time at which a one-shot sequence has finished, or null when the mode loops. */
export function sequenceEnd(scene: HeroScene, mode: HeroMode): number | null {
  if (scene === "clean" && mode === "load") return 6.1;
  if (scene === "organize" && mode === "done") return 1.6;
  if (scene === "transfer" && mode === "done") return 1.4;
  return null;
}

/** Scene time that shows the end state of a mode, used for reduced motion. */
export function finalTime(scene: HeroScene, mode: HeroMode): number {
  if (scene === "clean") return mode === "load" || mode === "done" ? 6.6 : 3.15;
  if (scene === "organize") return mode === "done" ? 2.2 : 5.2;
  return mode === "done" ? 2.2 : 0;
}

/** Phase caption shown under the Clean loading animation. */
export function heroCaption(scene: HeroScene, t: number): string {
  if (scene === "clean") return t < 1.2 ? "Opening your results" : t < 3.2 ? "Finding patterns" : t < 4.2 ? "Checking for copies and leftovers" : "Sorting results";
  if (scene === "organize") return t < 1.8 ? "Reading your files" : t < 3.4 ? "Finding patterns" : "Sorting into folders";
  return "";
}

/** Reads the theme accent from the document's computed `--acc`. */
export function readAccent(el: Element = document.documentElement): RGB {
  const v = getComputedStyle(el).getPropertyValue("--acc").trim();
  let m = /^#?([0-9a-f]{6})$/i.exec(v);
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
  const r = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v);
  return r ? [+r[1], +r[2], +r[3]] : [255, 255, 255];
}

export function drawHeroScene(c: CanvasRenderingContext2D, scene: HeroScene, f: HeroFrame, acc: RGB) {
  A = acc;
  const { w, h } = SCENE_SIZE[scene];
  c.clearRect(0, 0, w, h);
  c.save();
  if (scene === "clean") drawClean(c, f);
  else if (scene === "organize") drawOrg(c, f);
  else drawTransfer(c, f);
  c.restore();
}

/* ───── shared helpers ───── */
type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
let A: RGB = [255, 255, 255];
const rgba = (a: number) => `rgba(${A[0]},${A[1]},${A[2]},${a})`;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const eio = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eout = (t: number) => 1 - Math.pow(1 - t, 3);
const eback = (t: number) => { const k = 1.70158; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
const TAU = 6.2832;
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const W = 480, H = 330, CX = 240, CY = 140, BY = 146, SC = 122, BASEY = 288, YAW0 = Math.PI / 2 - 0.38, PITCH = 0.2;
type Glyph = "doc" | "img" | "play" | "music";
const ICONS_POS: [number, number, Glyph][] = [[412, 62, "doc"], [68, 104, "img"], [92, 214, "img"], [396, 214, "play"]];
const ORG_ICONS: [number, number, Glyph][] = [[412, 62, "doc"], [68, 104, "img"], [92, 214, "play"], [396, 214, "music"]];

/* value noise for the cortical folds */
function hash3(i: number, j: number, k: number) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let d = 0; d < 2; d++)
    r += hash3(xi + a, yi + b, zi + d) * (a ? xf : 1 - xf) * (b ? yf : 1 - yf) * (d ? zf : 1 - zf);
  return r;
}

interface Particle { hx: number; hy: number; vi: number; node: boolean; s: number; ph: number; ex: number; ey: number; sp: number }
interface Brain { n: number; V: Float32Array; E: Uint32Array; px: Float32Array; py: Float32Array; pz: Float32Array; pf: Float32Array; parts: Particle[]; tend: Pt[][] }
let brain: Brain | null = null;

/** Procedural brain mesh: vertex = [x,y,z, nx,ny,nz, isCerebrum, foldDepth]. Built once, shared by every canvas. */
function getBrain(): Brain {
  if (brain) return brain;
  const V: number[][] = [], E: number[] = [];
  const grid = (N: number, M: number, fn: (th: number, ph: number) => number[]) => {
    const base = V.length;
    for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) V.push(fn((i / N) * Math.PI, (j / M) * Math.PI * 2));
    const id = (i: number, j: number) => base + i * M + (((j % M) + M) % M);
    for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) { E.push(id(i, j), id(i, j + 1)); if (i < N) E.push(id(i, j), id(i + 1, j)); }
  };
  // cerebrum: two hemispheres, frontal/occipital/temporal lobes, longitudinal + lateral fissures, gyri
  grid(58, 92, (th, ph) => {
    const ux = Math.sin(th) * Math.cos(ph), uy = Math.cos(th), uz = Math.sin(th) * Math.sin(ph);
    const rx = 0.74 * (1 - 0.14 * Math.max(-uz, 0)), ry = 0.8;
    let x = rx * ux, y = ry * uy * (uy < 0 ? 0.5 : 1);
    const z = uz;
    const tb = Math.exp(-Math.pow((uy + 0.38) / 0.26, 2)) * Math.exp(-Math.pow((uz - 0.15) / 0.5, 2)) * Math.abs(ux);
    x += Math.sign(ux) * 0.09 * tb; y -= 0.04 * tb; y -= 0.22 * smooth((uz - 0.5) / 0.5) * Math.max(uy, 0); y -= 0.1 * smooth((-uz - 0.6) / 0.4) * Math.max(uy, 0);
    const fis = Math.exp(-Math.pow(x / 0.045, 2)) * Math.max(uy, 0); y -= 0.13 * fis; x += Math.sign(ux) * 0.012 * Math.max(uy, 0);
    const syl = Math.exp(-Math.pow((uy + 0.05 - 0.18 * uz) / 0.06, 2)) * Math.min(1, Math.abs(ux) * 1.6) * (uz > -0.55 ? 1 : 0);
    const q = [x * 3 + 1.7, y * 3, z * 3];
    const w = [vnoise(q[0] * 1.3 + 5, q[1] * 1.3, q[2] * 1.3) - 0.5, vnoise(q[0] * 1.3 + 11, q[1] * 1.3 + 3, q[2] * 1.3) - 0.5, vnoise(q[0] * 1.3 + 17, q[1] * 1.3, q[2] * 1.3 + 7) - 0.5];
    // winding sulci = contour lines of warped noise
    const r = Math.abs(2 * vnoise(q[0] + w[0] * 1.6, q[1] + w[1] * 1.6, q[2] + w[2] * 1.6) - 1), groove = Math.exp(-Math.pow(r / 0.17, 2));
    const low = 0.5 + 0.5 * smooth((uy + 0.55) / 0.8), d = (0.05 - 0.13 * groove) * low - 0.03 - 0.06 * syl - 0.05 * fis;
    return [x + ux * d, y + uy * d, z + uz * d, ux, uy, uz, 1, clamp(0.12 + r * 1.5)];
  });
  // cerebellum (finely ridged), tucked under the back of the cerebrum
  grid(26, 44, (th, ph) => {
    const ux = Math.sin(th) * Math.cos(ph), uy = Math.cos(th), uz = Math.sin(th) * Math.sin(ph), d = 0.016 * Math.sin(th * 24);
    return [(0.42 + d) * ux, -0.5 + (0.22 + d) * uy, -0.7 + (0.29 + d) * uz, ux, uy, uz, 0, 0.55];
  });
  // brain stem
  grid(8, 14, (th, ph) => { const s = th / Math.PI, r = 0.1 * (1 - 0.35 * s); return [r * Math.cos(ph), -0.45 - 0.5 * s, -0.34 - 0.1 * s + r * Math.sin(ph), Math.cos(ph), 0, Math.sin(ph), 0, 0.5]; });
  const n = V.length, r = rng(5), cer = V.filter((v) => v[6]).length, parts: Particle[] = [];
  for (let i = 0; i < 640; i++) { const a = r() * 6.28; parts.push({ hx: 10 + r() * 460, hy: 16 + r() * 290, vi: Math.floor(r() * cer), node: i < 110, s: 0.6 + r() * 1.5, ph: r() * 6.28, ex: Math.cos(a), ey: Math.sin(a), sp: 180 + r() * 320 }); }
  brain = { n, V: Float32Array.from(V.flat()), E: Uint32Array.from(E), px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n), pf: new Float32Array(n), parts, tend: tendrils() };
  return brain;
}

function tendrils(): Pt[][] {
  const r = rng(21), T: Pt[][] = [];
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI * 0.97 + (i / 13) * Math.PI * 0.94 + (r() - 0.5) * 0.3, sx = CX + Math.cos(a) * 60 * (r() * 0.6 + 0.4), sy = BY - 10 + Math.sin(a) * 50 * (0.5 + r() * 0.5);
    const len = 150 + r() * 110, ex = CX + Math.cos(a) * len * 1.5, ey = BY - 10 + Math.sin(a) * len * 0.9;
    const c1 = [sx + (ex - sx) * 0.3 + (r() - 0.5) * 60, sy + (ey - sy) * 0.3 + (r() - 0.5) * 60], c2 = [sx + (ex - sx) * 0.65 + (r() - 0.5) * 70, sy + (ey - sy) * 0.65 + (r() - 0.5) * 70], pts: Pt[] = [];
    for (let s = 0; s <= 26; s++) { const u = s / 26, m = 1 - u; pts.push([m * m * m * sx + 3 * m * m * u * c1[0] + 3 * m * u * u * c2[0] + u * u * u * ex, m * m * m * sy + 3 * m * m * u * c1[1] + 3 * m * u * u * c2[1] + u * u * u * ey]); }
    T.push(pts);
    for (let b = 0; b < 2; b++) {
      const p0 = pts[8 + Math.floor(r() * 10)], ba = a + (r() - 0.5) * 1.6, bl = 40 + r() * 60, bp: Pt[] = [];
      for (let s = 0; s <= 8; s++) { const u = s / 8; bp.push([p0[0] + Math.cos(ba) * bl * u + (r() - 0.5) * 6, p0[1] + Math.sin(ba) * bl * u * 0.8 + (r() - 0.5) * 6 + Math.sin(u * 3) * 8]); }
      T.push(bp);
    }
  }
  return T;
}

function glyph(c: Ctx, kind: Glyph, x: number, y: number) {
  c.save(); c.translate(x, y); c.lineWidth = 1.6;
  if (kind === "doc") { for (const o of [-6, 0, 6]) { c.beginPath(); c.moveTo(-7, o); c.lineTo(7, o); c.stroke(); } }
  else if (kind === "img") { c.beginPath(); c.arc(-5, -6, 2.4, 0, 6.28); c.stroke(); c.beginPath(); c.moveTo(-9, 9); c.lineTo(-2, 0); c.lineTo(3, 6); c.lineTo(6, 2); c.lineTo(10, 9); c.stroke(); }
  else if (kind === "music") { c.beginPath(); c.moveTo(-1, 8); c.lineTo(-1, -8); c.lineTo(8, -10); c.lineTo(8, 5); c.stroke(); for (const [px, py] of [[-5, 8], [4, 6]]) { c.beginPath(); c.arc(px, py, 3, 0, 6.28); c.stroke(); } }
  else { c.beginPath(); c.moveTo(-5, -8); c.lineTo(8, 0); c.lineTo(-5, 8); c.closePath(); c.stroke(); }
  c.restore();
}

function drawIcon(c: Ctx, x: number, y: number, kind: Glyph, al: number, sc = 1) {
  c.save(); c.translate(x, y); c.scale(sc, sc); c.globalAlpha = al; c.shadowColor = rgba(0.9); c.shadowBlur = 14;
  c.strokeStyle = rgba(0.85); c.fillStyle = rgba(0.08); c.lineWidth = 1.8; c.beginPath(); c.roundRect(-20, -22, 40, 44, 8); c.fill(); c.stroke();
  c.shadowBlur = 0; glyph(c, kind, 0, 0); c.restore();
}

function drawFolder(c: Ctx, x: number, y: number, kind: Glyph, al: number, sc = 1) {
  c.save(); c.translate(x, y); c.scale(sc, sc); c.globalAlpha = al; c.shadowColor = rgba(0.9); c.shadowBlur = 14; c.strokeStyle = rgba(0.85); c.fillStyle = rgba(0.1); c.lineWidth = 1.8;
  c.beginPath(); c.roundRect(-26, -22, 26, 9, [5, 5, 0, 0]); c.fill(); c.stroke(); c.beginPath(); c.roundRect(-26, -16, 52, 38, 6); c.fill(); c.stroke();
  c.shadowBlur = 0; c.save(); c.scale(0.72, 0.72); glyph(c, kind, 0, 5); c.restore(); c.restore();
}

/** Draws a check stroke from p0 through p1 to p2, `k` (0..1) of the way. */
function check(c: Ctx, p0: Pt, p1: Pt, p2: Pt, k: number) {
  const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), d = k * (l1 + l2);
  c.beginPath(); c.moveTo(p0[0], p0[1]);
  if (d <= l1) c.lineTo(p0[0] + ((p1[0] - p0[0]) * d) / l1, p0[1] + ((p1[1] - p0[1]) * d) / l1);
  else { c.lineTo(p1[0], p1[1]); const u = (d - l1) / l2; c.lineTo(p1[0] + (p2[0] - p1[0]) * u, p1[1] + (p2[1] - p1[1]) * u); }
  c.stroke();
}

/** Projects the brain (fills px/py/pz/pf) and, when oa > 0, draws the lit mesh and neurons. */
function brainPass(c: Ctx, o: { cx: number; cy: number; sc: number; oa: number; yaw: number }) {
  const b = getBrain(), { V, n, px, py, pz, pf } = b, cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH);
  for (let k = 0; k < n; k++) {
    const q = k * 8, x = V[q], y = V[q + 1], z = V[q + 2], nx = V[q + 3], ny = V[q + 4], nz = V[q + 5];
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    px[k] = o.cx + x1 * SC * o.sc; py[k] = o.cy - (y2 + 0.15) * SC * o.sc; pz[k] = z2; pf[k] = (-nx * sy + nz * cy) * cp + ny * sp;
  }
  if (o.oa < 0.01) return;
  const E = b.E, B: number[][] = [[], [], [], [], [], []], back: number[] = [], rim: number[] = [];
  for (let e = 0; e < E.length; e += 2) {
    const a = E[e], bb = E[e + 1], f = (pf[a] + pf[bb]) / 2;
    if (f < 0) { if ((e >> 1) % 3 === 0) back.push(a, bb); continue; }
    const dz = 0.6 + (0.4 * ((pz[a] + pz[bb]) / 2 + 1)) / 2;
    if (f < 0.2) rim.push(a, bb);
    const dv = (V[a * 8 + 7] + V[bb * 8 + 7]) / 2;
    B[Math.min(5, Math.floor(Math.pow(f, 0.75) * 6 * dz * (0.25 + 1.3 * dv)))].push(a, bb);
  }
  const draw = (l: number[], al: number, w: number) => { c.strokeStyle = rgba(al * o.oa); c.lineWidth = w; c.beginPath(); for (let i = 0; i < l.length; i += 2) { c.moveTo(px[l[i]], py[l[i]]); c.lineTo(px[l[i + 1]], py[l[i + 1]]); } c.stroke(); };
  draw(back, 0.07, 0.6);
  const al = [0.07, 0.12, 0.2, 0.3, 0.42, 0.55];
  B.forEach((l, i) => draw(l, al[i], 0.7 + i * 0.08));
  c.shadowColor = rgba(1); c.shadowBlur = 8; draw(rim, 0.55, 0.9); c.shadowBlur = 0;
  // neurons: bright nodes on lit vertices
  c.globalCompositeOperation = "lighter";
  for (let k = 0; k < n; k++) { const dv = V[k * 8 + 7]; if (pf[k] > 0.1 && dv > 0.5) { c.fillStyle = rgba(clamp(0.2 + pf[k] * (dv - 0.3) * 1.4) * o.oa); c.fillRect(px[k] - 0.9, py[k] - 0.9, 1.8, 1.8); } }
  c.globalCompositeOperation = "source-over";
}

function holoBase(c: Ctx, x: number, now: number, a: number) {
  c.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) { const pl = 0.5 + 0.5 * Math.sin((now * 1000) / 700 - i); c.strokeStyle = rgba(a * (0.35 + 0.3 * pl) * (1 - i * 0.25)); c.beginPath(); c.ellipse(x, BASEY + i * 5, 120 - i * 24, 14 - i * 2.5, 0, 0, 6.28); c.stroke(); }
}

/* ───── Clean: dust → 3-D neural brain → burst → streaks → folder + check ───── */
function drawClean(c: Ctx, f: HeroFrame) {
  const err = f.mode === "error", stat = f.mode === "static", now = f.now;
  const tt = err ? 0.6 + Math.sin(now / 1.8) * 0.2 : stat ? 3.15 : f.mode === "done" ? 6.6 : f.t;
  const bf = clamp((tt - 4.3) / 0.8), bs = 1 - 0.7 * eio(bf), bA = 1 - eio(bf), pulse = !stat && tt > 3.0 && tt < 4.3 ? 1 + 0.014 * Math.sin(tt * 14) : 1, sc = bs * pulse;
  const fa = err ? 0 : clamp((tt - 4.9) / 0.9);
  const b = getBrain(), { px, py, pf, E } = b;
  holoBase(c, CX, now, err ? 0 : clamp((tt - 1.8) / 1.2) * 0.8);
  const ringA = err ? 0 : clamp((tt - 1.5) / 1) * 0.55;
  // orbit ring: the half passing behind the brain/folder is masked out
  const ring = (front: boolean) => {
    c.save();
    if (!front) {
      c.beginPath(); c.rect(0, 0, W, H);
      if (bA > 0.05) c.ellipse(CX, BY, 142 * bs, 128 * bs, 0, 0, 6.28); else if (fa > 0) c.rect(138, 96, 204, 152);
      c.clip("evenodd");
    }
    c.translate(CX, CY + 20); c.rotate(-0.05); c.strokeStyle = rgba(ringA * 0.6); c.lineWidth = 1.2; c.beginPath();
    if (front) c.ellipse(0, 0, 218, 64, 0, 0, Math.PI); else c.ellipse(0, 0, 218, 64, 0, Math.PI, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 3; k++) {
      const a = (now * 1000) / 2600 + k * 2.09, y = Math.sin(a) * 64;
      if (y >= 0 !== front) continue;
      c.fillStyle = rgba(ringA * 1.4); c.shadowColor = rgba(1); c.shadowBlur = 10; c.beginPath(); c.arc(Math.cos(a) * 218, y, 3, 0, 6.28); c.fill();
    }
    c.restore();
  };
  ring(false);
  // 3-D brain mesh (slow turn while it forms; fixed three-quarter view when static): lit from the viewer, back side a faint hologram
  if (!err) {
    brainPass(c, { cx: CX, cy: BY, sc, oa: bA > 0.01 ? clamp((tt - 2.2) / 1.1) * bA : 0, yaw: YAW0 + (stat ? 0 : 0.5 * clamp((tt - 1.2) / 3.2)) });
    // travelling signals
    if (!stat && bA > 0.01 && tt > 2.6 && tt < 4.4) {
      c.globalCompositeOperation = "lighter"; c.strokeStyle = rgba(0.95 * bA); c.lineWidth = 1.5; c.shadowColor = rgba(1); c.shadowBlur = 10; c.beginPath();
      for (let k = 0; k < 12; k++) { const e = ((Math.floor(now * 6) + k * 977) % (E.length / 2)) * 2, a = E[e], bb = E[e + 1]; if (pf[a] > 0) { c.moveTo(px[a], py[a]); c.lineTo(px[bb], py[bb]); } }
      c.stroke(); c.shadowBlur = 0; c.globalCompositeOperation = "source-over";
    }
  }
  // dust / particles that condense onto the brain surface
  const g = eio(clamp((tt - 1.2) / 2.0)), ex = clamp((tt - 3.9) / 1.3);
  c.globalCompositeOperation = "lighter";
  for (const p of b.parts) {
    const wob = Math.sin(now * 0.9 + p.ph) * 5 * (1 - g * 0.85), wob2 = Math.cos(now * 0.7 + p.ph) * 5 * (1 - g * 0.85);
    const tx = err ? p.hx : px[p.vi], ty = err ? p.hy : py[p.vi];
    let x = lerp(p.hx + wob, tx, g), y = lerp(p.hy + wob2, ty, g), al = (0.45 + 0.45 * Math.sin(now * 2 + p.ph)) * (err ? 0.5 : 1);
    if (ex > 0 && !err) {
      const u = eout(ex); x += p.ex * p.sp * u; y += p.ey * p.sp * u * 0.5; al *= 1 - ex;
      if (ex < 0.95) { c.strokeStyle = rgba(al * 0.7); c.lineWidth = p.s * 0.7; c.beginPath(); c.moveTo(x, y); c.lineTo(x - p.ex * p.sp * 0.12 * (1 - ex), y - p.ey * p.sp * 0.06 * (1 - ex)); c.stroke(); }
    } else if (g > 0.9 && !err) al *= p.node ? bA * 0.6 : 0; // once formed, the surface mesh carries the shape
    const s = p.s * (p.node ? 1.8 : 1);
    c.fillStyle = rgba(clamp(al)); c.fillRect(x - p.s / 2, y - p.s / 2, s, s);
  }
  c.globalCompositeOperation = "source-over";
  // burst
  if (!err && tt > 3.7 && tt < 4.6) {
    const bb = (tt - 3.7) / 0.9, it = Math.sin(Math.PI * bb), r = 30 + bb * 250, gr = c.createRadialGradient(CX, CY, 0, CX, CY, r);
    gr.addColorStop(0, rgba(0.95 * it)); gr.addColorStop(0.35, rgba(0.35 * it)); gr.addColorStop(1, rgba(0)); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    c.strokeStyle = rgba(0.5 * it); c.lineWidth = 1; c.beginPath();
    for (let i = 0; i < 56; i++) { const a = (i / 56) * 6.28, l = (0.4 + ((i * 37) % 10) / 12) * bb * 300; c.moveTo(CX + Math.cos(a) * 20, CY + Math.sin(a) * 20); c.lineTo(CX + Math.cos(a) * l, CY + Math.sin(a) * l * 0.8); }
    c.stroke();
  }
  // file icons
  ICONS_POS.forEach(([x, y, k], i) => {
    const al = err ? 0.35 : clamp(0.35 + tt * 0.5), bob = Math.sin(now * 1.1 + i * 1.7) * 4, bsc = !err && tt > 3.7 && tt < 4.6 ? 1 + 0.12 * Math.sin((Math.PI * (tt - 3.7)) / 0.9) : 1;
    drawIcon(c, x, y + bob, k, al, bsc);
  });
  // folder + check
  if (fa > 0) {
    const fs = 0.82 + 0.18 * eback(fa), ck = clamp((tt - 5.5) / 0.5);
    c.save(); c.globalAlpha = eout(fa); c.translate(CX, CY + 22); c.scale(fs, fs); c.translate(-CX, -(CY + 22));
    const x0 = 145, y0 = 92, w = 190;
    c.shadowColor = rgba(0.9); c.shadowBlur = 22; c.lineWidth = 2; c.strokeStyle = rgba(0.9);
    c.fillStyle = rgba(0.09); c.beginPath(); c.roundRect(x0, y0, 84, 34, [12, 12, 0, 0]); c.fill(); c.stroke();
    c.beginPath(); c.roundRect(x0, y0 + 18, w, 128, 14); c.fill(); c.stroke();
    c.shadowBlur = 14; c.fillStyle = rgba(0.15); c.beginPath(); c.roundRect(x0, y0 + 38, w, 108, 14); c.fill(); c.stroke();
    c.shadowBlur = 10; c.lineWidth = 2.4; c.beginPath(); c.arc(CX, CY + 78, 27, 0, 6.28); c.stroke();
    c.lineCap = "round"; c.lineJoin = "round";
    if (ck > 0) check(c, [227, 218], [236, 227], [254, 208], ck);
    c.restore();
  }
  ring(true);
}

/* ───── Organize: files → neural brain → tendrils → category folders → check ───── */
const orbitPos = (k: number, now: number) => { const a = k * 1.5708 + 0.5 + now * 0.45; return { x: CX + Math.cos(a) * 200, y: BY + 40 + Math.sin(a) * 62, d: Math.sin(a) }; };

function drawOrg(c: Ctx, f: HeroFrame) {
  const b = getBrain(), stat = f.mode === "static" || f.mode === "error", done = f.mode === "done", now = f.now, tt = stat || done ? 5.2 : f.t;
  const tf = done ? f.t : 0, ef = eio(clamp(tf / 1.2));
  const shrink = eio(clamp((tt - 3.4) / 1.2)), sc = lerp(1, 0.64, shrink) * (done ? 1.1 : 1), bx = CX - (done ? 60 * ef : 0), by = BY + (done ? 8 * ef : shrink * 12);
  const g = eio(clamp((tt - 0.9) / 1.5)), oa = clamp((tt - 1.8) / 1);
  holoBase(c, bx, now, clamp((tt - 1.6) / 1.2) * 0.8 * (done ? 1 - ef * 0.6 : 1));
  // orbit rings (rear half masked by the brain)
  const ringA = clamp((tt - 3.4) / 1.2) * 0.6 * (done ? 1 - ef : 1);
  const ring = (front: boolean) => {
    c.save();
    if (!front) { c.beginPath(); c.rect(0, 0, W, H); c.ellipse(bx, by, 168 * sc, 118 * sc, 0, 0, 6.28); c.clip("evenodd"); }
    c.translate(CX, BY + 40); c.strokeStyle = rgba(ringA); c.lineWidth = 1.2;
    for (const [rx, ry] of [[215, 66], [170, 48]]) { c.beginPath(); if (front) c.ellipse(0, 0, rx, ry, 0, 0, Math.PI); else c.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2); c.stroke(); }
    c.restore();
  };
  ring(false);
  // folders behind the brain
  const folders: { x: number; y: number; kind: Glyph; d: number; p: number; fa: number; s: number }[] = [];
  if (tt >= 3.2 || stat || done) {
    ORG_ICONS.forEach(([sx, sy, kind], k) => {
      const p = clamp((tt - 3.2) / 1.4 - k * 0.08), e = eio(p), o = orbitPos(k, now), x = lerp(sx, o.x, e), y = lerp(sy, o.y, e) - Math.sin(Math.PI * p) * 30, d = p >= 1 ? o.d : 1, fa = done ? 1 - clamp(tf / 0.8) : 1;
      folders.push({ x, y, kind, d, p, fa, s: lerp(1, 0.8 + (0.3 * (o.d + 1)) / 2, e) });
    });
  }
  folders.filter((fo) => fo.d < 0 && fo.p >= 1).forEach((fo) => drawFolder(c, fo.x, fo.y, fo.kind, 0.55 * fo.fa, fo.s * 0.9));
  // tendrils growing out of the brain, then fading as folders form
  if (!stat && !done && tt > 2.4 && tt < 5.2) {
    const gT = clamp((tt - 2.5) / 1), fade = 1 - clamp((tt - 4.3) / 0.8);
    c.save(); c.globalCompositeOperation = "lighter"; c.shadowColor = rgba(1); c.shadowBlur = 6;
    b.tend.forEach((pl, i) => {
      const nseg = pl.length - 1, k = Math.floor(gT * nseg);
      if (k < 1) return;
      c.strokeStyle = rgba(0.5 * fade); c.lineWidth = pl.length > 10 ? 1.1 : 0.7; c.beginPath(); c.moveTo(pl[0][0], pl[0][1]);
      for (let s = 1; s <= k; s++) c.lineTo(pl[s][0], pl[s][1]);
      c.stroke();
      c.fillStyle = rgba(0.9 * fade); c.fillRect(pl[k][0] - 1.5, pl[k][1] - 1.5, 3, 3);
      if (pl.length > 10) { const s = Math.floor((now * 9 + i * 4) % nseg); if (s < k) { c.fillStyle = rgba(fade); c.beginPath(); c.arc(pl[s][0], pl[s][1], 2.2, 0, 6.28); c.fill(); } }
    });
    // main links: brain → each file
    if (tt > 3.0 && tt < 4.7) {
      const gI = clamp((tt - 3.0) / 0.6), fd = 1 - clamp((tt - 4.2) / 0.5);
      c.lineWidth = 1.6; c.strokeStyle = rgba(0.85 * fd); c.beginPath();
      ORG_ICONS.forEach(([x, y], k) => {
        const c1 = [CX + (x - CX) * 0.4, BY - 10 + (y - BY) * 0.1 + (k % 2 ? 40 : -40)];
        for (let s = 0; s <= 20 * gI; s++) { const u = s / 20, m = 1 - u, qx = m * m * CX + 2 * m * u * c1[0] + u * u * x, qy = m * m * (BY - 10) + 2 * m * u * c1[1] + u * u * y; if (s) c.lineTo(qx, qy); else c.moveTo(qx, qy); }
      });
      c.stroke();
    }
    c.restore();
  }
  // dust condensing into the brain
  if (!done && !stat) {
    const dfade = 1 - clamp((tt - 2.4) / 1);
    if (dfade > 0) {
      brainPass(c, { cx: bx, cy: by, sc, oa: 0, yaw: YAW0 });
      c.globalCompositeOperation = "lighter";
      for (let i = 0; i < 520; i++) {
        const p = b.parts[i], wob = Math.sin(now * 0.9 + p.ph) * 5 * (1 - g * 0.85), wob2 = Math.cos(now * 0.7 + p.ph) * 5 * (1 - g * 0.85);
        const x = lerp(p.hx + wob, b.px[p.vi], g), y = lerp(p.hy + wob2, b.py[p.vi], g), al = (0.45 + 0.45 * Math.sin(now * 2 + p.ph)) * dfade;
        c.fillStyle = rgba(clamp(al)); c.fillRect(x - p.s / 2, y - p.s / 2, p.s, p.s);
      }
      c.globalCompositeOperation = "source-over";
    }
  }
  // the brain itself
  brainPass(c, { cx: bx, cy: by, sc, oa: stat || done ? 1 : oa, yaw: YAW0 + (stat || done ? 0 : 0.4 * clamp((tt - 1) / 3)) });
  // glow pulse while it "thinks"
  if (!stat && !done && tt > 2.3 && tt < 3.8) {
    const it = Math.sin((Math.PI * (tt - 2.3)) / 1.5), gr = c.createRadialGradient(bx, by, 0, bx, by, 150);
    gr.addColorStop(0, rgba(0.55 * it)); gr.addColorStop(1, rgba(0)); c.fillStyle = gr; c.fillRect(0, 0, W, H);
  }
  // file icons before they become folders
  if (!done && !stat) ORG_ICONS.forEach(([sx, sy, kind], k) => {
    const fo = folders[k], bob = Math.sin(now * 1.1 + k * 1.7) * 4, m = fo ? smooth((fo.p - 0.35) / 0.3) : 0;
    const x = fo ? fo.x : sx, y = (fo ? fo.y : sy) + (fo && fo.p > 0 ? 0 : bob), al = clamp(0.3 + tt * 0.6);
    if (m < 1) drawIcon(c, x, y, kind, al * (1 - m), 1 - 0.2 * m);
    if (m > 0 && fo) drawFolder(c, x, y, kind, m, fo.s);
  });
  folders.filter((fo) => (stat || done || fo.p >= 1) && fo.d >= 0).forEach((fo) => drawFolder(c, fo.x, fo.y, fo.kind, done ? fo.fa : 1, fo.s));
  ring(true);
  // completion mark
  if (done) {
    const a = clamp((tf - 0.5) / 0.8), cx2 = CX + 118, cy2 = CY + 4;
    if (a > 0) {
      c.save(); c.shadowColor = rgba(1); c.shadowBlur = 18; c.strokeStyle = rgba(0.95); c.lineWidth = 3; c.lineCap = "round"; c.lineJoin = "round";
      c.beginPath(); c.arc(cx2, cy2, 38, -Math.PI / 2, -Math.PI / 2 + TAU * eio(a)); c.stroke();
      const k = clamp((tf - 1.1) / 0.5);
      if (k > 0) check(c, [cx2 - 16, cy2 + 2], [cx2 - 5, cy2 + 13], [cx2 + 17, cy2 - 12], k);
      c.restore();
    }
  }
}

/* ───── Transfer: two neural spheres, data streaming from sender to receiver ───── */
const XF = { W: 640, H: 200, L: 86, R: 554, CY: 100, RAD: 62 };
interface Xfer { pts: [number, number, number][]; edges: [number, number][]; rk: number[]; parts: { u0: number; oy: number; s: number; sp: number; ph: number }[] }
let xfer: Xfer | null = null;
function getXfer(): Xfer {
  if (xfer) return xfer;
  const N = 76, pts: [number, number, number][] = [], r = rng(9);
  for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, rr = Math.sqrt(1 - y * y), a = i * 2.39996; pts.push([Math.cos(a) * rr, y, Math.sin(a) * rr]); }
  const edges: [number, number][] = [];
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]) < 0.62) edges.push([i, j]);
  const rank = pts.map((_, i) => i).sort(() => r() - 0.5), rk = new Array<number>(N);
  rank.forEach((n, i) => { rk[n] = i / N; });
  const parts = [];
  for (let i = 0; i < 300; i++) parts.push({ u0: r(), oy: r() * 2 - 1, s: 0.7 + r() * 1.6, sp: 0.6 + r() * 0.8, ph: r() * 6.28 });
  xfer = { pts, edges, rk, parts };
  return xfer;
}

function xSphere(c: Ctx, cx: number, cy: number, r: number, rot: number, lit: number, glow: number) {
  const X = getXfer(), cr = Math.cos(rot), sr = Math.sin(rot), tilt = 0.35, ct = Math.cos(tilt), st = Math.sin(tilt);
  const proj = X.pts.map(([x, y, z]) => { const x1 = x * cr + z * sr, z1 = -x * sr + z * cr, y2 = y * ct - z1 * st, z2 = y * st + z1 * ct; return [cx + x1 * r, cy + y2 * r, z2]; });
  const gr = c.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.7);
  gr.addColorStop(0, rgba(0.12 + 0.3 * glow)); gr.addColorStop(1, rgba(0)); c.fillStyle = gr; c.fillRect(cx - r * 1.8, cy - r * 1.8, r * 3.6, r * 3.6);
  c.lineWidth = 0.7;
  for (const [i, j] of X.edges) {
    const a = proj[i], b = proj[j], z = (a[2] + b[2]) / 2, l = Math.max(X.rk[i], X.rk[j]) < lit ? 1 : 0.45;
    c.strokeStyle = rgba((0.05 + (0.28 * (z + 1)) / 2) * l * (0.6 + glow * 0.8)); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  }
  c.globalCompositeOperation = "lighter";
  proj.forEach((p, i) => { const on = X.rk[i] < lit, al = (((p[2] + 1) / 2) * 0.6 + 0.15) * (on ? 1 : 0.45) * (0.6 + glow * 0.6), s = on ? 2.4 : 1.6; c.fillStyle = rgba(clamp(al)); c.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); });
  c.globalCompositeOperation = "source-over";
  c.shadowColor = rgba(1); c.shadowBlur = 14; c.strokeStyle = rgba(0.35 + 0.4 * glow); c.lineWidth = 1.1; c.beginPath(); c.arc(cx, cy, r, 0, 6.28); c.stroke(); c.shadowBlur = 0;
}

function drawTransfer(c: Ctx, f: HeroFrame) {
  const X = getXfer(), send = f.direction === "send", p = clamp(f.progress), act = f.mode === "load", lost = f.mode === "error", done = f.mode === "done";
  const now = f.now, since = done ? f.t : 0;
  const srcX = send ? XF.L : XF.R, dstX = send ? XF.R : XF.L, dir = send ? 1 : -1, pr = done ? 1 : p;
  // spheres: sender glows while sending, receiver fills as bytes arrive
  const srcGlow = act ? 0.6 + 0.3 * Math.sin(now * 3) : done ? 0.2 : 0.3, dstGlow = act ? 0.2 + 0.7 * pr : done ? clamp(1 - since / 2.5) * 0.8 + 0.3 : 0.2;
  xSphere(c, XF.L, XF.CY, XF.RAD, now * 0.35 * dir, send ? 1 : pr, send ? srcGlow : dstGlow);
  xSphere(c, XF.R, XF.CY, XF.RAD, -now * 0.35 * dir, send ? pr : 1, send ? dstGlow : srcGlow);
  // data funnel
  c.globalCompositeOperation = "lighter";
  const x0 = srcX + dir * (XF.RAD + 8), x1 = dstX - dir * (XF.RAD + 8), fade = done ? clamp(1 - since / 1.4) : 1;
  if (fade > 0) for (const q of X.parts) {
    const u = act ? (now * 0.26 * q.sp + q.u0) % 1 : q.u0, env = Math.pow(Math.sin(Math.PI * u), 0.6), spread = 4 + 58 * Math.pow(Math.sin(Math.PI * u), 0.75);
    const xx = lerp(x0, x1, u), yy = XF.CY + q.oy * spread + Math.sin(now * 2 + q.ph) * (lost ? 7 : 2.5);
    const al = env * (act ? 0.35 + 0.6 * Math.abs(Math.sin(now * 3 + q.ph)) : lost ? 0.18 * (Math.sin(now * 9 + q.ph) > 0 ? 1 : 0.2) : done ? 0.5 : 0.22) * fade;
    c.fillStyle = rgba(clamp(al)); c.fillRect(xx - q.s / 2, yy - q.s / 2, q.s, q.s);
    if (act && q.s > 1.9) { c.strokeStyle = rgba(clamp(al * 0.5)); c.lineWidth = 0.8; c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx - dir * 14 * q.sp, yy); c.stroke(); }
  }
  c.globalCompositeOperation = "source-over";
  // files in flight
  if (act) for (let k = 0; k < 3; k++) { const u = (now * 0.11 + k / 3) % 1, fx = lerp(x0, x1, u), fy = XF.CY + Math.sin(u * 6.28 + k) * 10; drawIcon(c, fx, fy, (["doc", "img", "doc"] as const)[k], clamp(Math.sin(Math.PI * u)), 0.42); }
  // arrival check
  if (done) {
    const a = clamp((since - 0.3) / 0.7);
    if (a > 0) {
      const cx = XF.W / 2, cy = XF.CY;
      c.save(); c.shadowColor = rgba(1); c.shadowBlur = 16; c.strokeStyle = rgba(0.95); c.lineWidth = 2.6; c.lineCap = "round"; c.lineJoin = "round";
      c.beginPath(); c.arc(cx, cy, 26, -Math.PI / 2, -Math.PI / 2 + TAU * eio(a)); c.stroke();
      const k = clamp((since - 0.8) / 0.4);
      if (k > 0) check(c, [cx - 11, cy + 1], [cx - 3, cy + 10], [cx + 12, cy - 9], k);
      c.restore();
    }
  }
}
