import type { Booking } from '@pof/shared';
import { motion, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { useEffect } from 'react';

/** Two journeys drawn as curves that meet at the table: the guest from above, the food from below. */
type Point = readonly [number, number];
const MEET: Point = [560, 70];
const GUEST: readonly Point[] = [[16, 22], [240, 22], [330, 70], MEET];
const KITCHEN: readonly Point[] = [[136, 118], [300, 118], [380, 70], MEET];

const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** The part of a curve up to t, and the point it reaches (de Casteljau). */
function upTo([p0, p1, p2, p3]: readonly Point[], t: number) {
  const [a, b, c] = [mix(p0!, p1!, t), mix(p1!, p2!, t), mix(p2!, p3!, t)];
  const [d, e] = [mix(a, b, t), mix(b, c, t)];
  const end = mix(d, e, t);
  return { path: `M${p0!.join()} C${a.join()} ${d.join()} ${end.join()}`, end };
}

function Lane({ curve, progress, delay, className }: { curve: readonly Point[]; progress: number; delay: number; className: string }) {
  const still = useReducedMotion();
  const t = useSpring(still ? progress : 0, { stiffness: 26, damping: 14, restDelta: 0.001 });
  useEffect(() => {
    if (still) return t.jump(progress);
    const timer = setTimeout(() => t.set(progress), delay);
    return () => clearTimeout(timer);
  }, [t, progress, delay, still]);
  // The spring overshoots slightly; the curve ends at the table.
  const at = useTransform(t, (v) => upTo(curve, Math.min(Math.max(v, 0), 1)));
  return (
    <g className={className}>
      <path d={upTo(curve, 1).path} className="lane-rest" />
      <motion.path d={useTransform(at, (v) => v.path)} className="lane-done" />
      <motion.circle cx={useTransform(at, (v) => v.end[0])} cy={useTransform(at, (v) => v.end[1])} r="8" className="lane-dot" />
    </g>
  );
}

export const Convergence = ({ guest, kitchen, met }: { guest: number; kitchen: number; met: boolean }) => (
  <svg className={`convergence ${met ? 'met' : ''}`} viewBox="0 0 600 140" aria-hidden="true">
    <Lane curve={GUEST} progress={guest} delay={250} className="lane-guest" />
    <Lane curve={KITCHEN} progress={kitchen} delay={900} className="lane-kitchen" />
    <circle cx={MEET[0]} cy={MEET[1]} r="26" className="table-ring" />
    <circle cx={MEET[0]} cy={MEET[1]} r="15" className="table-plate" />
  </svg>
);

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
/** Where both sides stand. The kitchen's part follows what it has reported, not just the clock. */
export function progressOf(booking: Pick<Booking, 'status' | 'arrivalAt' | 'cookAt' | 'createdAt'>, now: number) {
  const arrival = Date.parse(booking.arrivalAt);
  const share = (from: number) => (now - from) / Math.max(arrival - from, 60_000);
  const done = booking.status === 'seated' || booking.status === 'completed';
  const guest = done ? 1 : clamp(share(Date.parse(booking.createdAt)), 0.03, 0.9);
  const kitchen =
    done || booking.status === 'ready' ? (done ? 1 : 0.9) : booking.status === 'preparing' ? clamp(share(Date.parse(booking.cookAt)), 0.25, 0.8) : 0;
  return { guest, kitchen, met: done };
}
