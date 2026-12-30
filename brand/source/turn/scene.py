"""The creature, its light and the camera, in Blender. One unit is a square of the logo; seen from the front, it is the logo."""

import math

import bpy
from mathutils import Vector

from marks import CREATURE
from timing import ease

WIDE, TALL, DEEP = len(CREATURE[0]), len(CREATURE), 10
GREEN = (0.02, 0.75, 0.32)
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


def material(name, color, roughness, coat=0.0, glow=0.0, soft=0.0):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    inputs = made.node_tree.nodes["Principled BSDF"].inputs
    inputs["Base Color"].default_value = (*color, 1)
    inputs["Roughness"].default_value = roughness
    inputs["Coat Weight"].default_value = coat
    inputs["Coat Roughness"].default_value = 0.08
    if glow:
        inputs["Emission Color"].default_value = (*color, 1)
        inputs["Emission Strength"].default_value = glow
    if soft:
        inputs["Subsurface Weight"].default_value = soft
        inputs["Subsurface Radius"].default_value = (1, 1, 1)
        inputs["Subsurface Scale"].default_value = 0.6
    return made


SHELL = material("shell", (0.86, 0.86, 0.85), 0.32, coat=0.5, soft=0.05)
GLASS = material("glass", (0.004, 0.004, 0.005), 0.12, coat=1)
EYE = material("eye", (1, 1, 1), 0.4, glow=5)


def bevel(thing, width, segments):
    modifier = thing.modifiers.new("bevel", "BEVEL")
    modifier.width, modifier.segments = width, segments
    return modifier


def solid(name, filled, surface, rounding):
    """One skin round the cubes that `filled` accepts, with rounded edges. y is 0 at the front."""
    cubes = {(x, y, z) for x in range(WIDE) for y in range(DEEP) for z in range(TALL) if filled(x, y, z)}
    corners, faces = {}, []
    for x, y, z in cubes:
        for (i, j, k), side in SIDES.items():
            if (x + i, y + j, z + k) not in cubes:
                faces.append([corners.setdefault((x + a, y + b, z + c), len(corners)) for a, b, c in side])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x - WIDE / 2, y - DEEP / 2, z) for x, y, z in corners], [], faces)
    mesh.update()
    mesh.materials.append(surface)
    thing = bpy.data.objects.new(name, mesh)
    SCENE.collection.objects.link(thing)
    flat = thing.modifiers.new("flat", "DECIMATE")
    flat.decimate_type, flat.angle_limit = "DISSOLVE", 0.01
    edges = bevel(thing, rounding, 5)
    edges.limit_method, edges.harden_normals = "ANGLE", True
    for face in mesh.polygons:
        face.use_smooth = True
    return thing


def drawn(x, z):
    return CREATURE[TALL - 1 - z][x] == "#"


def screen(x, z):
    return 2 <= x < WIDE - 2 and 4 <= z < TALL - 2


def body(x, y, z):
    if z < 2:  # the legs, at the front and the back
        return drawn(x, z) and not 2 <= y < DEEP - 2
    return z < TALL - 2 and not (screen(x, z) and y == 0)


solid("body", body, SHELL, 0.3)
solid("head", lambda x, y, z: z >= TALL - 2 and drawn(x, z) and y < DEEP - 2, SHELL, 0.3)
solid("neck", lambda x, y, z: 3 <= x < WIDE - 3 and 1 <= y < DEEP - 3 and z in (9, 10), SHELL, 0.05)
solid("glass", lambda x, y, z: screen(x, z) and y == 0, GLASS, 0.05).location.y = 0.45


def column():
    bpy.ops.mesh.primitive_cube_add(size=2)
    made = bpy.context.object
    made.data.materials.append(EYE)
    bevel(made, 0.08, 3)
    return made


COLUMNS = [column() for _ in range(8)]


def set_eyes(play, openness):
    """The eyes slide together and sharpen into the play button: eight columns half a square wide, each half a square
    shorter than the one before. At rest each eye is one block with soft edges."""
    resting = play < 0.02
    for i, thing in enumerate(COLUMNS):
        thing.hide_render = resting and i not in (0, 4)
        eye = (5 if i < 4 else 8) + i / 2
        left = eye + (6.7 + i / 2 - eye) * play
        width = 2 if resting else 0.501  # a hair wider, so no seam shows
        if resting:
            left = eye
        size = (width, 0.5, (4 - i / 2 * play) * openness)
        thing.modifiers["bevel"].width = 0.08 if resting else 0.0001
        for vertex in thing.data.vertices:
            vertex.co = [math.copysign(s / 2, c) for c, s in zip(vertex.co, size)]
        thing.data.update()
        thing.location = (left + (1 if resting else 0.25) - WIDE / 2, 0.42 - DEEP / 2, 7 - 0.12 * play)


def area(place, size, power, color=(1, 1, 1)):
    light = bpy.data.lights.new("light", "AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = size
    light.energy, light.color = power, color
    thing = bpy.data.objects.new("light", light)
    SCENE.collection.objects.link(thing)
    thing.location = place
    thing.visible_glossy = color != GREEN  # the green lights the creature, and doesn't show in the floor
    thing.rotation_euler = (Vector((0, 0, 6)) - Vector(place)).to_track_quat("-Z", "Y").to_euler()
    return light


bpy.ops.mesh.primitive_plane_add(size=400)
bpy.context.object.data.materials.append(material("floor", (0.006, 0.006, 0.0065), 0.28))
SCENE.world = bpy.data.worlds.new("world")
SCENE.world.use_nodes = True
SCENE.world.node_tree.nodes["Background"].inputs[0].default_value = (0.0024, 0.0024, 0.0024, 1)
area((-22, -20, 30), (16, 16), 30000)
area((26, -26, 12), (10, 20), 4500)
RIMS = [(area((20, 30, 16), (6, 26), 11000, GREEN), 11000), (area((-24, 30, 14), (5, 24), 8800, GREEN), 8800)]

CAMERA = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
CAMERA.data.lens = 124
SCENE.collection.objects.link(CAMERA)
SCENE.camera = CAMERA


def aim(around, above):
    a, b = math.radians(around), math.radians(above)
    middle = Vector((0, 0, 6))
    CAMERA.location = middle + Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b))) * 122
    CAMERA.rotation_euler = (middle - CAMERA.location).to_track_quat("-Z", "Y").to_euler()


SETTINGS = SCENE.render
SETTINGS.engine = "CYCLES"
SETTINGS.resolution_x, SETTINGS.resolution_y = 1920, 1080
SETTINGS.use_persistent_data = True
SCENE.cycles.device = "CPU"
SCENE.cycles.samples = 12
SCENE.cycles.use_denoising = True
SCENE.cycles.max_bounces = 6
SCENE.view_settings.view_transform = "AgX"
SCENE.view_settings.look = "AgX - Medium High Contrast"


def render(moment, path):
    play, eyes, around, above = moment
    set_eyes(play, eyes)
    aim(around, above)
    for light, full in RIMS:  # the green comes up only as it turns
        light.energy = full * ease(abs(around) / 26)
    SETTINGS.filepath = str(path)
    bpy.ops.render.render(write_still=True)
