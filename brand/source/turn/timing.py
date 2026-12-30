"""When things happen, in seconds. The picture and the sound both read it."""

FPS, FRAMES = 24, 132
BLINKS = (0.45, 4.95)
BLINK_LENGTH = 0.1
LEAVE, LEFT, LEFT_UNTIL, RIGHT, HOME = 0.6, 1.8, 2.2, 3.7, 4.7
WINK, PLAY, PLAY_UNTIL, UNWINK = 1.75, 2.0, 3.55, 3.8


def ease(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


def between(t, keys):
    """The value at t, easing from one (time, value) to the next."""
    for (start, a), (end, b) in zip(keys, keys[1:]):
        if t <= end:
            return a + (b - a) * ease((t - start) / (end - start))
    return keys[-1][1]


def moment(i):
    """Frame i as (how far the eyes are into play, how open they are, the camera's angle round and up)."""
    t = i / FPS
    play = between(t, ((0, 0), (WINK, 0), (PLAY, 1), (PLAY_UNTIL, 1), (UNWINK, 0)))
    eyes = 0.25 if any(start < t < start + BLINK_LENGTH for start in BLINKS) else 1
    around = between(t, ((0, 0), (LEAVE, 0), (LEFT, -34), (LEFT_UNTIL, -34), (RIGHT, 32), (HOME, 0)))
    above = between(t, ((0, 0), (LEAVE, 0), (LEFT, 14), (RIGHT, 14), (HOME, 0)))
    return play, eyes, around, above
