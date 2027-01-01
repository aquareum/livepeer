# Getting started

This takes you from nothing to an instance of your own that makes real video, for yourself or your team. You pay the
network for each job, and nobody else is charged. To charge your own customers by
card as well, finish this first and then follow [card payments](card-payments.md).

Setup itself costs nothing. You decide how much to put in at step 4, and can stop before it.

## Have an agent do it

The easiest way. Open Claude Code, Codex or another agent that can run commands on your computer. Paste this:

```text
Set up my own Livepeer: https://app-production-1a35bbd1.up.railway.app/setup.md
```

It checks what your computer needs, starts everything on sample data and gives you a link to look around. Tell it when you
want real video, or want it online, and it takes you there. It asks once if your computer is missing something, and before it puts
anything online or does anything that costs money.

A few things stay yours, and it stops and tells you when each one comes:

| You do | Because |
|---|---|
| Run one command yourself and save the wallet it makes | Whoever has the wallet and its password can take what is in it, so it stays out of your chat with the agent |
| Make your account | The password is yours |
| Choose how much to spend, and send the ETH | It is your money |
| Rent the server and buy the domain, if you put it online | They need your card, and your yes to their terms |

The rest of this page is the same setup by hand. Use it to see what each of those looks like, or to do it all yourself.

## What you need

- A computer or server with about 4 GB of memory and 30 GB of free disk.
- [Docker](https://docs.docker.com/get-started/get-docker/), open and running. On Linux, with its Compose plugin.
- [Node](https://nodejs.org) 22 or later, and git.
- A password manager, for the wallet you make at step 2.
- For step 4, some ETH on Arbitrum One, or an exchange or wallet that can send it there.

On Windows, do all of this inside [WSL](https://learn.microsoft.com/windows/wsl/install).

This should print two versions and no error:

```bash
docker info --format '{{.ServerVersion}}' && node --version
```

## 1. Get the code

Copy this repository's address from the **Code** button on its page, then:

```bash
git clone <the address> livepeer
cd livepeer
```

Keep this folder. Your settings, passwords and wallet are kept in it.

**Only want a look first?** Run `./livepeer setup --preset full --mock-only`. It needs no wallet, and what it makes are
stand-ins and not real video. The videos, characters and API keys you make this way are cleared each time it stops or
restarts. When you want the real thing, run `./livepeer clearinghouse` and carry on from "Which wallet" below.

## 2. Set it up

```bash
./livepeer setup --preset full
```

It asks four things:

| It asks | Answer |
|---|---|
| Will you charge people? | Press Enter for no |
| Domain | Press Enter to use it on this computer. For a server, see [Put it online](#put-it-online) first |
| Which wallet should pay for jobs? | Press Enter to make a new one |
| Paste the password back | First save the **wallet file** and the **password** it shows in your password manager. Then paste the password. You won't see it as you paste |

The two things you save are the only copy of your wallet. Without them, the money in it is lost if this computer is.

Then it builds and starts everything. The first time takes several minutes, and a timer shows it is still going. It ends
with a link:

```text
✓ Everything is running

Open this link to finish in your console. Make an account, and the console is yours.
  http://localhost:3000/join/operator/…
```

If anything stops it, fix what it says and run the same command again. It carries on from where it was.

## 3. Make your account

Open the link and choose **Sign in to join**, then **Create an account**. It is an account on your own instance and nowhere
else.

<img alt="The Create your account page, with an email address, a password and a name filled in." src="getting-started/account.jpg" width="640">

Choose **Join the team**, and you are in your console as its owner. Home shows the two steps that are left.

<img alt="The console's Home. Getting started has two steps: Set up payments, with a Set up button, and Run your first job." src="getting-started/home.jpg" width="640">

## 4. Add money for jobs

Choose **Set up**, then how much jobs may spend. $25 is the least, and you can add more whenever you like.

<img alt="Set up payments, asking how much for jobs, with $25 chosen from $25, $50, $100 and $250, and what it takes to start." src="getting-started/amount.jpg" width="640">

You send more than that amount, because the network needs a reserve in your wallet before anyone will run your jobs. It is
0.05 ETH, which can be several times what you put in for jobs, and it lets one job cost up to about $0.65. It isn't
spent on jobs in the normal run of things, and you can take it back on the console's Funding page. That stops all
jobs and takes about two days.

Send the ETH it shows to the address it shows, **on Arbitrum One**. ETH sent on another network won't arrive.

<img alt="Send ETH to your wallet: a code to scan, the amount in ETH, what is for jobs and what is reserve, and the wallet's address, both hidden in this picture." src="getting-started/send.jpg" width="640">

The page says when it has arrived. You can close it meanwhile.

The wallet is on the same machine as your instance, so anyone who gets into that machine could take what is in it. Keep only
what you need there.

## 5. Make your first video

1. In the console, open **Funding** and choose an amount under **Starting budget**. It is what each person can spend, you
   included. Until you choose one, nobody can run anything.
2. Open Studio at `http://localhost:3000/studio` and ask for a video.

Each job's cost is under **Jobs** and **Costs** in the console.

## Bring in your team

In the console, open **Team**, pick a role and send the link. Each link works once, for 72 hours. On an instance that is only
on your computer, the link works only on your computer.

## Put it online

You need a Debian or Ubuntu server, and a domain that points at it. On the server, get the code as in step 1, then run this as
root in place of step 2, with your own domain:

```bash
DOMAIN=video.example.com sh deploy/templates/vps/install.sh
```

It installs Docker, Node and a web server, asks the same questions, and ends with your link. Everything after that is the same,
at your own address. An agent can do most of it with you: point it at [agent-runbook.md](agent-runbook.md).

## Move it to a server

If you started on your own computer, you can take everything with you: accounts, API keys, videos, settings and the wallet.
You need a server and a domain, as above. Finish any video being made first. Once you are set up, Home in the console has these
steps too, under **Move to a server**, with your domain filled in.

1. On your computer, run `./livepeer move`. Choose a password. It turns this copy off and puts everything in one locked file,
   whose name it prints.
2. Copy that file to the server, for example `scp livepeer-20261231-0900.livepeer root@video.example.com:/root/`.
3. On the server, get the code as in step 1 of this guide. Then run this as root, with your own domain and file name, and type
   the password when asked:

   ```bash
   DOMAIN=video.example.com RESTORE=/root/livepeer-20261231-0900.livepeer sh deploy/templates/vps/install.sh
   ```

What changes is the address:

- People sign in with the same email and password. A passkey works at one address only, so they add a new one.
- Keys still work. Give your apps and agents the new address.
- An instance on sample data has only the test sign-in, which doesn't answer on a public address.
  [agent-runbook.md](agent-runbook.md), A5, connects a real one.

The copy on your computer stays off, because two copies would pay from the same wallet. If the new one didn't work out and is off
for good, `./livepeer move --undo` lets the old one start again. Once you are happy with the new one, delete the file.

This moves an instance between machines that run it with Docker, as this guide sets it up. It doesn't move one to Railway.

## If you get stuck

`./livepeer doctor` checks everything and says how to fix what is wrong.

| What happens | What to do |
|---|---|
| "Docker is installed but isn't answering" | Open Docker Desktop, or start Docker, and wait until it says it is running |
| Something about a port or address "already in use" | Another program is using port 3000. Close it and run setup again |
| The link has been used, has run out, or is lost | `./livepeer invite-operator` prints another |
| You sent ETH and the page still says it is waiting | Check it was sent on Arbitrum One, to the address on the page. `./livepeer clearinghouse` says what the wallet has |
| "No starting budget is set" | Step 5 above |

## Day to day

```bash
./livepeer setup                      # start it again, with everything still there (not what you made on sample data)
./livepeer update                     # move to the newest version; or press Update in the console, on System
./livepeer clearinghouse              # what the wallet has
docker compose -f deploy/compose.yaml --env-file .env --profile network --profile identity --profile cards stop    # stop it
```

To back everything up, run `./livepeer backup` and keep the file and its password in two different places.
[deploy/README.md](../deploy/README.md#back-up-or-move-to-another-machine) says how to open it again. An update makes a copy of its own first
and goes back by itself if it doesn't work ([updates](updates.md)).
