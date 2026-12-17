"""Build pack_icon.png for the optional Neon Letters pack (starstone_letters_bp) in the workspace house style
(tools/render/pack_icon.py; spec: .claude/skills/bedrock-art/references/pack-icons.md).

The subject is the shipped glyph models of A, B and C, powered (neon_starstone_on, face_dimming false as in game), each
in its wall mount (`tel_starstone:mount` south: rotation [90, 0, 0]) on a row of vanilla deepslate bricks, through the
shared orthographic camera. The halo stands for the glyphs' light level 12. The pack is a sub-pack of Starstone, so it
takes its own accent hue (neon violet) instead of the core packs' night blue.

Run:  python -B mods/starstone/tools/make_letters_pack_icon.py [--preview PATH] [--variant floating|wall]
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

MOD = Path(__file__).resolve().parents[1]
WORKSPACE = MOD.parents[1]
sys.path.insert(0, str(WORKSPACE / 'tools' / 'render'))
import pack_icon as pi  # noqa: E402
from bedrock_model import full_block_geometry  # noqa: E402

RP = MOD / 'starstone_rp'
BRICKS = WORKSPACE / 'reference/vanilla/current/resource_packs/vanilla_1.21.90/textures/blocks/deepslate/deepslate_bricks.png'
ACCENT = (44, 26, 72)        # neon violet: Starstone's sub-pack hue
NEON = (90, 180, 255)        # halo colour of the powered glyphs
GLYPHS = 'abc'
MOUNT = [90, 0, 0]           # tel_starstone:mount 'south' (the block's permutation transformation)
YAW = -30
SCALE = 4.6


def glyph_geometry(key):
    data = json.loads((RP / 'models/blocks/starstone_neon.geo.json').read_text(encoding='utf-8'))
    return next(g for g in data['minecraft:geometry'] if g['description']['identifier'] == f'geometry.tel_starstone.neon_{key}')


def scene(variant):
    neon = Image.open(RP / 'textures/tel/starstone/blocks/neon/neon_starstone_on.png').convert('RGBA')
    mat = {'*': {'asset': 'neon', 'renderMethod': 'alpha_test', 'faceDimming': False}}
    quads = []
    for i, key in enumerate(GLYPHS):
        quads += pi.geometry_faces(glyph_geometry(key), mat, {'neon': neon},
                                   transform={'rotation': MOUNT}, offset=(16 * (i - 1), 0, 0))
    wall = []
    if variant == 'wall':
        bricks = Image.open(BRICKS).convert('RGBA')
        bmat = {'*': {'asset': 'bricks', 'renderMethod': 'opaque'}}
        for i in range(3):
            wall += pi.geometry_faces(full_block_geometry(), bmat, {'bricks': bricks}, offset=(16 * (i - 1), 0, -16))
    return quads, wall


def build(variant='wall', yaw=YAW, scale=SCALE):
    glyphs, wall = scene(variant)
    camera = pi.Camera(yaw, scale).placed(pi.all_points(glyphs + wall))
    img = pi.background(ACCENT)
    left, top, right, bottom = camera.box(pi.all_points(glyphs))
    pi.halo(img, ((left + right) / 2, (top + bottom) / 2), NEON, (right - left) * 0.62, strength=0.35)
    if variant == 'wall':
        foot = camera.project((0, 0, -8))
        l2, _, r2, _ = camera.box(pi.all_points(wall))
        pi.shadow_ellipse(img, foot[0], foot[1] + scale * 4, (r2 - l2) * 0.5, scale * 7)
    canvas = pi.Canvas(img)
    canvas.draw(wall, camera)
    canvas.draw(glyphs, camera)
    pi.check(img)
    return img


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--preview', metavar='PATH', help='write only this file, not the pack')
    ap.add_argument('--variant', choices=('floating', 'wall'), default='wall')
    args = ap.parse_args()
    img = build(args.variant)
    target = Path(args.preview) if args.preview else MOD / 'starstone_letters_bp/pack_icon.png'
    target.parent.mkdir(parents=True, exist_ok=True)
    img.convert('RGB').save(target)
    print('wrote', target)


if __name__ == '__main__':
    main()
