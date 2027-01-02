# Characters that are kept

Approved on 5 December 2026, C1 to C16 as recommended. What is built is recorded at the end.

## Why

On an instance that runs on the network, characters are still sample data. `listCharacters`, `getCharacter`
and `createCharacter` are mocks that keep a character in one process's memory, so a character a person makes
is gone at the next deploy and was never on their other devices. A cast character also does nothing to a real
generation. This plan makes a character a record the instance keeps, with pictures in the instance's storage,
and makes casting one change what a model is asked for.

## 1. What is true today

### 1.1 What a character is in the product

Read from `packages/api-client/src/types.ts`, the mock in `packages/api-client/src/mock/characters.ts`, the
web screens in `packages/user-app/src/characters` and both phone apps.

- A character has a name, one line about them, a description ("how they look, move and speak, and what they
  care about"), how they open a conversation, whether it is shared with everyone on the instance, and
  whether it is for adults only.
- It is addressed by a slug made from its name. The slug is in the page address and in every API call.
- **A person cannot give a character a picture.** Only the six sample characters have a portrait, a static
  file in `apps/web/public/characters`. A made character shows coloured artwork with its initial.
- **There is no voice.** Nothing in the type, the form or the mock.
- **There is no edit, rename or delete.** `docs/route-map.md` lists `/characters/[slug]/edit` and it was never
  built. The API has `list_characters`, `get_character` and `create_character` only.
- `author` is the maker's display name (`user.name`). `rating` and `chats` are invented numbers.
- Reports, blocks and takedowns are real and in Postgres (`character_reports`, `character_blocks`,
  `hidden_characters`). They refer to a character by slug and to its maker by the `author` text.
- A character is used in one place, the composer on Home and in Chat. Casting sends `character_slug` with
  the message. Since 27 December 2026 a character with a portrait is put in a scene from their page, in Create,
  where the shot starts from that portrait (decision 334). It needs no `character_slug`: the portrait is the
  request's `first_frame`. C9 below had ruled that out, and still holds for chat.
- "Start chatting" opens an ordinary conversation, since conversations have no in-character mode. Calls are
  mocked and wait for engine sessions (R2).

### 1.2 How a character enters a generation today

- **In mock-only mode** the agent writes a shot prompt that names the character and starts the shot from
  their portrait as the first frame of `image-to-video`.
- **On the network, it doesn't.** The agent starts every job with `live.create(request, [])`, and
  `generation/live.ts` refuses any request that carries an input file ("That can't be made here yet").
  Input files on the live path were planned in `docs/generation.md` section 5 and are not built. The cast
  character's name reaches the language model as "(with the character Mara)" and nothing else does.

### 1.3 The network

Read from the Railway instance's public `GET /api/v1/offerings` on 5 December 2026. 216 offerings, read-only,
no job was run.

- 175 of them are the control center's `storyboard/fal-*` session apps. The instance has wired a few of
  them (`SESSION_MODELS` in `generation/session.ts`, among them `fal-flux-schnell` and
  `fal-grok-imagine-lite-t2v`), all taking words only. A session model is added only once its model id is confirmed in a paid
  session (`docs/generation.md`, section 17).
- By their names, these take pictures. What each really takes is not published by its runner (R12), so the
  list is a set of candidates and not a finding.

| What | Apps on offer | Wholesale price a job |
| --- | --- | --- |
| A picture from a picture and words | `image-edit` (a single request app, one runner), `storyboard/fal-kontext-edit`, `fal-grok-imagine-edit`, `fal-flux-3-image-edit`, `fal-grok-image-2-edit`, `fal-bernini-r-ref-edit`, `fal-ip-adapter-face` and others | $0.02 to $0.22 |
| A video that starts from a picture | `storyboard/fal-grok-imagine-lite-i2v`, `fal-ltx-i2v`, `fal-seedance-i2v`, `fal-kling-o3-i2v` and about fifteen more | $0.02 and up |
| A video that follows reference pictures | `storyboard/fal-ltx-q-ref2v`, `fal-minimax-h3-ref2v`, `fal-pixverse-ref2v`, `fal-bernini-r-ref2v`, `fal-grok-imagine-video-ref2v`, `fal-kling-o3-ref2v`, `fal-seedance-mini-ref2v`, `fal-seedance-25-ref2v` | $0.05 to $0.88 |
| Speech from words | `storyboard/fal-chatterbox-tts`, `fal-eleven-v4-tts`, `fal-grok-tts` and four more | under $0.0001 |

- No app on the network takes a character as such. A character reaches a model as pictures, as words, or
  as both.

### 1.4 What the instance already has

- Its own Postgres, with numbered migrations in `packages/db/migrations` (the last is `0015`).
- Its own object storage behind `ObjectStorage` (`docs/media-storage.md`). On Railway that is a private
  bucket reached through the app. Uploads take three steps (`request_upload`, a PUT, `complete_upload`) and
  each stored file has a row in `media_files`.
- The rule from 4 December 2026 that names and emails stay in the identity provider. The database refers to
  a person by an opaque id.
- No workspaces on the live instance. Clearinghouse Batteries reports `features.workspaces: false`.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| C1 | Where does a character's record live? | In the instance's Postgres, a new `characters` table behind a `CharacterStore` in the API client. Postgres in the app, memory in `MOCK_ONLY` and in the package's tests, as generations and API keys are done. It holds the character's own words and its owner's opaque id. No name or email of a person. |
| C2 | Where do its pictures live? | In the instance's storage, through the upload steps that exist. Each picture is a `media_files` row with a new `source`, `character`, so it stays out of the library. A self-hoster sets up nothing new. Every way of running the instance already has storage. |
| C3 | What does a character gain? | Up to four pictures, the first of which is the portrait. And one new field, "How they look", up to 400 characters, which is what a model is told when it draws them. The description stays for who they are. No voice in this work (section 9). |
| C4 | Who owns a character, and can a workspace share one? | The person who made it. `workspace_id` says where it was made and `shared` whether everyone there may use it, once a live instance has workspaces (`docs/workspaces.md`, section 11.11). Mock-only mode keeps today's behaviour, where a private character made in a workspace is the workspace's. |
| C5 | Can a character still be shared with everyone on the instance? | Yes, private by default, with reports and blocks as now. Other people are not shown who made it. `author` becomes empty on a live instance, because the only name the instance could show is the person's real one from the identity provider. The operator sees the maker in the Reports queue, read from the identity provider when the page is drawn. Blocking "everything by its author" works on the owner's id. |
| C6 | What happens to the six sample characters on a live instance? | They go, as other sample results did (G3). A live instance lists what its own people made. Mock-only mode keeps them. `rating` and `chats` become empty on a live instance, since nothing counts them, and `calls` is false until sessions exist. |
| C7 | Create, edit, rename, delete. | Add `updateCharacter` and `deleteCharacter`. The slug is set once, from the name and six random characters, so a rename keeps every link and a slug never shows that another person used the name. Deleting removes the record and its pictures at once and asks first. What was made with the character stays in the library. |
| C8 | Suspension and account deletion. | A suspended person's characters are kept. The shared ones are hidden from everyone else until the person is resumed, the way their API keys are held (A5). Deleting an account deletes every character and picture of that person, in the same step that deletes their uploads. Open reports about them stay, without the maker. |
| C9 | How does a character enter a generation? | `character_slug` on `create_generation`, as messages already carry it. The server works out the rest. "How they look" always goes into the prompt. Their pictures go as references when the chosen model takes references. They are not used as a first frame, because a shot that starts on a portrait is a portrait that moves, not the character in a scene. |
| C10 | What about a model that cannot take references? | It still runs, on words alone, and the composer says so before anything is spent. "This model can't follow pictures. Mara will be drawn from her description and may look different." It is not refused, since most models on the network are of this kind. |
| C11 | Which models take the pictures first? | One picture model and one video model, each confirmed in a paid session before it is wired, as section 17 of the generation plan requires. First picks are `storyboard/fal-kontext-edit` ($0.04) and `storyboard/fal-ltx-q-ref2v` ($0.05), to be checked against the model host's published schema before any paid test. This also needs input files on the live path, which is built in the same slice (section 5). |
| C12 | The studio and the agent. | The studio composer gets the same cast control Home has, shown as a "With Mara" chip. The agent keeps its cast picker and passes the character to the generation it starts. Both go through the one server path of C9. |
| C13 | Limits. | 50 characters a person. Four pictures a character, each JPEG, PNG or WebP up to 20 MB, the limits uploads already have. Name 40, one line 80, description 2,000, opening 300, look 400. Operator settings are not added for these yet. |
| C14 | Pictures of real people. | Section 7. In short, adding a picture needs a tick that says the person has the right to use it and that anyone shown agreed. A shared character can carry only pictures made on this instance, never an uploaded photo. A character for adults only carries no pictures at all. No automated check of what a picture shows. |
| C15 | The public API. | Section 6. Two new operations, `update_character` and `delete_character`, and new fields on the three that exist. A person's API key may use all five. Report and block stay refused to keys (A3). |
| C16 | Paid testing. | Slices 1 and 2 need none beyond one picture (about $0.001) to see a character's look reach a real job. Slices 3 and 4 need paid sessions to confirm two models and check the result. The proposal is up to $2.00 wholesale in total from the owner's own account, asked for again when each slice is ready. |

## 3. What is stored

A new table, `characters` (migration `0016_characters`, renumbered if the usage work lands a migration first).

| Column | What it holds |
| --- | --- |
| `id` | The character's id. Never shown |
| `slug` | The public handle, unique on the instance. `mara-k3f9q2` |
| `owner_id`, `workspace_id` | Whose it is, as opaque ids. `workspace_id` is where it was made, and empty without workspaces. `shared` is whether everyone there may use it |
| `name`, `tagline`, `description`, `greeting`, `look` | The character's words |
| `visibility` | `private` or `public` |
| `mature` | For adults only |
| `picture_ids` | The `media_files` ids of its pictures, in order. The first is the portrait |
| `rights_confirmed_at` | When the owner ticked the box of C14. Empty with no pictures |
| `held_at` | Set while the owner is suspended |
| `created_at`, `updated_at` | Times |

Indexes on `owner_id` and on (`visibility`, `created_at`).

`media_files` gains `character` as a `source`. A character's picture is read at `/api/media/{id}` like any
other file. The route answers for a private character's picture only to its owner, and for a shared
character's picture to anyone who may see the character.

`character_blocks` gains `author_id`, the blocked maker's opaque id. The `author` text column stays for the
sample characters in mock-only mode.

Nothing is added to `generations`. The request it already keeps carries `character_slug`, and the character's
name as it was, so a tile still says "With Mara" after Mara is renamed or deleted.

The table holds what a person wrote about a character, which is their content, as a conversation or a prompt
is. It holds no name, email or handle of a person.

## 4. What changes in the API client

| Function | Today | After |
| --- | --- | --- |
| `listCharacters`, `getCharacter`, `createCharacter` | Mock | Instance-owned store, as conversations are. Postgres on a live instance, memory in `MOCK_ONLY` |
| `updateCharacter`, `deleteCharacter` (new) | | The same |
| `requestUpload` | Adds to the library | Takes `purpose: "character"`, which keeps the file out of the library |
| `createGeneration` | Refuses input files on a live instance | Takes `character_slug`. Hands the model signed addresses for the pictures when it takes references |
| `createConversation`, `sendMessage` | Carry `character_slug`, unused on a live instance | The agent's picture and video jobs pass it on |
| `deleteAccount` | Forgets generations and uploads | Also deletes the person's characters and their pictures |
| `startCall`, `endCall` | Mock | Unchanged |

The rules (limits, who may see what, the slug, what C14 refuses) are written once in the API client and
tested there against a memory store. The Postgres store is tested against the same contract, as
`apps/web/lib/generations/store.contract.test.ts` does.

## 5. Using a character in a generation

1. The request names a character by slug. The server reads it and refuses one the caller may not see.
2. The prompt sent to the model is the scene with the character's look in front of it. In the studio that
   is plain joining. In chat the language model already writes the shot prompt, and it is given the look.
3. If the app's entry in the profile table says it takes references, each picture is handed over as a signed
   GET address from the instance's storage, in the field that model names. For a session model the address
   is signed when the request is sent, after the session has opened, so it needs to live for minutes and not
   for the queue's hour.
4. Otherwise the job goes with words only, and the generation records that it did.

Input files on the live path are built here for references only. First frames, last frames and sources for
the studio's other modes use the same code and are wired when a model for them is confirmed.

Three things to know.

- **The pictures leave the instance.** A reference picture's address is given to the runner, and for the
  control center's apps to the model host behind it. The address works for a few minutes. The privacy page
  (`get_privacy`) should say this, and the form says it where a picture is added.
- **The address must be reachable from the network.** On Railway and in the Compose bundle the address is on
  the instance. A development machine is not reachable and refuses such a job with `inputs_unreachable`
  before it is sent, as the generation plan already says.
- **Q32 and Q33 are still open with Mike.** How long an address must stay valid, whether it may redirect, and
  how the app learns which field an offering wants. Until they are answered the field is written down per
  confirmed model, in the same place its model id is.

## 6. The public API

| Operation | Change |
| --- | --- |
| `list_characters` `GET /characters` | Each character has `look`, `pictures` (ids and addresses, the portrait first) and `can_edit`. `author`, `rating` and `chats` may be empty |
| `get_character` `GET /characters/{slug}` | The same |
| `create_character` `POST /characters` | Takes `look`, `picture_ids` and `rights_confirmed` |
| `update_character` `PATCH /characters/{slug}` (new) | Any of the fields. Only the owner |
| `delete_character` `DELETE /characters/{slug}` (new) | Only the owner. Not offered as an MCP tool, like `delete_account` |
| `request_upload` `POST /uploads` | Takes `purpose`, `library` by default or `character` |
| `create_generation` `POST /generations` | Takes `character_slug` |

The operations are added to `apps/web/lib/public-api/operations.ts` first, each with its `output`, then
`corepack pnpm mobile:generate`. No generated file is edited by hand. A phone app built before this keeps
working, since every change adds a field or an operation.

## 7. Pictures of real people

A reference picture is how a model is told to draw a particular face, so this is where the feature can hurt
someone who never agreed to it. The instance has no way to look inside a picture, and adding a service that
does would be another provider for every self-hoster to set up. So the rules are about who may use a
picture and what it may be used for.

- **A tick before the first picture.** "I have the right to use these pictures, and anyone shown in them
  has agreed." Kept as a time on the record. Without it the pictures are refused.
- **An uploaded photo stays private.** A shared character can carry only pictures made on this instance,
  picked from the owner's library. Sharing a character that has an uploaded photo is refused with a line
  that says why. So a photo of a real person can only ever be used by the person who uploaded it.
- **No pictures on a character for adults only.** In either direction. Marking a character with pictures as
  for adults only is refused.
- **Reports.** "Pretends to be a real person" is already a reason. Taking a character down also stops it
  being cast, by anyone but its owner, from that moment.
- **Operators.** The Reports queue links to the shared character, which the operator can see like anyone.
  An operator never sees a private character or its pictures, as they never see what a job made (G12).
- **Not done.** No face matching, no check for a child's face, no check against public figures. This is
  said plainly in section 11, and an operator who needs more should keep sharing off (`content.characters`
  turns the whole feature off today, and a switch for sharing alone can follow if wanted).

The stores' rules for an app where people share what they make were read for `docs/mobile/plan.md` section
12 and are met by reports, blocks and takedowns. They are checked again at submission.

## 8. What the screens show

The web first, then iOS, then Android from the same spec.

- **Characters.** Yours, then Shared by others, as now. On a live instance with nothing shared yet, the
  second list is one quiet line, "Nobody has shared a character here yet." With none of your own, the dashed
  "Make your first character" card stays.
- **A character's page.** The portrait, or the artwork with an initial when there is none. On your own, Edit
  and Delete in the page's ⋯ menu, where Report and Block sit on someone else's.
- **New and Edit, one form.** Pictures first, as a row of four slots in the style of the studio's input slots
  (decision 142), each opening the tray with the device and the library. Then the name, the one line, "How
  they look", "Who they are" and "How they open". The tick of C14 appears with the first picture.
- **Delete.** Asked once in a sheet. "Mara and her pictures go. What you made with her stays in your
  library. This can't be undone."
- **Casting.** The composer's chip "With Mara", on Home, in Chat and in the studio. Under it, when the chosen
  model can't follow pictures, the line of C10.
- **States.** Lists and the page have a skeleton while loading and a line with Try again when a read fails.
  A picture that fails to upload stays in its slot with Retry and doesn't block saving the rest. Over the
  limit of 50, New is replaced by a line that says so. A character that was deleted or taken down while
  cast leaves the composer with "That character isn't available any more" and nothing is sent.

Each new decision is logged in `docs/design-proposals.md`, with screenshots in dark, light and at mobile
width reviewed against `docs/design-brief.md`.

## 9. Voice, calls and talking in character

Not in this work.

- **Voice.** The network lists seven speech apps, none confirmed, and nothing in the product speaks yet. A
  voice belongs with whichever comes first of narration in a film or character calls.
- **Calls.** Wait for engine sessions (R2).
- **Talking in character.** "Start chatting" still opens an ordinary conversation. Giving the agent a
  character's description as its own voice is a small change to the agent and a separate one.

## 10. Mock-only mode

Unchanged in what it shows. The six sample characters, their ratings, a character made in a workspace. The
new fields and the two new functions work there against the memory store, and nothing made up goes into the
database. A picture added in mock-only mode is a real file in storage, as every upload is (M9).

## 11. What this does not do

- Look inside a picture, as section 7 says.
- Train or tune anything on a character's pictures. A character is pictures and words handed to a model each
  time, so how alike two shots look depends on the model.
- Let an operator feature or seed characters for a live instance.
- Count chats or ratings.
- Voice, calls or in-character conversation (section 9).

## 12. Tests

- The rules against a memory store. Limits, the slug, who sees what, what suspension hides, what deletion
  removes, each refusal of section 7.
- The Postgres store against the same contract.
- Each operation, with a session, a phone's session and an API key.
- Moderation with owner ids. A block hides the maker's other characters, a takedown stops casting.
- The generation path. The look in the prompt, references handed to a model that takes them, words only to
  one that doesn't, an unreachable address refused, against a fake engine and session.
- The web's main flow in mock-only mode. Make, edit, cast, delete.
- iOS and Android unit tests for the models behind the new screens.

## 13. Slices

One pull request each. Slices 1 and 2 stay out of the generation store, which the usage plan
(`docs/usage.md`) is expected to change. Slice 3 is the first that touches generation code and is
rebased on whatever that work has merged by then.

| # | Slice | A person can then |
| --- | --- | --- |
| 1 | The table, the store, the five functions and operations, edit and delete on the web, suspension and deletion, moderation by owner id, the look in the prompt of a cast generation | Make a character on the live instance, find it after signing out and in, and cast it in a picture drawn from its description |
| 2 | Pictures. The upload purpose, the slots in the form, the portrait everywhere, the rules of section 7 | Give a character a face that shows on every device |
| 3 | Input files on the live path, one confirmed picture model that takes references, the cast control in the studio | Get a picture of the character that follows their pictures |
| 4 | One confirmed video model that takes references, from the studio and the agent | Get a video of them |
| 5 | iOS, then Android. Edit, delete, pictures, the studio's cast control | Do all of it on a phone |

`docs/data-sources.md` and `docs/ui-actions.md` are brought up to date in each slice.

## 14. For Mike and John

To be added to `docs/engine-requests.md` when this is approved.

- Q32 and Q33 gain a line. Characters are now a second thing waiting on how a job takes input files and on
  how an offering says it takes references.
- A new request for the control center (with R12). Each runner should say whether it takes reference
  pictures, how many, and in which field. Until then the instance keeps that per model by hand, after a paid
  session.
- A question. Is a capability for a kept subject planned, where a runner is given a character's pictures
  once and asked for them by id afterwards? If it is, pictures would not need to leave the instance on every
  job.

## Built so far

**Slice 1, the record (5 December 2026).**

- The `characters` table (migration `0016_characters`), `CharacterStore` with a Postgres and a memory
  implementation held to one contract, and the rules in `packages/api-client/src/characters.ts`.
- `listCharacters`, `getCharacter`, `createCharacter`, `updateCharacter` and `deleteCharacter` answer from the
  instance's store on an instance that is not mock-only, and from the sample cast in mock-only mode.
  `update_character` and `delete_character` are in the public API and generated for both phone apps.
- The web has Edit and Delete on a person's own character, the "How they look" field, and the empty and full
  states of the list (decisions 182 to 184 in `docs/design-proposals.md`).
- Suspending a person holds their characters and resuming releases them, from the web console and from
  `operator_set_user_status`. Deleting an account deletes its characters.
- Moderation follows a kept character's maker by id. A block hides everything else they made, the Reports
  queue names them from sign-in when it is read, and a deleted account's id is taken off both.
- A kept character cast in a conversation is drawn from how they look. The model decides between a picture
  and a video as for any message, and the look goes in front of what it wrote.

Different from the plan as approved.

- **`author`, `rating` and `chats` are an empty string and zeros, not absent.** A phone app built before this
  reads them as required values and would fail on a missing one. The web and both phone apps now leave out
  the "by" line when the author is empty.
- **No `can_edit`.** `mine` already says it.
- **The look is joined in code, after the language model has written the scene.** The model is not shown the
  look. That keeps the look word for word the same from shot to shot.
- **A character with no look is drawn from "Who they are",** cut to a look's length. A phone app can't set a
  look until slice 5, and a character made there should still be castable.
- **`character_slug` on `create_generation` waits for slice 3,** with the studio's cast control. In this
  slice a character is cast through a conversation.
- **Casting a character that is gone is refused with `not_available` (503) before the message is kept,** with
  "That character isn't available any more, so nothing was sent or made." The composer does not yet clear
  the chip by itself.
- **`picture_ids` and `rights_confirmed_at` were not in the table in slice 1.** They arrived with pictures in slice 2.

Checked.

- Tests for the rules, both stores, the five functions through the client, the operations, moderation by
  maker, and the agent's request to a fake engine with a cast character.
- On a local instance with its own database and no engine: a character was made through the API and the web,
  changed, shared, read by a guest, and was still there after the server was stopped and started.
- Not checked on the Railway instance, and no real job has been run with a cast character. Both wait for
  this slice to be merged and for the owner's go-ahead on one picture (C16).
- The phone apps were changed in three places each so an empty author reads properly. They were not built or
  run here, so CI is the check.

**Slice 2, pictures (5 December 2026).**

- `characters` gains `picture_ids` and `rights_confirmed_at` (migration `0017_character_pictures`). A
  character answers with `pictures`, the portrait first, and `image` is the portrait's address.
- `request_upload` takes `purpose: character`. The file is a `media_files` row with the source `character`,
  so it is in no library, and only a picture is taken.
- The rules of section 7 are in `allowedPictures` in `packages/api-client/src/characters.ts`, used by the
  kept store and by mock-only mode alike. At most four, each a picture of the person's own. The first needs
  `rights_confirmed`. A shared character takes only pictures made on the instance. A character for adults
  only takes none.
- A picture sent for a character is deleted from storage when the character drops it or is deleted. A
  library picture stays in the library, and deleting it from the library takes it off the character.
  Deleting an account deletes both kinds.
- `create_character` and `update_character` take `picture_ids` and `rights_confirmed`, and both phone clients
  were regenerated.
- The web form has the four slots and the tick (decisions 185 to 187). A portrait shows on the web and on
  both phones, which already drew `image`.

Different from the plan as approved.

- **A picture's address is its own permission,** as every file's is (`/api/media/{id}`). The route does not
  ask who is reading. A private character's picture ids are only ever given to its owner, and the ids are
  long and random. This follows the media route as it stands and is not the per-reader check section 3
  describes.
- **A library picture is named, not copied.** The character keeps the library item's id. That is why
  deleting the item takes it off the character.
- **A rule's refusal is a 409 with its own code,** and `too_many` stays one. Only a malformed request is a
  400.
- **A photo sent for a character and never saved is left in storage.** If the form is closed before saving,
  the file has no character and is in no library. It is deleted with the account. A sweep for these is not
  built.
- **Nothing is made from the form.** A portrait is a photo from the device or a picture already in the
  library. To draw one, make a picture in the studio first and pick it from the library.
- **No model is given the pictures yet.** Casting still sends the look in words. Slices 3 and 4 hand the
  pictures over.

Checked.

- Tests for each rule against real files in a memory store, the two columns in both character stores, the
  operations, and the same rules through mock-only mode.
- On a local instance with its own database and files on disk: a photo was sent from the form, the tick
  asked for, sharing refused with the reason, the character saved, and its portrait shown on its page and in
  the list. Not checked on the Railway instance.
- The phone apps changed in one line each, so a character with its own pictures is not described as starting
  from its portrait. They were not built or run here, so CI is the check.

**Slice 5, phones (5 December 2026).** Slices 3 and 4 are parked, so this came first.

- iOS, then Android. New and Edit are one form on each phone, with "How they look" and the four picture
  slots of the web (decisions 191 to 193). A slot opens a tray to upload from the phone with
  `purpose: character` or to pick from the library. The rights switch shows with the first picture.
- Your own character has a Private badge until it is shared, and Edit and Delete… in its menu. Delete asks
  first.
- A refusal from one of the section 7 rules is shown in its own words above the form.

Different from the plan as approved.

- **No cast control in the studio.** It waits for slice 3, which gives the studio a character to send.
  Casting from a phone is still through a conversation.
- **Pictures can't be reordered on a phone.** Removing the portrait makes the next one the portrait. Dragging
  stays on the web.
- **On Android Edit is its own screen,** as New already was. On iOS both are sheets.
- **A character for adults only is still not listed on phones,** so it can't be edited there.

Checked.

- Unit tests for the draft on both phones: the first picture asks for the right to use it, slots fill up to
  four, and editing a character that has pictures doesn't ask again.
- Against a mock-only instance, on the iOS simulator and an Android emulator: a photo uploaded from the
  phone, a picture picked from the library, a character created with the switch on, edited, and deleted.
  Screenshots in `docs/screenshots/mobile/`. Not checked against the Railway instance.

## Sources

- `docs/brief.md`, `docs/database.md`, `docs/media-storage.md`, `docs/generation.md`, `docs/api-keys.md`,
  `docs/workspaces.md`, `docs/mobile/plan.md` section 12, `docs/design-proposals.md` decisions 41 to 56
  and 142.
- `packages/api-client/src/mock/characters.ts`, `types.ts`, `index.ts`, `generation/live.ts`,
  `generation/session.ts`, `apps/web/lib/moderation`, `apps/web/lib/public-api/operations.ts`,
  `packages/user-app/src/characters`, `packages/db/src/schema.ts`.
- The Railway instance's public `GET /api/v1/offerings`, read on 5 December 2026.
