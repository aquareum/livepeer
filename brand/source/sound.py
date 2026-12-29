"""The sound of the walk, made from scratch: no samples and nothing to license. Times are in beats."""

import wave

import numpy as np

RATE = 48000


def low_and_high_cut(signal, low, high):
    n = len(signal)
    spectrum = np.fft.rfft(signal, 2 * n)
    f = np.fft.rfftfreq(2 * n, 1 / RATE)
    gain = 1 / np.sqrt(1 + (low / np.maximum(f, 1e-6)) ** 4) / np.sqrt(1 + (f / high) ** 4)
    return np.fft.irfft(spectrum * gain)[:n]


def fade(n, attack, decay):
    t = np.arange(n) / RATE
    level = np.exp(-t * decay)
    rise, end = int(attack * RATE), min(int(0.01 * RATE), n)
    level[:rise] *= np.linspace(0, 1, rise)
    level[-end:] *= np.linspace(1, 0, end)
    return level


def triangle(frequency):
    phase = np.cumsum(frequency) / RATE
    return 2 * np.abs(2 * (phase % 1) - 1) - 1


def pulse(frequency, duty):
    """The square wave of an old games console, built from harmonics so that high notes stay clean."""
    phase = np.cumsum(frequency) / RATE
    out = np.zeros(len(frequency))
    for h in range(1, 24):
        if h * frequency.max() > 15000:
            break
        out += 2 / (h * np.pi) * np.sin(np.pi * h * duty) * np.cos(2 * np.pi * h * phase)
    return out


class Track:
    def __init__(self, seconds, at):
        self.length = int(RATE * (seconds + 0.02))
        self.mix = np.zeros(self.length + RATE)
        self.at = at  # turns a beat into seconds
        self.random = np.random.default_rng(3)

    def add(self, t, signal, volume):
        i = int(t * RATE)
        self.mix[i : i + len(signal)] += signal[: len(self.mix) - i] * volume

    def note(self, beat, pitch, length=0.3, volume=0.2, duty=0.25, decay=8, after=0.0, bass=False):
        """A note by its MIDI number, `after` seconds past the beat."""
        n = int(length * RATE)
        frequency = np.full(n, 440 * 2 ** ((pitch - 69) / 12))
        self.add(self.at(beat) + after, (triangle(frequency) if bass else pulse(frequency, duty)) * fade(n, 0.003, decay), volume)

    def slide(self, beat, start, octaves, length, volume, decay=8):
        n = int(length * RATE)
        self.add(self.at(beat), pulse(start * 2 ** np.linspace(0, octaves, n), 0.5) * fade(n, 0.004, decay), volume)

    def noise(self, t, length, volume, low, high, decay):
        n = int(length * RATE)
        self.add(t, low_and_high_cut(self.random.standard_normal(n), low, high) * fade(n, 0.001, decay), volume)

    def step(self, beat, foot, volume, after=0.0):
        t = self.at(beat) + after
        self.noise(t, 0.05, 0.22 * volume, 1400, 5200, 85)
        n = int(0.06 * RATE)
        high, low = (210, 120) if foot % 2 else (170, 95)
        self.add(t, triangle(np.linspace(high, low, n)) * fade(n, 0.001, 45), 0.32 * volume)

    def thud(self, beat):
        n = int(0.4 * RATE)
        frequency = 50 + 130 * np.exp(-np.arange(n) / RATE * 28)
        self.add(self.at(beat), np.sin(2 * np.pi * np.cumsum(frequency) / RATE) * fade(n, 0.001, 9), 0.75)
        self.noise(self.at(beat), 0.14, 0.35, 300, 3500, 32)

    def save(self, path, echo):
        wet = self.mix.copy()
        for k in (1, 2, 3):
            wet[echo * k :] += self.mix[: -echo * k] * 0.2**k * 1.1
        left = np.tanh(low_and_high_cut(wet, 30, 9000)[: self.length] * 1.25)
        end = int(0.25 * RATE)
        left[-end:] *= np.linspace(1, 0, end)
        left *= 0.84 / np.abs(left).max()
        delay = int(0.011 * RATE)
        right = left * 0.9 + np.concatenate([np.zeros(delay), left[:-delay]]) * 0.12
        right *= 0.84 / max(0.84, np.abs(right).max())
        with wave.open(str(path), "wb") as file:
            file.setnchannels(2)
            file.setsampwidth(2)
            file.setframerate(RATE)
            file.writeframes((np.stack([left, right], 1) * 32767).astype("<i2").tobytes())


def compose(times, seconds, path):
    """The walk's score. `times` is the walk's Times."""
    track = Track(seconds, times.at)
    for k in range(6):
        track.step(k * 0.5, k, 0.35 + 0.1 * k)
    track.slide(3.4, 240, 1.5, 0.3, 0.13, decay=7)
    melody = [72, 76, 76, 79, 76, 79, 81, 83]  # one note a letter
    for k, (pitch, bass) in enumerate(zip(melody, [48, 48, 45, 45, 41, 41, 43, 43])):
        track.note(5 + k, pitch, 0.34)
        track.note(5 + k, pitch + 12, 0.16, 0.045, 0.125, 14, after=0.012)
        track.note(5 + k, bass, 0.24, 0.34, decay=7, bass=True)
        track.step(5 + k, k, 0.75)
        if k < 7:
            track.step(5.5 + k, k + 1, 0.45)
    track.slide(12.5, 900, -1.7, 0.33, 0.10, decay=4)
    track.thud(times.land)
    for k, pitch in enumerate([72, 76, 79, 84]):
        last = k == 3
        track.note(times.land, pitch, 0.9 if last else 0.4, 0.17, decay=3.2 if last else 6, after=0.055 * k)
    track.note(times.land, 88, 0.8, 0.06, 0.125, 4, after=0.165)
    track.note(times.land, 48, 0.9, 0.36, decay=3, bass=True)
    track.slide(times.wink, 300, 1, 0.16, 0.10, decay=9)
    track.slide(times.unwink, 600, -1, 0.16, 0.08, decay=9)
    track.step(times.play, 1, 0.9)
    for k, pitch in enumerate([72, 76, 79, 81, 84, 88, 91, 96]):
        last = k == 7
        track.note(times.play, pitch, 0.5 if last else 0.16, 0.12, decay=5 if last else 14, after=0.05 * (k + 1))
    track.note(times.play, 48, 0.6, 0.3, decay=4, bass=True)
    for beat, pitch in zip(times.blinks, (91, 96)):
        track.note(beat, pitch, 0.12, 0.11, 0.5, 24)
    if times.network:
        track.slide(times.zoom_out, 500, -1.2, 0.4, 0.07)
        for k, pitch in enumerate([72, 76, 79, 84, 83, 79, 84, 88, 91, 88, 91, 96]):
            beat = times.spread + times.spread_per_step * k
            track.note(beat, pitch, 0.3, 0.10)
            track.note(beat, pitch - 12, 0.2, 0.05, 0.125, 10, after=0.03)
        track.slide(times.zoom_in, 220, 1.2, 0.35, 0.07)
    track.save(path, echo=int(times.beat * 0.75 * RATE))
