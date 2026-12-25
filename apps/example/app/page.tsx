import { Maker } from "@/components/maker";
import { Still } from "@/components/still";
import { readAlbum } from "@/lib/album";
import { APP_NAME } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function Page() {
  const album = await readAlbum();
  const made = album.flatMap(({ id, title, made }) => (made ? [{ id, title, made }] : []));
  const unfinished = album.find((card) => card.made === null);
  return (
    <>
      <header><strong>{APP_NAME}</strong></header>
      <main>
        <Maker open={unfinished ? { id: unfinished.id, title: unfinished.title } : null} />
        <h2>Your postcards</h2>
        {made.length === 0 ? <p className="quiet">Your first one lands here.</p> : (
          <ul className="grid">
            {made.map((card) => <li key={card.id}><Still {...card} /><span>{card.title}</span></li>)}
          </ul>
        )}
      </main>
    </>
  );
}
