/**
 * Accent-coloured hero animation (brain / folders / transfer spheres) drawn on a canvas.
 *
 * <HeroCanvas scene="clean" mode="load" startedAt={t0} onSequenceEnd={…} aria-label="Loading your results" />
 *
 * - scene: "clean" (480×330: brain → burst → folder + check) | "organize" (480×330: brain → tendrils → orbiting
 *   category folders) | "transfer" (640×200: two spheres with a particle stream).
 * - mode (default "static"): "static" one still frame, drawn once (redrawn only on theme change / resize);
 *   "load" clean: one-shot storyboard (~3.6 s), organize: thinking loop, transfer: active stream;
 *   "done" clean: final folder + check, organize: completion check (~1.2 s), transfer: arrival check (~0.8 s);
 *   "error" clean: scattered dimmed dust, transfer: flickering "connection lost" stream, organize: same as static.
 * - startedAt: performance.now() ms when the current mode began; defaults to when `mode`/`scene` last changed.
 * - progress: 0..1, transfer only (lights up the receiving sphere). direction: "send" (left → right) | "receive".
 * - speed: time multiplier (default 1). onSequenceEnd: fired once when a one-shot sequence finishes
 *   (clean "load", organize "done", transfer "done"); fired immediately under prefers-reduced-motion.
 * - onCaption: during clean/organize "load", called with a phase caption when it changes (also see `heroCaption`).
 * - aria-label: required description; the canvas has role="img". className/style apply to the canvas, which fills
 *   its container's width and keeps the scene's aspect ratio.
 *
 * The accent comes from the document's `--acc` and is re-read when <html data-theme> changes. Reduced motion shows
 * the mode's final frame without animating. Animation pauses while the document is hidden.
 */
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { SCENE_RATE, SCENE_SIZE, drawHeroScene, finalTime, heroCaption, readAccent, sequenceEnd, type HeroDirection, type HeroMode, type HeroScene, type RGB } from "./engine";

export { heroCaption, type HeroDirection, type HeroMode, type HeroScene };

export interface HeroCanvasProps {
  scene: HeroScene;
  mode?: HeroMode;
  startedAt?: number;
  progress?: number;
  direction?: HeroDirection;
  speed?: number;
  onSequenceEnd?: () => void;
  onCaption?: (caption: string) => void;
  className?: string;
  style?: CSSProperties;
  "aria-label": string;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HeroCanvas({ scene, mode = "static", startedAt, progress = 0, direction = "send", speed = 1, onSequenceEnd, onCaption, className, style, "aria-label": label }: HeroCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ progress, direction, onSequenceEnd, onCaption });
  live.current = { progress, direction, onSequenceEnd, onCaption };
  const drawRef = useRef<() => void>(() => {});
  const { w, h } = SCENE_SIZE[scene];

  // One render loop per mounted canvas; restarted when the scene, mode or timing changes.
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const t0 = startedAt ?? performance.now();
    const rate = (SCENE_RATE[scene][mode] ?? 1) * speed, end = sequenceEnd(scene, mode);
    let acc: RGB = readAccent(), reduce = reducedMotion(), raf = 0, ended = false, caption = "";
    const still = () => mode === "static" || reduce;
    const finish = () => { if (end !== null && !ended) { ended = true; live.current.onSequenceEnd?.(); } };
    const frame = (time: number) => {
      const t = still() ? finalTime(scene, mode) : ((time - t0) / 1000) * rate;
      ctx.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0);
      drawHeroScene(ctx, scene, { mode, t, now: still() ? (scene === "transfer" ? 5 : 12) : time / 1000, progress: live.current.progress, direction: live.current.direction }, acc);
      if (mode === "load" && scene !== "transfer") { const next = heroCaption(scene, t); if (next !== caption) { caption = next; live.current.onCaption?.(next); } }
      if (end !== null && t >= end) finish();
    };
    const tick = (time: number) => { raf = 0; frame(time); if (!still() && !document.hidden) raf = requestAnimationFrame(tick); };
    const start = () => { if (!raf) raf = requestAnimationFrame(tick); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    drawRef.current = () => { if (still() || document.hidden) frame(performance.now()); };
    const restart = () => { stop(); if (still()) { frame(performance.now()); if (reduce) finish(); } else if (!document.hidden) start(); };
    const onVisible = () => (document.hidden ? stop() : restart());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => { reduce = mq.matches; restart(); };
    // Theme switches change <html data-theme>; re-read the accent and redraw.
    const themeWatch = new MutationObserver(() => { acc = readAccent(); drawRef.current(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style", "class"] });
    document.addEventListener("visibilitychange", onVisible);
    mq.addEventListener("change", onMotion);
    restart();
    return () => {
      stop();
      drawRef.current = () => {};
      themeWatch.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
      mq.removeEventListener("change", onMotion);
    };
  }, [scene, mode, startedAt, speed, w, h]);

  // Static frames depend on progress/direction too.
  useEffect(() => { drawRef.current(); }, [progress, direction]);

  // Backing store follows the rendered size × devicePixelRatio (capped at 2).
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const size = () => {
      const d = Math.min(2, window.devicePixelRatio || 1), cw = Math.max(1, Math.round((cv.clientWidth || w) * d)), ch = Math.max(1, Math.round((cv.clientHeight || h) * d));
      if (cv.width === cw && cv.height === ch) return;
      cv.width = cw; cv.height = ch;
      drawRef.current();
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [w, h]);

  return <canvas ref={ref} role="img" aria-label={label} className={className} style={{ display: "block", width: "100%", height: "auto", aspectRatio: `${w} / ${h}`, ...style }} />;
}
