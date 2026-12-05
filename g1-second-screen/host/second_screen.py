"""Mirrors a region of the PC's screen onto Even Realities G1 glasses running the ScouterKit
firmware (g1v0), making them a second screen.

    python second_screen.py [--region X,Y,W,H] [--monitor N] [--fps 5] [--invert] [--gamma 2.2]
                            [--frames N] [--image FILE] [--emulator] [--left ADDR --right ADDR]

Black is see-through on the G1, so dark themes read best; --invert flips a light UI.
Each frame is written into one bitmap on the glasses; ScouterKit's flush() uploads only the
pixels that changed, so static screens cost almost nothing over Bluetooth (~10-13 KB/s per arm).
"""

from __future__ import annotations

import argparse
import sys
import time

from PIL import Image, ImageOps

import scouterkit as sk


def grabber(args: argparse.Namespace):
    """Returns a function giving the next frame as a Pillow image."""
    if args.image:
        still = Image.open(args.image)
        still.load()
        return lambda: still
    import mss  # only needed for live capture

    shot = mss.mss()
    if args.region:
        x, y, w, h = (int(v) for v in args.region.split(","))
        box = {"left": x, "top": y, "width": w, "height": h}
    else:
        box = shot.monitors[args.monitor]
    return lambda: Image.frombytes("RGB", (g := shot.grab(box)).size, g.rgb)


def prepare(frame: Image.Image, size: tuple[int, int], invert: bool) -> Image.Image:
    """Gray, optionally inverted, letterboxed to the glasses' display (black = clear)."""
    gray = sk.to_gray(frame)
    if invert:
        gray = ImageOps.invert(gray)
    gray.thumbnail(size, Image.Resampling.BOX)
    canvas = Image.new("L", size, 0)
    canvas.paste(gray, ((size[0] - gray.width) // 2, (size[1] - gray.height) // 2))
    return canvas


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--region", help="X,Y,W,H of the screen to mirror (default: the whole monitor)")
    p.add_argument("--monitor", type=int, default=1, help="mss monitor index (1: the primary)")
    p.add_argument("--fps", type=float, default=5.0)
    p.add_argument("--invert", action="store_true", help="for light-themed windows")
    p.add_argument("--gamma", type=float, default=1.0, help="tone curve before dithering")
    p.add_argument("--frames", type=int, default=0, help="stop after N frames (0: run until Ctrl-C)")
    p.add_argument("--image", help="mirror this still image instead of the screen (testing)")
    p.add_argument("--left", default="", help='left arm address (empty: bonded glasses)')
    p.add_argument("--right", default="", help='right arm address (empty: bonded glasses)')
    p.add_argument("--emulator", action="store_true", help="two emulated arms, no glasses")
    p.add_argument("--save", help="write the final display read-back to this PNG")
    args = p.parse_args(argv)

    grab = grabber(args)
    with sk.init(left=args.left, right=args.right, emulator=args.emulator or None):
        size = sk.size()
        if args.gamma != 1:
            sk.set_response(sk.gamma_response(args.gamma))
        screen = sk.create_bitmap(*size)
        period, n, start = 1.0 / args.fps, 0, time.monotonic()
        try:
            while not args.frames or n < args.frames:
                due = start + n * period
                screen.write(prepare(grab(), size, args.invert))
                sk.draw(screen, 0, 0)
                sk.flush()  # returns once the previous frame is shown: natural back-pressure
                n += 1
                time.sleep(max(0.0, due + period - time.monotonic()))
        except KeyboardInterrupt:
            pass
        elapsed = time.monotonic() - start
        print(f"{n} frames of {size[0]}x{size[1]} in {elapsed:.1f} s ({n / elapsed:.1f} fps)")
        if args.save:
            sk.display().save(args.save)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError, sk.ScouterKitError) as e:
        sys.exit(f"second_screen: {e}")
