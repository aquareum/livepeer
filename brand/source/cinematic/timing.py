"""When things happen, and where the camera is. Everything that must agree between picture and sound is here."""

import math

FPS = 24
WIDTH, HEIGHT = 1920, 804
LENS, SENSOR = 50, 36  # millimetres, for the network shot

NOTES = [5 + 0.75 * k for k in range(8)]  # the walk's eight notes; each lights another ring of creatures
PLAY = NOTES[-1]  # every creature presses play
DARK = 11.42  # the lights go out
FIRST_HIT = 12.0  # only the eyes and the edges
SECOND_HIT = 12.0 + 19 / FPS  # the logo lights up
BLINK = SECOND_HIT + 3.25
LOGO_OUT = SECOND_HIT + 4.2  # the logo fades for a second, and the eyes stay lit a little longer
EYES_OUT = LOGO_OUT + 1.5
FRAMES = 458

FIELD = range(17, 275)  # the frames of the network shot; black before them
ENDING = range(288, FRAMES)

FIRST_STRIPE = -2.45  # where on the first creature's eyes the film begins


def ease(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


def through(t, keys):
    """A smooth curve through (time, value) keys that never overshoots them."""
    if t <= keys[0][0]:
        return keys[0][1]
    if t >= keys[-1][0]:
        return keys[-1][1]
    slopes = [(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(keys, keys[1:])]
    tangents = [0, *(2 * p * q / (p + q) if p * q > 0 else 0 for p, q in zip(slopes, slopes[1:])), 0]
    i = next(i for i, (end, _) in enumerate(keys[1:]) if t <= end)
    (start, a), (end, b) = keys[i : i + 2]
    h = end - start
    u = (t - start) / h
    return (
        (2 * u**3 - 3 * u * u + 1) * a
        + (u**3 - 2 * u * u + u) * h * tangents[i]
        + (3 * u * u - 2 * u**3) * b
        + (u**3 - u * u) * h * tangents[i + 1]
    )


def field_camera(t):
    """The network shot's camera: how far away, how far across, how high, and its pitch and roll in degrees."""
    distances = (0, 0.62), (1.5, 0.75), (2.6, 1.5), (3.6, 5), (4.5, 14), (5.4, 28), (6.6, 62), (8.4, 125), (10.25, 215), (11.6, 262)
    distance = math.exp(through(t, [(at, math.log(d)) for at, d in distances]))
    across = through(t, ((0, FIRST_STRIPE), (3.1, FIRST_STRIPE - 0.05), (4.7, 0), (12, 0)))
    height = through(
        t, ((0, 6.1), (1.5, 6.3), (3, 6.8), (4.2, 6.2), (5.2, 3.2), (6.6, 2.6), (7.6, 11), (9, 44), (10.25, 78), (11.6, 98))
    )
    look_height = through(t, ((3, 6.9), (5.2, 7.4), (6.6, 11), (8.4, 10), (11.6, 0)))
    look_beyond = through(t, ((0, 0), (6.6, 0), (8.4, 45), (11.6, 95)))
    pitch = math.degrees(math.atan2(look_height - height, distance + look_beyond))
    level = ease((t - 1.2) / 2.4)
    pitch = pitch * level + 46 * (1 - level)  # looking up the light at first
    roll = through(t, ((0, -7), (1.5, -6), (4, 0), (12, 0)))
    return distance, across, height, pitch, roll
