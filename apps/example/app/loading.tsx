export default function Loading() {
  return (
    <main aria-busy="true" aria-label="Loading">
      <div className="waiting composer" />
      <div className="grid">
        {[0, 1, 2].map((tile) => <div key={tile} className="waiting still" />)}
      </div>
    </main>
  );
}
