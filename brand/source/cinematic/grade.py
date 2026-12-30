"""From rendered light to film: glow, haze, grain and a filmic curve."""

import math

import numpy as np
import OpenEXR
from scipy.ndimage import gaussian_filter, map_coordinates, zoom

from timing import DARK, EYES_OUT, FIELD, FIRST_HIT, FPS, HEIGHT, LENS, LOGO_OUT, PLAY, SECOND_HIT, SENSOR, WIDTH, ease, field_camera

GREEN = np.array([0.05, 0.85, 0.4])


def load(file):
    """A rendered frame, enlarged to the film's size."""
    channels = OpenEXR.File(str(file)).channels()
    light = next(channels[name].pixels for name in ("RGB", "RGBA") if name in channels)
    light = np.nan_to_num(np.asarray(light[..., :3], np.float32), posinf=50)
    h, w = light.shape[:2]
    y = (np.arange(HEIGHT) + 0.5) / HEIGHT * h - 0.5
    x = (np.arange(WIDTH) + 0.5) / WIDTH * w - 0.5
    at = np.meshgrid(y, x, indexing="ij")
    return np.stack([map_coordinates(light[..., c], at, order=1, mode="nearest") for c in range(3)], -1)


def blur(light, across, down=None):
    """A wide blur, made on a small copy."""
    down = across if down is None else down
    k = max(1, int(min(across, down) / 3))
    h, w = HEIGHT // k, WIDTH // k
    small = light[: h * k, : w * k].reshape(h, k, w, k, 3).mean((1, 3))
    small = gaussian_filter(small, (down / k, across / k, 0), mode="constant")
    return zoom(small, (HEIGHT / h, WIDTH / w, 1), order=1) if k > 1 else small


def rays(light, cx, cy, length=0.75, steps=20):
    """Light through haze: the bright parts smeared away from a point."""
    small = light[::4, ::4]
    h, w = small.shape[:2]
    y, x = np.mgrid[:h, :w].astype(np.float32)
    total, weights = np.zeros_like(small), 0
    jitter = np.random.default_rng(1).random()
    for i in range(steps):
        k = 1 - length * (i + jitter) / steps
        weight = (1 - i / steps) ** 1.5
        weights += weight
        at = [cy / 4 + (y - cy / 4) * k, cx / 4 + (x - cx / 4) * k]
        for c in range(3):
            total[..., c] += weight * map_coordinates(small[..., c], at, order=1)
    return zoom(gaussian_filter(total / weights, (2, 2, 0)), (HEIGHT / h, WIDTH / w, 1), order=1)


def film(x):
    """A filmic curve that keeps white white."""
    x = x * 0.8
    y = np.clip(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)
    return np.where(y <= 0.0031308, 12.92 * y, 1.055 * np.maximum(y, 1e-6) ** (1 / 2.4) - 0.055)


def finish(light, i, cy, haze, bloom, streak, grain=0.012):
    hot = np.maximum(light - 0.6, 0)
    hot = hot / (1 + hot * 0.12)
    out = light + bloom * (0.10 * blur(hot, 5) + 0.07 * blur(hot, 22) + 0.05 * blur(hot, 90))
    out += streak * np.array([0.45, 0.75, 1.1]) * 0.05 * blur(hot, 150, 1.6)
    out += haze * rays(hot, WIDTH / 2, cy * HEIGHT)
    y, x = np.mgrid[:HEIGHT, :WIDTH]
    edge = np.clip((((x / WIDTH - 0.5) * 1.5) ** 2 + ((y / HEIGHT - 0.5) * 1.1) ** 2) / 0.6, 0, 1)
    out = film(out * (1 - 0.38 * edge)[..., None])
    specks = gaussian_filter(np.random.default_rng(i).standard_normal((HEIGHT, WIDTH)), 0.6) * 1.7
    out += grain * specks[..., None] * (0.35 + 1.3 * np.sqrt(np.clip(out, 0, 1)) * (1 - out * 0.85))
    dither = np.random.default_rng(i + 9).random(out.shape) * 0.99
    return (np.clip(out, 0, 1) * 255 + dither).astype(np.uint8)


def horizon(pitch, amount):
    """Haze standing on the horizon."""
    at = HEIGHT / 2 + WIDTH * LENS / SENSOR * math.tan(math.radians(pitch))
    y = (np.arange(HEIGHT) - at) / WIDTH
    above, below = np.exp(np.minimum(y, 0) / 0.045) * 0.5 + np.exp(np.minimum(y, 0) / 0.012) * 0.5, np.exp(-np.maximum(y, 0) / 0.05) * 0.7
    x = np.linspace(-1, 1, WIDTH)
    return amount * np.where(y < 0, above, below)[:, None, None] * np.exp(-(x**2) / 0.8)[None, :, None] * np.array([0.35, 0.75, 0.62])


def grade_field(light, i):
    t = i / FPS
    distance, _, height, pitch, _ = field_camera(t)
    warm = ease((t - 6.2) / 2.5)
    climb = ease((t - PLAY) / 1.15)
    light = light + horizon(pitch, 0.10 * warm * (1 - ease(t - 10)))
    light = light * (1 + 0.6 * climb**2) * ease((t - 0.66) / 0.5)
    source = 0.5  # where the haze's light comes from: the first creature's eyes, once we are far enough away
    if t > 4.4:
        focal, tilt = LENS / SENSOR * WIDTH, math.radians(pitch)
        eyes = HEIGHT / 2 - (7 - height) / distance * focal / math.cos(tilt) + math.tan(tilt) * focal
        source = min(max(eyes / HEIGHT, -0.3), 1.3)
    return finish(light, i, source, haze=0.10 + 0.10 * warm + 0.38 * climb**2, bloom=1 + 0.8 * climb, streak=0.35)


def grade_ending(light, i):
    t = i / FPS
    since = t - (SECOND_HIT if t > SECOND_HIT - 0.01 else FIRST_HIT)
    flash = math.exp(-since / 0.5)
    glow = 0.50 + 1.1 * math.exp(-since / 0.7) if t > SECOND_HIT - 0.01 else 1.2 * math.exp(-since / 0.3)
    y, x = np.mgrid[:HEIGHT, :WIDTH]
    y, x = y / HEIGHT, x / WIDTH
    behind = np.exp(-(((y - 0.44) / np.where(y < 0.44, 0.30, 0.10)) ** 2) - ((x - 0.5) / 0.42) ** 2)
    light = light + (0.055 * glow * (1 - ease(t - LOGO_OUT)) * behind)[..., None] * GREEN
    light = light * (1 - 0.5 * np.clip((y - 0.605) / 0.05, 0, 1))[..., None]  # a quieter reflection
    end = 1 - ease((t - EYES_OUT) / 0.5)
    return finish(
        light, i, 0.45, haze=0.10 + 0.35 * flash, bloom=0.45 + 0.9 * flash, streak=0.12 + 0.3 * flash, grain=0.012 * end
    )


def frame(i, file):
    """One finished frame, from its rendered file. Black before the film starts and between the two shots."""
    t = i / FPS
    if i < FIELD.start or DARK <= t < FIRST_HIT:
        return np.zeros((HEIGHT, WIDTH, 3), np.uint8)
    return (grade_field if t < DARK else grade_ending)(load(file), i)
