"""The two shots, in Blender: the network of creatures, and the logo in the creatures' metal. One unit is a square."""

import itertools
import math

import bpy
from mathutils import Euler, Vector

from marks import CREATURE, LOGO_GAP, WORDMARK, letters
from timing import BLINK, EYES_OUT, FIRST_HIT, FIRST_STRIPE, FPS, HEIGHT, LENS, LOGO_OUT, NOTES, PLAY, SECOND_HIT, WIDTH, ease, field_camera

WIDE, TALL, DEEP = len(CREATURE[0]), len(CREATURE), 10
LETTERS_DEEP = 5
GREEN, RED, BLUE = (0.02, 0.62, 0.25), (1, 0.05, 0.07), (0.04, 0.14, 1)
SIDES = {
    (-1, 0, 0): ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)),
    (1, 0, 0): ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)),
    (0, -1, 0): ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)),
    (0, 1, 0): ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)),
    (0, 0, -1): ((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)),
    (0, 0, 1): ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)),
}

bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene


# ---- materials


class Nodes:
    """A shorter way to write a material's arithmetic."""

    def __init__(self, material):
        self.tree = material.node_tree

    def add(self, kind, **settings):
        node = self.tree.nodes.new(f"ShaderNode{kind}")
        for name, value in settings.items():
            setattr(node, name, value)
        return node

    def link(self, source, target):
        self.tree.links.new(source, target)

    def math(self, operation, *values):
        node = self.add("Math", operation=operation)
        for value, socket in zip(values, node.inputs):
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                self.link(value, socket)
        return node.outputs[0]

    def value(self):
        return self.add("Value").outputs[0]

    def between(self, source, low, high, to_low, to_high):
        node = self.add("MapRange")
        self.link(source, node.inputs["Value"])
        for name, value in (("From Min", low), ("From Max", high), ("To Min", to_low), ("To Max", to_high)):
            node.inputs[name].default_value = value
        return node

    def scaled(self, colour, amount):
        node = self.add("VectorMath", operation="SCALE")
        self.link(colour, node.inputs[0])
        self.link(amount, node.inputs["Scale"])
        return node.outputs[0]

    def object_colour(self):
        return self.add("ObjectInfo").outputs["Color"]


def principled(name, colour, roughness, metallic=0.0, coat=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = material.node_tree.nodes["Principled BSDF"]
    surface.inputs["Base Color"].default_value = (*colour, 1)
    surface.inputs["Roughness"].default_value = roughness
    surface.inputs["Metallic"].default_value = metallic
    surface.inputs["Coat Weight"].default_value = coat
    return material, surface


def glowing(material, surface, colour):
    """Light the surface by a colour, such as the one set on each object."""
    material.node_tree.links.new(colour, surface.inputs["Emission Color"])
    surface.inputs["Emission Strength"].default_value = 1


def shell_material():
    return principled("shell", (0.62, 0.63, 0.65), 0.3, 0.25, 0.3)[0]


def lit_by_object(name, *look):
    material, surface = principled(name, *look)
    glowing(material, surface, Nodes(material).object_colour())
    return material


def tube_material():
    """The first creature's eyes up close, like an old colour tube: stripes of red, green and blue that add up to white."""
    material, surface = principled("tube", (0, 0, 0), 0.5)
    n = Nodes(material)
    m = n.math
    time, white = n.value(), n.value()
    position = n.add("SeparateXYZ")
    n.link(n.add("NewGeometry").outputs["Position"], position.inputs[0])
    x, _, z = position.outputs
    stripes = m("DIVIDE", m("SUBTRACT", x, FIRST_STRIPE), 0.075)
    stripe = m("ROUND", stripes)
    from_middle = m("ABSOLUTE", m("SUBTRACT", stripes, stripe))
    away = m("ABSOLUTE", stripe)
    white_noise = n.add("TexWhiteNoise", noise_dimensions="1D")
    n.link(stripe, white_noise.inputs["W"])
    chance = white_noise.outputs["Value"]
    # The first stripe lights alone. The rest follow, nearest first, each climbing from the bottom.
    wait = m("ADD", 0.75, m("ADD", m("MINIMUM", m("MULTIPLY", away, 0.05), 0.75), m("MULTIPLY", chance, 0.9)))
    since = m("SUBTRACT", time, m("ADD", 0.7, m("MULTIPLY", m("MINIMUM", away, 1), wait)))
    on = m("SMOOTH_MIN", m("MAXIMUM", m("DIVIDE", since, 0.5), 0), 1, 0.1)
    climbed = m("LESS_THAN", z, m("ADD", 4.9, m("MULTIPLY", m("MAXIMUM", since, 0), 5.0)))
    # Brighter patches run up each stripe.
    noise, at = n.add("TexNoise", noise_dimensions="2D"), n.add("CombineXYZ")
    n.link(m("MULTIPLY", stripe, 3.7), at.inputs[0])
    n.link(m("SUBTRACT", m("MULTIPLY", z, 0.55), m("MULTIPLY", time, 1.1)), at.inputs[1])
    n.link(at.outputs[0], noise.inputs["Vector"])
    noise.inputs["Scale"].default_value = 1
    patches = m("ADD", 0.12, m("MULTIPLY", m("POWER", noise.outputs[0], 3), 7.0))
    running = m("MULTIPLY", m("ADD", 0.35, m("MULTIPLY", chance, 1.1)), patches)
    soft = m("MINIMUM", m("MAXIMUM", m("DIVIDE", m("SUBTRACT", 0.46, from_middle), 0.4), 0), 1)
    bright = m("MULTIPLY", m("MULTIPLY", soft, m("MULTIPLY", climbed, on)), running)
    colours = n.add("ValToRGB")
    ramp = colours.color_ramp
    ramp.interpolation = "CONSTANT"
    ramp.elements[0].position, ramp.elements[0].color = 0, (0.02, 0.75, 0.3, 1)
    ramp.elements[1].position, ramp.elements[1].color = 0.4, (0.05, 0.14, 1.25, 1)
    ramp.elements.new(0.8).color = (1.2, 0.06, 0.07, 1)
    n.link(m("DIVIDE", m("FLOORED_MODULO", stripe, 3), 2.001), colours.inputs[0])
    mixed = n.add("Mix", data_type="RGBA")
    n.link(white, mixed.inputs[0])
    n.link(n.scaled(colours.outputs[0], m("MULTIPLY", bright, 1.45)), mixed.inputs[6])
    mixed.inputs[7].default_value = (1, 1, 1, 1)
    tinted = n.add("VectorMath", operation="MULTIPLY")
    n.link(mixed.outputs[2], tinted.inputs[0])
    n.link(n.object_colour(), tinted.inputs[1])
    glowing(material, surface, tinted.outputs[0])
    return material, time, white


def logo_metal():
    """Metal whose flat fronts glow, brighter towards the top. The edges stay metal, to catch the light."""
    material, surface = principled("logo", (0.30, 0.31, 0.33), 0.27, 0.85, 0.4)
    n = Nodes(material)
    geometry, normal, position = n.add("NewGeometry"), n.add("SeparateXYZ"), n.add("SeparateXYZ")
    n.link(geometry.outputs["True Normal"], normal.inputs[0])
    n.link(geometry.outputs["Position"], position.inputs[0])
    front = n.between(normal.outputs[1], -0.985, -0.999, 0, 1).outputs[0]
    height = n.between(position.outputs[2], 0, TALL, 0.38, 1.1).outputs[0]
    glowing(material, surface, n.scaled(n.object_colour(), n.math("MULTIPLY", front, height)))
    return material


# ---- shapes


def solid(name, squares, material, bevel, across=0.0):
    """One smooth-edged solid from a set of cubes."""
    points, faces = {}, []

    def side(point, cube):
        """Cubes that meet here only by a corner get a point each, or rounding the edges pulls them out of shape."""
        near = {c for c in itertools.product(*[(p - 1, p) for p in point]) if c in squares}
        joined, waiting = {cube}, [cube]
        while waiting:
            c = waiting.pop()
            for other in near - joined:
                if sum(abs(a - b) for a, b in zip(c, other)) == 1:
                    joined.add(other)
                    waiting.append(other)
        return min(joined)

    for cube in squares:
        for step, corners in SIDES.items():
            if tuple(a + b for a, b in zip(cube, step)) in squares:
                continue
            face = [tuple(a + b for a, b in zip(cube, corner)) for corner in corners]
            faces.append([points.setdefault((p, side(p, cube)), len(points)) for p in face])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x - across, y - DEEP / 2, z) for (x, y, z), _ in points], [], faces)
    mesh.update()
    mesh.materials.append(material)
    shape = bpy.data.objects.new(name, mesh)
    SCENE.collection.objects.link(shape)
    flat = shape.modifiers.new("flat", "DECIMATE")
    flat.decimate_type, flat.angle_limit = "DISSOLVE", 0.01
    if bevel:
        rounded = shape.modifiers.new("rounded", "BEVEL")
        rounded.width, rounded.segments, rounded.limit_method, rounded.harden_normals = bevel, 3, "ANGLE", True
        for polygon in mesh.polygons:
            polygon.use_smooth = True
    made = bpy.data.meshes.new_from_object(shape.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(shape)
    return made


def on_screen(x, z):
    return 2 <= x < 15 and 4 <= z < 10


def in_shell(x, y, z):
    if z < 2:
        return x in (0, 1, 5, 6, 10, 11, 15, 16) and (y < 2 or y >= DEEP - 2)
    if z >= 10:
        return 2 <= x < 15
    return not (on_screen(x, z) and y < 1)


def creature_shell(material):
    cubes = {c for c in itertools.product(range(WIDE), range(DEEP), range(TALL)) if in_shell(*c)}
    return solid("shell", cubes, material, 0.22, WIDE / 2)


def creature_glass(material):
    cubes = {(x, 0, z) for x in range(WIDE) for z in range(TALL) if on_screen(x, z)}
    mesh = solid("glass", cubes, material, 0, WIDE / 2)
    for vertex in mesh.vertices:
        vertex.co.y += 0.45
    return mesh


def creature_eyes(material, play=0.0, open_=1.0):
    """The pause button, on its way to being a play button. The play button is a fifth smaller, with even room around it."""
    vertices, faces = [], []
    size = 1 - 0.2 * play
    # Each column of an eye moves to its column of the play button, and gets that column's height.
    columns = [(start + (end - start) * play, (4 + (tall - 4) * play) * open_) for start, end, tall in ((5, 6, 5), (6, 7, 4), (10, 8, 3), (11, 9, 2))]
    if play > 0.9:
        columns.append((10, 1))
    for x, tall in columns:
        left, middle, first = (x - 8.5) * size + 0.2 * play, 7 - 0.12 * play, len(vertices)
        vertices += itertools.product(
            (left, left + size), (0.18 - DEEP / 2, 0.45 - DEEP / 2), (middle - tall * size / 2, middle + tall * size / 2)
        )
        for face in ((0, 4, 5, 1), (4, 6, 7, 5), (6, 2, 3, 7), (2, 0, 1, 3), (1, 5, 7, 3), (0, 2, 6, 4)):
            faces.append([first + i for i in face])
    mesh = bpy.data.meshes.new("eyes")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    return mesh


def put(mesh, x=0.0, y=0.0):
    shape = bpy.data.objects.new(mesh.name, mesh)
    shape.location = (x, y, 0)
    SCENE.collection.objects.link(shape)
    return shape


def facing(position, target):
    return (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()


def lamp(position, size, colour, target, reflected=False):
    light = bpy.data.lights.new("lamp", "AREA")
    light.shape, light.energy, light.color = "RECTANGLE", 0, colour
    light.size, light.size_y = size
    shape = bpy.data.objects.new("lamp", light)
    shape.location, shape.rotation_euler = position, facing(position, target)
    shape.visible_glossy, shape.visible_camera = reflected, False
    SCENE.collection.objects.link(shape)
    return shape


def shine(shape, *colour):
    shape.color = (*(colour * 3 if len(colour) == 1 else colour), 1)


class Shot:
    """What both shots share: a black, wet floor, a camera and the way it is rendered."""

    def __init__(self, samples):
        material, self.floor_surface = principled("floor", (0.004, 0.0042, 0.005), 0.16)
        n = Nodes(material)
        noise = n.add("TexNoise")
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 0.09, 5
        n.link(n.add("TexCoord").outputs["Object"], noise.inputs["Vector"])
        self.floor_roughness = n.between(noise.outputs[0], 0.35, 0.65, 0.09, 0.17)
        n.link(self.floor_roughness.outputs[0], self.floor_surface.inputs["Roughness"])
        bpy.ops.mesh.primitive_plane_add(size=6000)
        self.floor = bpy.context.object
        self.floor.data.materials.append(material)

        world = SCENE.world = bpy.data.worlds.new("dark")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)

        lens = bpy.data.cameras.new("camera")
        lens.lens, lens.clip_start, lens.clip_end = LENS, 0.02, 5000
        self.camera = SCENE.camera = bpy.data.objects.new("camera", lens)
        SCENE.collection.objects.link(self.camera)

        render, cycles = SCENE.render, SCENE.cycles
        render.engine, cycles.device, cycles.samples = "CYCLES", "CPU", samples
        cycles.use_adaptive_sampling, cycles.adaptive_threshold, cycles.use_denoising = True, 0.03, True
        cycles.max_bounces, cycles.diffuse_bounces, cycles.glossy_bounces, cycles.sample_clamp_indirect = 4, 2, 3, 8
        render.resolution_x, render.resolution_y = WIDTH, HEIGHT
        render.use_persistent_data = True
        render.image_settings.file_format, render.image_settings.color_depth = "OPEN_EXR", "16"
        SCENE.view_settings.view_transform = "Raw"

    def render(self, i, file):
        self.pose(i / FPS)
        SCENE.render.filepath = str(file)
        bpy.ops.render.render(write_still=True)


# ---- the network


def lit_at(ring):
    """When a creature this many steps from the first lights up: each note of the tune reaches the next ring out."""
    rings = (0, 1.5, 2.9, 4.6, 7, 10.5, 15.5, 40)
    if ring > rings[-1]:
        return math.inf
    n = next(n for n, edge in enumerate(rings) if ring <= edge)
    inner = rings[n - 1] if n else 0
    return NOTES[n] + 0.55 * (ring - inner) / (rings[n] - inner + 1e-6)


class Field(Shot):
    """Out from the light in one creature's eyes to more than a thousand of them."""

    APART = 31, 36

    def __init__(self):
        super().__init__(samples=12)
        shell, glass = creature_shell(shell_material()), creature_glass(lit_by_object("glass", (0.004, 0.004, 0.005), 0.1, 0, 1))
        tube, self.time, self.white = tube_material()
        eye = lit_by_object("eye", (0, 0, 0), 0.5)
        self.eyes, self.first_eyes = ([creature_eyes(m, i / 8) for i in range(9)] for m in (eye, tube))
        self.creatures = []
        for j, i in itertools.product(range(-6, 34), range(-24, 25)):
            x, y = i * self.APART[0], j * self.APART[1]
            if (i == 0 and j < 0) or abs(x) > 150 + max(0, y + 205) * 0.42:  # in the camera's way, or out of its sight
                continue
            put(shell, x, y)
            self.creatures.append((math.hypot(i, j), put(glass, x, y), put(self.eyes[0], x, y)))
        above = lamp((0, 60, 46), (60, 10), (0.75, 0.86, 1), (0, 0, 8), reflected=True)
        far = lamp((0, 900, 420), (1400, 60), (0.7, 0.82, 1), (0, 0, 0))
        self.above, self.far = above.data, far.data
        # The light above is for the creatures. On the floor it would leave a bright patch.
        lit = above.light_linking.receiver_collection = bpy.data.collections.new("not the floor")
        lit.objects.link(self.floor)
        lit.collection_objects[0].light_linking.link_state = "EXCLUDE"

    def pose(self, t):
        for ring, glass, eyes in self.creatures:
            first = ring == 0
            screen = [0, 0, 0]
            if first:
                light = [1.5 + 1.2 * ease((t - 2) / 2) + 3 * ease((t - 6) / 2)] * 3
            else:
                light, screen = self.waking(t - lit_at(ring))
            playing = t - PLAY - 0.028 * ring
            if t > PLAY:
                surge = math.exp(-playing / 0.5) if playing > 0 else 0
                rise = ease((t - PLAY - 0.3) / 0.9)
                light = [v * (1 + 0.9 * surge + 1.4 * rise) for v in light]
                screen = [v + (2.2 * surge + 1.5 * rise) * g for v, g in zip(screen, GREEN)]
            shine(eyes, *light)
            shine(glass, *screen)
            eyes.data = (self.first_eyes if first else self.eyes)[round(ease(playing / 0.3) * 8)]
        self.above.energy = 4.2e4 * ease((t - 4.6) / 1.6)
        self.far.energy = 2.2e6 * ease((t - 5.6) / 2.5)
        self.frame(t)

    @staticmethod
    def waking(since):
        """Colour arrives first, blue then red then green, and together they settle to white."""
        if since < 0:
            return [0, 0, 0], [0, 0, 0]
        up, white = ease(since / 0.08), ease((since - 0.35) / 0.6)
        blue = math.exp(-(((since - 0.05) / 0.10) ** 2))
        red = math.exp(-(((since - 0.24) / 0.12) ** 2))
        green = ease((since - 0.3) / 0.15) * math.exp(-max(0, since - 0.45) / 0.55)
        colour = [blue * b + red * r + green * g for r, g, b in zip(RED, GREEN, BLUE)]
        return [up * (11 * c + 7 * white) for c in colour], [2.6 * c * up for c in colour]

    def frame(self, t):
        distance, across, height, pitch, roll = field_camera(t)
        self.camera.location = (across, 0.18 - DEEP / 2 - distance, height)
        turn = Euler((math.radians(90 + pitch), 0, 0)).to_matrix() @ Euler((0, 0, math.radians(roll))).to_matrix()
        self.camera.rotation_mode, self.camera.rotation_quaternion = "QUATERNION", turn.to_quaternion()
        self.time.default_value, self.white.default_value = t, ease((distance - 5) / 15)


# ---- the logo


class Ending(Shot):
    """The first hit shows only the eyes and the edges. On the second, light sweeps across. At the end the eyes go out last."""

    WIDTH = WIDE + LOGO_GAP + len(WORDMARK[0])

    def __init__(self):
        super().__init__(samples=16)
        self.floor_surface.inputs["Specular IOR Level"].default_value = 0.04
        self.floor_roughness.inputs["To Min"].default_value, self.floor_roughness.inputs["To Max"].default_value = 0.2, 0.3
        metal = logo_metal()
        self.letters = []
        for left, rows in letters():
            cubes = {
                (x, y, TALL - 1 - r)
                for r, row in enumerate(rows)
                for x, square in enumerate(row)
                if square == "#"
                for y in range(LETTERS_DEEP)
            }
            left += WIDE + LOGO_GAP
            shape = put(solid("letter", cubes, metal, 0.2), left - self.WIDTH / 2)
            self.letters.append((shape, (left + len(rows[0]) / 2) / self.WIDTH))
        eye = lit_by_object("eye", (0, 0, 0), 0.5)
        glass = lit_by_object("glass", (0.004, 0.004, 0.005), 0.1, 0, 1)
        self.body = self.as_deep_as_letters(creature_shell(metal))
        shine(self.as_deep_as_letters(creature_glass(glass)), 0)
        self.eyes = {
            name: self.as_deep_as_letters(creature_eyes(eye, open_=open_))
            for name, open_ in (("open", 1), ("half", 0.5), ("shut", 0.22))
        }
        green = (0.05, 0.85, 0.38)
        self.behind = lamp((0, 46, 24), (150, 14), green, (0, 0, 5))
        self.low = lamp((0, 30, 3), (120, 3), green, (0, -30, 0))
        self.top = lamp((0, 20, 70), (140, 20), (0.8, 0.9, 1), (0, -4, 6))
        self.sweep = lamp((-90, -60, 34), (9, 40), (1, 1, 1), (-60, 0, 5), reflected=True)
        self.side = lamp((-150, 34, 16), (60, 26), green, (20, 0, 6), reflected=True)
        self.edge = lamp((-170, -10, 10), (20, 30), (0.85, 0.93, 1), (20, 0, 6), reflected=True)

    def as_deep_as_letters(self, mesh):
        shape = put(mesh, (WIDE - self.WIDTH) / 2)
        shape.scale.y = LETTERS_DEEP / DEEP
        shape.location.y = (LETTERS_DEEP - DEEP) / 2
        return shape

    def light(self, **energies):
        for name, energy in energies.items():
            getattr(self, name).data.energy = energy

    def pose(self, t):
        since = t - SECOND_HIT
        self.frame(since)
        if since < -0.01:
            self.first_hit(math.exp(-(t - FIRST_HIT) / 0.28))
        else:
            self.second_hit(max(0, since))

    def frame(self, since):
        out = 1 - (1 - min(1, since / 4.3)) ** 3 if since >= 0 else 0.11 * since / 0.8
        turn = math.radians(-17 + 11 * out)
        distance = (172 + 36 * out) * 0.72 * self.WIDTH / 107
        height, look = 4.2 + 6.5 * out, 6.2 - 1.4 * out
        self.camera.location = (math.sin(turn) * distance, -3 - math.cos(turn) * distance, height)
        self.camera.rotation_euler = (math.radians(90), 0, turn)
        self.camera.data.lens = 36
        self.camera.data.shift_y = -(height - look) / distance
        # Seen from one side, the nearer end looks longer. Keep the whole logo in the middle of the picture.
        sides = []
        for x, y in itertools.product((-self.WIDTH / 2, self.WIDTH / 2), (-DEEP / 2, LETTERS_DEEP - DEEP / 2)):
            x, y = x - self.camera.location.x, y - self.camera.location.y
            sides.append((x * math.cos(turn) + y * math.sin(turn)) / (y * math.cos(turn) - x * math.sin(turn)))
        self.camera.data.shift_x = (min(sides) + max(sides)) / 2

    def show_eyes(self, chosen, light):
        for name, eyes in self.eyes.items():
            eyes.hide_render = name != chosen
            shine(eyes, light)

    def first_hit(self, flare):
        for shape in (self.body, *(letter for letter, _ in self.letters)):
            shine(shape, 0)
        self.show_eyes("open", 7 * flare + 0.35)
        self.light(side=4.8e5 * flare, edge=8e4 * flare, behind=1.17e5 * flare, low=1.6e4 * flare, top=6.6e4 * flare, sweep=0)

    def second_hit(self, since):
        def settling(after, length):
            return math.exp(-max(0, after) / length)

        fade = 1 - ease(since - (LOGO_OUT - SECOND_HIT))

        def lit(after):
            return fade * ease(after / 0.5) * (1.5 + 0.5 * settling(after - 0.4, 0.5))

        # The sweep crosses first and the edges catch it, then each piece glows.
        x = (-0.12 + 1.25 * ease(since / 1.25) - 0.5) * self.WIDTH
        self.sweep.location = (x - 14, -52, 30)
        self.sweep.rotation_euler = facing(self.sweep.location, (x + 4, 0, 5))
        shine(self.body, lit(since - 0.38))
        for letter, across in self.letters:
            shine(letter, lit(since - 0.42 - 1.05 * across))
        blink = since - (BLINK - SECOND_HIT)
        eyes = "open"
        if 0 <= blink < 0.2:
            eyes = "shut" if 0.03 < blink < 0.11 or blink > 0.16 else "half"
        self.show_eyes(eyes, (9 * settling(since, 0.35) + 2.2) * (1 - ease((since - (EYES_OUT - SECOND_HIT)) / 0.5)))
        self.light(
            sweep=2.6e5 * ease(since / 0.08) * (1 - ease((since - 1.1) / 0.5)),
            side=3.2e5 * fade * (1.15 + 0.8 * settling(since, 0.8)),
            edge=5e4 * fade * (0.9 + settling(since, 0.8)),
            behind=9e4 * fade * (0.30 + 1.5 * settling(since, 0.6)),
            low=1.6e4 * fade * (0.35 + 1.2 * settling(since, 0.7)),
            top=6e4 * fade * (0.5 + settling(since, 0.8)),
        )
