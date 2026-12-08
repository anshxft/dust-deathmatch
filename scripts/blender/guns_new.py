"""
Five more first-person guns for guns.py (it imports this and registers them): M4 carbine, Winchester lever rifle,
drum-fed Thompson, belt-fed machine gun and Mauser C96. Same conventions as guns.py: +X forward, Z up, pt_* points,
parts named mag* come out on reload, and a 'break' node is the part the game swings (lever, feed cover).
`G` is the guns.py module, for its helpers.
"""
import math


def hinged(G, parts, hinge_x, hinge_z):
    """Joins parts into the 'break' node, its origin on the hinge."""
    brk = G.merge(parts, 'break')
    G.bpy.context.scene.cursor.location = (hinge_x, 0, hinge_z)
    G.bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return brk


def m4(G):
    box, side, tube, turned, pin, teeth, point = G.box, G.side, G.tube, G.turned, G.pin, G.teeth, G.point
    P = []
    upper = side('upper', [(-0.17, 0.022), (0.12, 0.022), (0.12, 0.062), (0.1, 0.07), (-0.16, 0.07), (-0.17, 0.062)], 0.032, 'Black', bevel=0.002)
    G.cut(upper, box('port', -0.03, 0.055, 0.032, 0.052, 0.02, 'Black', y=-0.017, bevel=0))
    P.append(upper)
    P.append(box('bolt_carrier', -0.028, 0.052, 0.034, 0.05, 0.006, 'LightMetal', y=-0.012, bevel=0.0008))
    P.append(side('dust_door', [(-0.03, 0.024), (0.055, 0.024), (0.055, 0.032), (-0.03, 0.032)], 0.004, 'DarkMetal', y=-0.0175, bevel=0.0008))
    P.append(turned('forward_assist', [(0, 0.0085), (0.012, 0.0085), (0.016, 0.006), (0.016, 0.0)], 'DarkMetal', 'Y', (-0.075, -0.029, 0.048), 16))
    P.append(side('deflector', [(-0.06, 0.036), (-0.032, 0.036), (-0.038, 0.058), (-0.054, 0.058)], 0.008, 'Black', y=-0.019, bevel=0.002))
    P.append(side('lower', [(-0.17, 0.024), (0.09, 0.024), (0.09, -0.028), (0.02, -0.032), (0.012, -0.004), (-0.1, -0.006), (-0.17, 0.006)], 0.03, 'DarkMetal', bevel=0.0022))
    P.append(box('magwell_flare', 0.018, 0.092, -0.036, -0.026, 0.032, 'DarkMetal', bevel=0.002))
    for x, z in ((-0.155, 0.014), (0.08, 0.012), (-0.07, 0.004), (-0.035, 0.008)):
        P.append(pin(f'takedown{x}', 0.0035, x, z, 0.034, 'LightMetal', segs=10))
    P.append(box('release_button', -0.004, 0.012, -0.008, 0.004, 0.006, 'Metal', y=-0.017, bevel=0.001))
    P.append(box('selector', -0.082, -0.054, 0.008, 0.013, 0.004, 'Metal', y=0.017, bevel=0.0008))
    P.append(side('charging_handle', [(-0.19, 0.062), (-0.16, 0.062), (-0.16, 0.07), (-0.185, 0.07)], 0.044, 'Black', bevel=0.0015))
    P.append(box('rail', -0.16, 0.12, 0.07, 0.076, 0.022, 'Black', bevel=0.0006))
    P += teeth('top_tooth', -0.158, 0.118, 0.076, 0.024, 'Black')
    # quad-rail handguard with teeth on the bottom and both sides
    P.append(turned('delta_ring', [(0, 0.02), (0.006, 0.027), (0.016, 0.027), (0.018, 0.022)], 'DarkMetal', 'X', (0.12, 0, 0.046), 24))
    guard = box('handguard', 0.138, 0.34, 0.022, 0.07, 0.046, 'Black', bevel=0.008)
    for k, x in enumerate((0.16, 0.2, 0.24, 0.28)):
        for s in (-1, 1):
            G.cut(guard, box(f'vent{k}{s}', x, x + 0.022, 0.054, 0.062, 0.012, 'Black', y=s * 0.023, bevel=0))
    P.append(guard)
    P += teeth('hg_top', 0.14, 0.338, 0.07, 0.022, 'Black')
    for s in (-1, 1):
        P.append(box(f'side_rail{s}', 0.145, 0.33, 0.038, 0.048, 0.006, 'Black', y=s * 0.025, bevel=0.0006))
        for k in range(18):
            x = 0.148 + k * 0.01
            P.append(box(f'side_tooth{s}{k}', x, x + 0.005, 0.036, 0.05, 0.004, 'Black', y=s * 0.0285, bevel=0.0004))
    P.append(box('low_rail', 0.145, 0.33, 0.014, 0.022, 0.016, 'Black', bevel=0.0006))
    for k in range(18):
        x = 0.148 + k * 0.01
        P.append(box(f'low_tooth{k}', x, x + 0.005, 0.01, 0.014, 0.018, 'Black', bevel=0.0004))
    P.append(side('foregrip', [(0.23, 0.01), (0.265, 0.01), (0.252, -0.07), (0.222, -0.07)], 0.026, 'Black2', bevel=0.007))
    # barrel, gas block with the triangular front sight, birdcage flash hider
    P.append(tube('barrel', 0.0085, 0.34, 0.52, 'DarkMetal', z=0.046))
    P.append(box('gas_block', 0.37, 0.402, 0.034, 0.06, 0.022, 'Black', bevel=0.003))
    P.append(side('front_sight', [(0.366, 0.058), (0.406, 0.058), (0.394, 0.108), (0.384, 0.108)], 0.014, 'Black', bevel=0.0015,
                  holes=[[(0.376, 0.064), (0.396, 0.064), (0.389, 0.088)]]))
    for s in (-1, 1):
        P.append(box(f'sight_ear{s}', 0.382, 0.396, 0.104, 0.124, 0.003, 'Black', y=s * 0.008, bevel=0.001))
    P.append(box('front_post', 0.388, 0.391, 0.108, 0.119, 0.0025, 'LightMetal', bevel=0))
    hider = turned('flash_hider', [(0, 0.0095), (0.006, 0.012), (0.05, 0.012), (0.052, 0.009), (0.052, 0.0045)], 'DarkMetal', 'X', (0.52, 0, 0.046), 20)
    for k, y in enumerate((-0.011, 0.0, 0.011)):
        G.cut(hider, box(f'slot{k}', 0.53, 0.562, 0.052, 0.062, 0.004, 'DarkMetal', y=y, bevel=0))
    P.append(hider)
    # flip-up rear sight
    P.append(box('rear_base', -0.15, -0.115, 0.08, 0.09, 0.026, 'Black', bevel=0.0015))
    aperture = box('rear_aperture', -0.14, -0.128, 0.09, 0.126, 0.02, 'Black', bevel=0.0015)
    G.cut(aperture, tube('peep', 0.0035, -0.15, -0.12, 'Black', z=0.116, segs=12))
    P.append(aperture)
    P.append(pin('windage', 0.006, -0.134, 0.098, 0.034, 'DarkMetal', segs=14))
    # collapsible stock on its buffer tube, pistol grip, trigger
    P.append(tube('buffer_tube', 0.0145, -0.31, -0.17, 'DarkMetal', z=0.038))
    for k in range(5):
        P.append(box(f'notch{k}', -0.29 + k * 0.024, -0.282 + k * 0.024, 0.018, 0.026, 0.008, 'DarkMetal', bevel=0.0008))
    P.append(side('stock', [(-0.25, 0.058), (-0.36, 0.06), (-0.37, -0.05), (-0.34, -0.052), (-0.28, 0.0), (-0.25, 0.012)], 0.04, 'Black2', bevel=0.006,
                  holes=[[(-0.35, 0.012), (-0.3, 0.012), (-0.35, -0.028)]]))
    P.append(box('butt_pad', -0.382, -0.37, -0.054, 0.062, 0.044, 'Black', bevel=0.004))
    P.append(side('grip', [(-0.1, -0.004), (-0.062, -0.004), (-0.082, -0.1), (-0.125, -0.108)], 0.028, 'Black2', bevel=0.006))
    for k in range(5):
        P.append(box(f'grip_ridge{k}', -0.115 + k * 0.004, -0.09 + k * 0.004, -0.092 + k * 0.016, -0.088 + k * 0.016, 0.031, 'Black', bevel=0.0008))
    P.append(side('guard', [(-0.066, -0.004), (0.01, -0.004), (0.0, -0.044), (-0.07, -0.044)], 0.008, 'DarkMetal', bevel=0.001,
                  holes=[[(-0.062, -0.008), (0.004, -0.008), (-0.004, -0.04), (-0.064, -0.04)]]))
    P.append(side('trigger', [(-0.038, -0.006), (-0.03, -0.006), (-0.034, -0.02), (-0.042, -0.032), (-0.046, -0.03)], 0.006, 'Metal', bevel=0.0008))
    P += G.curved_mag('mag', 0.055, -0.02, 0.17, 0.058, 0.024, 0.32, 'Metal')
    for k, d in enumerate((-0.014, 0.012)):
        P += G.curved_mag(f'mag_rib{k}', 0.055, -0.036, 0.145, 0.006, 0.027, 0.32, 'Metal', dx0=d, plate=False)
    pts = [point('grip', -0.092, 0, -0.052), point('support', 0.248, 0, -0.03), point('muzzle', 0.572, 0, 0.046), point('sight', 0.0, 0, 0.116)]
    return G.gun('m4', P), pts


def winchester(G):
    box, side, tube, turned, pin, point = G.box, G.side, G.tube, G.turned, G.pin, G.point
    P = []
    P.append(side('receiver', [(-0.1, -0.022), (0.07, -0.022), (0.07, 0.034), (-0.07, 0.038), (-0.1, 0.022)], 0.032, 'Brass', bevel=0.003))
    P.append(box('loading_gate', -0.03, 0.03, -0.006, 0.012, 0.004, 'LightMetal', y=-0.017, bevel=0.0014))
    P.append(box('side_plate', -0.085, 0.055, -0.016, 0.026, 0.002, 'Brass', y=0.017, bevel=0.0012))
    for x, z in ((-0.07, 0.002), (-0.045, 0.022), (0.04, -0.01), (0.055, 0.02)):
        P.append(pin(f'screw{x}', 0.0028, x, z, 0.0356, 'Blued', segs=10))
    P.append(box('bolt', -0.06, 0.03, 0.034, 0.042, 0.012, 'LightMetal', bevel=0.0015))
    P.append(side('hammer', [(-0.095, 0.022), (-0.08, 0.034), (-0.09, 0.056), (-0.108, 0.06), (-0.106, 0.05), (-0.096, 0.044)], 0.009, 'Blued', bevel=0.0012))
    # octagonal barrel over a tube magazine
    P.append(turned('barrel', [(0, 0.011), (0.5, 0.01)], 'Blued', 'X', (0.07, 0, 0.02), 8, bevel=0.0006, smooth=False))
    P.append(turned('crown', [(0, 0.0095), (0.004, 0.0085), (0.004, 0.0045)], 'Blued', 'X', (0.57, 0, 0.02), 16))
    P.append(tube('tube_under', 0.0085, 0.07, 0.545, 'Blued', z=-0.003))
    P.append(turned('tube_cap', [(0, 0.0085), (0.008, 0.0085), (0.012, 0.005), (0.012, 0.0)], 'Brass', 'X', (0.545, 0, -0.003), 16))
    for x in (0.31, 0.52):
        P.append(box(f'band{x}', x, x + 0.016, -0.015, 0.034, 0.028, 'Blued', bevel=0.004))
    P.append(side('front_sight', [(0.545, 0.03), (0.562, 0.03), (0.556, 0.05), (0.551, 0.05)], 0.003, 'Brass', bevel=0))
    P.append(side('rear_sight', [(0.12, 0.03), (0.16, 0.03), (0.16, 0.034), (0.128, 0.048), (0.12, 0.048)], 0.016, 'Blued', bevel=0.0008,
                  holes=[[(0.122, 0.042), (0.126, 0.042), (0.126, 0.05), (0.122, 0.05)]]))
    P.append(side('forend', [(0.072, -0.022), (0.3, -0.018), (0.312, 0.004), (0.3, 0.014), (0.072, 0.014)], 0.034, 'Wood', bevel=0.006))
    P.append(side('stock', [(-0.095, 0.022), (-0.1, -0.022), (-0.14, -0.036), (-0.2, -0.04), (-0.43, -0.098), (-0.44, -0.09), (-0.435, 0.026), (-0.2, 0.004), (-0.13, 0.022)],
                  0.034, 'Wood', bevel=0.007))
    P.append(side('butt_plate', [(-0.45, -0.1), (-0.44, -0.1), (-0.434, 0.028), (-0.444, 0.034), (-0.452, 0.01)], 0.038, 'Brass', bevel=0.002))
    P.append(turned('swivel', [(-0.004, 0.007), (0.004, 0.007)], 'Blued', 'Y', (-0.34, 0, -0.08), 12))
    P.append(side('trigger', [(-0.062, -0.022), (-0.054, -0.022), (-0.058, -0.036), (-0.066, -0.044), (-0.07, -0.042)], 0.005, 'Blued', bevel=0.0007))
    # the lever: pivot at the front, guard around the trigger, the loop the fingers go through behind it
    lever = side('lever', [(0.0, -0.02), (0.012, -0.028), (-0.03, -0.062), (-0.13, -0.072), (-0.158, -0.056), (-0.14, -0.04), (-0.095, -0.03), (-0.09, -0.022), (-0.04, -0.022)],
                 0.01, 'Blued', bevel=0.0016, holes=[
                     [(-0.084, -0.03), (-0.034, -0.03), (-0.052, -0.052), (-0.082, -0.054)],
                     [(-0.096, -0.04), (-0.132, -0.048), (-0.144, -0.056), (-0.128, -0.064), (-0.094, -0.058)],
                 ])
    objs = G.gun('lever', P)
    pts = [point('grip', -0.12, 0, -0.046), point('support', 0.2, 0, -0.024), point('muzzle', 0.575, 0, 0.02), point('sight', 0.0, 0, 0.05)]
    return objs + [hinged(G, [lever], 0.004, -0.024)], pts


def tommy(G):
    box, side, tube, turned, pin, point = G.box, G.side, G.tube, G.turned, G.pin, G.point
    P = []
    receiver = side('receiver', [(-0.15, 0.0), (0.12, 0.0), (0.12, 0.05), (-0.13, 0.05), (-0.15, 0.036)], 0.038, 'Blued', bevel=0.003)
    G.cut(receiver, box('port', -0.035, 0.035, 0.018, 0.038, 0.02, 'Blued', y=-0.02, bevel=0))
    P.append(receiver)
    P.append(box('lower_frame', -0.15, 0.03, -0.024, 0.002, 0.032, 'DarkMetal', bevel=0.002))
    P.append(box('bolt', -0.033, 0.033, 0.02, 0.036, 0.006, 'LightMetal', y=-0.014, bevel=0.001))
    P.append(box('slot', -0.04, 0.08, 0.048, 0.0505, 0.008, 'Black', bevel=0))
    P.append(turned('cocking_knob', [(0, 0.005), (0.012, 0.005), (0.013, 0.01), (0.022, 0.009), (0.022, 0.0)], 'LightMetal', 'Z', (0.045, 0, 0.049), 16))
    for k, x in enumerate((-0.11, -0.04, 0.09)):
        P.append(pin(f'frame_pin{k}', 0.004, x, -0.008, 0.036, 'LightMetal', segs=10))
    for x in (-0.09, -0.065):
        P.append(pin(f'selector{x}', 0.006, x, 0.014, 0.044, 'LightMetal', segs=12))
    P.append(side('rear_sight', [(-0.125, 0.05), (-0.085, 0.05), (-0.09, 0.076), (-0.108, 0.076)], 0.026, 'Blued', bevel=0.0015,
                  holes=[[(-0.106, 0.064), (-0.096, 0.064), (-0.096, 0.072), (-0.106, 0.072)]]))
    # finned barrel and Cutts compensator
    P.append(tube('barrel', 0.0095, 0.12, 0.36, 'Blued', z=0.028))
    for k in range(18):
        P.append(turned(f'fin{k}', [(0, 0.0165), (0.0038, 0.0165)], 'DarkMetal', 'X', (0.128 + k * 0.0085, 0, 0.028), 24))
    comp = turned('compensator', [(0, 0.011), (0.006, 0.014), (0.056, 0.014), (0.06, 0.01), (0.06, 0.005)], 'Blued', 'X', (0.36, 0, 0.028), 20)
    for k in range(4):
        G.cut(comp, box(f'comp{k}', 0.37 + k * 0.011, 0.375 + k * 0.011, 0.034, 0.05, 0.016, 'Blued', bevel=0))
    P.append(comp)
    P.append(side('front_sight', [(0.395, 0.04), (0.41, 0.04), (0.405, 0.066), (0.4, 0.066)], 0.004, 'Blued', bevel=0))
    # walnut front pistol grip with finger swells, rear grip and stock
    P.append(box('grip_iron', 0.12, 0.2, 0.0, 0.016, 0.022, 'Blued', bevel=0.002))
    P.append(side('foregrip', [(0.15, 0.004), (0.2, 0.004), (0.196, -0.022), (0.188, -0.032), (0.194, -0.046), (0.184, -0.058), (0.188, -0.076), (0.15, -0.078),
                               (0.14, -0.04)], 0.03, 'Wood', bevel=0.007))
    P.append(side('grip', [(-0.12, -0.022), (-0.078, -0.022), (-0.096, -0.11), (-0.14, -0.118), (-0.138, -0.08)], 0.03, 'Wood', bevel=0.007))
    P.append(side('stock', [(-0.148, 0.036), (-0.15, -0.004), (-0.2, -0.014), (-0.39, -0.082), (-0.4, -0.074), (-0.394, 0.022), (-0.22, 0.024)], 0.038, 'Wood', bevel=0.007))
    P.append(side('butt_plate', [(-0.408, -0.084), (-0.398, -0.084), (-0.392, 0.024), (-0.402, 0.024)], 0.04, 'Blued', bevel=0.002))
    P.append(side('guard', [(-0.07, -0.022), (-0.012, -0.022), (-0.022, -0.056), (-0.074, -0.058)], 0.008, 'Blued', bevel=0.0012,
                  holes=[[(-0.066, -0.026), (-0.018, -0.026), (-0.026, -0.052), (-0.07, -0.054)]]))
    P.append(side('trigger', [(-0.048, -0.022), (-0.04, -0.022), (-0.044, -0.036), (-0.052, -0.046), (-0.056, -0.044)], 0.006, 'LightMetal', bevel=0.0008))
    # 50-round drum with its face plate, spokes and winding key
    cx, cz = 0.045, -0.078
    P.append(turned('mag_drum', [(-0.031, 0.0), (-0.031, 0.07), (-0.026, 0.078), (0.026, 0.078), (0.031, 0.07), (0.031, 0.0)], 'DarkMetal', 'Y', (cx, 0, cz), 40))
    for s in (-1, 1):
        P.append(turned(f'mag_ring{s}', [(0, 0.058), (0.003, 0.058), (0.003, 0.05), (0, 0.05)], 'Metal', 'Y', (cx, s * 0.031 - 0.0015, cz), 40))
        P.append(turned(f'mag_hub{s}', [(0, 0.0), (0, 0.016), (0.006, 0.014), (0.006, 0.0)], 'Metal', 'Y', (cx, s * 0.033 - 0.003, cz), 20))
    for k in range(6):
        a = k * math.pi / 3
        P.append(side(f'mag_spoke{k}', [(cx + math.cos(a + d) * r, cz + math.sin(a + d) * r) for r, d in ((0.016, -0.2), (0.052, -0.05), (0.052, 0.05), (0.016, 0.2))],
                      0.065, 'Metal', bevel=0.001))
    P.append(box('mag_key', cx - 0.022, cx + 0.022, cz - 0.004, cz + 0.004, 0.004, 'LightMetal', y=-0.039, bevel=0.0012))
    P.append(box('mag_lips', cx - 0.016, cx + 0.016, -0.01, 0.004, 0.022, 'DarkMetal', bevel=0.002))
    pts = [point('grip', -0.108, 0, -0.068), point('support', 0.17, 0, -0.048), point('muzzle', 0.422, 0, 0.028), point('sight', 0.0, 0, 0.068)]
    return G.gun('tommy', P), pts


def lmg(G):
    box, side, tube, turned, pin, teeth, point = G.box, G.side, G.tube, G.turned, G.pin, G.teeth, G.point
    P = []
    P.append(side('receiver', [(-0.17, -0.012), (0.17, -0.012), (0.17, 0.044), (-0.17, 0.044)], 0.05, 'Green', bevel=0.004))
    P.append(box('trigger_pack', -0.15, -0.01, -0.034, -0.01, 0.036, 'DarkMetal', bevel=0.003))
    for x in (-0.15, -0.09, 0.02, 0.09, 0.15):
        for z in (-0.004, 0.034):
            P.append(pin(f'rivet{x}{z}', 0.0035, x, z, 0.054, 'LightMetal', segs=10))
    P.append(box('feed_tray', -0.04, 0.09, 0.044, 0.05, 0.056, 'DarkMetal', bevel=0.001))
    P.append(box('charging_handle', 0.07, 0.1, 0.006, 0.022, 0.022, 'LightMetal', y=-0.034, bevel=0.003))
    P.append(box('handle_slot', -0.06, 0.12, 0.01, 0.018, 0.002, 'Black', y=-0.026, bevel=0))
    # barrel with a slotted heat shield, gas tube, flash hider, folded bipod and carry handle
    P.append(tube('barrel', 0.0105, 0.17, 0.6, 'Blued', z=0.022))
    shield = turned('shield', [(0, 0.02), (0.2, 0.02), (0.2, 0.017), (0, 0.017)], 'DarkMetal', 'X', (0.19, 0, 0.022), 24)
    for k in range(6):
        x = 0.205 + k * 0.03
        G.cut(shield, box(f'vent_y{k}', x, x + 0.018, 0.016, 0.028, 0.06, 'DarkMetal', bevel=0))
    P.append(shield)
    P.append(tube('gas_tube', 0.0085, 0.17, 0.44, 'Metal', z=-0.004))
    P.append(box('gas_block', 0.42, 0.455, -0.014, 0.036, 0.03, 'Blued', bevel=0.003))
    P.append(turned('hider', [(0, 0.011), (0.008, 0.016), (0.05, 0.013), (0.05, 0.006)], 'Blued', 'X', (0.6, 0, 0.022), 20))
    for s in (-1, 1):
        P.append(tube(f'bipod_leg{s}', 0.005, 0.26, 0.5, 'DarkMetal', y=s * 0.022, z=-0.016, segs=10))
        P.append(box(f'bipod_foot{s}', 0.25, 0.268, -0.03, -0.01, 0.012, 'DarkMetal', y=s * 0.024, bevel=0.002))
    P.append(pin('bipod_pivot', 0.007, 0.495, -0.012, 0.056, 'Metal', segs=14))
    P.append(side('carry_handle', [(0.2, 0.04), (0.214, 0.04), (0.232, 0.092), (0.3, 0.092), (0.304, 0.108), (0.226, 0.108)], 0.012, 'Black2', bevel=0.003))
    P.append(side('front_sight', [(0.5, 0.032), (0.52, 0.032), (0.514, 0.09), (0.506, 0.09)], 0.006, 'Blued', bevel=0.001))
    P.append(box('handguard', 0.17, 0.25, -0.036, -0.012, 0.044, 'Black2', bevel=0.008))
    # skeleton stock and pistol grip
    P.append(side('stock', [(-0.17, 0.04), (-0.4, 0.04), (-0.42, 0.03), (-0.42, -0.09), (-0.39, -0.092), (-0.3, -0.028), (-0.17, -0.012)], 0.034, 'Black2', bevel=0.007,
                  holes=[[(-0.39, 0.012), (-0.27, 0.012), (-0.31, -0.012), (-0.39, -0.058)]]))
    P.append(box('butt_pad', -0.434, -0.42, -0.094, 0.044, 0.04, 'Black', bevel=0.004))
    P.append(side('grip', [(-0.1, -0.032), (-0.06, -0.032), (-0.08, -0.122), (-0.122, -0.128)], 0.03, 'Black2', bevel=0.007))
    P.append(side('guard', [(-0.062, -0.032), (-0.008, -0.032), (-0.02, -0.064), (-0.066, -0.066)], 0.008, 'DarkMetal', bevel=0.001,
                  holes=[[(-0.058, -0.036), (-0.014, -0.036), (-0.023, -0.06), (-0.062, -0.062)]]))
    P.append(side('trigger', [(-0.04, -0.032), (-0.032, -0.032), (-0.036, -0.044), (-0.044, -0.056), (-0.048, -0.054)], 0.006, 'LightMetal', bevel=0.0008))
    # ammo box with its lid, latch and the belt climbing into the feed tray (all comes off on reload)
    P.append(box('mag_box', -0.005, 0.11, -0.13, -0.03, 0.07, 'Green', y=0.012, bevel=0.006))
    P.append(box('mag_lid', -0.008, 0.113, -0.034, -0.024, 0.074, 'DarkMetal', y=0.012, bevel=0.0015))
    P.append(box('mag_latch', 0.04, 0.066, -0.056, -0.034, 0.004, 'LightMetal', y=0.049, bevel=0.0015))
    for k in range(3):
        P.append(box(f'mag_stamp{k}', 0.004 + k * 0.036, 0.03 + k * 0.036, -0.112, -0.074, 0.002, 'DarkMetal', y=0.048, bevel=0.001))
    for k, (y, z) in enumerate(((0.04, -0.022), (0.043, -0.01), (0.044, 0.002), (0.044, 0.014), (0.042, 0.026), (0.038, 0.037), (0.03, 0.046))):
        P.append(turned(f'mag_round{k}', [(0, 0.0048), (0.036, 0.0048), (0.044, 0.003), (0.054, 0.0)], 'Brass', 'X', (0.012, y, z), 10))
        P.append(box(f'mag_link{k}', 0.02, 0.028, z - 0.005, z + 0.005, 0.012, 'DarkMetal', y=y, bevel=0.0005))
    # the feed cover, hinged at the back: it swings up while the belt is laid in
    cover = [box('cover', -0.062, 0.1, 0.052, 0.07, 0.052, 'Green', bevel=0.005), box('cover_rail', -0.05, 0.09, 0.07, 0.075, 0.022, 'Black', bevel=0.0008),
             box('cover_sight', -0.058, -0.04, 0.075, 0.098, 0.022, 'Black', bevel=0.0015), box('cover_latch', 0.092, 0.108, 0.05, 0.062, 0.03, 'LightMetal', bevel=0.0015)]
    cover += teeth('cover_tooth', -0.034, 0.088, 0.075, 0.024, 'Black')
    objs = G.gun('lmg', P)
    pts = [point('grip', -0.092, 0, -0.078), point('support', 0.21, 0, -0.036), point('muzzle', 0.652, 0, 0.022), point('sight', 0.0, 0, 0.098)]
    return objs + [hinged(G, cover, -0.062, 0.054)], pts


def mauser(G):
    box, side, tube, turned, pin, point = G.box, G.side, G.tube, G.turned, G.pin, G.point
    P = []
    P.append(side('upper', [(-0.055, 0.012), (0.075, 0.012), (0.075, 0.042), (-0.04, 0.044), (-0.055, 0.034)], 0.024, 'Blued', bevel=0.002))
    P.append(side('frame', [(-0.05, 0.012), (0.075, 0.012), (0.07, -0.004), (0.016, -0.008), (-0.034, -0.018), (-0.052, -0.004)], 0.022, 'CaseHardened', bevel=0.0016))
    # the fixed magazine ahead of the trigger, with its milled panels
    P.append(side('well', [(0.012, -0.004), (0.058, -0.004), (0.054, -0.062), (0.014, -0.062)], 0.022, 'Blued', bevel=0.002))
    for s in (-1, 1):
        P.append(side(f'panel{s}', [(0.018, -0.012), (0.05, -0.012), (0.047, -0.052), (0.02, -0.052)], 0.002, 'DarkMetal', y=s * 0.0115, bevel=0.0008))
    P.append(box('floorplate', 0.012, 0.056, -0.068, -0.06, 0.025, 'DarkMetal', bevel=0.0015))
    P.append(box('bolt', -0.075, -0.02, 0.036, 0.047, 0.012, 'LightMetal', bevel=0.002))
    P.append(box('bolt_ears', -0.082, -0.066, 0.032, 0.05, 0.02, 'LightMetal', bevel=0.003))
    P.append(box('clip_guide', 0.004, 0.026, 0.043, 0.05, 0.026, 'Blued', bevel=0.001))
    P.append(side('hammer', [(-0.052, 0.006), (-0.044, 0.016), (-0.062, 0.036), (-0.074, 0.03), (-0.07, 0.016)], 0.008, 'CaseHardened', bevel=0.0012))
    P.append(turned('ring_hammer', [(-0.004, 0.008), (0.004, 0.008)], 'CaseHardened', 'Y', (-0.07, 0, 0.028), 16))
    P.append(tube('barrel', 0.0062, 0.075, 0.2, 'Blued', z=0.029, segs=24))
    P.append(turned('barrel_root', [(0, 0.012), (0.014, 0.0105), (0.03, 0.0065)], 'Blued', 'X', (0.072, 0, 0.029), 20))
    P.append(turned('crown', [(0, 0.0072), (0.006, 0.0072), (0.006, 0.0035)], 'Blued', 'X', (0.2, 0, 0.029), 18))
    P.append(side('front_sight', [(0.19, 0.035), (0.203, 0.035), (0.199, 0.052), (0.194, 0.052)], 0.003, 'Blued', bevel=0))
    P.append(side('tangent_sight', [(0.028, 0.044), (0.07, 0.044), (0.068, 0.049), (0.032, 0.054)], 0.012, 'Blued', bevel=0.0008))
    for k in range(5):
        P.append(box(f'range{k}', 0.036 + k * 0.006, 0.038 + k * 0.006, 0.049, 0.054, 0.013, 'LightMetal', bevel=0))
    P.append(side('guard', [(-0.034, -0.012), (0.014, -0.006), (0.012, -0.03), (-0.002, -0.04), (-0.03, -0.038)], 0.007, 'Blued', bevel=0.001,
                  holes=[[(-0.028, -0.016), (0.008, -0.012), (0.007, -0.027), (-0.004, -0.035), (-0.026, -0.033)]]))
    P.append(side('trigger', [(-0.012, -0.01), (-0.005, -0.01), (-0.008, -0.02), (-0.014, -0.028), (-0.018, -0.027)], 0.005, 'Blued', bevel=0.0006))
    # broomhandle grip with its grooves and lanyard ring
    P.append(side('grip', [(-0.052, -0.006), (-0.03, -0.016), (-0.044, -0.062), (-0.052, -0.088), (-0.068, -0.098), (-0.086, -0.088), (-0.082, -0.06), (-0.066, -0.022)],
                  0.03, 'DarkWood', bevel=0.009))
    for k in range(7):
        z = -0.03 - k * 0.009
        P.append(box(f'groove{k}', -0.072 - k * 0.0018, -0.044 - k * 0.0016, z, z + 0.0022, 0.0315, 'Wood', bevel=0.0006))
    P.append(pin('grip_screw', 0.0035, -0.062, -0.056, 0.033, 'LightMetal'))
    P.append(turned('lanyard', [(-0.002, 0.008), (0.002, 0.008)], 'LightMetal', 'Y', (-0.072, 0, -0.103), 14))
    for x, z in ((-0.04, 0.0), (0.064, 0.004)):
        P.append(pin(f'screw{x}', 0.0025, x, z, 0.025, 'LightMetal'))
    pts = [point('grip', -0.06, 0, -0.044), point('support', -0.062, 0.028, -0.062), point('muzzle', 0.208, 0, 0.029), point('sight', 0.0, 0, 0.054)]
    return G.gun('mauser', P), pts


GUNS = {name: (build, name) for name, build in (('m4', m4), ('lever', winchester), ('tommy', tommy), ('lmg', lmg), ('mauser', mauser))}
