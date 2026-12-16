/** What running a model or service gives back, as far as its name says. */
export type Makes = "video" | "image" | "audio" | "text" | "other";

/** In order: what reads media and reports back is named for the media it reads, so it is told apart first. */
const RULES: ReadonlyArray<[Makes, RegExp]> = [
  ["text", /-to-text$|-text$|understanding|transcription|translation|-metadata$|-asr$|-omni(-|$)|^chat$|^ffprobe-/],
  ["audio", /-to-(speech|music|audio)$|^music$|-tts(-|$)|-loudnorm$/],
  ["video", /-to-video$|[a-z]2v(-|$)|^live-|-live$|-publish(-|$)|transcode|^ffmpeg-(?!extract-frame)|avatar/],
  ["image", /-to-image$|^image-edit$|[a-z]2i(-|$)|-extract-frame$/],
];

/** Discovery gives an app's name and nothing about what it returns, so this is read from the name and is only ever for show. */
export function makes(app: string): Makes {
  const name = app.slice(app.lastIndexOf("/") + 1);
  return RULES.find(([, test]) => test.test(name))?.[0] ?? "other";
}
