# livepeer-updater: what the helper that updates the bundle runs with (docs/updates.md): Docker's own command line, Compose,
# git and Node. The program is packages/cli, from the checkout it is given.
FROM docker:29-cli
RUN apk add --no-cache git nodejs
# It runs as whoever owns the checkout, who has no home here. Docker's command line and git each want one.
ENV HOME=/tmp
