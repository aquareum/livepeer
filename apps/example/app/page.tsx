import { cookies } from "next/headers";

import { Maker } from "@/components/maker";
import { Still } from "@/components/still";
import { APP_NAME, instanceUrl } from "@/lib/env";
import { person, pictureApp, pictures, quote, signedOut, unfinished } from "@/lib/livepeer";
import { SESSION_COOKIE, tokensIn } from "@/lib/session";

export const dynamic = "force-dynamic";

const NOTICES: Readonly<Record<string, string>> = {
  declined: "You didn’t connect Livepeer, so nothing was shared.",
  expired: "That sign-in ran out. Try again.",
  unreachable: "Couldn’t reach Livepeer. Try again in a moment.",
  ended: "You’ve been signed out. Sign in to carry on.",
};

type Props = { searchParams: Promise<{ notice?: string | string[] }> };

export default async function Page({ searchParams }: Props) {
  const { notice } = await searchParams;
  const said = typeof notice === "string" ? NOTICES[notice] : undefined;
  if (!tokensIn((await cookies()).get(SESSION_COOKIE)?.value)) return <Welcome notice={said} />;
  let read;
  try {
    const [who, app, library, open] = await Promise.all([person(), pictureApp(), pictures(), unfinished()]);
    read = { who, price: app ? await quote(app) : null, library, open };
  } catch (cause) {
    // Disconnected on the instance while this app still held its cookie. Signing in again replaces it.
    if (signedOut(cause)) return <Welcome notice={NOTICES.ended} />;
    throw cause;
  }
  const { who, price, library, open } = read;
  return (
    <>
      <header>
        <strong>{APP_NAME}</strong>
        <div className="who">
          {who ? <span className="quiet">{who.name}</span> : null}
          <form action="/sign-out" method="post"><button type="submit">Sign out</button></form>
        </div>
      </header>
      <main>
        <Maker price={price} open={open} />
        <h2>Your pictures</h2>
        {library.length === 0 ? <p className="quiet">Your first picture lands here.</p> : (
          <ul className="grid">
            {library.map((picture) => (
              <li key={picture.id}><Still picture={picture} /><span>{picture.title}</span></li>
            ))}
          </ul>
        )}
        <p className="quiet foot">These are the pictures in your library at {new URL(instanceUrl()).host}.</p>
      </main>
    </>
  );
}

function Welcome({ notice }: { notice: string | undefined }) {
  return (
    <main className="alone">
      <h1>{APP_NAME}</h1>
      <p>Describe a place and get a picture of it. You need a Livepeer account, and each picture is paid for from it.</p>
      {notice ? <p role="status" className="notice">{notice}</p> : null}
      {/* Not a <Link>: a link that was fetched ahead of time would begin a sign-in nobody asked for. */}
      <a className="primary" href="/sign-in">Sign in with Livepeer</a>
    </main>
  );
}
