import { describe, expect, it, vi } from 'vitest';
import { clockLabels, clockPick, clockPoint, clockPosition } from '../src/clock';
import type { ClockUnit } from '../src/clock';
import { Yad } from '../src/yad';
import type { Yad as YadType } from '../src/yad';
import { create, d, focus, html, input, key, q, qa, texts, track, usePickerEnv } from './helpers';

usePickerEnv();

const range = (from: number, to: number, step = 1): number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

describe('geometry', () => {
  it('finds every hour and minute at the position it is drawn', () => {
    const check = (unit: ClockUnit, values: number[], ampm: boolean) => {
      for (const value of values) {
        const { turn, inner } = clockPosition(unit, value, ampm);
        const r = inner ? 53 : 80;
        const angle = turn * 2 * Math.PI;
        const point = clockPoint(r * Math.sin(angle), -r * Math.cos(angle), 200, unit === 'hour' && !ampm);
        expect(clockPick(point, unit, values, ampm)).toBe(value);
      }
    };
    check('hour', range(0, 23), false);
    check('hour', range(0, 11), true);
    check('hour', range(12, 23), true);
    check('minute', range(0, 59), false);
    check('second', range(0, 55, 5), false);
  });

  it('wraps around 12 o’clock', () => {
    const justBefore = clockPoint(-1, -80, 200, false);
    expect(clockPick(justBefore, 'minute', range(0, 59), false)).toBe(0);
    expect(clockPick(justBefore, 'minute', range(5, 59), false)).toBe(59);
  });

  it('prefers the ring that was hit, and falls back to the other one', () => {
    const inner = clockPoint(0, -50, 200, true);
    expect(clockPick(inner, 'hour', [0, 15], false)).toBe(15);
    expect(clockPick(inner, 'hour', [0, 6], false)).toBe(0);
  });

  it('labels every 5 minutes, or every step if that is larger', () => {
    expect(clockLabels('minute', 0, 1, null)).toEqual(range(0, 55, 5));
    expect(clockLabels('minute', 0, 2, null)).toEqual(range(0, 54, 6));
    expect(clockLabels('minute', 0, 15, null)).toEqual([0, 15, 30, 45]);
    expect(clockLabels('minute', 10, 20, null)).toEqual([10, 30, 50]);
    expect(clockLabels('hour', 0, 1, null)).toEqual(range(0, 23));
    expect(clockLabels('hour', 0, 1, true)).toEqual(range(12, 23));
  });
});

const clock = (options = {}): YadType => {
  html('<input id="date"><input id="alt">');
  const dp = create('#date', { timeOnly: true, timeFormat: 'HH:mm', controlType: 'clock', ...options });
  dp.show();
  return dp;
};
const dial = (dp: YadType) => q(dp, '.yad-clock')!;
const unit = (dp: YadType) => dial(dp).dataset.unit;
const boxes = (dp: YadType) => texts(dp, '.yad-clock-box');

/** Pointer event at a value's position on a 200px dial. jsdom has no layout, so the dial gets one. */
function pointer(dp: YadType, type: string, value: number, init: PointerEventInit = {}, inner = false): void {
  const el = dial(dp);
  el.getBoundingClientRect = () => ({ left: 100, top: 50, width: 200, height: 200 }) as DOMRect;
  const angle = value * 2 * Math.PI / (unit(dp) === 'hour' ? 12 : 60);
  const r = inner ? 53 : 80;
  el.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, button: 0,
    clientX: 200 + r * Math.sin(angle), clientY: 150 - r * Math.cos(angle), ...init,
  }));
}
const tap = (dp: YadType, value: number, inner = false) => {
  pointer(dp, 'pointerdown', value, {}, inner);
  pointer(dp, 'pointerup', value, {}, inner);
};

describe('rendering', () => {
  it('shows a 24-hour dial with two rings instead of sliders', () => {
    const dp = clock();
    expect(dp.widget().classList.contains('yad--clock')).toBe(true);
    expect(qa(dp, 'input, select, .yad-time-value, .yad-clock-half')).toEqual([]);
    expect(texts(dp, '.yad-clock-number')).toEqual(range(0, 23).map(String));
    expect(texts(dp, '.yad-clock-inner')).toEqual(range(12, 23).map(String));
    expect(boxes(dp)).toEqual(['00', '00']);
  });

  it('shows one ring and AM/PM buttons for a 12-hour format', () => {
    const dp = clock({ timeFormat: 'hh:mm TT', hour: 15 });
    expect(texts(dp, '.yad-clock-number')).toEqual(['12', ...range(1, 11).map(String)]);
    expect(qa(dp, '.yad-clock-inner')).toEqual([]);
    expect(boxes(dp)).toEqual(['03', '00']);
    expect(texts(dp, '.yad-clock-half')).toEqual(['AM', 'PM']);
    expect(qa(dp, '.yad-clock-half').map((el) => el.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });

  it('has no AM/PM buttons without an hour', () => {
    const dp = clock({ timeFormat: 'mm TT' });
    expect(unit(dp)).toBe('minute');
    expect(qa(dp, '.yad-clock-half')).toEqual([]);
  });

  it('describes the dial as a slider', () => {
    const dp = clock({ timeFormat: 'hh:mm TT', hour: 15, hourMin: 8, hourMax: 18 });
    const attribute = (name: string) => dial(dp).getAttribute(name);
    expect(attribute('role')).toBe('slider');
    expect(attribute('tabindex')).toBe('0');
    expect(attribute('aria-label')).toBe('Hour');
    expect([attribute('aria-valuemin'), attribute('aria-valuemax'), attribute('aria-valuenow')])
      .toEqual(['8', '18', '15']);
    expect(attribute('aria-valuetext')).toBe('03 PM');
    expect(qa(dp, '.yad-clock-box').map((el) => el.getAttribute('aria-label'))).toEqual(['Hour 03', 'Minute 00']);
  });

  it('keeps running clockwise in right-to-left languages', () => {
    expect(q(clock({ isRTL: true }), '.yad-clock-panel')!.getAttribute('dir')).toBe('ltr');
  });

  it('keeps sliders for milliseconds, and uses only sliders when there is nothing for a dial', () => {
    let dp = clock({ timeFormat: 'HH:mm:ss.l' });
    expect(boxes(dp)).toHaveLength(3);
    expect(qa(dp, 'input[type="range"]').map((el) => el.dataset.unit)).toEqual(['millisec']);
    dp = clock({ timeFormat: 'l' });
    expect(q(dp, '.yad-clock')).toBeNull();
    expect(q(dp, '.yad-time-value')).not.toBeNull();
  });

  it('greys out numbers outside the limits', () => {
    const dp = clock({ hourMin: 8, hourMax: 18, stepHour: 2 });
    expect(texts(dp, '.yad-clock-number:not(.yad-clock-disabled)')).toEqual(['8', '10', '12', '14', '16', '18']);
  });

  it('is inert when disabled', () => {
    html('<div id="date"></div>');
    const dp = create('#date', { timeOnly: true, timeFormat: 'hh:mm TT', controlType: 'clock' });
    dp.disable();
    expect(dial(dp).tabIndex).toBe(-1);
    expect(qa<HTMLButtonElement>(dp, '.yad-clock-panel button').every((button) => button.disabled)).toBe(true);
    const before = dp.getDate();
    tap(dp, 5);
    expect(dp.getDate()).toEqual(before);
    expect(unit(dp)).toBe('hour');
  });
});

describe('pointer', () => {
  it('selects the hour, moves on to the minutes and stays open', () => {
    const dp = clock();
    tap(dp, 3, true);
    expect(input().value).toBe('15:00');
    expect(unit(dp)).toBe('minute');
    tap(dp, 37);
    expect(input().value).toBe('15:37');
    expect(unit(dp)).toBe('minute');
    expect(dp.isVisible()).toBe(true);
  });

  it('updates live while dragging and commits on release', () => {
    const onSelect = vi.fn();
    const dp = clock({ onSelect });
    const change = vi.fn();
    input().addEventListener('change', change);
    const el = dial(dp);
    pointer(dp, 'pointerdown', 1);
    pointer(dp, 'pointermove', 4);
    expect(input().value).toBe('04:00');
    expect(boxes(dp)[0]).toBe('04');
    expect(texts(dp, '.yad-clock-selected')).toEqual(['4']);
    expect(el.getAttribute('aria-valuenow')).toBe('4');
    expect(dial(dp)).toBe(el);
    expect(change).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    pointer(dp, 'pointerup', 5);
    expect(input().value).toBe('05:00');
    expect(change).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('fires input only when the value changes, also on an empty input', () => {
    const dp = clock();
    const onInput = vi.fn();
    input().addEventListener('input', onInput);
    pointer(dp, 'pointerdown', 1);
    pointer(dp, 'pointermove', 4);
    pointer(dp, 'pointermove', 4);
    expect(onInput).toHaveBeenCalledTimes(2);
  });

  it('ignores moves without a press, other pointers, other buttons and presses beside the dial', () => {
    const dp = clock();
    pointer(dp, 'pointermove', 4);
    pointer(dp, 'pointerup', 4);
    pointer(dp, 'pointercancel', 4);
    pointer(dp, 'pointerdown', 4, { button: 2 });
    q(dp, '.yad-clock-head')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(input().value).toBe('');
    pointer(dp, 'pointerdown', 4);
    pointer(dp, 'pointermove', 7, { pointerId: 2 });
    pointer(dp, 'pointerup', 7, { pointerId: 2 });
    expect(input().value).toBe('04:00');
    expect(unit(dp)).toBe('hour');
  });

  it('keeps the shown time and the unit when the drag is cancelled', () => {
    const dp = clock();
    pointer(dp, 'pointerdown', 4);
    pointer(dp, 'pointercancel', 9);
    pointer(dp, 'pointermove', 9);
    expect(input().value).toBe('04:00');
    expect(unit(dp)).toBe('hour');
  });

  it('closing the popup ends the drag', () => {
    const dp = clock();
    pointer(dp, 'pointerdown', 4);
    dp.hide();
    pointer(dp, 'pointerup', 9);
    expect(input().value).toBe('04:00');
  });

  it('survives an option change that removes the dial while dragging', () => {
    const dp = clock();
    const el = dp.widget();
    pointer(dp, 'pointerdown', 4);
    dp.option('controlType', 'slider');
    el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1 }));
    expect(input().value).toBe('04:00');
  });

  it('respects steps and limits', () => {
    const dp = clock({ stepMinute: 15, hourMin: 8, hourMax: 18 });
    tap(dp, 7);
    expect(input().value).toBe('08:00');
    tap(dp, 33);
    expect(input().value).toBe('08:30');
  });

  it('limits the minutes by the chosen hour', () => {
    html('<input id="date">');
    const dp = create('#date', {
      showTime: true, dateFormat: 'yy-mm-dd', timeFormat: 'HH:mm', controlType: 'clock',
      minDateTime: d(2026, 11, 20, 9, 30),
    });
    dp.setDate(d(2026, 11, 20, 12, 0));
    dp.show();
    tap(dp, 9);
    expect(texts(dp, '.yad-clock-disabled')).toEqual(['00', '05', '10', '15', '20', '25']);
    tap(dp, 20);
    expect(input().value).toBe('2026-11-20 09:30');
  });

  it('stays in the shown half of the day in 12-hour mode', () => {
    const dp = clock({ timeFormat: 'hh:mm TT', hour: 13 });
    tap(dp, 4);
    expect(input().value).toBe('04:00 PM');
  });

  it('keeps the only allowed minute when no step fits the limits', () => {
    html('<input id="date">');
    const dp = create('#date', {
      showTime: true, dateFormat: 'yy-mm-dd', timeFormat: 'HH:mm', controlType: 'clock', stepMinute: 30,
      minDateTime: d(2026, 11, 20, 9, 40), maxDateTime: d(2026, 11, 20, 9, 50),
    });
    dp.setDate(d(2026, 11, 20, 9, 45));
    dp.show();
    tap(dp, 9);
    tap(dp, 0);
    const minutes = dp.getDate()!.getMinutes();
    expect(minutes).toBeGreaterThanOrEqual(40);
    expect(minutes).toBeLessThanOrEqual(50);
  });
});

describe('buttons', () => {
  it('the boxes switch the dial, which starts with the hour again after reopening', () => {
    const dp = clock();
    qa(dp, '.yad-clock-box')[1].click();
    expect(unit(dp)).toBe('minute');
    expect(qa(dp, '.yad-clock-box').map((el) => el.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(input().value).toBe('');
    dp.hide();
    dp.show();
    expect(unit(dp)).toBe('hour');
  });

  it('AM/PM moves the time by 12 hours', () => {
    const dp = clock({ timeFormat: 'hh:mm TT', hour: 9 });
    qa(dp, '.yad-clock-half')[1].click();
    expect(input().value).toBe('09:00 PM');
    qa(dp, '.yad-clock-half')[0].click();
    expect(input().value).toBe('09:00 AM');
  });

  it('disables the half of the day that is outside the limits', () => {
    const dp = clock({ timeFormat: 'hh:mm TT', hourMin: 13 });
    expect(qa<HTMLButtonElement>(dp, '.yad-clock-half').map((el) => el.disabled)).toEqual([true, false]);
  });

  it('keeps the focus on the button that was used', () => {
    const dp = clock({ timeFormat: 'hh:mm TT' });
    qa(dp, '.yad-clock-box')[1].focus();
    qa(dp, '.yad-clock-box')[1].click();
    expect(document.activeElement).toBe(qa(dp, '.yad-clock-box')[1]);
    qa(dp, '.yad-clock-half')[1].focus();
    qa(dp, '.yad-clock-half')[1].click();
    expect(document.activeElement).toBe(qa(dp, '.yad-clock-half')[1]);
    q(dp, '.yad-close')!.focus();
    dp.refresh();
    expect(dp.isVisible()).toBe(true);
  });

  it('Now and Done work with the clock', () => {
    const dp = clock();
    q(dp, '[data-action="now"]')!.click();
    expect(input().value).toBe('09:41');
    expect(boxes(dp)).toEqual(['09', '41']);
    dp.setDate(null);
    q(dp, '.yad-close')!.click();
    expect(input().value).not.toBe('');
    expect(dp.isVisible()).toBe(false);
  });
});

describe('keyboard', () => {
  it('changes the value and keeps the focus on the dial', () => {
    const dp = clock();
    dial(dp).focus();
    const press = (k: string) => {
      expect(key(dial(dp), k)).toBe(true);
      expect(document.activeElement).toBe(dial(dp));
      return input().value;
    };
    expect(press('ArrowUp')).toBe('01:00');
    expect(press('ArrowRight')).toBe('02:00');
    expect(press('ArrowDown')).toBe('01:00');
    expect(press('ArrowLeft')).toBe('00:00');
    expect(press('ArrowLeft')).toBe('00:00');
    expect(press('PageUp')).toBe('03:00');
    expect(press('PageDown')).toBe('00:00');
    expect(press('End')).toBe('23:00');
    expect(press('Home')).toBe('00:00');
  });

  it('Enter goes on to the minutes, then accepts and closes', () => {
    const dp = clock({ stepMinute: 5 });
    dial(dp).focus();
    key(dial(dp), 'ArrowUp');
    key(dial(dp), 'Enter');
    expect(unit(dp)).toBe('minute');
    key(dial(dp), 'PageUp');
    expect(input().value).toBe('01:10');
    key(dial(dp), ' ');
    expect(dp.isVisible()).toBe(false);
    expect(input().value).toBe('01:10');
  });

  it('Enter on the last unit of an inline picker does nothing', () => {
    html('<div id="date"></div>');
    const dp = create('#date', { timeOnly: true, timeFormat: 'HH', controlType: 'clock' });
    expect(key(dial(dp), 'Enter')).toBe(true);
    expect(q(dp, '.yad-clock')).not.toBeNull();
  });

  it('Escape closes, other keys are left alone', () => {
    const dp = clock();
    expect(key(dial(dp), 'x')).toBe(false);
    expect(key(dial(dp), 'Escape')).toBe(true);
    expect(dp.isVisible()).toBe(false);
  });
});

it('a linked range limits the clock of the end', () => {
  html('<input id="from"><input id="to">');
  const { from: start, to: end } = Yad.range('#from', '#to', {
    duration: 0, showTime: true, dateFormat: 'yy-mm-dd', timeFormat: 'HH:mm', controlType: 'clock',
  });
  track(start);
  track(end);
  start.setDate(d(2026, 11, 20, 14, 0));
  end.setDate(d(2026, 11, 20, 16, 0));
  focus(input('to'));
  expect(texts(end, '.yad-clock-number:not(.yad-clock-disabled)')).toEqual(range(14, 23).map(String));
});
