"use client";

import { Button, Sheet } from "@livepeer/ui";
import { useEffect, useState } from "react";

/** What this browser was last seen working in. Every tab reads it, and hears when another changes it. */
const KEY = "livepeer:workspace";

/** Tells a page left open that its person has moved to another workspace in another tab. What is on it is still the last one's. */
export function SwitchedElsewhere({ workspace }: { workspace: { id: string; name: string } }) {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, workspace.id);
    } catch {
      // Storage is off: the instance still refuses to spend from the wrong one.
    }
    setMoved(false);
    const heard = ({ key, newValue }: StorageEvent) => {
      if (key === KEY && newValue !== null) setMoved(newValue !== workspace.id);
    };
    window.addEventListener("storage", heard);
    return () => window.removeEventListener("storage", heard);
  }, [workspace.id]);
  return (
    <Sheet open={moved} onOpenChange={setMoved} title="You switched workspaces" description={`This page is still in ${workspace.name}. Reload it to go on in the one you switched to.`}>
      <Button variant="primary" className="w-full" onClick={() => window.location.assign("/studio")}>Reload</Button>
    </Sheet>
  );
}
