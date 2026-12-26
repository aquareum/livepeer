/** A still waveform for an audio result, drawn from the result's seed. It takes the colour around it. */
export function Waveform({ seed }: { seed: number }) {
  return (
    <span aria-hidden className="absolute inset-x-6 inset-y-0 flex items-center justify-between">
      {Array.from({ length: 48 }, (_, index) => {
        const height = 18 + ((Math.sin(index * 0.9 + seed) + Math.sin(index * 0.37 + seed * 2) + 2) / 4) * 62;
        return <span key={index} className="w-[3px] rounded-full bg-current opacity-70" style={{ height: `${height}%` }} />;
      })}
    </span>
  );
}
