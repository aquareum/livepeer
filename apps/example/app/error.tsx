"use client";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <main className="alone">
      <h1>Couldn’t reach Livepeer</h1>
      <p>Your pictures are safe there. Try again in a moment.</p>
      <button type="button" className="primary" onClick={reset}>Try again</button>
    </main>
  );
}
