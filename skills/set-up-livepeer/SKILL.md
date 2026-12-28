---
name: set-up-livepeer
description: Set up a Livepeer instance for someone, on their computer or online. Use when they ask to set up, install, try, run, host or deploy Livepeer, or their own video studio or video API with it.
---

# Set up Livepeer for someone

An instance is a whole video product of their own: a studio for making video, a console for running it, and an API and
MCP server. You start it from this repository. It begins on sample data, which needs no account, no key and no money.

Get them to something working first. Talk about servers, sign-in and money after they have seen it.

## Rules

- **Theirs to do, always:** creating accounts, accepting terms, paying, and typing or pasting a secret. Say exactly what
  you need, give them the page or the command, and wait.
- **Never print a secret or ask for one in chat.** That includes anything in `.env`.
- **Being asked to set this up is their yes to setting it up.** Don't ask again before you clone, build or start it.
- **Ask once for what is missing.** If their computer lacks something the instance needs, name all of it in one question.
- **Ask before you publish anything** to the internet.
- **Nothing that costs money** without a yes to that thing at that price.
- After each step run its check. Don't go on until it passes, and don't say it works until it has.

## 1. Find out where it should run

If they didn't say, ask one question and wait (you can run step 2's checks first): "Do you want to try it on this
computer, or put it online?" If they aren't sure, start here. What they set up here can be done again online in the
same steps.

| They want | Go to |
|---|---|
| To see it, or to build on it | Step 2, on this computer |
| It online for other people | [docs/agent-runbook.md](../../docs/agent-runbook.md). It has the steps in order, which are yours and which are theirs, and the check after each |

Then check that you are somewhere an instance can stay:

- **On their computer, or on a server that stays on:** carry on. It doesn't matter if they talk to you from a phone.
- **In a temporary place,** such as a cloud session that is deleted when it ends: don't set it up there. It would go with
  the session, and anything they made or paid into with it. Your own instructions usually say if you are in one. If you
  can't tell, ask them where you are running.
- **Somewhere you can't run commands,** such as a chat app: don't pretend to.

In the last two, say so in a line or two and offer both ways on. They can open an agent on their computer and give it the
same sentence they gave you. Or they can put it online now, on a server they rent: follow the runbook above, and
where you can't reach the server give them its commands one at a time and ask what they see. Secrets still stay out of
the chat.

## 2. Check what it needs

```bash
docker compose version
docker info --format '{{.ServerVersion}}'
node --version
git --version
```

It needs Docker running with the Compose plugin, Node 22 or later, about 4 GB of memory and 30 GB of free disk. If
nothing is missing, go straight on. If something is, check all of it first, then ask one question: what is missing, what
each is for, and whether you may install it. On a Mac or on Windows they install Docker Desktop and open it themselves,
because it asks them to accept its terms. Do the rest while they do that.

## 3. Get the code

If you aren't in a copy of this repository already, clone it into a new folder, from the address you were
given for it. Work from its root.

## 4. Start it

```bash
./livepeer setup --preset full --mock-only --json
```

Tell them first that the first run builds everything and takes a few minutes. If they only want an API, with no studio,
use `--preset headless`. Running it again is safe.

It prints one line of JSON. `"ok":true` is success. Otherwise `exitCode` says what went wrong, and
[AGENTS.md](../../AGENTS.md) has the fix for each. The usual ones are 4, Docker isn't running, and 5, which is mostly
port 3000 being in use: `--port 3210` moves it.

Check:

```bash
./livepeer doctor --json
```

## 5. Show them

Give them two addresses, in this order, and say what each is:

1. **The owner's link**, `owner_invitation.url` in the output. It opens the console and makes them its owner. It has
   to come first, because a new instance lets in only people who were invited. You will see it in the output, which is
   fine. It works once and for a limited time, so give it to them here and put it nowhere else. Setup prints one each
   time it finishes, until the instance has an owner. After that, run `./livepeer invite-operator --json` for another.
2. **The studio**, at `url`. Suggest they ask it for one short video of something they care about. With `headless` there
   is no studio, and the console is what they see.

Tell them plainly that this is sample data: what they make now shows how it works and isn't a real result. The sign-in
is a test one too, for this computer only: any email address gets them in, and there is no password.

## 6. Make it theirs

Ask what it should be called. Set `name` in `instance.config.json`, and `logo` if they have one, then run
`./livepeer setup --json` again. `packages/config/schema/instance.schema.json` has every setting.

## 7. Offer to connect yourself

The instance has a guide for agents at `<url>/skill.md`. Following it, you can make video through the instance when they
ask. Do it if they say yes. It adds the instance to your own settings on their computer, and you may need a restart before
you can use it. If they want real video soon, leave this until after step 9: the account they connect with changes there.

## 8. Say what is next

Ask what they want to use it for, and answer that first:

| They want | Show them |
|---|---|
| To make videos themselves | The studio, which they have open |
| Video in their own app | **Developers** in the instance, where they make an API key and copy a call that is ready to run. An app made for OpenAI or fal needs only a few settings changed: [docs/openai-format.md](../../docs/openai-format.md), [docs/switching-from-fal.md](../../docs/switching-from-fal.md) |
| You, or another agent, to make video | Step 7 |

On sample data these answer with samples. Then, in two or three lines and only what they are likely to want:

- **Put it online:** a server and a domain of their own. Follow [docs/agent-runbook.md](../../docs/agent-runbook.md).
- **Make real video:** connect it to the network, where each job costs money. Step 9 here.
- **Charge their own customers:** people pay them by card. It comes after real video, and online. Step 10 here.
- **Stop it:** `docker compose -f deploy/compose.yaml --env-file .env --profile network --profile identity --profile cards stop`.
  Keep all three profiles, or the wallet and payments stay on. `./livepeer setup` starts it again, with everything still there.

Don't start any of these unasked. Don't delete the instance's volumes or `.env` unless they ask for exactly that: what
they made is in the volumes, and can't be read without that `.env`.

## 9. Make real video

Only when they ask for it. This makes a wallet that pays for jobs. The wallet and the money are theirs, so they do most of
this and you say what comes next. [docs/getting-started.md](../../docs/getting-started.md) has a picture of each page.

**Before they start,** tell them:

- The least they can put in is $25 for jobs, plus a reserve of 0.05 ETH, which can be several times that. Say what it is in
  dollars at today's price if you can look it up. They can take the reserve back later. That stops all jobs and takes about
  two days. The console shows the exact amount before they send anything, and they can stop there at no cost.
- With that reserve one job can cost up to about $0.65. A dearer one is refused and not charged.
- They need a password manager open, and ETH on Arbitrum One or an exchange that can send it there.
- What they made on sample data was never real, and the test sign-in goes. They make a real account.

**1. The wallet (them).** Ask them to open a terminal of their own, not yours, go to the instance's folder and run:

```bash
./livepeer clearinghouse
```

Tell them what it asks, because they are on their own there. It asks which wallet to use, and Enter makes a new one. It
shows a **wallet file** and a **password**, to save in their password manager before going on, since the screen is cleared
after. Then it asks for the password back, and nothing shows as they paste it.

Give them the full path to the folder. If it runs on a server, they sign in to the server first and run it there. The
command shows the wallet file and its password once, so never run it for them, and ask them not to paste any of it to
you. It refuses to run without a person at a terminal. Don't look for a way round that, and never open
`deploy/secrets/`.

It then builds and starts the rest, which takes several minutes, and ends with a link. They open the link themselves
and choose **Sign in to join**, **Create an account**, then **Join the team**.

Check, once they say it has finished:

```bash
./livepeer doctor --json
```

If something fails, its `fix` says what to do. A few containers that only run once show as `Exited (0)`, which is right.

**2. The money (them).** In the console's Home they choose **Set up**, pick an amount ($50 is chosen to begin with)
and send the ETH it shows to the address it shows, on Arbitrum One. ETH sent on another network won't arrive. Never
give them an address yourself: they copy it from that page. The page says when the ETH is there, and they can close it
meanwhile.

**3. A starting budget (them).** In the console, **Funding**, then **Starting budget**. It is what each person can spend,
them included, and nobody can run anything until it is set.

**4. The first video (them).** They ask for one in the studio. Each job's cost is under **Jobs**. If you make it for them
through the instance's API, that is a paid job: tell them the price and wait for a yes.

## 10. Charge their customers

Only when they ask for it, once step 9 works and the instance is online: Stripe has to reach it. Customers pay them by card on
Stripe's page. The money goes to their own Stripe account, and jobs are still paid for from their wallet, so they keep adding ETH.
Nothing turns one into the other. [docs/card-payments.md](../../docs/card-payments.md) has the detail.

This has been done with Stripe on Railway. On a server of their own it hasn't been tried with Stripe yet, so tell them that, and
check each step.

**Before they start,** tell them:

- Start in Stripe's test mode, where no real money moves. But credits bought with a test card are spent on real jobs, from
  their wallet. So nobody they don't trust should be able to sign in until they use live keys or turn selling off again.
- Customers pay a markup over the network's price, 30% to begin with. It is `pricing.markup.default` in
  `instance.config.json`, and Stripe's fee comes out of it.
- To refund someone, they do it in Stripe. Whatever credits that person hasn't spent are then taken back automatically.

**1. Stripe (them).** In their Stripe account, in test mode, they add a webhook to
`https://<their address>/api/card-payments/webhook` for `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `charge.refunded`, `refund.failed`, `charge.dispute.funds_withdrawn`,
`charge.dispute.funds_reinstated` and `charge.dispute.closed`.
They need two values from Stripe: the webhook's signing secret, which starts with
`whsec_`, and the secret key, which starts with `sk_test_`. The publishable key, `pk_test_`, is the wrong one.

**2. The keys (them).** They type these themselves, never in the chat. In the instance's folder on the server, they make
`.env.card-payments` with an editor. Don't open that file afterwards.

```
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
TEST_PAYMENTS_ADD_FUNDS=1
```

On Railway there is no such file, and the keys go in the service's variables: "Taking customers' cards" in
[docs/railway.md](../../docs/railway.md). Then go to 4.

**3. Turn it on.** Ask first, because from then on everyone who uses the instance needs credits:

```bash
./livepeer setup --mode merchant --json
docker compose -f deploy/compose.yaml --env-file .env --profile cards ps card-payments
```

It should say `healthy` within a minute. If it keeps restarting, a key is missing or of the wrong kind: the same command with
`logs card-payments` in place of `ps card-payments` says which, without showing it.

**4. Selling (them).** In the console, **Settings**, check that **Charge people through this instance** is on, and turn it on if it
isn't. New customers also need the **Starting budget** from step 9.

**5. A test purchase (them).** In the studio's settings, **Plan and credits**, then **Add credits**. On Stripe's page they pay with card
4242 4242 4242 4242, any later date and any three digits. The credits should be there a few seconds after they come back.
If they aren't, Stripe's page for the webhook shows whether its message arrived and what was answered.

**Real money** comes later, and only on their clear yes: a webhook and keys from Stripe's live mode, and `TAKE_REAL_PAYMENTS=1`
in place of the last line. They enter those the same way.

## Before you say it's done

Check these, and say plainly which one isn't so:

- `./livepeer doctor --json` passes.
- They opened the owner's link and are in the console. Ask them: the output can't tell you.
- They know whether they are looking at sample data or real video.
- They know how to stop it and start it again.
- No password, key or wallet file is in the chat.

Then end with one short summary they can come back to: the instance's address, the console's, the folder it is in, how to
stop and start it, and where to make an API key (**Developers**). Give the page for the key, never the key.
