"use client";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <main className="alone">
      <h1>Something went wrong</h1>
      <p>Your postcards are safe. Try again in a moment.</p>
      <button type="button" className="primary" onClick={reset}>Try again</button>
    </main>
  );
}
