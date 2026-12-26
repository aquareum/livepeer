import qrcode from "qrcode-generator";
import { useMemo } from "react";

/** Text as a QR code. Always dark on white, in either theme, because cameras read the reverse badly. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { path, size } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(value);
    code.make();
    const count = code.getModuleCount();
    let squares = "";
    for (let row = 0; row < count; row += 1) for (let column = 0; column < count; column += 1) if (code.isDark(row, column)) squares += `M${column} ${row}h1v1h-1z`;
    return { path: squares, size: count };
  }, [value]);
  return (
    <svg role="img" aria-label={label} viewBox={`-3 -3 ${size + 6} ${size + 6}`} shapeRendering="crispEdges" className="size-36 shrink-0 rounded-field border border-hairline bg-white">
      <path d={path} fill="#000" />
    </svg>
  );
}
