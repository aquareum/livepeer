"""The sound of the turn: the walk's own notes and instruments, split into a question and an answer round the wink."""

from sound import RATE, Track
from timing import BLINKS, FPS, FRAMES, HOME, LEAVE, PLAY, PLAY_UNTIL, WINK


def melody(track, start, gap, notes):
    for k, (pitch, bass) in enumerate(notes):
        t = start + k * gap
        track.note(t, pitch, 0.34)
        track.note(t, pitch + 12, 0.16, 0.045, 0.125, 14, after=0.012)
        track.note(t, bass, 0.24, 0.34, decay=7, bass=True)


def compose(path):
    track = Track(FRAMES / FPS, lambda seconds: seconds)
    track.note(BLINKS[0] + 0.01, 91, 0.12, 0.09, 0.5, 24)
    melody(track, LEAVE + 0.05, 0.27, [(72, 48), (76, 48), (76, 45), (79, 45)])  # turning left
    track.slide(WINK, 300, 1, 0.16, 0.10, decay=9)
    for k, pitch in enumerate([72, 76, 79, 81, 84, 88, 91, 96]):
        last = k == 7
        track.note(PLAY, pitch, 0.5 if last else 0.16, 0.12, decay=5 if last else 14, after=0.05 * k)
    track.note(PLAY, 48, 0.6, 0.3, decay=4, bass=True)
    for t, pitch in ((2.75, 45), (3.15, 41)):  # swinging right
        track.note(t, pitch, 0.4, 0.22, decay=5, bass=True)
    track.slide(PLAY_UNTIL, 600, -1, 0.16, 0.08, decay=9)
    melody(track, 3.72, 0.245, [(76, 41), (79, 41), (81, 43), (83, 43)])  # coming home
    for k, pitch in enumerate([72, 76, 79, 84]):
        last = k == 3
        track.note(HOME, pitch, 0.75 if last else 0.4, 0.15, decay=3.6 if last else 6, after=0.045 * k)
    track.note(HOME, 48, 0.75, 0.34, decay=3.5, bass=True)
    track.note(BLINKS[1] + 0.01, 96, 0.12, 0.09, 0.5, 24)
    track.save(path, echo=int(0.1725 * RATE))
