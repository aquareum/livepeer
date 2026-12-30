"""The logo's two animations, picture and sound.

    python3 brand/source/animate.py            writes both to brand/animation/
    python3 brand/source/animate.py walk       only one: walk or network

Needs Python 3.10 or later with numpy and Pillow, and ffmpeg. Each takes under a minute.
"""

import math
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from marks import CREATURE, LOGO, LOGO_GAP, letters
from sound import compose

WIDTH, HEIGHT, FPS = 1920, 1080, 60
CELL = 12  # pixels
WHITE, GROUND_COLOR, DUST = (255, 255, 255), (8, 8, 8), (150, 150, 150)
# Livepeer's green, with the red and blue that add up to white beside it.
SPLIT = [np.array(color, float) for color in ((10, 189, 125), (255, 64, 72), (64, 110, 255))]

LETTERS = letters()
CREATURE_WIDTH = len(CREATURE[0])
HOME = (WIDTH - len(LOGO[0]) * CELL) // 2  # the creature's left edge in the finished logo
TOP = 468
FLOOR = TOP + len(LOGO) * CELL
WORD = HOME + (CREATURE_WIDTH + LOGO_GAP) * CELL
ON_LETTER = [WORD + (x + len(rows[0]) / 2 - CREATURE_WIDTH / 2) * CELL for x, rows in LETTERS]
OFFSCREEN, JUMP_FROM = 1930, 1690
LETTERS_TOP = TOP - 13

# The network: the logo is one creature in a grid of them, 372 by 264 pixels apart before zooming out.
GRID = (372, 264)
ZOOM_CENTRE = (960, 528)
CROWD = [
    (HOME + GRID[0] * i, TOP + GRID[1] * j)
    for j in range(-7, 8)
    for i in range(-9, 14)
    if not (j == 0 and 0 <= i <= 3)  # the logo itself stands here
]


@dataclass(frozen=True)
class Times:
    """When things happen, in beats."""

    network: bool
    unwink: float
    beat: float = 0.23  # seconds
    start: float = 0.3  # seconds
    land: float = 14
    wink: float = 17
    play: float = 18.3
    zoom_out: float = 19
    spread: float = 21.1
    spread_per_step: float = 0.42
    zoom_in: float = 26

    def at(self, beat):
        return self.start + beat * self.beat

    def beat_at(self, t):
        return (t - self.start) / self.beat

    @property
    def seconds(self):
        return self.at(self.blinks[1]) + 1.1

    @property
    def blinks(self):
        """The one blink, once the eyes are back: when it starts, and its second note as they open."""
        start = self.unwink + 0.82 / self.beat
        return start, start + 0.6


ANIMATIONS = {
    "walk": Times(network=False, unwink=22.2),
    "network": Times(network=True, unwink=28),
}


def ease(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


def ramp(beat, start, length):
    return ease((beat - start) / length)


def ease_in_out(x):
    x = min(1, max(0, x))
    return 4 * x**3 if x < 0.5 else 1 - (2 - 2 * x) ** 3 / 2


def follow(t, points):
    """The value at t, moving gently from each (time, value) to the next."""
    for (t0, v0), (t1, v1) in zip(points, points[1:]):
        if t < t1:
            return v0 + (v1 - v0) * (1 - math.cos(math.pi * max(0, t - t0) / (t1 - t0))) / 2
    return points[-1][1]


def turn(t, there, back=math.inf):
    """The move into the play button at `there` seconds, and out of it at `back`: how far along it is, 0 to 1, and how
    far the head has risen, in cells. The creature crouches, springs a little too high, then settles."""
    along = min(1, max(0, (t - there) / 0.45)) - min(1, max(0, (t - back) / 0.45))
    up = [(there - 0.13, 0), (there + 0.02, -0.5), (there + 0.31, 2.5), (there + 0.5, 2)]
    down = [(back - 0.08, 2), (back + 0.02, 2.25), (back + 0.37, -0.25), (back + 0.52, 0)]
    return along, follow(t, up + down)


def to_quarter(cells):
    return round(cells * 4) / 4


def to_cell(x):
    return round(x / CELL) * CELL


def wobble(t, size, decay, speed, wave=math.cos, length=0.5):
    """A bounce that dies away."""
    return size * math.exp(-t * decay) * wave(t * speed) if 0 <= t < length else 0


def rectangle(draw, x0, y0, x1, y1, color):
    x0, y0, x1, y1 = (int(round(v)) for v in (x0, y0, x1, y1))
    if x1 > x0 and y1 > y0:
        draw.rectangle([x0, y0, x1 - 1, y1 - 1], fill=color)


def draw_creature(draw, x, foot, *, cell=CELL, lift=0, legs=(1, 1, 1, 1), forward=0, squash=0, look=0, eyes=1, play=0, rise=0):
    """The creature with its left edge at x, standing on foot.

    look moves the eyes, -1 to 1. eyes is how open they are. play, 0 to 1, turns the eyes, which are a pause button,
    into a play button. rise is how far the head lifts, in cells: a play button needs 2 for its room.
    """
    stretch, height = 1 + squash * 0.16, 1 - squash * 0.22
    middle, body = x + CREATURE_WIDTH / 2 * cell, 2 + lift * 2
    across = lambda u: middle + (u - CREATURE_WIDTH / 2) * cell * stretch
    up = lambda u: foot - u * cell * height
    box = lambda x0, y0, x1, y1, color: rectangle(draw, across(x0), up(y1), across(x1), up(y0), color)

    box(2, body + 7 + rise, 15, body + 10 + rise, WHITE)
    box(0, body, 17, body + 8 + rise, WHITE)
    box(2, body + 2, 15, body + 8 + rise, GROUND_COLOR)
    for i, leg in enumerate(legs):
        swing = forward * 2 if leg < 1 + lift - 0.01 else 0
        rectangle(draw, across(5 * i + swing), up(body) - 1, across(5 * i + 2 + swing), up(body - leg * 2), WHITE)

    # Eight columns half a cell wide, four to an eye. They sharpen into the play button's slope while they slide together:
    # from 4 cells tall down to half a cell. It starts at 7, so that its weight is in the middle of the screen, and has
    # 2 cells free above and below. Everything moves by quarters of a cell, to keep the look of squares.
    centre = body + 5 + rise / 2
    slid, sharp = ease_in_out(play / 0.85), ease_in_out((play - 0.2) / 0.8)
    for i in range(8):
        left = (5 + to_quarter(2 * slid) if i < 4 else 8 - to_quarter(slid)) + i / 2 + look * 3
        half = (4 - 2 * to_quarter(i / 4 * sharp)) * eyes / 2
        box(left, centre - half, left + 0.5, centre + half, WHITE)


def walking(steps):
    """Legs for a point in the walk, going left: two steps a beat, each pair of legs in turn."""
    pose = int(steps * 4) % 4
    if pose in (0, 2):
        return {}
    long, short = 1.5, 0.75
    return dict(lift=0.5, legs=(long, short, long, short) if pose == 1 else (short, long, short, long), forward=-0.5)


STRETCHED, TUCKED = (1.3,) * 4, (0.7,) * 4


class Scene:
    def __init__(self, times):
        self.times = times
        self.stepped_on = {letter: times.at(5 + k) for k, letter in enumerate(reversed(range(8)))}

    def letter_offset(self, i, t):
        """How far a letter is from its place: pressed by a step, shaken by the landing, lifted as play passes."""
        pressed = wobble(t - self.stepped_on[i], 13, 11, 26, length=0.6)
        shaken = wobble(t - self.times.at(self.times.land), 9, 12, 42, math.sin) * (1 if i % 2 else -1) * (1 - i / 12)
        passing = (t - self.times.at(self.times.play) - 0.05 * (i + 1)) / 0.24
        lifted = -2 * CELL * math.sin(math.pi * passing) if 0 < passing < 1 else 0
        return pressed + shaken + lifted

    def eyes_open(self, t):
        blink = self.times.at(self.times.blinks[0])
        return follow(t, [(blink, 1), (blink + 0.07, 0.25), (blink + 0.11, 0.25), (blink + 0.2, 1)])

    def logo(self, t):
        """The walk itself, before any zooming out."""
        image = Image.new("RGB", (WIDTH, HEIGHT), GROUND_COLOR)
        draw = ImageDraw.Draw(image)
        for i, (left, rows) in enumerate(LETTERS):
            y = TOP + self.letter_offset(i, t)
            for r, row in enumerate(rows):
                for c, filled in enumerate(row):
                    if filled == "#":
                        x = WORD + (left + c) * CELL
                        rectangle(draw, x, y + r * CELL, x + CELL, y + (r + 1) * CELL, WHITE)
        beat = self.times.beat_at(t)
        if beat < 0:
            return image
        if beat < 3:
            x = OFFSCREEN + (JUMP_FROM - OFFSCREEN) * beat / 3
            draw_creature(draw, to_cell(x), FLOOR, look=-0.5, **walking(beat))
        elif beat < 5:
            self.jump_up(draw, (beat - 3) / 2)
        elif beat < 12.5:
            self.along_the_letters(draw, beat, t)
        elif beat < self.times.land:
            self.jump_down(draw, (beat - 12.5) / (self.times.land - 12.5))
        else:
            self.at_home(draw, beat, t)
        return image

    def jump_up(self, draw, p):
        if p < 0.2:
            draw_creature(draw, JUMP_FROM, FLOOR, squash=1 if p > 0.05 else 0.5, look=-0.5)
            return
        q = (p - 0.2) / 0.8
        x = JUMP_FROM + (ON_LETTER[7] - JUMP_FROM) * ease((q - 0.25) / 0.75)
        y = FLOOR + (LETTERS_TOP - FLOOR) * q - 250 * 4 * q * (1 - q) * 0.62
        draw_creature(
            draw, x, y, legs=STRETCHED if q < 0.45 else TUCKED, squash=-0.5 if q < 0.35 or q > 0.8 else 0, look=-0.5
        )

    def along_the_letters(self, draw, beat, t):
        k = min(int(beat - 5), 7)
        part, letter = beat - 5 - k, 7 - k
        sunk = wobble(t - self.stepped_on[letter], 13, 11, 26, length=0.6)
        if letter == 0:
            draw_creature(draw, ON_LETTER[0], LETTERS_TOP + sunk, squash=0 if part < 0.18 else 1, look=-0.5)
            return
        x = ON_LETTER[letter] + (ON_LETTER[letter - 1] - ON_LETTER[letter]) * part
        if letter == 7 and part < 0.25:
            draw_creature(draw, x, LETTERS_TOP + sunk, squash=0.9, look=-0.5)
        else:
            x = to_cell(x - ON_LETTER[7]) + ON_LETTER[7]
            draw_creature(draw, x, LETTERS_TOP + sunk * (1 - part), look=-0.5, **walking(part))

    def jump_down(self, draw, q):
        x = ON_LETTER[0] + (HOME - ON_LETTER[0]) * min(1, q / 0.62)
        y = LETTERS_TOP + (FLOOR - LETTERS_TOP) * q - 150 * 4 * q * (1 - q)
        draw_creature(
            draw, x, y, legs=STRETCHED if q < 0.4 else TUCKED, squash=-0.5 if q < 0.3 or q > 0.75 else 0, look=-0.5
        )

    def at_home(self, draw, beat, t):
        times = self.times
        landed = t - times.at(times.land)
        squash = wobble(landed, 1.25, 9, 24)
        look = -0.5 if beat < 14.6 else 0.5 if 15.3 <= beat < 16.5 else 0
        play, rise = turn(t, times.at(times.wink), times.at(times.unwink))
        draw_creature(draw, HOME, FLOOR, squash=squash, look=look, eyes=self.eyes_open(t), play=play, rise=rise)
        if landed < 0.3:
            self.dust(draw, landed / 0.3)

    def dust(self, draw, p):
        size = int(13 * (1 - p * 0.6))
        for side, rise in ((-1, 30), (-1, 8), (1, 8)):
            x = HOME + (0 if side < 0 else CREATURE_WIDTH * CELL) + side * (14 + 70 * p * (1 if rise < 20 else 0.6))
            y = FLOOR - 13 - rise * 4 * p * (1 - p)
            rectangle(draw, x - size / 2, y, x + size / 2, y + size, DUST)

    def frame(self, t):
        image = self.logo(t)
        times, beat = self.times, self.times.beat_at(t)
        away = ramp(beat, times.zoom_out, 2) - ramp(beat, times.zoom_in, 1.7)
        return self.crowd(image, beat, 3**-away) if times.network and away > 0 else image

    def crowd(self, logo, beat, zoom):
        """The logo zoomed out, with everyone else around it. Colours split on a creature as play reaches it."""
        times = self.times
        left, top = (c * (1 - zoom) for c in ZOOM_CENTRE)
        plain = Image.new("RGB", (WIDTH, HEIGHT), GROUND_COLOR)
        small = logo.resize((round(WIDTH * zoom), round(HEIGHT * zoom)), Image.BOX)
        plain.paste(small, (round(left), round(top)))
        layers = {0: plain}  # how far apart the colours are, in cells, and who is drawn that way
        for x, y in CROWD:
            sx, sy = left + x * zoom, top + y * zoom
            if not (-80 < sx < WIDTH + 20 and -80 < sy < HEIGHT + 20):
                continue
            distance = math.hypot((x - HOME) / GRID[0], (y - TOP) / GRID[1])
            size = min(1, max(0, (beat - times.zoom_out - 0.1 - 0.12 * distance) / 0.25))
            size *= min(1, max(0, (27.5 - beat) / 0.3))
            if size <= 0:
                continue
            reached = times.spread + times.spread_per_step * distance
            since = (beat - reached) * times.beat
            hop = 3 * CELL * math.sin(math.pi * since / 0.25) if 0 < since < 0.25 else 0
            apart = 1.5 if 0 <= since < 0.34 else 0.75 if 0.34 <= since < 0.46 else 0
            layer = layers.setdefault(apart, Image.new("RGB", (WIDTH, HEIGHT), GROUND_COLOR))
            cell = CELL * zoom * size
            play, rise = turn(since, -0.2)  # crouching before play arrives, so that it hops off on the note
            draw_creature(
                ImageDraw.Draw(layer),
                sx + CREATURE_WIDTH / 2 * (CELL * zoom - cell),
                sy + (12 * CELL - hop) * zoom,
                cell=cell,
                play=play,
                rise=rise,
            )
        if len(layers) == 1:
            return plain
        total = np.asarray(plain, float)
        for apart, layer in layers.items():
            if apart:
                total = total + split(layer, round(apart * CELL * zoom))
        return Image.fromarray(np.clip(total, 0, 255).astype(np.uint8))


def split(image, pixels):
    """White as green, red and blue light: green moved left, blue moved right."""
    light = (np.asarray(image)[..., 0].astype(float) - GROUND_COLOR[0]) / (255 - GROUND_COLOR[0])
    moved = np.zeros((3, *light.shape))
    moved[0, :, :-pixels], moved[1], moved[2, :, pixels:] = light[:, pixels:], light, light[:, :-pixels]
    return sum(m[..., None] * color for m, color in zip(moved, SPLIT))


def render(name, folder):
    times = ANIMATIONS[name]
    scene = Scene(times)
    file = folder / ("livepeer-walk.mp4" if name == "walk" else "livepeer-walk-network.mp4")
    with tempfile.TemporaryDirectory() as scratch:
        sound = Path(scratch) / "sound.wav"
        compose(times, times.seconds, sound)
        command = f"ffmpeg -y -loglevel error -f rawvideo -pix_fmt rgb24 -s {WIDTH}x{HEIGHT} -r {FPS} -i -".split()
        command += ["-i", str(sound)]
        command += "-c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest".split()
        command += ["-movflags", "+faststart", str(file)]
        with subprocess.Popen(command, stdin=subprocess.PIPE) as ffmpeg:
            for i in range(int(times.seconds * FPS)):
                ffmpeg.stdin.write(scene.frame(i / FPS).tobytes())
            ffmpeg.stdin.close()
        if ffmpeg.returncode:
            sys.exit(f"ffmpeg stopped with {ffmpeg.returncode}")
    print(file)


if __name__ == "__main__":
    chosen = sys.argv[1:] or list(ANIMATIONS)
    unknown = [name for name in chosen if name not in ANIMATIONS]
    if unknown:
        sys.exit(f"Not an animation: {', '.join(unknown)}. Choose from {', '.join(ANIMATIONS)}.")
    target = Path(__file__).parent.parent / "animation"
    target.mkdir(exist_ok=True)
    for name in chosen:
        render(name, target)
