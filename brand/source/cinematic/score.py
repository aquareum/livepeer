"""The music: strings, horns, choir, drums and a hall, made from scratch. No samples and nothing to license."""

import re
import subprocess
import wave

import numpy as np
from scipy.ndimage import gaussian_filter1d, minimum_filter1d
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt

from timing import BLINK, DARK, FIRST_HIT, FRAMES, FPS, NOTES, PLAY

RATE = 48000
SECOND = 12.8
SECONDS = 19.6  # composed a little longer than the film, then cut
SAMPLES = int(RATE * SECONDS)
CUT = int((DARK + 0.02) * RATE)  # everything before this is the build, everything after it the ending

TUNE = [60, 64, 64, 67, 64, 67, 69, 71]  # the walk's own tune and bass
BASS = [36, 36, 33, 33, 29, 29, 31, 31]
CHORDS = {36: (60, 64, 67), 33: (57, 60, 64), 29: (57, 60, 65), 31: (59, 62, 67)}

BUILD_LEVEL, ENDING_LEVEL = 0.56861, 0.72128  # how hard each half leans on the tape
LOUDNESS, CEILING = -12.3, -1.6  # LUFS, and the highest peak in dB, with room for compression

rng = np.random.default_rng(5)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def low(x, f):
    return sosfilt(butter(2, min(f, RATE * 0.45), "low", fs=RATE, output="sos"), x)


def high(x, f, order=2):
    return sosfilt(butter(order, f, "high", fs=RATE, output="sos"), x)


def band(x, a, b):
    return sosfilt(butter(2, (a, b), "band", fs=RATE, output="sos"), x)


def noise(n):
    return rng.standard_normal(n)


def seconds(length):
    return np.arange(int(length * RATE)) / RATE


def panned(x, pan):
    return np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)])


def saw(f, n, phase):
    f = np.broadcast_to(f, (n,)) / RATE
    p = (np.cumsum(f) + phase) % 1
    y = 2 * p - 1
    # Round the corner of each tooth, which keeps it clean.
    start, end = p < f, p > 1 - f
    q = p[start] / f[start]
    y[start] -= q + q - q * q - 1
    q = (p[end] - 1) / f[end]
    y[end] -= q * q + q + q + 1
    return y


def opening(x, f0, f1, curve=1.0):
    """A filter that opens: a crossfade of fixed ones."""
    steps = np.geomspace(f0, f1, 6)
    u = np.linspace(0, 1, len(x)) ** curve * 5
    return sum(low(x, f) * np.clip(1 - abs(u - i), 0, 1) for i, f in enumerate(steps))


# ---- the players


def section(note, length, players, vibrato, attack, release, f0, f1, curve=1, tremolo=0, detune=0.09):
    """Strings: many players, each a little out of tune and with their own vibrato."""
    t = seconds(length)
    n = len(t)
    out = np.zeros((2, n))
    for _ in range(players):
        cents = rng.normal(0, detune)
        sway = vibrato * np.sin(2 * np.pi * rng.uniform(4.6, 6) * t + rng.uniform(0, 6.3)) * np.clip(t / 0.5, 0, 1)
        s = saw(hz(note + cents + sway), n, rng.random())
        if tremolo:
            s = s * (1 - tremolo / 2 + tremolo / 2 * np.sin(2 * np.pi * rng.uniform(9.5, 12.5) * t + rng.uniform(0, 6.3)))
        pan, late = rng.uniform(-0.8, 0.8), int(rng.uniform(0, 0.03) * RATE)
        out += panned(np.concatenate([np.zeros(late), s[: n - late]]), pan)
    a, r = min(int(attack * RATE), n // 2), min(int(release * RATE), n // 2)
    level = np.ones(n)
    level[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    level[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return np.stack([opening(c, f0, f1, curve) for c in out / np.sqrt(players)]) * level


def horns(note, length, bright, release, players=6):
    """Brass: brighter as it gets louder."""
    t = seconds(length)
    out = np.zeros((2, len(t)))
    swell = np.clip(t / 0.07, 0, 1) * (0.72 + 0.28 * np.clip(t / length, 0, 1))
    for _ in range(players):
        out_of_tune = rng.normal(0, 0.05)
        sway = 0.10 * np.sin(2 * np.pi * 5 * t + rng.uniform(0, 6)) * np.clip(t - 0.25, 0, 1)
        phase = 2 * np.pi * np.cumsum(hz(note + out_of_tune + sway - 0.35 * np.exp(-t / 0.03))) / RATE + rng.uniform(0, 6)
        y = 0
        for h in range(1, 22):
            if h * hz(note) > 9000:
                break
            y = y + np.sin(h * phase) * h**-0.75 * np.exp(-h * hz(note) / (bright * (0.35 + 0.9 * swell)))
        out += panned(y, rng.uniform(-0.5, 0.5)) * swell
    level = np.ones(len(t))
    r = int(release * RATE)
    level[-r:] = np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return np.tanh(out / np.sqrt(players) * 1.1) * level


def choir(note, length, attack, release):
    voices = section(note, length, 10, 0.22, attack, release, 6000, 6000, detune=0.12)
    return np.stack(
        [band(c, 520, 820) * 1.5 + band(c, 1000, 1300) * 0.8 + band(c, 2500, 3100) * 0.35 + low(c, 320) * 0.4 for c in voices]
    )


def drum(f0, length, punch=1.0, body=5.0):
    t = seconds(length)
    f = f0 * (1 + 1.6 * np.exp(-t * 38))
    y = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * body)
    y += 0.45 * np.sin(2 * np.pi * np.cumsum(f * 1.59) / RATE) * np.exp(-t * body * 2.2)
    y += punch * 0.55 * band(noise(len(t)), 250, 2600) * np.exp(-t * 42)
    y[:60] *= np.linspace(0, 1, 60)
    return np.tanh(y * 1.5)


def rush(length, f0, f1, power=2.5):
    """Rising air."""
    x = noise((2, int(length * RATE)))
    return np.stack([opening(high(c, f0), f0 * 2, f1) for c in x]) * np.linspace(0, 1, x.shape[1]) ** power


def low_brass(note, length, peak):
    """Many low horns pushed until they growl: they open on the attack, then slowly darken."""
    t = seconds(length)
    out = np.zeros((2, len(t)))
    for _ in range(7):
        s = saw(hz(note + rng.normal(0, 0.07) + 0.5 * np.exp(-t / 0.05) - 0.12 * (t / length)), len(t), rng.random())
        out += panned(s, rng.uniform(-0.9, 0.9))
    out = np.tanh(2.6 * out / np.sqrt(7))
    u = np.minimum(t / 0.05, 1) * np.exp(-np.maximum(t - 0.05, 0) / (length * 0.30))
    y = 0
    for i, f in enumerate((140, 320, 750, peak)):
        y = y + np.stack([low(c, f) for c in out]) * np.clip(1 - abs(u * 3 - i), 0, 1)
    fall = np.cos(np.clip(t / length, 0, 1) * np.pi / 2) ** 1.3
    return y * np.minimum(t / 0.03, 1) * (0.62 + 0.38 * np.exp(-t / 0.35)) * fall


def hall(length, seed):
    x = np.random.default_rng(seed).standard_normal(int(length * RATE))
    t = seconds(length)
    y = low(x, 900) * np.exp(-t * 6.9 / length) * 1.5
    y += band(x, 900, 4000) * np.exp(-t * 6.9 / (length * 0.7))
    y += high(x, 4000) * np.exp(-t * 6.9 / (length * 0.35)) * 0.5
    y *= np.clip(t / 0.025, 0, 1)
    return y / np.sqrt((y**2).sum())


class Stage:
    """Where the players stand: some of each sound comes straight to you, some by way of the hall."""

    def __init__(self):
        self.dry, self.wet = np.zeros((2, SAMPLES)), np.zeros((2, SAMPLES))

    def put(self, x, at, volume, pan=0.0, send=0.5):
        i = int(at * RATE)
        if x.ndim == 1:
            x = panned(x, pan) * 1.2
        n = min(x.shape[1], SAMPLES - i)
        self.dry[:, i : i + n] += x[:, :n] * volume * (1 - send * 0.5)
        self.wet[:, i : i + n] += x[:, :n] * volume * send


# ---- the piece


def dark(put):
    """A low C and a high thread of light. Each colour that lights is a string of glass."""
    t = seconds(SECONDS)
    deep = np.sin(2 * np.pi * 32.7 * t) + 0.6 * np.sin(2 * np.pi * 65.4 * t + 0.4 * np.sin(2 * np.pi * 0.23 * t))
    put(deep * np.interp(t, [0, 1, 4.6, 8, DARK, DARK + 0.05], [0, 0.35, 0.6, 0.75, 1, 0]), 0, 0.062, send=0.2)
    put(section(36, DARK, 8, 0.05, 2.5, 0.05, 90, 420, 2), 0, 0.20)
    thread = np.sin(2 * np.pi * hz(84) * t + 0.36 * np.sin(4 * np.pi * hz(84) * t)) * (1 + 0.3 * np.sin(2 * np.pi * 5 * t))
    put(thread * np.interp(t, [0.65, 1.2, 4, 5.2], [0, 1, 0.7, 0]), 0, 0.028, send=1.6)
    glass = (0.7, 72), (1.6, 79), (1.95, 76), (2.25, 83), (2.5, 84), (2.75, 88), (3.0, 91), (3.25, 95)
    for k, (at, note) in enumerate(glass):
        t = seconds(2.6)
        y = sum(
            np.sin(2 * np.pi * hz(note) * h * t) * a * np.exp(-t * d) for h, a, d in ((1, 1, 1.6), (2.76, 0.35, 4), (5.4, 0.15, 9))
        )
        y[:200] *= np.linspace(0, 1, 200)
        put(y, at, 0.05, pan=(-1) ** k * 0.6, send=1.3)
    for note, volume in ((60, 0.09), (67, 0.08), (64, 0.07), (71, 0.05)):
        put(section(note, 4.2, 8, 0.12, 2.6, 0.8, 300, 3200, 1.5, tremolo=0.9), 1.0, volume, send=0.9)
    put(rush(1.5, 200, 5000), 3.5, 0.10)
    put(drum(52, 2.0, 0.4, 3), 0.7, 0.35, send=0.9)


def build(put):
    """The walk's tune, a note for each ring of creatures, with more players each time, until the lights go out."""
    for k, (note, bass, at) in enumerate(zip(TUNE, BASS, NOTES)):
        g = 0.45 + 0.55 * (k / 7) ** 1.2
        length, release = (0.95, 0.3) if k < 7 else (DARK - at + 0.02, 0.03)
        put(horns(note, length, 900 + 260 * k, release), at, 0.20 * g, send=0.7)
        if k >= 2:
            put(horns(note - 12, length, 700 + 200 * k, release), at, 0.17 * g, send=0.6)
        if k >= 4:
            put(horns(note + 12, length, 1500 + 300 * k, release, players=4), at, 0.09 * g, send=0.8)
        if k % 2:
            continue
        length, release = (1.75, 0.35) if k < 6 else (DARK - at + 0.02, 0.03)
        put(section(bass, length, 8, 0.08, 0.12, release, 200 + 60 * k, 700 + 260 * k), at, 0.30 * g, send=0.4)
        put(section(bass + 12, length, 8, 0.1, 0.12, release, 300, 1200 + 300 * k), at, 0.18 * g, send=0.5)
        for c in CHORDS[bass]:
            strings = section(c + 12, length, 8, 0.16, 0.25, release, 900 + 300 * k, 2200 + 900 * k, tremolo=0.75)
            put(strings, at, 0.10 * g, send=0.8)
            if k >= 2:
                put(choir(c + (12 if k >= 6 else 0), length, 0.3, release), at, 0.16 * g, send=1.1)
    for i in range(int((DARK - 6.5) / 0.1875)):  # quick strings underneath: the footsteps
        at = 6.5 + i * 0.1875
        chord = CHORDS[BASS[min(7, int((at - 5) / 0.75))]]
        note = (chord[0], chord[2], chord[1] + 12, chord[2])[i % 4]
        volume = 0.05 + 0.14 * (at - 6.5) / (DARK - 6.5)
        put(section(note, 0.17, 5, 0, 0.008, 0.09, 2500, 1200, detune=0.06), at, volume, pan=0.2, send=0.45)
    for k, at in enumerate(NOTES):  # drums, closer together as it grows
        put(drum(48, 1.6), at, 0.42 + 0.05 * k, send=0.55)
    for k, at in enumerate(NOTES[2:]):
        put(drum(66, 0.9), at + 0.375, 0.26 + 0.05 * k, pan=-0.3)
        if k > 1:
            put(drum(74, 0.7), at + 0.5625, 0.22 + 0.05 * k, pan=0.35)
    for i in range(12):
        put(drum(80 + 3 * (i % 2), 0.4, 1.2, 9), PLAY + 0.375 + i * 0.066, 0.12 + 0.025 * i, pan=(-1) ** i * 0.5)
    put(rush(2.0, 300, 11000, 3), DARK - 2.0, 0.30, send=0.6)


def impact(put, at, volume, length):
    """A hit you feel first: several great drums not quite together, and the floor dropping away."""
    t = seconds(length)
    y = np.sin(2 * np.pi * np.cumsum(27.5 + 75 * np.exp(-t * 13)) / RATE) * np.exp(-t * 3.2 / length)
    put(np.tanh(2.2 * y) * np.minimum(t / 0.004, 1), at, 0.62 * volume, send=0.2)
    for late, f0, pan in ((0, 41, 0), (0.013, 49, -0.5), (0.021, 58, 0.5), (0.034, 37, 0.1)):
        put(drum(f0, 2.4, 0.55, 3.2), at + late, 0.5 * volume, pan=pan, send=0.95)
    put(np.stack([low(noise(len(t)), 420) for _ in range(2)]) * np.exp(-t * 3.5), at, 0.9 * volume, send=1.0)
    put(np.stack([band(noise(len(t)), 500, 2200) for _ in range(2)]) * np.exp(-t * 16), at, 0.22 * volume, send=1.2)


def ending(put):
    """The same deep note twice, the first cut short. Bare fifths, no third, so it is neither happy nor sad."""
    impact(put, FIRST_HIT, 0.62, 1.1)
    for note, volume in ((36, 0.30), (43, 0.13)):
        put(low_brass(note, 0.62, 1300), FIRST_HIT, volume * 1.2)
    impact(put, SECOND, 1.0, 4.2)
    for note, volume in ((24, 0.34), (36, 0.40), (43, 0.24), (48, 0.20), (55, 0.09)):
        put(low_brass(note, 4.4, 2100), SECOND, volume, send=0.7)
    length, at = 4.6, SECOND + 0.05  # what the hit leaves behind, slow to arrive
    t = seconds(length)
    arrive = np.sin(np.clip(t / 1.1, 0, 1) * np.pi / 2) ** 2
    level = arrive * np.cos(np.clip((t - 1.1) / (length - 1.1), 0, 1) * np.pi / 2) ** 1.6
    for note, volume in ((48, 0.13), (55, 0.13), (60, 0.12), (67, 0.11), (74, 0.07), (79, 0.05)):
        put(section(note, length, 10, 0.13, 0.02, 0.05, 2600, 900) * level, at, volume, send=1.0)
    for note, volume in ((48, 0.26), (55, 0.24), (60, 0.20), (67, 0.12)):
        put(choir(note, length, 0.02, 0.05) * level, at, volume, send=1.3)
    for at, note in ((BLINK, 79), (BLINK + 0.12, 84)):  # the blink: two small notes, from the walk
        t = seconds(0.9)
        y = (np.sin(2 * np.pi * hz(note) * t) + 0.25 * np.sin(6 * np.pi * hz(note) * t)) * np.exp(-t * 9)
        y[:90] *= np.linspace(0, 1, 90)
        put(y, at, 0.075, send=1.0)


def mix(stage):
    t = np.arange(SAMPLES) / RATE
    build_wet = stage.wet.copy()
    build_wet[:, CUT:] = 0
    to_ending = np.interp(t, [11.6, 11.9], [0, 1])
    small, big = [hall(3.4, seed) for seed in (1, 2)], [hall(5.5, seed) for seed in (3, 4)]

    def echo(wet, room):
        return np.stack([fftconvolve(wet[c], room[c])[:SAMPLES] for c in range(2)])

    build_echo, late = echo(build_wet, small), stage.wet - build_wet
    ending_echo = echo(late, small) * (1 - to_ending) + echo(late, big) * to_ending  # the hits get a bigger hall
    # The hall is choked when the lights go out, so the silence is one.
    build_echo *= np.where(t < DARK, 1, 0.55 * np.exp(-np.maximum(t - DARK, 0) * 7))
    out = np.stack([high(c, 28) for c in stage.dry + 0.75 * (build_echo + ending_echo)])
    out = np.stack([c + 0.5 * high(c, 1100, 1) + 0.9 * high(c, 4500, 1) - 0.35 * low(c, 75) for c in out])
    out *= np.interp(t, [0, 4.5, 5, 11.4, 12], [1.0, 0.95, 0.62, 0.95, 1.0])
    out *= BUILD_LEVEL + (ENDING_LEVEL - BUILD_LEVEL) * to_ending
    out = np.tanh(out) * 0.93 * np.interp(t, [0, 0.1, 17.2, FRAMES / FPS], [0, 1, 1, 0])
    return out[:, : FRAMES * RATE // FPS]


# ---- the master: the same piece and the same loudness, for small speakers as well as big ones


def both_ways(x, f, kind):
    return sosfiltfilt(butter(2, f, kind, fs=RATE, output="sos"), x)


def equalise(x, curve):
    """Louder or quieter by frequency, without moving anything in time."""
    n = x.shape[1]
    f = np.fft.rfftfreq(2 * n, 1 / RATE)
    gain = np.interp(np.log2(np.maximum(f, 1)), [np.log2(at) for at, _ in curve], [db for _, db in curve])
    return np.fft.irfft(np.fft.rfft(x, 2 * n) * 10 ** (gain / 20))[:, :n]


def loudness(x):
    command = f"ffmpeg -hide_banner -nostats -f f32le -ar {RATE} -ac 2 -i - -af ebur128 -f null -".split()
    said = subprocess.run(command, input=x.T.astype("<f4").tobytes(), capture_output=True, check=True).stderr.decode()
    return float(re.search(r"I:\s+(\S+) LUFS", said.split("Summary")[1])[1])


def limit(x):
    """Turn down only the moments that would go over the ceiling."""
    peaks = np.abs(resample_poly(x, 4, 1, axis=1)).max(0).reshape(-1, 4).max(1)
    gain = np.minimum(1, 10 ** (CEILING / 20) / np.maximum(peaks, 1e-9))
    n = int(0.004 * RATE)
    return x * gaussian_filter1d(minimum_filter1d(gain, 6 * n + 1), n)


def master(x):
    t = np.arange(x.shape[1]) / RATE
    # Overtones of the deep bass, which a phone can play and the ear hears as the bass itself. Most of it on the hits.
    deep = resample_poly(both_ways(x, (38, 120), "band"), 4, 1, axis=1)
    warmth = resample_poly(np.tanh(4 * deep + 0.5) - np.tanh(0.5), 1, 4, axis=1)
    amount = np.interp(t, [0, 11.6, 11.9, 12.7, 12.8, 14.5, 16], [0.35, 0.35, 2.2, 2.2, 0.6, 0.5, 0.3])
    y = x + both_ways(warmth, (170, 1100), "band") * amount
    y += 0.03 * both_ways(np.tanh(6 * both_ways(y, 3000, "high")), 5500, "high")  # a little sparkle
    y = equalise(
        y,
        ((1, -3), (28, -1.6), (45, -0.9), (80, -0.4), (150, 0), (1000, 0), (2500, 1.8), (5000, 2.4), (12000, 2.4), (24000, 2)),
    )
    gain = 1.0
    for _ in range(5):
        gain *= 10 ** ((LOUDNESS - loudness(limit(y * gain))) / 20)
    return limit(y * gain)


def compose(file):
    stage = Stage()
    for part in (dark, build, ending):
        part(stage.put)
    music = master(mix(stage))
    with wave.open(str(file), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(3)
        out.setframerate(RATE)
        whole = np.round(np.clip(music, -1, 1) * 8388607).astype("<i4").T.copy()
        out.writeframes(whole.view(np.uint8).reshape(-1, 2, 4)[:, :, :3].tobytes())
