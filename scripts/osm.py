"""Turn an OpenStreetMap export of Marina Bay into the scene's city data (src/data/marina.json).

The scene is laid out around Marina Bay Sands: its middle tower is the origin, its row of towers runs along
+x (north tower at -x), +z points across the bay towards the Merlion, and one unit is the distance that makes
the real towers line up with the model (about 5.4 m). Buildings keep their real footprints and heights;
the bay's water, shoreline, promenade trees and roads all come from the same map.

    python3 scripts/osm.py data/marina-bay-osm.json src/data/marina.json
Map data © OpenStreetMap contributors (ODbL).
"""
import json, math, sys, random
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union, polygonize, linemerge
from shapely.strtree import STRtree
from shapely import affinity

src, dst = sys.argv[1], sys.argv[2]
el = json.load(open(src))['elements']
random.seed(7)

# ---------- map → scene ----------
LAT0 = 1.2834
M_LAT, M_LON = 110574.0, 111320.0 * math.cos(math.radians(LAT0))
def en(lat, lon): return ((lon - 103.86) * M_LON, (lat - LAT0) * M_LAT)
def ring_pts(geom): return [en(p['lat'], p['lon']) for p in geom]
def way_poly(e):
    g = e.get('geometry') or []
    if len(g) < 4: return None
    try:
        p = Polygon(ring_pts(g))
        return p if p.is_valid else p.buffer(0)
    except Exception: return None
def rel_poly(e):
    outer, inner = [], []
    for m in e.get('members', []):
        if m.get('type') != 'way' or not m.get('geometry'): continue
        (inner if m.get('role') == 'inner' else outer).append(LineString(ring_pts(m['geometry'])))
    if not outer: return None
    try:
        o = unary_union([q.buffer(0) for q in polygonize(linemerge(outer))])
        if inner: o = o.difference(unary_union([q.buffer(0) for q in polygonize(linemerge(inner))]))
    except Exception:
        return None
    return o if not o.is_empty else None
def poly(e): return way_poly(e) if e['type'] == 'way' else rel_poly(e)

def named(name):
    for e in el:
        if e.get('tags', {}).get('name') == name:
            p = poly(e)
            if p is not None and not p.is_empty: return p
    return None
T = {n: named('Marina Bay Sands Tower %d' % n).centroid for n in (1, 2, 3)}
ax = (T[1].x - T[3].x, T[1].y - T[3].y); L = math.hypot(*ax)
UX = (ax[0] / L, ax[1] / L); UZ = (UX[1], -UX[0]); O = (T[2].x, T[2].y); S = L / 42.0
Z0 = -12.0   # the model's towers stand at z = -12
def to_scene(x, y):
    dx, dy = x - O[0], y - O[1]
    return ((dx * UX[0] + dy * UX[1]) / S, (dx * UZ[0] + dy * UZ[1]) / S + Z0)
import numpy as np, shapely
def sp(g):   # shapely geometry in metres → scene units (x, z)
    def f(c):
        dx, dy = c[:, 0] - O[0], c[:, 1] - O[1]
        return np.stack([(dx * UX[0] + dy * UX[1]) / S, (dx * UZ[0] + dy * UZ[1]) / S + Z0], axis=1)
    return shapely.transform(g, f)
def sxz(lat, lon): return to_scene(*en(lat, lon))

# ---------- heights ----------
def num(v):
    if v is None: return None
    try: return float(str(v).split(';')[0].replace('m', '').replace(',', '.').strip())
    except ValueError: return None
def heights(t):
    top = num(t.get('height'))
    lv = num(t.get('building:levels'))
    if top is None or top <= 0: top = lv * 3.6 + 2 if lv else None
    base = num(t.get('min_height'))
    if base is None:
        ml = num(t.get('building:min_level')); base = ml * 3.6 if ml else 0.0
    return base, top

HERITAGE = {'The Fullerton Hotel', 'One Fullerton', 'Clifford Pier', 'Clifford Pier Lighthouse', 'The Fullerton Waterboat House', 'Customs House',
            'Victoria Theatre and Concert Hall', 'The Arts House', 'Asian Civilisations Museum', 'Old Supreme Court', 'Old City Hall',
            'Singapore Cricket Club', 'Singapore Recreation Club', 'Lau Pa Sat', 'Capitol Theatre', 'Capitol Building', 'CHIJMES Hall',
            'Thian Hock Keng', 'Sri Mariamman Temple', 'Raffles Hotel', 'National Gallery Singapore'}
# things the scene already has hand-made models for (Marina Bay Sands itself, ArtScience, the Flyer, the Esplanade domes, the Gardens' domes)
SKIP_NAMES = ('Marina Bay Sands', 'The Shoppes at Marina', 'Crystal Pavilion', 'Louis Vuitton', 'Apple Marina Bay', 'ArtScience', 'Singapore Flyer',
              'Esplanade Theatre', 'Esplanade Concert Hall', 'Flower Dome', 'Cloud Forest', 'Supertree')

# ---------- buildings ----------
parts, whole = [], []
for e in el:
    t = e.get('tags', {})
    if 'building:part' in t: parts.append(e)
    elif 'building' in t: whole.append(e)
part_geoms = []
for e in parts:
    p = poly(e)
    if p is not None and p.area > 0: part_geoms.append((e, p))
ptree = STRtree([p for _, p in part_geoms])
GROVE_PT = Point(*to_scene(*en(1.28195, 103.86395)))
MBS_ZONE = box(-50, -20, 66, 44)   # the hand-built Marina Bay Sands: towers, SkyPark, Shoppes, pavilions (scene x, z)

out = []
def add(e, p_m, t, parent_tags=None):
    name = t.get('name', '') or (parent_tags or {}).get('name', '')
    if any(s.lower() in name.lower() for s in SKIP_NAMES): return
    base, top = heights(t)
    if top is None:
        bt = t.get('building', (parent_tags or {}).get('building', 'yes'))
        top = {'house': 8, 'detached': 8, 'terrace': 10, 'garage': 4, 'roof': 6, 'shed': 4, 'kiosk': 4, 'toilets': 4, 'bridge': 6}.get(bt, 14)
    if top - base < 1.5: return
    g = sp(p_m)
    if g.is_empty: return
    c = g.centroid
    if MBS_ZONE.contains(c) or MBS_ZONE.intersection(g).area > 0.3 * g.area: return
    if c.distance(GROVE_PT) < 30: return   # the Supertrees themselves (mapped as stacked parts): the scene has models of them
    d = math.hypot(c.x + 20, c.y - 110)
    area = g.area * S * S
    if area < 50 or d > 560: return
    if d > 300 and top < 30: return
    if d > 420 and top < 60: return
    g = g.simplify(0.25, preserve_topology=True)
    for q in (g.geoms if isinstance(g, MultiPolygon) else [g]):
        if q.is_empty or q.area * S * S < 40: continue
        q = q.buffer(0)
        if q.is_empty: continue
        for q2 in (q.geoms if isinstance(q, MultiPolygon) else [q]):
            bt = t.get('building', (parent_tags or {}).get('building', 'yes'))
            if name in HERITAGE: kind = 6
            elif bt in ('hotel', 'apartments', 'residential', 'house', 'dormitory', 'detached', 'terrace'): kind = 4 + (hash(name) & 1 if name else random.randint(0, 1))
            elif bt in ('retail', 'commercial', 'mall', 'supermarket') and top < 30: kind = 7
            elif top < 18: kind = 7 if random.random() < 0.5 else random.randint(0, 3)
            else: kind = random.randint(0, 3)
            ext = [round(v, 1) for xy in list(q2.exterior.coords)[:-1] for v in xy]
            holes = [[round(v, 1) for xy in list(r.coords)[:-1] for v in xy] for r in q2.interiors if Polygon(r).area > 1]
            out.append([kind, random.randint(0, 999), round(base / S, 2), round(top / S, 2), ext] + ([holes] if holes else []))

# parts take their name (and so their look) from the building they belong to
whole_geoms = [(e, poly(e)) for e in whole]
whole_geoms = [(e, p) for e, p in whole_geoms if p is not None and not p.is_empty and e['tags'].get('name')]
wtree = STRtree([p for _, p in whole_geoms])
for e, p in part_geoms:
    parent = None
    for i in wtree.query(p.representative_point()):
        if whole_geoms[i][1].buffer(1).contains(p.representative_point()): parent = whole_geoms[i][0]['tags']; break
    add(e, p, e['tags'], parent)
for e in whole:
    p = poly(e)
    if p is None or p.is_empty: continue
    # a building drawn in parts: the parts are the building, the outline is just its footprint
    hits = ptree.query(p)
    if any(p.buffer(0.5).contains(part_geoms[i][1].representative_point()) for i in hits): continue
    add(e, p, e['tags'])

# ---------- water, shoreline, promenades ----------
waters = []
for e in el:
    t = e.get('tags', {})
    if t.get('natural') == 'water' or 'water' in t:
        p = poly(e)
        if p is not None and not p.is_empty: waters.append(p)
WIN = box(-900, -900, 900, 900)
water = unary_union([sp(p) for p in waters]).intersection(WIN).buffer(0)
water = unary_union([q for q in (water.geoms if hasattr(water, 'geoms') else [water]) if q.area > 400])   # ponds and pools are too small to matter
water = water.simplify(0.4, preserve_topology=True)

def rings(g):
    res = []
    for q in (g.geoms if hasattr(g, 'geoms') else [g]):
        res.append([[round(v, 1) for xy in list(q.exterior.coords)[:-1] for v in xy]] + [[round(v, 1) for xy in list(r.coords)[:-1] for v in xy] for r in q.interiors])
    return res

# the bay itself (for lanterns): the water around the basin between the Merlion and Marina Bay Sands
basin_box = box(-130, 6, 130, 170)
bay = water.intersection(basin_box)
bay = max((bay.geoms if hasattr(bay, 'geoms') else [bay]), key=lambda q: q.area)

# real shoreline: water edges, minus the edge of the map window
shore = water.boundary.difference(box(-880, -880, 880, 880).exterior.buffer(2))
shore_lines = [[round(v, 1) for xy in ls.coords for v in xy] for ls in (shore.geoms if hasattr(shore, 'geoms') else [shore]) if ls.length > 6]

# promenade trees: a band set back from the water, not on buildings; plus the Gardens around the Supertree Grove
foot = unary_union([Polygon([(b[4][i], b[4][i + 1]) for i in range(0, len(b[4]), 2)]).buffer(0) for b in out]).buffer(1.2)
land_near = water.buffer(14).difference(water.buffer(4.5))
trees = []
minx, miny, maxx, maxy = land_near.bounds
grove = sxz(1.28195, 103.86395)
for _ in range(9000):
    x, z = random.uniform(-260, 220), random.uniform(-260, 360)
    pt = Point(x, z)
    if math.hypot(x + 20, z - 110) > 330: continue
    if not land_near.contains(pt) or foot.contains(pt) or MBS_ZONE.contains(pt): continue
    trees.append((round(x, 1), round(z, 1)))
gardens = box(grove[0] - 70, grove[1] - 90, grove[0] + 90, grove[1] + 60).difference(water.buffer(3)).difference(foot)
n = 0
while n < 420:
    x, z = random.uniform(grove[0] - 70, grove[0] + 90), random.uniform(grove[1] - 90, grove[1] + 60)
    if gardens.contains(Point(x, z)) and math.hypot(x - grove[0], z - grove[1]) > 15: trees.append((round(x, 1), round(z, 1))); n += 1
    elif random.random() < 0.002: n += 1
trees = trees[:1600]

# roads: lines running 18 units back from the water around the bay
road = water.buffer(18).boundary.intersection(box(-200, -150, 200, 330))
road_lines = [[round(v, 1) for xy in ls.coords for v in xy] for ls in (road.geoms if hasattr(road, 'geoms') else [road]) if ls.length > 60]

# the land: everything inside the map area that isn't water (to the east, past the Gardens, it stops: the open sea)
LAND = box(-1200, -260, 1200, 1200)
land = LAND.difference(water.buffer(0)).buffer(0)
land = land.simplify(0.3, preserve_topology=True)

# promenade lamps: along the water's edge, just on the land side, around the bay and the river mouth
edge = water.buffer(1.3).boundary.intersection(Point(-10, 100).buffer(260))
lamps = []
for ls in (edge.geoms if hasattr(edge, 'geoms') else [edge]):
    n_ = int(ls.length // 3.4)
    for i in range(n_):
        q = ls.interpolate(i * 3.4)
        if not foot.contains(q): lamps += [round(q.x, 1), round(q.y, 1)]

# street lights: along the pavements round the buildings, every so often, not inside anything and not on the water
streets = []
foot_g = [Polygon([(b[4][i], b[4][i + 1]) for i in range(0, len(b[4]), 2)]).buffer(0) for b in out]
foot_t = STRtree(foot_g)
for b in out:
    pg = Polygon([(b[4][i], b[4][i + 1]) for i in range(0, len(b[4]), 2)]).buffer(0)
    if pg.is_empty or math.hypot(pg.centroid.x + 20, pg.centroid.y - 110) > 330: continue
    ring_ = pg.buffer(0.9, join_style=2).exterior
    for k in range(int(ring_.length // 7)):
        q = ring_.interpolate(k * 7 + random.uniform(0, 2))
        if water.contains(q) or MBS_ZONE.contains(q): continue
        if any(foot_g[i].contains(q) for i in foot_t.query(q)): continue
        streets += [round(q.x, 1), round(q.y, 1)]
streets = streets[:2 * 9000]

# landmarks at their real places
def cen(name):
    p = named(name)
    if p is None: return None
    c = sp(p).centroid; return [round(c.x, 1), round(c.y, 1)]
def orient(name):   # long axis of a footprint, as an angle in the scene's x–z plane
    p = named(name)
    if p is None: return 0
    r = sp(p).minimum_rotated_rectangle; c = list(r.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    a = e1 if math.hypot(*e1) > math.hypot(*e2) else e2
    return round(math.atan2(a[1], a[0]), 3)
marks = {
    'merlion': [round(v, 1) for v in sxz(1.28680, 103.85445)],
    'grove': [round(v, 1) for v in grove],
    'artscience': [round(v, 1) for v in sxz(1.28630, 103.85930)],
    'flyer': cen('Singapore Flyer'),
    'concertHall': cen('Esplanade Concert Hall'), 'theatre': cen('Esplanade Theatre'),
}
# Lau Pa Sat: an octagon round a clock tower; the scene adds the tower and its pitched roof
lps = named('Lau Pa Sat')
if lps is not None:
    q = sp(lps); marks['lauPaSat'] = [round(q.centroid.x, 1), round(q.centroid.y, 1), round(math.sqrt(q.area / math.pi), 1)]
data = {
    'about': 'Map data © OpenStreetMap contributors (ODbL). 1 unit = %.2f m; origin: Marina Bay Sands Tower 2.' % S,
    'S': round(S, 4), 'b': out, 'water': rings(water), 'bay': rings(bay)[0][0], 'shore': shore_lines,
    'trees': [v for t in trees for v in t], 'roads': road_lines, 'marks': marks, 'lamps': lamps, 'land': rings(land), 'streets': streets,
}
json.dump(data, open(dst, 'w'), separators=(',', ':'))
print('buildings', len(out), 'trees', len(trees), 'shore lines', len(shore_lines), 'roads', len(road_lines), 'water polys', len(data['water']))
print('marks', marks)
import os; print('size', os.path.getsize(dst) // 1024, 'KB')
