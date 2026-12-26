"use client";

import { EASE_OUT_EXPO } from "@livepeer/ui";
import qrcode from "qrcode-generator";
import { useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";

/** How far from the middle, in dots, is kept clear for what stands there. */
const CLEAR = 4.4;
/** The three corner squares readers look for. They stay nearly square: rounded like the dots, some readers miss them. */
const EYE = 7;

/**
 * Text as a QR code of round dots, with something in its middle. Pressing it does what `onPress` does, and a ripple
 * says so. Always dark on white, in either theme, because cameras read the reverse badly. A quarter of the code can be
 * missing and it still reads, which is more than the middle takes. The white around it is four dots wide, as readers expect.
 */
export function QrCode({ value, label, onPress, children }: { value: string; /** What pressing it does. */ label: string; onPress: () => void; children: ReactNode }) {
  const dots = useRef<SVGGElement>(null);
  const { cells, size } = useMemo(() => {
    const code = qrcode(0, "Q");
    code.addData(value);
    code.make();
    const count = code.getModuleCount();
    const middle = (count - 1) / 2;
    const eye = (row: number, column: number) => (row < EYE && (column < EYE || column >= count - EYE)) || (row >= count - EYE && column < EYE);
    const found: Array<{ x: number; y: number; away: number }> = [];
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        const away = Math.hypot(row - middle, column - middle);
        if (code.isDark(row, column) && !eye(row, column) && away >= CLEAR) found.push({ x: column, y: row, away: away / count });
      }
    }
    return { cells: found, size: count };
  }, [value]);

  const ripple = useCallback((from: Keyframe) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    [...(dots.current?.children ?? [])].forEach((dot, index) => {
      dot.animate([from, { transform: "scale(1)" }], { duration: 420, delay: (cells[index]?.away ?? 0) * 520, easing: `cubic-bezier(${EASE_OUT_EXPO.join(",")})`, fill: "backwards" });
    });
  }, [cells]);
  useLayoutEffect(() => ripple({ transform: "scale(0)" }), [ripple]);

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        onPress();
        ripple({ transform: "scale(0.4)" });
      }}
      className="relative size-[180px] rounded-card border border-hairline bg-white p-[18px] shadow-(--surface-lifted-depth) outline-none transition-transform duration-200 ease-out-expo focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
    >
      <svg aria-hidden viewBox={`0 0 ${size} ${size}`} className="size-full" fill="#17171a">
        <g ref={dots}>{cells.map(({ x, y }) => <rect key={`${x} ${y}`} x={x + 0.04} y={y + 0.04} width={0.92} height={0.92} rx={0.39} className="origin-center [transform-box:fill-box]" />)}</g>
        {[[0, 0], [size - EYE, 0], [0, size - EYE]].map(([x = 0, y = 0]) => (
          <g key={`${x} ${y}`}>
            <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={0.3} fill="none" stroke="#17171a" />
            <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.3} />
          </g>
        ))}
      </svg>
      <span className="absolute left-1/2 top-1/2 -ml-5 -mt-5 size-10">{children}</span>
    </button>
  );
}
