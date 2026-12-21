/** Geometry of the clock face (`controlType: 'clock'`). Pure functions, no DOM. */

export type ClockUnit = 'hour' | 'minute' | 'second';
export const CLOCK_UNITS: ClockUnit[] = ['hour', 'minute', 'second'];

/** Radius of the two number rings, as a fraction of the dial's size. */
const OUTER = 0.4;
const INNER = 0.265;

export interface ClockPosition {
  /** Clockwise from 12 o'clock, in turns (0 to 1). */
  turn: number;
  /** On the inner ring: hours 12 to 23 of a 24-hour dial. */
  inner: boolean;
}

export function clockPosition(unit: ClockUnit, value: number, ampm: boolean): ClockPosition {
  return unit === 'hour'
    ? { turn: (value % 12) / 12, inner: !ampm && value >= 12 }
    : { turn: value / 60, inner: false };
}

export function clockRadius(position: ClockPosition): number {
  return position.inner ? INNER : OUTER;
}

/** The position under a point given relative to the centre (x to the right, y down) of a dial of `size`. */
export function clockPoint(x: number, y: number, size: number, twoRings: boolean): ClockPosition {
  const turn = Math.atan2(x, -y) / (2 * Math.PI);
  return {
    turn: turn < 0 ? turn + 1 : turn,
    inner: twoRings && Math.hypot(x, y) < size * (OUTER + INNER) / 2,
  };
}

/**
 * The value closest to a point on the dial. Distance is measured around the circle, so just before 12 o'clock is
 * next to 0. A value on the ring that was hit always wins over one on the other ring.
 */
export function clockPick(point: ClockPosition, unit: ClockUnit, values: number[], ampm: boolean): number {
  const distance = (value: number): number => {
    const position = clockPosition(unit, value, ampm);
    const d = Math.abs(position.turn - point.turn);
    return Math.min(d, 1 - d) + (position.inner === point.inner ? 0 : 1);
  };
  return values.reduce((best, value) => (distance(value) < distance(best) ? value : best));
}

/** The numbers printed on the dial: every hour, or minutes/seconds on the step grid at least 5 apart. */
export function clockLabels(unit: ClockUnit, base: number, step: number, pm: boolean | null): number[] {
  if (unit === 'hour') {
    const first = pm ? 12 : 0;
    return Array.from({ length: pm === null ? 24 : 12 }, (_, i) => first + i);
  }
  const gap = step * Math.ceil(5 / step);
  const labels: number[] = [];
  for (let v = step === 1 ? 0 : base % gap; v < 60; v += gap) {
    labels.push(v);
  }
  return labels;
}
