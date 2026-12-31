# The Livepeer logo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="logo/livepeer-logo-white.svg">
  <img src="logo/livepeer-logo-black.svg" alt="Livepeer" width="515" height="60">
</picture>

A small creature and the name, drawn on one grid of squares. The creature is a screen on four legs, and its eyes
are a pause button. When it winks, the eyes slide together into a play button.

This is Livepeer's own logo. An instance shows the logo in its config, which is this one until its owner sets their own.

## Which file

| File | Use it |
|---|---|
| `logo/livepeer-logo-*.svg` | The creature and the name. The usual choice |
| `logo/livepeer-wordmark-*.svg` | The name alone, where the creature would be too small or too much, such as a site's header |
| `logo/livepeer-icon-*.svg` | The creature alone, where the name is already nearby, such as a profile picture |
| `logo/livepeer-tab-icon.svg` | A browser's tab. One square narrower, so it is sharp at 16 pixels, and it turns white in a dark browser |
| `logo/livepeer-home-screen-icon.svg` | A phone's home screen: white on a black square |

Each comes in white, for dark backgrounds, and black, for light ones.

## Spacing

- The creature is as tall as the letters. Don't enlarge it.
- The gap between the creature and the L is 7 squares, and the gap between letters is 2, as wide as their strokes. Bring the creature any
  closer and it reads as a letter: "Alivepeer".
- Keep at least 9 squares clear on every side, the width of the L. The logo is 12 squares tall, so that is three
  quarters of its height.

## Sizes

- The icon alone: 24px tall or more. The logo and the wordmark: 12px tall or more, as in the corner of Studio and the
  console.
- Prefer heights that divide by 12: 12, 24, 36, 48. Each square is then a whole number of pixels and every line is
  equally thick. In between, some lines come out a pixel thicker than others. If a small logo needs another height,
  draw it for that size and check it on 1x, 2x and 3x screens.

## Colour

- The logo is white or black, all one colour. Never green, and never a gradient, shadow or outline.
- Want colour? Put it around the logo: a Livepeer green background, or a film behind it.
- There are two exceptions, both below: the token's main version, in its own two greens, and a second of the network animation, whose
  last frame is white again.

## The token

The Livepeer Token uses the same creature, on a circle. It has no symbol of its own.

| File | Use it |
|---|---|
| `token/livepeer-token.*` | The main one, in emerald: exchanges, wallets, price sites and token lists, light or dark |
| `token/livepeer-token-black.*` | A white creature on black, where colour isn't possible or would clash: printing in one ink, a page of partners' logos in black and white. On light backgrounds |
| `token/livepeer-token-white.*` | A black creature on white, for the same places on dark backgrounds |
| `token/special-edition/livepeer-coin-2018-*.png` | For fun and for occasions, such as an anniversary post. A silver and a gold coin, each from the front and at an angle, marking the year the token went live on Ethereum |

- When in doubt, use emerald. One listing shows one version, so people learn to recognise it.
- Emerald is two shades of one green: a pale creature (`#D6FBEA`) on a deeper circle (`#0B6B4A`). They belong to the
  token only; the logo, icon and wordmark stay white or black.
- The flat logo comes as SVG and as PNG at 200, 256 and 1000 pixels, with a transparent background.
- The coins go alongside the flat logo and never replace it. Don't use them in a token list: their detail is lost at
  small sizes.

## The animations

All four have sound. The first three end on the finished logo, and the turn, which shows only the creature, ends where it
began. The walk and the network are 1920 by 1080 on a near-black background (`#080808`). The cinematic one is 1920 by
804, as wide as a cinema screen, on black. The turn is 1920 by 1080, on a dark floor.

| File | What happens | Use it |
|---|---|---|
| `animation/livepeer-walk.mp4` (7 seconds) | The creature walks in along the letters, each playing a note, hops into place and winks a play button | Short, everyday spots: the end of a product video, a social post |
| `animation/livepeer-walk-network.mp4` (9 seconds) | The same walk, then we zoom out: the creature is one of hundreds, and play spreads from one to the next | Bigger moments that should say what Livepeer is: a launch video, the start of a talk, an event screen |
| `animation/livepeer-cinematic.mp4` (19 seconds) | Stripes of green, red and blue light become the creature's eyes. We pull back over more than a thousand creatures as they light up and all press play, then two deep hits light the logo in solid metal. At the end its eyes go out last | The biggest moments, with the lights down and the sound up: opening a keynote or an event, before a film |
| `animation/livepeer-turn.mp4` (6 seconds) | The creature as a solid object. It turns to one side, its eyes slide together into a play button, then it turns to the other and back to the front | Where the creature stands alone and the name is nearby: a social post, a screen at a booth, a slide |

Avoid the network one in small spots, as the creatures get tiny. As play reaches each creature, its white splits
into green, red and blue for a moment, as on an old colour television: separate colours make one picture, as
separate peers make one network. In the walk, only the creature moves at the end, and the letters hold still.

The cinematic one needs time and good speakers. Play it whole, and don't loop it or use it as a loading screen. On
a 16:9 screen, leave the black bars above and below; don't crop it.

The turn starts and ends on the same picture, so it can loop. The green on its sides is light falling on it: the creature
itself is still white.

## Changing them

The files are made by code. Change the code and run it again; don't edit the files by hand.

```bash
python3 brand/source/marks.py      # the SVG files, the token's and the apps' copies too, from the grid of squares
python3 brand/source/animate.py    # the walk and the network, picture and sound
python3 brand/source/cinematic/make.py    # the cinematic one, which takes about four hours
python3 brand/source/turn/make.py    # the turn, which takes about 45 minutes
```

The PNG files, the token's and the apps' home screen icons, are the SVG files saved at each size. The coins are finished pictures, made in Blender; the
code for them isn't kept here.

`marks.py` needs only Python 3.10 or later. `animate.py` also needs numpy, Pillow and ffmpeg. The sound is made in
`sound.py` from scratch, with no samples, so there is nothing to license. The cinematic one is rendered in Blender and
its music is made from scratch too. The turn is rendered in Blender as well, with the walk's notes. The top of each
`make.py` says what to install and how to check a single frame.
