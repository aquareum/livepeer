"use client";

import type { CharacterInput, CharacterPicture } from "@livepeer/api-client/types";
import { Button, Card, Field, Input, Page, Row, Section, Select, Switch, Textarea } from "@livepeer/ui";
import { ImagePlus, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";

import { useAccount } from "../shell/account";
import { useLink } from "../shell/link";
import { MediaSlot, type SlotSources } from "../studio/media-slot";
import type { SlotInput, SlotSpec } from "../studio/mediums";
import { CharacterPreview } from "./character-preview";

/** A character's pictures, as slots: the portrait, then three more. */
const SLOTS: SlotSpec[] = [
  { role: "reference", label: "Portrait", icon: UserRound, accepts: ["image"] },
  ...Array.from({ length: 3 }, (): SlotSpec => ({ role: "reference", label: "Picture", icon: ImagePlus, accepts: ["image"] })),
];
const TRAY_NOTE = "A photo from this device is kept with the character, not in your library, and stays private to you.";

export interface CharacterFormProps {
  /** Whether the instance and this user allow adult content. */
  matureAllowed: boolean;
  /** The character being changed. Without one the form makes a new character. */
  editing?: Words & { pictures: CharacterPicture[] };
  /** Where Cancel leads when a character is being changed. */
  cancelHref?: string;
  /** How a picture is added. Without it the form has no pictures. */
  pictures?: SlotSources;
  /** Saves. Answers with why it was turned away, in words to show, or with nothing when it saved. */
  onSave: (input: CharacterInput) => Promise<string | void>;
}

/** How far a character goes: its maker, everyone in their workspace, or everyone on the instance. */
const REACH = ["me", "workspace", "instance"] as const;
const reachWords = (reach: (typeof REACH)[number], workspace: string): string => ({ me: "Only you", workspace: `Everyone in ${workspace}`, instance: "Everyone on this instance" })[reach];

type Words = Omit<CharacterInput, "picture_ids" | "rights_confirmed">;

const EMPTY: Required<Words> = { name: "", tagline: "", description: "", greeting: "", look: "", visibility: "private", shared: false, mature: false };

export function CharacterForm({ matureAllowed, editing, cancelHref, pictures, onSave }: CharacterFormProps) {
  const Link = useLink();
  const account = useAccount();
  /** The workspace there is someone to share with in. */
  const team = account?.kind === "workspace" && account.member_count > 1 ? account : null;
  const [value, setValue] = useState<Required<Words>>(() => ({ name: editing?.name ?? "", tagline: editing?.tagline ?? "", description: editing?.description ?? "", greeting: editing?.greeting ?? "", look: editing?.look ?? "", visibility: editing?.visibility ?? EMPTY.visibility, shared: editing?.shared ?? false, mature: editing?.mature ?? false }));
  const [slots, setSlots] = useState<Array<SlotInput | null>>(() => SLOTS.map((_, index) => {
    const picture = editing?.pictures[index];
    return picture ? { id: picture.id, title: "Picture", image: picture.url } : null;
  }));
  const [sending, setSending] = useState(0);
  const [rights, setRights] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Words>) => setValue((current) => ({ ...current, ...patch }));
  const chosen = slots.flatMap((slot) => (slot ? [slot.id] : []));
  // The tick was given once already for a character that came with pictures.
  const asksRights = chosen.length > 0 && (editing?.pictures.length ?? 0) === 0;
  const written = value.name.trim() !== "" && value.description.trim() !== "" && value.greeting.trim() !== "";
  // Why the button is off when the words are all there, since the pictures are at the top of a long form.
  const waiting = sending > 0 ? "You can save when the upload finishes." : asksRights && !rights ? "Confirm above that you can use these pictures to save." : null;
  const valid = written && waiting === null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setSaving(true);
    setError(null);
    try {
      const refused = await onSave({ ...value, name: value.name.trim(), ...(pictures ? { picture_ids: chosen, ...(asksRights ? { rights_confirmed: rights } : {}) } : {}) });
      if (!refused) return;
      setError(refused);
    } catch {
      setError("That didn't save. Try again.");
    }
    setSaving(false);
  };

  return (
    <Page title={editing ? `Edit ${editing.name}` : "New character"} description="How they look, who they are, and how they speak." width="wide">
      <div className="@container">
        <div className="flex items-start gap-10">
          <form onSubmit={submit} className="flex min-w-0 max-w-[720px] flex-1 flex-col gap-5">
            {pictures ? (
              <div role="group" aria-label="Pictures">
                <span className="mb-1.5 block text-caption font-medium text-foreground">Pictures</span>
                <div className="flex gap-2">
                  {SLOTS.map((slot, index) => (
                    <MediaSlot
                      key={index}
                      slot={slot}
                      value={slots[index] ?? null}
                      onChange={(next) => setSlots((current) => current.map((entry, at) => (at === index ? next : entry)))}
                      onSending={(busy) => setSending((count) => Math.max(0, count + (busy ? 1 : -1)))}
                      sources={pictures}
                      note={TRAY_NOTE}
                    />
                  ))}
                </div>
                <span className="mt-1.5 block text-caption text-subtle-foreground">Up to four. The first is their portrait. A photo you upload stays private to you, so a character shared with everyone on this instance can only use pictures made here.</span>
              </div>
            ) : null}
            {asksRights ? (
              <Card>
                <Row label="I have the right to use these pictures" hint="And anyone shown in them has agreed to it.">
                  <Switch checked={rights} onCheckedChange={setRights} aria-label="I have the right to use these pictures, and anyone shown in them has agreed" />
                </Row>
              </Card>
            ) : null}
            <Field label="Name">
              <Input value={value.name} onChange={(event) => set({ name: event.target.value })} maxLength={40} placeholder="Mara" required />
            </Field>
            <Field label="One line about them" hint="Shown under their name.">
              <Input value={value.tagline} onChange={(event) => set({ tagline: event.target.value })} maxLength={80} placeholder="A film director who thinks in shots." />
            </Field>
            <Field label="How they look" hint="Face, hair, build and what they wear. This is what's drawn each time you cast them, so say what should stay the same from shot to shot.">
              <Textarea rows={3} value={value.look} onChange={(event) => set({ look: event.target.value })} maxLength={400} placeholder="A woman in her fifties with cropped silver hair and round tortoiseshell glasses, in a charcoal work jacket." />
            </Field>
            <Field label="Who they are" hint="How they move and speak, and what they care about. With no look written above, they are drawn from this.">
              <Textarea rows={6} value={value.description} onChange={(event) => set({ description: event.target.value })} maxLength={2000} required />
            </Field>
            <Field label="How they open" hint="The first thing they say in a new conversation.">
              <Textarea rows={2} value={value.greeting} onChange={(event) => set({ greeting: event.target.value })} maxLength={300} required />
            </Field>
            <Section title="Sharing">
              {team ? (
                <div className="px-4 py-3.5">
                  <label htmlFor="character-reach" className="mb-2 block text-body">Who can use them</label>
                  <Select id="character-reach" searchLabel="Find who" groups={[{ options: REACH.map((reach) => ({ value: reach, label: reachWords(reach, team.name) })) }]} value={value.visibility === "public" ? "instance" : value.shared ? "workspace" : "me"} onValueChange={(reach) => set({ visibility: reach === "instance" ? "public" : "private", shared: reach === "workspace" })} />
                </div>
              ) : (
                <Row label="Share with everyone on this instance" hint="Off keeps the character private to you.">
                  <Switch checked={value.visibility === "public"} onCheckedChange={(checked) => set({ visibility: checked ? "public" : "private" })} aria-label="Share with everyone" />
                </Row>
              )}
              {matureAllowed ? (
                <Row label="For adults only" hint="Hidden from anyone who hasn't switched adult content on.">
                  <Switch checked={value.mature} onCheckedChange={(mature) => set({ mature })} aria-label="For adults only" />
                </Row>
              ) : null}
            </Section>
            {error ? <p role="alert" className="text-body text-destructive">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" size="lg" disabled={!valid || saving}>
                {saving ? "Saving…" : editing ? "Save changes" : "Create character"}
              </Button>
              {editing && cancelHref ? <Button asChild size="lg"><Link href={cancelHref}>Cancel</Link></Button> : null}
            </div>
            {written && waiting ? <p className="-mt-2 text-caption text-muted-foreground">{waiting}</p> : null}
          </form>
          {/* Beside the form where there is room for both. It stays in view while the form scrolls. */}
          <CharacterPreview
            name={value.name.trim()}
            tagline={value.tagline.trim()}
            greeting={value.greeting.trim()}
            mature={value.mature}
            shared={value.visibility === "public" || value.shared}
            image={slots[0]?.image}
            written={[value.name, value.tagline, value.look, value.description, value.greeting].filter((words) => words.trim() !== "").length / 5}
            className="sticky top-[calc(var(--page-bar)+24px)] hidden w-[300px] shrink-0 @min-[820px]:block"
          />
        </div>
      </div>
    </Page>
  );
}
