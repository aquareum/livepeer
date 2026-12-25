/** The page's own shape, so nothing moves when it arrives. */
export default function Loading() {
  return (
    <main aria-busy="true" aria-label="Loading your library">
      <div className="h-[61px] border-b border-hairline" />
      <div className="mx-auto max-w-[1200px] animate-pulse px-4 py-8 motion-reduce:animate-none md:px-6">
        <div className="h-8 w-40 rounded-field bg-muted" />
        <div className="mt-8 h-11 max-w-[420px] rounded-full bg-muted" />
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((tile) => <div key={tile} className="aspect-video rounded-media bg-muted" />)}
        </div>
      </div>
    </main>
  );
}
