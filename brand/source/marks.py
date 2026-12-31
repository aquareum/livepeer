"""The Livepeer logo as a grid of squares, and the SVG files drawn from it.

    python3 brand/source/marks.py      writes brand/logo/, brand/token/ and the copies the apps show

Everything is measured in cells. Lines are 2 cells thick, letters are 12 tall and 2 apart. The V is
10 wide so that its steps are calm, and the L is 8, since it is mostly empty and looks wider than the others at 9.
The P and the R, the only letters that are round in most typefaces, lose one square from each corner where the curve would be.
"""

from pathlib import Path

CREATURE = """
..#############..
..#############..
##.............##
##...##...##...##
##...##...##...##
##...##...##...##
##...##...##...##
##.............##
#################
#################
##...##...##...##
##...##...##...##
""".split()

WORDMARK = """
##........##..##......##..#########..########...#########..#########..########.
##........##..##......##..#########..#########..#########..#########..#########
##........##..##......##..##.........##.....##..##.........##.........##.....##
##........##...##....##...##.........##.....##..##.........##.........##.....##
##........##...##....##...##.........##.....##..##.........##.........##.....##
##........##...##....##.....######...#########....######.....######...#######..
##........##....##..##......######...########.....######.....######...#######..
##........##....##..##....##.........##.........##.........##.........##.....##
##........##.....####.....##.........##.........##.........##.........##.....##
##........##.....####.....##.........##.........##.........##.........##.....##
########..##......##......#########..##.........#########..#########..##.....##
########..##......##......#########..##.........#########..#########..##.....##
""".split()

LETTER_WIDTHS = (8, 2, 10, 9, 9, 9, 9, 9)  # L I V E P E E R
LETTER_GAP = 2
LOGO_GAP = 7  # between the creature and the L

LOGO = [creature + "." * LOGO_GAP + letters for creature, letters in zip(CREATURE, WORDMARK)]
COLORS = {"white": "#fff", "black": "#000"}
# The token's main version: two shades of one green, used nowhere else.
TOKEN = {"creature": "#D6FBEA", "circle": "#0B6B4A"}

# Browsers draw a tab's icon 16 pixels wide, so there it is 16 cells: one less between the eyes.
TAB = [row[:8] + row[9:] for row in CREATURE]

REPO = Path(__file__).parent.parent.parent
# The apps show the creature and the name. It keeps the address that every instance's config already has.
SYMBOL, NAME = "livepeer-symbol.svg", "livepeer-wordmark.svg"
APPS = {"apps/web/public/brand": (SYMBOL, NAME), "apps/studio/public/studio/brand": (SYMBOL, NAME), "packages/identity/public": (SYMBOL,)}


def letters():
    """Each letter as (its left edge, its rows)."""
    found, x = [], 0
    for width in LETTER_WIDTHS:
        found.append((x, [row[x : x + width] for row in WORDMARK]))
        x += width + LETTER_GAP
    return found


def rectangles(grid):
    """The filled cells, joined into as few rectangles as a simple sweep finds."""
    left = {(x, y) for y, row in enumerate(grid) for x, cell in enumerate(row) if cell == "#"}
    while left:
        x, y = min(left, key=lambda cell: (cell[1], cell[0]))
        width = height = 1
        while (x + width, y) in left:
            width += 1
        while all((x + i, y + height) in left for i in range(width)):
            height += 1
        left -= {(x + i, y + j) for i in range(width) for j in range(height)}
        yield x, y, width, height


def svg(grid, color):
    path = "".join(f"M{x} {y}h{w}v{h}h-{w}z" for x, y, w, h in rectangles(grid))
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {len(grid[0])} {len(grid)}" '
        f'shape-rendering="crispEdges" role="img" aria-label="Livepeer"><path fill="{color}" d="{path}"/></svg>\n'
    )


def token(color, background):
    """The creature centred on a circle, for the token. It fills 17 of the circle's 30 squares."""
    size = 30
    left, top = (size - len(CREATURE[0])) / 2, (size - len(CREATURE)) / 2
    path = "".join(f"M{x + left:g} {y + top:g}h{w}v{h}h-{w}z" for x, y, w, h in rectangles(CREATURE))
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" role="img" aria-label="Livepeer Token">'
        f'<circle cx="{size / 2}" cy="{size / 2}" r="{size / 2}" fill="{background}"/>'
        f'<path fill="{color}" d="{path}"/></svg>\n'
    )


def tab_icon():
    """The creature for a browser's tab: black on a light browser, white on a dark one."""
    path = "".join(f"M{x} {y + 2}h{w}v{h}h-{w}z" for x, y, w, h in rectangles(TAB))
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">'
        "<style>path{fill:#000}@media(prefers-color-scheme:dark){path{fill:#fff}}</style>"
        f'<path d="{path}"/></svg>\n'
    )


def home_screen_icon():
    """White on a black square, for a phone's home screen. Phones round the corners themselves."""
    size = 30
    left, top = (size - len(CREATURE[0])) / 2, (size - len(CREATURE)) / 2
    path = "".join(f"M{x + left:g} {y + top:g}h{w}v{h}h-{w}z" for x, y, w, h in rectangles(CREATURE))
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" role="img" aria-label="Livepeer">'
        f'<path fill="#000" d="M0 0h{size}v{size}H0z"/><path fill="#fff" d="{path}"/></svg>\n'
    )


if __name__ == "__main__":
    folder = Path(__file__).parent.parent / "logo"
    folder.mkdir(exist_ok=True)
    for name, grid in {"logo": LOGO, "icon": CREATURE, "wordmark": WORDMARK}.items():
        for color, value in COLORS.items():
            (folder / f"livepeer-{name}-{color}.svg").write_text(svg(grid, value))
    (folder / "livepeer-tab-icon.svg").write_text(tab_icon())
    (folder / "livepeer-home-screen-icon.svg").write_text(home_screen_icon())

    drawn = {SYMBOL: svg(CREATURE, COLORS["black"]), NAME: svg(LOGO, COLORS["black"])}
    for app, names in APPS.items():
        for name in names:
            (REPO / app / name).write_text(drawn[name])
        if app.startswith("apps/"):
            (REPO / app / "livepeer-tab-icon.svg").write_text(tab_icon())

    folder = folder.parent / "token"
    folder.mkdir(exist_ok=True)
    (folder / "livepeer-token.svg").write_text(token(TOKEN["creature"], TOKEN["circle"]))
    (folder / "livepeer-token-black.svg").write_text(token(COLORS["white"], COLORS["black"]))
    (folder / "livepeer-token-white.svg").write_text(token(COLORS["black"], COLORS["white"]))
