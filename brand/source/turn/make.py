"""The turn: the creature in 3D, picture and sound.

    python3 brand/source/turn/make.py        writes brand/animation/livepeer-turn.mp4
    python3 brand/source/turn/make.py 0 48   only those frames, as pictures, to check a change

Needs Python 3.13, ffmpeg, and: pip install bpy==5.3.1 numpy
bpy is Blender, and rendering takes about 45 minutes on four cores. Finished frames are kept in
brand/source/turn/frames, so it can be stopped and started again. Delete that folder after changing scene.py or
marks.py. Changing only the sound renders nothing again.
"""

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).parent
sys.path.append(str(HERE.parent))  # for marks.py, the drawing of the logo, and sound.py, the walk's instruments

from score import compose  # noqa: E402
from timing import FPS, FRAMES, moment  # noqa: E402

RENDERED = HERE / "frames"
FILM = HERE.parent.parent / "animation" / "livepeer-turn.mp4"


def picture(i):
    return RENDERED / f"{i:03d}.png"


def render(frames):
    """Renders each different moment once, and copies it where the creature holds still."""
    RENDERED.mkdir(exist_ok=True)
    first = {}
    for i in range(FRAMES):
        first.setdefault(moment(i), i)
    missing = [i for i in frames if not picture(i).exists()]
    if not missing:
        return
    import scene

    for i in missing:
        source = picture(first[moment(i)])
        if not source.exists():
            unfinished = RENDERED / "unfinished.png"
            scene.render(moment(i), unfinished)
            unfinished.rename(source)
        if source != picture(i):
            shutil.copy(source, picture(i))


def assemble():
    with tempfile.TemporaryDirectory() as scratch:
        sound = Path(scratch) / "sound.wav"
        compose(sound)
        command = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(RENDERED / "%03d.png"), "-i", str(sound)]
        command += ["-vf", "scale=out_color_matrix=bt709", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
        command += ["-c:v", "libx264", "-crf", "15", "-preset", "slow", "-pix_fmt", "yuv420p"]
        command += ["-af", "volume=-3.4dB", "-c:a", "aac", "-b:a", "256k"]  # as loud as the walk
        command += ["-t", str(FRAMES / FPS), "-movflags", "+faststart", str(FILM)]
        subprocess.run(command, check=True)


if __name__ == "__main__":
    chosen = [int(i) for i in sys.argv[1:]]
    render(chosen or range(FRAMES))
    if not chosen:
        assemble()
