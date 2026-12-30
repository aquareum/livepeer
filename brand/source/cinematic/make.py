"""The cinematic animation, picture and sound.

    python3 brand/source/cinematic/make.py          writes brand/animation/livepeer-cinematic.mp4
    python3 brand/source/cinematic/make.py 150 330  only those frames, as pictures, to check a change

Needs Python 3.13, ffmpeg, and: pip install bpy==5.3.1 numpy scipy openexr pillow
bpy is Blender, and rendering takes three to four hours on four cores. Finished frames are kept in
brand/source/cinematic/frames, so it can be stopped and started again. Delete that folder after changing shots.py,
marks.py or timing.py. Changing only the grade or the music renders nothing again.
"""

import subprocess
import sys
import tempfile
from multiprocessing import get_context
from pathlib import Path

HERE = Path(__file__).parent
sys.path.append(str(HERE.parent))  # for marks.py, the drawing of the logo

from timing import ENDING, FIELD, FPS, FRAMES, HEIGHT, WIDTH  # noqa: E402

RENDERED = HERE / "frames"
FILM = HERE.parent.parent / "animation" / "livepeer-cinematic.mp4"


def rendered(i):
    return RENDERED / f"{i:04d}.exr"


def render(frames):
    """Each shot in its own process, as Blender holds one scene at a time."""
    RENDERED.mkdir(exist_ok=True)
    for name, shot in (("Field", FIELD), ("Ending", ENDING)):
        missing = [i for i in frames if i in shot and not rendered(i).exists()]
        if missing:
            process = get_context("spawn").Process(target=render_shot, args=(name, missing))
            process.start()
            process.join()
            if process.exitcode:
                sys.exit(f"Rendering stopped with {process.exitcode}")


def render_shot(name, frames):
    import shots

    shot = getattr(shots, name)()
    for i in frames:
        unfinished = RENDERED / "unfinished.exr"
        shot.render(i, unfinished)
        unfinished.rename(rendered(i))


def graded(i):
    from grade import frame

    return frame(i, rendered(i)).tobytes()


def assemble():
    from score import compose

    with tempfile.TemporaryDirectory() as scratch:
        sound = Path(scratch) / "sound.wav"
        compose(sound)
        command = f"ffmpeg -y -loglevel error -f rawvideo -pix_fmt rgb24 -s {WIDTH}x{HEIGHT} -r {FPS} -i -".split()
        command += ["-i", str(sound), "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"]
        command += "-c:v libx264 -preset slow -crf 20 -colorspace bt709 -color_primaries bt709 -color_trc bt709".split()
        command += ["-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", str(FILM)]
        with get_context("spawn").Pool() as pool, subprocess.Popen(command, stdin=subprocess.PIPE) as ffmpeg:
            for picture in pool.imap(graded, range(FRAMES), 4):
                ffmpeg.stdin.write(picture)
            ffmpeg.stdin.close()
        if ffmpeg.returncode:
            sys.exit(f"ffmpeg stopped with {ffmpeg.returncode}")
    print(FILM)


if __name__ == "__main__":
    chosen = [int(i) for i in sys.argv[1:]]
    render(chosen or range(FRAMES))
    if not chosen:
        assemble()
    for i in chosen:
        from PIL import Image

        file = RENDERED / f"{i:04d}.png"
        Image.frombytes("RGB", (WIDTH, HEIGHT), graded(i)).save(file)
        print(file)
