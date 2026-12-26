# UI actions and their API functions

Every action a user can take maps to an API client function. Client-only actions (changing a draft, opening
a popover, switching theme) change local state and are not listed.

The **Mobile** column says where the native apps stand on each action (`docs/mobile/plan.md`). The apps reach
every function through the instance's `/api/v1`, so an action is only possible on mobile once its operation is
in `apps/web/lib/public-api/operations.ts`.

| Screen | Action | API function | Mobile |
|--------|--------|--------------|--------|
| Home | Load capability list for the picker | `listOfferings` | Not on mobile: the agent picks; casting reads `list_capability_labels` to know image to video is on offer |
| Home | Load starting points | `listPromptStarters` | Built (iOS sample) |
| (none yet) | Load example gallery: off Home on every client (decision 105), kept for a planned discovery view | `listShowcase` | Not on mobile (decisions 102 and 104) |
| Home, Chat, Create | Open a composer at the person's default shape and length, with their choice of what Enter does | `getPreferences` | Built (`docs/preferences.md`, slice 4): read on signing in, on coming to the front and on leaving Settings. Enter sends is a web setting, since a phone's Return key adds a line |
| Home | Send a request | `createConversation` | Built (iOS sample) |
| Home, Chat | Upload a photo or video from the device and attach it (the plus button; the file goes to the library first) | `requestUpload`, the file straight to the signed address it answers with, then `completeUpload` | Built on iOS and Android (decision 106): the system photo picker |
| Home | Attach or cast as a guest (the buttons are shown; using one asks to sign in) | none until signed in | Built on iOS and Android |
| Home | Start from a starting point (its name is sent and the agent asks for the rest) | `createConversation` | Built on iOS and Android (decisions 103 and 104) |
| Shell | List recent conversations (open sidebar) | `listConversations` | Built (slice 2): History, from Home, with search by title. It lists the instance's conversations and the phone's together |
| Chat | Open a conversation | `getConversation`; on the web, this browser's copy (IndexedDB) laid over it, or alone when the instance has forgotten it | Built (iOS sample); from History by its id in slice 2. iOS and Android read the phone's own copy first and lay the instance's over it, by the web's rules, and open one the instance has forgotten from the phone alone (plan §20). One that is nowhere says so, with New conversation |
| Chat, Home | Have the agent keep in mind what was said in earlier conversations. Nothing is pressed: memories are written as the third, sixth and ninth reply land, and what fits is sent with each message | `extractMemories` after every third reply, `embedTexts` for each new memory and for a message when a kept memory has a vector (made by the instance, not the engine), then `createConversation` or `sendMessage` with `memories`. The memories are kept in the browser (`livepeer-memory`), with no API function | Not built. After the web (`docs/memory.md`, slices 5 and 6) |
| Settings ▸ Memory | Switch memory on or off, and whether new memories are written | `updatePreferences` (`memory`, `makeMemories`) | Not built (`docs/memory.md`, slices 5 and 6) |
| Settings ▸ Memory | Read what this browser remembers | None. Read from the browser (`livepeer-memory`). `getPreferences` for the two switches, and `listAgentModels` with `listOfferings` to say whether the agent can answer | Not built |
| Settings ▸ Memory | Add a memory, or change what one says | `embedTexts` for its vector. The memory itself is written to the browser, with no API function | Not built |
| Settings ▸ Memory | Delete a memory, or all of them | None. Deleted from the browser. The instance holds nothing to delete | Not built |
| Settings ▸ Memory | Export memories to a file, or import them from one | None for export: the file is made in the browser and never passes through the instance. Import uses `embedTexts`, sixteen at a time, to make the new memories findable by meaning | Not built |
| Chat | See which memories went with a reply, and that a first memory was made | None. Noted in the browser when the message is sent (`livepeer-memory`, `sent`). The instance keeps no record of it | Not built |
| Chat | Carry on a conversation the instance has forgotten | `sendMessage` with `history` from the browser's copy | iOS and Android: every message carries the recent history from the phone's copy (`send_message` with `history`) |
| Chat | Send a follow-up | `sendMessage` | Built (iOS sample) |
| Chat | Follow the agent's steps | `getConversation` | Built (iOS sample) |
| Chat | Follow a shot rendering | `getGeneration` | Built (iOS sample) |
| Chat, Home | Ask a question and get an answer in words | `createConversation` / `sendMessage` (the agent's model chooses to reply) | Built: the reply is the agent message's text |
| Chat, Home | Ask for a picture | `createConversation` / `sendMessage` (the agent's model chooses a picture and writes its prompt), then `getGeneration` | Built: the picture shows in a tile that a screen reader calls "Picture" (a video is still "Shot") |
| Chat | Answer the agent's question (what to show, picture or video) | `sendMessage` | Built: a question is a plain message |
| Chat | Open a shot in Create | Navigation with the shot's prompt; `getGeneration` in Create from slice (c). | Built (slice 3) |
| Sign-in | Choose a method (Google, Apple, Discord, wallet, email, passkey), sign out | Auth provider (`authorizationUrl` with the method, `exchange`); see `apps/web/lib/auth`. On mobile: the same flow in the system auth session, then `create_device_session`; sign out is `end_device_session`. Wallet and Coinbase aren't offered on phones yet (engine question Q12). | Built (slice 1) |
| Sign-in | Get an engine key of one's own, without doing anything (first sign-in opens the builder account, later ones reuse the key) | `createBuilderAccess().keyFor` (`provisionAllocation`, `issueKey`), from `/auth/callback` | Built: the key is sealed into the device session, never sent to the phone |
| Shell (mobile) | Open the account tray: name, email, credits | `get_me` (session identity and `getCreditBalance`) | Built (slice 1) |
| Shell (mobile) | Choose the theme (system, dark, light) | Kept on the device; no API function | Built (slice 1) |
| History (mobile) | Delete a conversation (swipe, then confirm); the phone's copy goes too, and all of them go at sign-out | `deleteConversation` (`delete_conversation`) | Built (slice 2) |
| Connect | See how to connect an agent, and copy a command, an address or something to ask for | Client only: the steps are in `packages/user-app/src/connect/setups.ts`, and what can be asked for follows `listOfferings` | Not on mobile |
| Connect | Copy one line that has an agent set itself up, and open the guide it reads | Client only: `setupLine` and `/skill.md`, both from `packages/user-app/src/connect/skill.ts` | Not on mobile |
| Connect | List the agents connected to the account | `list_agents` (`agentConnections().list`) | Not on mobile |
| Connect | Set the most an agent may spend in a month, or no limit | `set_agent_limit` (`agentConnections().setLimit`); on the web `setAgentLimitAction` | Not on mobile |
| Connect | Disconnect one | `disconnect_agent` (`agentConnections().revoke`); on the web `disconnectAgentAction` | Not on mobile |
| Connect · Approve | Let an agent in with a monthly spending limit, or cancel | `agentConnections().approve`, from `/api/oauth/approve` (`docs/agents.md`) | Not on mobile |
| Settings · Devices | List the browsers signed in on the web, sign one out, or sign out everywhere but this browser. The tab is on every instance | `list_browser_sessions`, `revoke_browser_session`, `revoke_other_browser_sessions` (browser sessions, `apps/web/lib/browser-sessions`); on the web `revokeBrowserAction`, `revokeOtherBrowsersAction` | Not on mobile |
| Settings · Devices | List signed-in phones and tablets, sign one out. Shown where the instance serves the app on phones | `list_devices`, `revoke_device` (device sessions, `apps/web/lib/devices`); on the web `revokeDeviceAction` | Built (slice 6); this phone signs out from the account tray instead |
| Shell | Show credit balance | `getCreditBalance` | Built (slice 1): the account tray, through `get_me` |
| Create (video, image, audio) | Load capabilities for the medium and mode | `listOfferings` | Built (slice 3): `list_studio_mediums`, the web's mediums resolved against the network, less what the operator withdrew |
| Create | Generate (once per variant) | `createGeneration`, priced first with `quote_generation` | Built (slice 3) |
| Create | Follow a render, and go on following it from any other Studio page: a mark beside Create, then "Your shot is ready", which opens it | `getGeneration`; on the web at `/studio/generations/[id]`, since a server action belongs to the page it was called from | Built (slice 3) |
| Create, Chat | Download a picture or a video | `getMediaUrl`, at the generation's `image` or `video` | iOS and Android (4 December). Save on a finished tile puts the file in the phone's photos, with no operation of its own, since the address is its own permission |
| Create, Chat, Library | Play a video | `getMediaUrl`, at the generation's or the item's `video` | iOS and Android (4 December). Played in place on a tile and in the library tray, from the same address |
| Create, Chat | Cancel a generation that is still waiting | `cancelGeneration` | iOS and Android (`cancel_generation`) |
| Create | Try a failed generation again | `createGeneration`, with the same request as a new job | iOS and Android |
| Create | Find work started before Create was opened | `listGenerations` with `open` | iOS and Android (`list_generations`) |
| Create | Add an input to a mode that takes one (a first or last frame, up to three references, a source to edit with one guide), from the library or from this device | `listMedia` for the tray; a file from the device goes through `requestUpload`, straight to the signed address, then `completeUpload`; `createGeneration` sends each by library id as `first_frame`, `last_frame`, `references` or `source` | Built on iOS and Android (plan §21, decision 142): a row of slot tiles above the prompt, each opening a tray with the system photo picker and the library; `search_library`, `request_upload`, `complete_upload`, then `create_generation` with the ids |
| Create | Improve prompt, open in chat | Not built; `enhancePrompt`, `createConversation`. There is no button for either | Not on mobile |
| Create | See what was made before, and open one in Library | `listMedia`; opening is `/studio/library?item=` | Not on mobile |
| Library | List, search by content, filter by type | `listMedia` | Built (slice 4) |
| Library | Look at one, and go to the ones beside it | Client only: the items `listMedia` answered with, and `getMediaUrl` for a video | Opens in a tray on phones, without going to the next |
| Library | Download | Navigation to the item's `video` or `image` | Not on mobile |
| Library | Delete | `deleteMedia` | Built (slice 4) |
| Create, Chat, Library | Report a picture, video or audio clip made here, with a reason | `report_result`, which apps and agents call too, and `get_result_report`, which is theirs alone (instance-owned, `apps/web/lib/moderation`); on the web `reportResultAction` | iOS and Android: a flag on a finished tile in Create and Chat, and in a library item's tray (`Features/Reporting`, `reporting/`). A person with 20 open is told so in the sheet, here and for a reply |
| Chat | Copy a finished reply, or share its words | Client only: the clipboard, and the device's own share sheet. Share isn't shown in a browser that has none | iOS and Android: the same two beside the flag, for a guest too |
| Chat | Report one of the agent's replies, with a reason | `report_reply` (instance-owned, `apps/web/lib/moderation`); on the web `reportReplyAction` | iOS and Android: a flag under a finished reply |
| Library | Open in Create | Navigation with the item's prompt | Built (slice 4) |
| Library | Ask about it | `createConversation` with the item in `attachment_ids` | Built (slice 4) |
| Library | Convert or export | Opens the playground on it → `runCapability`. An app asks which capabilities with `list_capabilities` (`place=library`) | Not on phones: it opens the API pages, which stay on the web |
| Characters | List mine and shared, search | `listCharacters` (shared ones open to guests; nothing for adults only, taken down or blocked) | Built (slice 5) |
| Characters | Open one | `getCharacter` | Built (slice 5) |
| Characters | Create | `createCharacter` | Built (slice 5); always private-or-shared, never for adults only, on phones |
| Characters | Edit one of your own, rename it, share it or make it private | `updateCharacter` (`update_character`) | Built: Edit in the character's menu opens the same form as New, a sheet on iOS and its own screen on Android |
| Characters | Delete one of your own, confirmed in a sheet | `deleteCharacter` (`delete_character`) | Built: Delete… in the character's menu, confirmed in an alert on iOS and a dialog on Android |
| Characters | Give a character up to four pictures in New and Edit, from this device or the library, and confirm the right to use them | A file from the device goes through `requestUpload` with `purpose: character`, then `completeUpload`; `listMedia` fills the tray; the ids and the tick are saved by `createCharacter` or `updateCharacter` (`picture_ids`, `rights_confirmed`) | Built: four slots at the top of New and Edit, each opening a tray with Upload from your photos and the library. The rights switch shows once there is a picture and the character had none |
| Characters | Remove a picture, or change which is the portrait | `updateCharacter` (`picture_ids`) | Built: the × on a slot removes it, and the next picture becomes the portrait. Dragging to reorder is on the web only |
| Characters | Start chatting | `createConversation` | Not on phones: conversations have no in-character mode yet, so the web's button starts an ordinary conversation (plan, slice 5) |
| Characters | Report a shared character, with a reason | `report_character` (instance-owned, `apps/web/lib/moderation`); on the web `reportCharacterAction` | Built (slice 5) |
| Characters | Block a shared character and its author | `block_character` (instance-owned); on the web `blockCharacterAction` | Built (slice 5) |
| Developers | List capabilities, each model once with its sizes under it; search, and narrow by type | `listOfferings` | Not on mobile |
| API · Models, Operator · Models | Open one model: what it does, its price, a call to copy, and a way to the Playground (navigation) | `listOfferings`, `listRunners` for the model behind it | Not on mobile |
| Operator · Models | See how often a model worked here, how long it took and who ran it | `getModelRecord` | Not on mobile |
| API · Playground | Run any other model (a paid job with the person's own key; not offered for apps that only open a session) | `runCapability` | Not on mobile |
| Developers | List, create, revoke keys. A new key is shown once. A revoked one stays listed for 30 days, and a suspended person's keys are marked | `listApiKeys`, `createApiKey`, `revokeApiKey` | Not on mobile |
| Settings | Change a preference, confirm age, switch adult content | `updatePreferences` | Built (slice 6): shape, length and asking before spending. A setting that doesn't exist or a value one can't take is refused (`invalid_preference`, `docs/preferences.md`). Adult content is shown, never switched: the API refuses it from a device session (`web_only`) |
| Settings | See plan, packs and balance | `getAccount`, `getCreditBalance` | Built (slice 6): balance and plan only; packs aren't shown, since nothing is bought on phones (plan §11, option A) |
| Settings | Add credits (a pack) | `buyCreditPack` | Not yet: purchasing is undecided |
| Settings | Add credits (an amount of their own, within the operator's limits) | `buyCredits` | Not yet: purchasing is undecided |
| Settings | Choose, switch or cancel a plan | `changePlan` | Not yet: purchasing is undecided |
| Settings | See usage | `getUsage` | Built (slice 6) |
| Account menu | See the accounts you can work in, with each balance, and invitations waiting | `listAccounts` | iOS and Android: the top of the account tray reads `list_accounts`, with a row for each invitation waiting (`docs/mobile/plan.md` §19) |
| Account menu | Switch between your personal account and a workspace | `listAccounts` (membership is checked, then the session is repointed: `switchAccountAction`) | iOS and Android: one tap in the account tray calls `switch_account`, which repoints the device session; the app returns to Home and reads everything again |
| Account menu | Create a workspace | `createWorkspace` | Not on mobile. The API has it: `create_workspace` |
| Every tab (phones) | See which account the app is working in | `get_me` (`account`: the current account, with the person's role) | iOS and Android: the account button is the workspace's mark in a workspace; Settings says "Working in Northlight Studio · Admin" |
| Settings · Workspace | See the workspace, its members with role and usage, and waiting invitations | `getWorkspace` | Not on mobile. The API has it: `get_workspace` |
| Settings · Workspace | Rename the workspace (owner, admin) | `renameWorkspace` | Not on mobile. The API has it: `rename_workspace` |
| Settings · Workspace | Invite by email with a role; resend an invitation (owner, admin) | `inviteMember` | Not on mobile. The API has it: `invite_member` |
| Settings · Workspace | Cancel an invitation (owner, admin) | `revokeInvitation` | Not on mobile. The API has it: `revoke_invitation` |
| Settings · Workspace | Copy an invitation's link | Client only: the link is built from the invitation `getWorkspace` returned | Not on mobile |
| Settings · Workspace | Change a member between admin and member (owner, admin) | `setMemberRole` | Not on mobile. The API has it: `set_member_role` |
| Settings · Workspace | Remove a member (owner, admin; never the owner) | `removeMember` | Not on mobile. The API has it: `remove_member` |
| Settings · Workspace | Make another member the owner (owner) | `transferOwnership` | Not on mobile. The API has it: `transfer_workspace` |
| Settings · Workspace | Leave the workspace (admin, member) | `leaveWorkspace` | Not on mobile. The API has it: `leave_workspace` |
| Join | Read an invitation from its link | `getInvitation` | Not on mobile |
| Join | Join, or decline | `acceptInvitation`, `declineInvitation` | iOS and Android: an invitation row in the account tray opens a tray with what joining means, Join and Decline (`accept_invitation`, `decline_invitation`, by the invitation's id). Joining starts working in the workspace |
| Settings · Usage | In a workspace: see usage by member and API key (owner, admin) | `getMemberUsage`; `getUsage` answers a member with their own entries only | iOS and Android: Usage shows the workspace's totals or the member's own (`get_usage`) and says which. By member stays on the web |
| Settings · Plan | In a workspace: see the plan and balance; only the owner buys credit or changes the plan | `getAccount`, `getCreditBalance`; `buyCreditPack`, `buyCredits`, `changePlan` refuse anyone else | iOS and Android: the workspace's balance and plan under its name (`get_account`, `get_me`), with whose they are to change. Nothing is bought on phones |
| Developers | In a workspace: keys are listed, made and revoked by its owner and admins | `listApiKeys`, `createApiKey`, `revokeApiKey` refuse a member | Not on mobile |
| Settings | Read who can see a job | `get_privacy` (`describePrivacy`); the web page draws it as a table from `privacyAccount`, in the same file | Built (slice 6) |
| Settings | Delete the account | `deleteAccount` (`delete_account`: also signs out every device and forgets the person's blocks); on the web `deleteAccountAction` | Built (slice 6) |
| Settings | Sign out | `POST /auth/sign-out`; on phones `end_device_session` from the account tray | Built (slice 1) |
| Chat, Home | Attach a video from the library | `listMedia`, then `createConversation` / `sendMessage` with `attachment_ids` | Built (slice 2) |
| Chat, Home | Know before sending that chat has nobody to answer | `listAgentModels`, `listOfferings` | iOS and Android (4 December): `get_chat_availability`, the web's own rule (`chatUnavailable`), asked when the composer loads and when the app comes back to the front |
| Chat, Home | Pick the model that runs the agent | `listAgentModels`, then `createConversation` / `sendMessage` with `agent_model` | Built (slice 2): `list_agent_model_menu`, the same rows as the web |
| Chat, Home | Put a character in a video (cast picker in the composer). On an instance that keeps characters they are drawn from how they look, in a picture or a video as the agent decides | `listCharacters` (own, then public; mature only if shown), then `createConversation` / `sendMessage` with `character_slug` | Built (slice 2); mature characters aren't listed on phones (section 12 of the plan) |
| Characters | Make a video with this character (opens Home with `?with=<slug>`) | `getCharacter`, then `createConversation` with `character_slug` | Built (slice 5): "Cast them in a scene" puts them in Home's composer |
| Chat | Summarise, find moments, ask about a video | `sendMessage` (the agent calls a video understanding capability) | Built (slice 2) |
| Chat | Open a found moment in Create | Navigation with the moment as the prompt | Built (slice 3) |
| Create · Live | Load looks and destinations | `listLiveLooks`, `listLiveDestinations` | Planned, after live sessions |
| Create · Live | Save a look | `saveLiveLook` | Planned, after live sessions |
| Create · Live | Add or remove a destination | `addLiveDestination`, `removeLiveDestination` | Planned, after live sessions |
| Create · Live | Go live, with recording on or off | `startLiveSession` | Planned, after live sessions |
| Create · Live | Change the look or prompt on air | `updateLiveSession` | Planned, after live sessions |
| Create · Live | Watch stream health | `getLiveHealth` | Planned, after live sessions |
| Create · Live | End the stream | `stopLiveSession` (a recorded session is saved to the library) | Planned, after live sessions |
| Characters | Call, end call | `startCall`, `endCall` | Planned, after live sessions |
| API · Playground | See what a picture or a video costs before it is run | `quoteGeneration` (`quoteInPlaygroundAction`) | Not on mobile |
| API · Playground | Know whether this is someone's first picture or video | `listGenerations` | Not on mobile |
| API · Playground | Make a picture or a video, and follow it until it is made, on other pages too | `createGeneration` (`makeInPlaygroundAction`), `getGeneration` (`/api/generations/{id}`) | Not on mobile |
| API · Playground | See what a run cost, once the engine has worked it out (asked by itself, for up to two minutes) | `getRunCost` (`getRunCostAction`) | Not on mobile |
| API | See your keys, or the team's with a role, and copy a call that works | `listApiKeys`, `listPeopleApiKeys`, `listOfferings` | Not on mobile |
| API | Copy the instance's API address | Client only: the address the page is served from, with `/api/v1` | Not on mobile |
| Developers | With no user app: see the credit balance on the first page, with a link to Usage | `getCreditBalance` | Not on mobile |
| Operator · Overview | See users, jobs, revenue, cost, margin, engine status | `getOverview`, `getEngineHealth`, `listJobs` | iOS and Android: Status reads `operator_status` (plan §18.8). iOS and Android stage 2: More ▸ Revenue and margin reads `operator_overview` (today, and a bar a day), and More ▸ System reads `operator_health`. |
| Operator · Users | List users with email, budget, spent, remaining, plan | `provider.identity.listUsers`, `listActors`, `provider.budgets.getAllocation`, `provider.plans.getUserPlan` | iOS and Android: Users, searched on the instance by name or id (`operator_list_users` with `query`): name, standing, last seen, ids. Email, budget and plan aren't in that answer and aren't shown. |
| Operator · Users | Search as you type by any part of a name or email, or by an id (`?q=`) | `peopleDirectory().list({ search })` and `.get(id)` where sign-in is Keycloak, else the list read above, matched by name, email and id | iOS and Android: the search field on Users (`operator_list_users` with `query`), which now matches names and emails from sign-in too |
| Operator · User | Suspend or resume | `setActorStatus` | iOS and Android: from a user's page, in a tray, confirmed with a face or fingerprint (`operator_set_user_status` with a proof) |
| Operator · User | Assign or remove a plan, confirmed in a sheet | `provider.plans.assignPlan` (`assignPlanAction`; needs `adjust_account`) | Not on mobile |
| Operator · User | Add credit (manual adjustment). Tried again after an answer that never came, the same amount is added once | `provider.budgets.topUpAllocation` | Not on mobile |
| Operator · User | See the API keys the person made, their engine keys and their usage | `listPeopleApiKeys`, `listAccessKeys`, `provider.usage.listUsage` | Not on mobile |
| Operator · Workspaces | List workspaces with owner, members, plan, budget, spent, remaining | `listWorkspaces` | Not on mobile |
| Operator · Workspace | See members with role and usage, invitations, keys and recent usage | `getWorkspace`, `listAccessKeys`, `provider.usage.listUsage` | Not on mobile |
| Operator · Workspace | Suspend or resume | `setWorkspaceStatus` | Not on mobile |
| Operator · Workspace | Assign or remove a plan, confirmed in a sheet | `provider.plans.assignPlan` (the workspace's id) | Not on mobile |
| Operator · Workspace | Add credit (manual adjustment), added once however often it is tried | `provider.budgets.topUpAllocation` (the workspace's id) | Not on mobile |
| Operator · User | See the workspaces a person belongs to | `provider.workspaces.listForUser` | Not on mobile |
| Operator · Pricing | See provider and features, plans, packs, markup | `provider.features`, `provider.plans.listPlans`, `provider.plans.listCreditPacks` | Not on mobile |
| Operator · Pricing | Create or edit a plan | `provider.plans.createPlan`, `provider.plans.updatePlan` | Not on mobile |
| Operator · Pricing | Add a credit pack; change its credits or price, highlight it, stop offering it | `provider.plans.createCreditPack`, `provider.plans.updateCreditPack` | Not on mobile |
| Operator · Pricing | Allow other amounts; set the minimum and maximum | `provider.plans.getTopUpRange`, `provider.plans.updateTopUpRange` | Not on mobile |
| Operator · Billing | Connect a processor, tax setting (on sample data only: on the network the page says card payments aren't available yet) | `getBillingSettings`, `updateBillingSettings` | Not on mobile |
| Operator · Billing | See payments, invoices, failed payments; refund | `listPayments`, `refundPayment` | Not on mobile |
| Operator · Costs | Revenue, network cost and margin, in total and per capability; open the failed jobs from the Network cost card (navigation to Jobs, filtered). Where the instance sells, revenue is its customers', the cost is everyone's, and a line says how much of it is the team's | `getSales`, then `listJobs` | iOS and Android stage 2, read only: More ▸ Network cost reads `operator_costs` for 30 days, by outcome and by capability. Retail against wholesale per capability stays on the web |
| Operator · Costs | Switch the table between models, customers and the team, over the same 30 days; open the jobs behind a line (navigation) | `getSales`; `getAccountCosts`, `listActors`, `provider.customers.list` | Not on mobile |
| Operator · Jobs | Search the newest 500 jobs by person, customer, model or id; see what each cost; open who ran it (navigation) | `listJobs`, `listJobCosts`, `provider.customers.list` | Not on mobile |
| Operator · Jobs | List, filter, inspect attempts and failures | `listJobs` | iOS and Android: list with All, Waiting, Failed and Running, older pages with `before`, one job's detail from the same answer (`operator_list_jobs`). Sharing a job's summary and copying an id use the system and call nothing. |
| Operator · Jobs | Open a job: what happened in a sentence, where its fee stands and what to do. open the account to give a fee back (navigation). Details, one press further: its id to copy, how long it waited, whether its result is held, its cost and class, the engine's error and each attempt | `getJobDetail` (`readJobDetailAction`, any role) | iOS and Android show how long it waited. The rest is not on mobile |
| Operator · Jobs | List jobs nobody can say the end of, with the fee; open the account to give one back (navigation) | `listUncertainJobs` | Not on mobile: they are in the list, marked Uncertain, with no fee |
| Operator · Jobs | Cancel a waiting job, confirmed in a sheet | `cancelJob` (`cancelJobAction`, `operator_cancel_job`; needs `cancel_job`) | Not on mobile, by decision |
| Operator · Capabilities | See discovery, each model once with its sizes under it; search, and narrow by type or by what is offered; enable, set markup, for every size of a model at once | `listOfferings`, `getCapabilitySetting`, `updateCapabilitySetting` with the model's name | iOS and Android stage 2, read only: More ▸ What's offered reads `operator_list_capabilities` (name, offered or not, runners ready, markup). Enabling and markup stay on the web |
| Operator · Compute | See operators that served jobs; allow or block | `listComputeOperators`, `setComputeOperatorBlocked` | iOS and Android stage 2, read only: More ▸ Compute operators reads `operator_list_compute`. Allow and block stay on the web |
| Console · Funding | Choose what each person can spend when they first sign in, and which fund it comes from where there are several (Starting budget, owners and whoever may manage grants; Getting started links here until it is set) | `setNewAccountsAction` (`provider.budgets.listGrants` to check the grant, then the console's saved settings); read at sign-in by `createBuilderAccess().keyFor` | Not on mobile |
| Console · every page | See what is left to pay the network, on Funding's line in the sidebar, for anyone who runs the instance | `provider.budgets.listGrants` and `getOverview`, through `keptStanding` (kept for a minute) at `/console/funding/left` | Not on mobile |
| Console · Funding | List, create, add funding. With Clearinghouse Batteries an instance has one grant: create is hidden (`features.create_grants`), and add funding is offered only where the instance holds a clearinghouse admin token (`features.fund_grants`), and is added once however often it is tried | `provider.budgets.listGrants`, `createGrant`, `fundGrant` | iOS and Android stage 2, read only: More ▸ Grants reads `operator_list_grants`, and `operator_new_accounts` for the sentence on what new accounts start with and which grant it is. Creating, funding and choosing stay on the web |
| Console · Funding | Set up a clearinghouse of your own: pick a limit, copy the command, and follow it (whoever may manage grants, in the Compose bundle) | None changes anything here: the work is `./livepeer clearinghouse` on the server. The page reads `ownClearinghouse` and `readEthPrice` through `/console/funding/clearinghouse/progress` | Not on mobile: the command runs on the server |
| Console · Funding | Manage your clearinghouse: see what its wallet has set aside, copy its address, and copy the commands that add ETH and take it back | `readClearinghouseFunds` (`readClearinghouseFundsAction`) | Not on mobile, for the same reason |
| Operator · Plans (phone) | See the provider's plans as users are offered them | `operator_list_plans` (`provider.plans.listPlans`) | iOS and Android stage 2, read only: More ▸ Plans. Not there on an owner instance, where the operation is refused |
| Operator · Reports (phone) | See the queue; keep a character up or take it down; open what was reported of something made here, then leave it or delete it; read a reported reply and close its report | `operator_list_reports`, `operator_list_result_reports`, `operator_open_reported_result`, `operator_resolve_report`, `operator_resolve_result_report` (a proof from the phone for each decision) | iOS and Android: Reports, with a count on its tab, there while anything can be made here; a report's page, where a file loads only when asked for; each decision in a tray, confirmed with a face or fingerprint |
| Operator · Settings | Switch the console on phones on or off | `saveInstanceSettingsAction` (`surfaces.mobileConsole`, kept by the instance over its deployed config) | Not on mobile |
| Operator · Settings | Reset the page to the deployed config | `resetInstanceSettingsAction` (forgets what the page saved; `apps/web/lib/operator/settings.ts`) | Not on mobile |
| Operator · Capabilities | Reset every capability to the deployed config | `resetCapabilitySettings` (`operator_reset_capabilities`; on the web `resetCapabilitiesAction`) | Not on mobile: web only, like every change to capabilities |
| Operator · System | See the phones enrolled for the console, and whether alerts reach each (on, off, not reaching, or signed out with alerts until a date) | `operator_list_devices` (`operatorDevices().list()`) | Not on mobile |
| Operator · System | Revoke one console phone, or all of them | `operator_revoke_device`, `operator_revoke_all_devices`; on the web `revokeOperatorPhoneAction`, `revokeAllOperatorPhonesAction` | Not on mobile |
| Operator · Alert settings | Choose what you are emailed | `chooseEmailAlertsAction` (`alertEmails().choose`). For yourself only, any role | Not on mobile: a phone's own alerts are on its Alerts page |
| Operator · Alert settings | Send yourself a test email | `testEmailAlertAction` (`alertEmails().test`), once a minute, to the address you sign in with | Not on mobile |
| Operator · Alert settings | Choose what one of the team's destinations is told of | `chooseDestinationAlertsAction` (`alertWebhooks().choose`). An owner's, since it is the whole team's | Not on mobile |
| Operator · Alert settings | Add Slack, Discord, Teams or another address for the whole team's alerts, up to ten. A service gets a test first and is kept only if that arrives; another address is given a signing secret, shown once | `addDestinationAction` (`addDestination`). An owner's | Not on mobile |
| Operator · Alert settings | Remove one, confirmed in a sheet | `removeDestinationAction` (`removeDestination`). An owner's. Not offered for the one in `ALERT_WEBHOOK_URL` | Not on mobile |
| Operator · Alert settings | See how to set up email while it isn't | None: it is set where the instance runs | Not on mobile |
| Operator · Alert settings | Send one of the team's destinations a test | `testDestinationAction` (`alertWebhooks().test`). An owner's | Not on mobile |
| Operator · System | Open System after closing a new-phone notice: the dot on System goes, for yourself only | `seeNewPhonesAction` (`operatorDevices().seeNewPhones`), sent by the Console phones list when it is on screen. Web console only | Not on mobile |
| Operator · every console page | Dismiss the notice that a phone was added, for yourself only; System then carries a dot until you open it | `dismissNewPhonesAction` (`operatorDevices().dismissNewPhones`; what to show is `operatorDevices().newPhones`). Web console only: no public API operation | Not on mobile |
| Operator · Activity | Read every change made to the instance, one person's or everyone's | `operator_list_audit` with `only=changes` (`operatorAudit().list()`) | Not on mobile |
| Operator · System | Read what the team's phones did and were refused, and each alert sent to one | `operator_list_audit` with `only=phones` (`operatorAudit().list()`) | Not on mobile |
| Console on a phone · Status | See that alerts have stopped on this phone, and go to mend it | `operator_get_alerts`, and what the phone itself knows (its push token changed, or notifications are off in its settings) | iOS: seen in the simulator, and it leads to Alerts. Android: built; not seen on screen yet |
| Console on a phone · an alert | Tap an alert to open the console at the place it points at, after a match | Navigation only: the alert carries `kind` and `opens` (status, jobs or reports) and nothing else | iOS: an alert arriving was seen (no banner with the console open, a banner and the lock screen otherwise); opening the console from a tap was not, see plan §18.8. Android: built; not run (no alert can arrive without a Firebase project) |
| Operator · System | See whether the instance can send alerts to iPhone and to Android, and whether its credentials were last refused | `pushSetup()` (`apps/web/lib/push`) and the alerts' own record; no API client function | Not on mobile |
| Console on a phone · More ▸ Alerts | Read this phone's alerts | `operator_get_alerts` | iOS: built and run in the simulator end to end against a mock instance, and on a real iPhone with a real alert through Apple, tapped (plan §18.8). Android: built and run in an emulator end to end against a mock instance, with a push token from a real Firebase project; real alerts through Firebase seen arriving and opening the console |
| Console on a phone · More ▸ Alerts | Turn alerts on, choose kinds, turn them off | `operator_set_alerts`, confirmed with a face or fingerprint | iOS: built and run in the simulator end to end against a mock instance, and on a real iPhone with a real alert through Apple, tapped (plan §18.8). Android: built and run in an emulator end to end against a mock instance, with a push token from a real Firebase project; real alerts through Firebase seen arriving and opening the console |
| Console on a phone · More ▸ Alerts | Send a test alert | `operator_test_alert`, confirmed with a face or fingerprint | iOS: built and run in the simulator end to end against a mock instance, and on a real iPhone with a real alert through Apple, tapped (plan §18.8). Android: built and run in an emulator end to end against a mock instance, with a push token from a real Firebase project; real alerts through Firebase seen arriving and opening the console |
| Operator · every page | See that a phone was enrolled in the last two days, and go to revoke it | `operator_list_devices` | Not on mobile |
| Console on a phone | Sign in to the console (new provider sign-in, operators only), enrolling the phone's key | `/auth/start?purpose=operator`, then `create_operator_device_session` | iOS and Android: from an account tray row shown only to a signed-in operator (`get_me.role`) where the instance offers the console (`get_instance.surfaces.mobile_console`), or at launch on an instance that serves only its console; with any method the instance offers |
| Console on a phone | Unlock with a face or fingerprint | `create_operator_challenge`, `unlock_operator_device_session` | iOS and Android |
| Console on a phone | Confirm a change with a face or fingerprint | `create_operator_challenge` with the operation and its input hash, then the operation with `X-Operator-Proof` | iOS and Android: every change (resolve a report, suspend, resume) |
| Console on a phone | Sign out of the console on this phone | `delete_operator_device_session` | iOS and Android: at the foot of Status, after asking |
| Console on a phone | Open the web console for what a phone doesn't offer | none: the system browser opens the instance's `/console` | iOS and Android stage 2: the line at the foot of More |
| Operator · Settings | Name, domain, logo and symbol (upload, replace, remove; previewed in both themes; checked and cleaned on save by `lib/operator/logo.ts`), colours, sign-up, privacy, what's on (app, API and MCP, and the app and admin on phones where the config names a phone app; reviewed before any is switched off), content policy | Writes the instance config (`@livepeer/config` `validateConfig`) | Not on mobile |
| Operator · Reports | List reports of shared characters, open first | `operator_list_reports` (`moderation().reports()`) | Not on mobile |
| Operator · Reports | Keep a character up, or take it down for everyone | `operator_resolve_report` (`moderation().resolve()`) | Not on mobile |
| Operator · Reports | Review something reported that was made here; leave it, or delete it from the library it is in. Read a reported reply and close its report | `operator_list_result_reports`, `operator_resolve_result_report` (`resultReports()`); the file at `/console/reports/results/{id}/file` | iOS and Android: the row above for phones |
| Operator · System | List, issue, revoke engine keys | `listAccessKeys`, `issueAccessKey`, `revokeAccessKey` | Not on mobile |
| Console · API | See the API keys people made, each with its person, status, and when it was made and last used | `listPeopleApiKeys`; names from `provider.identity.listUsers` or `peopleDirectory().get(id)` | Not on mobile |
| Console · API, Operator · User | Revoke an API key someone made, confirmed in a sheet | `revokePersonApiKey` (`revokePersonApiKeyAction`; needs `manage_keys`) | Not on mobile |
| Console · API | See the instance's shared keys, who made each, what it spent of its budget, and open its jobs | `listSharedApiKeys`, `provider.budgets.getAllocation`; names from `provider.identity.listUsers` or `peopleDirectory().get(id)` | Not on mobile |
| Console · API | Make a shared key with a budget, after answering what it is for | `createSharedApiKey` (`createSharedApiKeyAction`; needs `manage_keys`) | Not on mobile |
| Console · API | Add to a shared key's budget | `provider.budgets.topUpAllocation` (`addToSharedApiKeyAction`; needs `manage_keys`) | Not on mobile |
| Console · API | See where a shared key's app is told that something has ended, and whether the last notice arrived | `listKeyNotices` | Not on mobile |
| Console · API | Give a shared key's app an address to be told at, or change it | `setKeyNotices` (`setKeyNoticesAction`; needs `manage_keys`) | Not on mobile |
| Console · API | Send that address a test, or stop notices | `testKeyNotices`, `removeKeyNotices` (`testKeyNoticesAction`, `removeKeyNoticesAction`; need `manage_keys`) | Not on mobile |
| Console · API | Revoke a shared key, confirmed in a sheet | `revokeSharedApiKey` (`revokeSharedApiKeyAction`; needs `manage_keys`) | Not on mobile |
| Console · API | See the owner's own apps ("Your apps") | `operator_list_trusted_apps` (`trustedApps().list`) | Not on mobile |
| Console · API | Add an app, whose people then go straight in | `operator_trust_app` (`trustAppAction`; needs `manage_keys`) | Not on mobile |
| Console · API | Remove one, confirmed in a sheet | `operator_stop_trusting_app` (`stopTrustingAppAction`; needs `manage_keys`) | Not on mobile |
| Operator · System | Health, jobs waiting, generations waiting to be collected and lost, storage used, versions, doctor, data sources | `getEngineHealth`, `getGenerationTally`, doctor checks | iOS and Android stage 2: More ▸ System reads `operator_health` (ready, discovery, cost sync, version, jobs waiting). The doctor's checks and the data sources stay on the web: the checks name settings, and nothing a phone is sent may name one |
| Shell (mobile) | Learn the instance's name, marks, theme, surfaces, sign-in methods and content settings | `get_instance` (the instance config; no engine call) | Built (iOS sample) |
| Chat (mobile) | Name the capability behind each of the agent's steps | `list_capability_labels` (`listOfferings`, runner models, `capability-menu.ts`) | Built (iOS sample) |
| Operator · Users | See the invitations for new people: each link's name, how many joined out of how many, its status, when it runs out, and who came through it | `operator_list_person_invitations` (`listPersonInvitations`; names added by `personInvitationRows`) | Not on mobile: invitations are made on the web |
| Operator · Users | Invite people: make a link with a name, a number of people and a day it runs out | `operator_create_person_invitation` (`createPersonInvitation`; on the web `createPersonInvitationAction`); owners and members (`invite_people`) | Not on mobile |
| Operator · Users | Withdraw an invitation | `operator_revoke_person_invitation` (`revokePersonInvitation`; `revokePersonInvitationAction`); owners and members | Not on mobile |
| Invitation (`/invite/<token>`) | Read an invitation, signed out | `personInvitations().read` (`packages/api-client/src/person-invitations.ts`) | Not on mobile |
| Invitation (`/invite/<token>`) | Sign in to join | The sign-in flow, which asks `admitted` (`apps/web/lib/auth/sign-up.ts`) and through it `personInvitations().redeem` | Not on mobile |
| Operator · Team | See the operators with their role and how they joined; as an owner, the invitations waiting | `operator_list_team` (`teamManagement().view`, `apps/web/lib/operators/manage.ts`) | Not on mobile: the team is managed on the web |
| Operator · Team | Invite someone who only uses the instance, from the same Invite button with the role None. On an owner instance | `operator_create_person_invitation` (`createPersonInvitationAction`); owners and members | Not on mobile |
| Operator · Team | Invite someone by link, with a role | `operator_create_invitation` (`teamManagement().invite`; on the web `inviteOperatorAction`); owners only (`manage_team`) | Not on mobile |
| Operator · Team | Revoke an invitation | `operator_revoke_invitation` (`teamManagement().revokeInvitation`; `revokeInvitationAction`); owners only | Not on mobile |
| Operator · Team | Change someone's role | `operator_set_operator_role` (`teamManagement().setRole`; `setOperatorRoleAction`); owners only, never the last owner or someone the identity provider made an operator | Not on mobile |
| Operator · Team | Remove someone, or leave | `operator_remove_operator` (`teamManagement().remove`; `removeOperatorAction`); owners remove others, anyone removes themselves, never the last owner. Their console sessions and phones end at once | Not on mobile |
| Operator · every console page | Open the account menu: see who is signed in (name, email, role and what the role allows), go to account settings or back to the app where the instance has one | none: read from the session in `apps/web/app/operator/layout.tsx`; name and email are the sign-in provider's and are not edited here | iOS and Android: a Signed in card at the foot of Status names the person, their email, their role and what it allows (`operator_status.operator`). Account settings and back to the app are the account tray and Back to the app |
| Operator · every console page | Confirm it's you, when a change is pressed and the last sign-in is more than 8 hours old. Nothing is shown before that. The change is kept on the server and the browser goes to the identity provider | `change()` around every action that changes something (`lib/operator/change.ts`), then `/auth/start?fresh=1&next=<page>`. The change is still refused by `requireOperator` and `runOperation` (`sign_in_again`) | Not on mobile: a phone confirms each change with its own key |
| Operator · every console page | Return from confirming. The change is carried out once, before the page is drawn, and a line at the foot says what was done. A new key or an invitation's link is shown once in a sheet | `finishPausedChangeAction` (`finishPausedChange`) | Not on mobile |
| Operator · every console page | Refund, Reset or Revoke all in the sheet that asks once more after confirming, for a refund, a reset of settings or capabilities, and revoking every phone | `finishPausedChangeAction` | Not on mobile |
| Operator · every console page | Not now in that sheet, and reading that a change wasn't made (not confirmed, or more than five minutes) | `dropPausedChangeAction` (`pausedChanges().drop`) | Not on mobile |
| Operator · every console page | Sign out of the console | `POST /auth/sign-out`; lands on the app, or on `/sign-in?next=/console` where the instance has no app | `delete_operator_device_session` |
| Operator · Team (API only) | Put someone who already has an account on the team | `operator_add_operator` (`teamManagement().add`); owners only. No screen offers it: the console invites by link | Not on mobile |
| Operator · Team | See the agents on the team: who added each, whether it is paused, when its key expires, when it was last used and what it was last refused | `operator_list_team_agents` (`teamAgents().list`); any role | Not on mobile |
| Operator · Team | Add an agent, choosing how long its key works, and copy the key once | `operator_add_team_agent` (`addTeamAgentAction`); owners only | Not on mobile |
| Operator · Team | Pause an agent, or resume it | `operator_set_team_agent_status` (`setTeamAgentPausedAction`); owners only | Not on mobile |
| Operator · Team | Choose what an agent may do about each kind of change: ask first, on its own up to a daily limit, or never | `operator_set_team_agent_permissions` (`setTeamAgentPermissionsAction`); owners only | Not on mobile |
| Operator · Team | Give an agent a new key, choosing how long it works, confirmed in a sheet | `operator_replace_team_agent_key` (`replaceTeamAgentKeyAction`); owners only | Not on mobile |
| Operator · Jobs | See which of the team's agents is looking into a job | `operator_list_job_claims` (`jobClaims().list`); any role | Not on mobile |
| Operator · Team | Remove an agent, confirmed in a sheet | `operator_remove_team_agent` (`removeTeamAgentAction`); owners only | Not on mobile |
| Console · every page | See behind the bell what is wrong now and what the agents on the team found | `operator_list_service_alerts` and `operator_list_findings`, through `openAlerts` at `/console/alerts/open`; any role | Status shows what is wrong now |
| Operator · Alerts | See every open alert, and those of the last 90 days that are over | The same two, through `openAlerts` and `doneAlerts`; any role | Not on mobile |
| Console · the bell, and Alerts | Approve a change an agent on the team proposes, in its sheet. It is made at once | `operator_approve_proposal` (`approveProposalAction`); whoever may make the change themselves | Not on mobile |
| Console · the bell, and Alerts | Decline a change an agent proposes | `operator_close_finding` (`closeFindingAction`); owners and members | Not on mobile |
| Console · the bell, and Alerts | Mark something an agent found as done, for everyone | `operator_close_finding` (`closeFindingAction`); owners and members | Not on mobile |
| Set up this instance (`/setup`) | Become the owner of an instance nobody runs yet | `claimInstanceAction` (`operators().claim`), offered while `firstOwnerOpen` | Not on mobile |
| Join the team (`/join/operator/<token>`) | Read an invitation, signed in or not | `operators().read` (`apps/web/lib/operators/team.ts`) | Not on mobile |
| Join the team | Join, after a sign-in from the last five minutes | `acceptOperatorInvitationAction` (`operators().accept`) | Not on mobile |
| Operator · User | See the person's operator role, if they are on the team | `operators().operators()` | Not on mobile |
| Operator · every console page | See only what your role allows; a change your role can't make is refused | `operatorCan(role, action)` (`packages/api-client/src/operator/roles.ts`), checked by every server action (`requireOperator(action)`) and operator operation (`needs`) | iOS and Android: `operator_status` carries `role`; a viewer gets a line in place of Suspend, Resume and the report decisions |
| Command line | Print an owner's invitation link when the console can't be reached | `./livepeer invite-operator` (signed with `SESSION_SECRET`, `packages/cli/lib/operator-link.mjs`); `./livepeer setup` prints one when it first makes the secret | — |

## Owner and merchant (15 December 2026)

| Screen | Action | API function | Mobile |
|--------|--------|--------------|--------|
| Console · Jobs, Home | See your own jobs | `listJobs` (`list_jobs`) | Operation generated, no screen yet |
| Console · Customers (selling) | Add a customer under your own id | `createCustomer` → `provider.customers.upsert` | Not on mobile |
| Console · Customer | Make inactive or active again | `setCustomerStatus` → `provider.customers` | Not on mobile |
| Console · Customer | Set or remove a spending limit, or a balance where the instance sells | `setCustomerLimit` → `provider.customers.setLimit` | Not on mobile |
| Console · Customer | Make or revoke a key | `createCustomerKey`, `revokeCustomerKey` → `provider.customers` | Not on mobile |
| Console · Settings | Start or stop selling | `saveInstanceSettingsAction` (`mode`, `signUp`) | Not on mobile |
| Settings · Budget (owner) | See what you were given, have used and have left, and who to ask for more | `getCreditBalance` | iOS and Android: Budget (`get_me`), in place of Plan and credits |
| Settings · Plan and credits (merchant) | Buy credits or change plan. Refused on an owner instance | `buyCredits`, `buyCreditPack`, `changePlan` | Not on mobile |
