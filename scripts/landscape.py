"""Generate near-bay paths, greens and tree positions from the BBBike Singapore OSM PBF.
Usage: python scripts/landscape.py Singapore.osm.pbf data/marina-bay-osm.json src/data/landscape.json
Requires osmium and shapely. Projection matches scripts/osm.py.
"""
import json
import math
import sys

import osmium
from shapely.geometry import LineString, Polygon, box

pbf, source, destination = sys.argv[1:]
elements = json.load(open(source))['elements']
mlon = 111320 * math.cos(math.radians(1.2834))

def metres(lon, lat):
    return ((lon - 103.86) * mlon, (lat - 1.2834) * 110574)

def tower(n):
    way = next(e for e in elements if e.get('tags', {}).get('name') == f'Marina Bay Sands Tower {n}')
    return Polygon([metres(p['lon'], p['lat']) for p in way['geometry']]).centroid

t1, t2, t3 = map(tower, [1, 2, 3])
span = t1.distance(t3)
ux, uy = (t1.x - t3.x) / span, (t1.y - t3.y) / span
def project(lon, lat):
    x, y = metres(lon, lat)
    dx, dy = x - t2.x, y - t2.y
    return ((dx * ux + dy * uy) * 42 / span, (dx * uy - dy * ux) * 42 / span - 12)

bounds = box(-245, -190, 215, 305)
def near(lon, lat):
    return 103.835 < lon < 103.88 and 1.267 < lat < 1.308

def flat(coords):
    return [round(v, 2) for xy in coords for v in xy]

parks, paths, trees, crossings = [], [], [], []
merlion_park, statue_position, park_walk, park_stairs = [], [], [], []
def polygons(geom):
    if geom.geom_type == 'Polygon' and geom.area > 2:
        yield geom
    elif hasattr(geom, 'geoms'):
        for part in geom.geoms:
            yield from polygons(part)

class Landscape(osmium.SimpleHandler):
    def node(self, n):
        tree = n.tags.get('natural') == 'tree'
        crossing = n.tags.get('highway') == 'crossing' and n.tags.get('crossing:markings') not in ('no', 'none')
        if (tree or crossing) and near(n.location.lon, n.location.lat):
            x, z = project(n.location.lon, n.location.lat)
            if -245 < x < 215 and -190 < z < 305:
                if tree:
                    trees.extend((round(x, 2), round(z, 2)))
                if crossing:
                    zebra = n.tags.get('crossing_ref') == 'zebra' or 'zebra' in n.tags.get('crossing:markings', '')
                    crossings.append([round(x, 2), round(z, 2), int(zebra)])

    def way(self, w):
        if w.id == 164881352:
            park_walk[:] = flat([project(n.lon,n.lat) for n in w.nodes])
        if w.id == 164881351:
            park_stairs[:] = flat([project(n.lon,n.lat) for n in w.nodes])
        if w.tags.get('wikidata') == 'Q208760' and w.is_closed() and w.nodes[0].location.valid():
            statue_position[:] = flat([Polygon([project(n.lon,n.lat) for n in w.nodes]).centroid.coords[0]])
        if w.tags.get('name') == 'Merlion Park' and w.is_closed() and w.nodes[0].location.valid():
            merlion_park[:] = flat([project(n.lon, n.lat) for n in w.nodes][:-1])
        hw = w.tags.get('highway')
        if hw not in ('footway', 'path', 'pedestrian', 'cycleway', 'steps') or len(w.nodes) < 2:
            return
        if w.tags.get('area') == 'yes' or w.tags.get('indoor') == 'yes' or w.tags.get('bridge') == 'yes' or w.tags.get('tunnel') == 'yes' or w.tags.get('layer', '0') != '0' or w.tags.get('level', '0') not in ('0', 'G'):
            return
        if not w.nodes[0].location.valid() or not near(w.nodes[0].lon, w.nodes[0].lat):
            return
        line = LineString([project(n.lon, n.lat) for n in w.nodes]).intersection(bounds).simplify(0.15)
        if line.geom_type == 'LineString' and line.length > 0.5:
            try:
                width = float(w.tags.get('width', '3' if hw == 'pedestrian' else '2'))
            except ValueError:
                width = 2
            paths.append([int(hw == 'pedestrian'), round(min(12, max(1, width)) * 42 / span, 2), flat(line.coords)])

    def area(self, a):
        tags = a.tags
        leisure, land, natural = tags.get('leisure'), tags.get('landuse'), tags.get('natural')
        if not (leisure in ('park', 'garden', 'pitch') or land in ('grass', 'meadow', 'recreation_ground') or natural in ('grassland', 'wood', 'scrub')):
            return
        for outer in a.outer_rings():
            if len(outer) < 4 or not near(outer[0].lon, outer[0].lat):
                continue
            rings = [[project(n.lon, n.lat) for n in r] for r in [outer, *a.inner_rings(outer)]]
            geom = Polygon(rings[0], rings[1:])
            for p in polygons(geom.buffer(0).intersection(bounds).simplify(0.24)):
                kind = 1 if leisure == 'pitch' else 3 if natural in ('wood', 'scrub') else 0
                parks.append([kind, flat(p.exterior.coords), *[flat(h.coords) for h in p.interiors]])
Landscape().apply_file(pbf, locations=True)
towers = []
for number in (1, 2, 3):
    name = f'Marina Bay Financial Centre Tower {number}'
    way = next(e for e in elements if e.get('tags', {}).get('name') == name)
    towers.append(flat([project(p['lon'],p['lat']) for p in way['geometry'][:-1]]))
# The building relation contains separate outlines for the lotus and its entrance canopy.
# Use the ten fingertip edges of the surveyed lotus outline in their mapped order.
relation = next(e for e in elements if e.get('tags', {}).get('name') == 'ArtScience Museum')
outline = next(m for m in relation['members'] if str(m['ref']).endswith('261191086'))
outline_points = [project(p['lon'], p['lat']) for p in outline['geometry']]
tips = [(2, 3), (9, 10), (16, 17), (23, 24), (30, 31), (48, 50), (60, 63), (71, 74), (81, 83), (90, 91)]
entry = next(m for m in relation['members'] if str(m['ref']).endswith('827855854'))
canopy = flat([project(p['lon'],p['lat']) for p in entry['geometry'][:-1]])
fingers = [flat([outline_points[a], outline_points[b]]) for a, b in tips]
ponds = [flat([project(p['lon'], p['lat']) for p in e['geometry'][:-1]]) for e in elements
         if e['id'] in (620580643, 687668442, 827855855, 827855909)]
bayfront = {}
ways = {e['id']:e for e in elements if 'geometry' in e}
for name,ids in [('shoppes',[1056849315,1056849314,1056849313]),('crystalNorth',[172013197]),('apple',[821764692])]:
    bayfront[name] = [flat([project(p['lon'],p['lat']) for p in ways[i]['geometry'][:-1]]) for i in ids]
# The long sides of the wheel footprint give its diameter axis independently
# of the irregular terminal building below it.
def mapped_polygon(id):
    return Polygon([project(p['lon'],p['lat']) for p in ways[id]['geometry']])
wheel=mapped_polygon(230082125)
edges=list(wheel.exterior.coords)
a,b=max(zip(edges,edges[1:]),key=lambda p:math.dist(*p))
if b[0]<a[0]: a,b=b,a
angle=-math.atan2(b[1]-a[1],b[0]-a[0])
fx,fz=wheel.centroid.coords[0]
terminal=mapped_polygon(51761904)
def local_ring(poly):
    result=[]
    for x,z in list(poly.exterior.coords)[:-1]:
        dx,dz=x-fx,z-fz
        result.extend([round(dx*math.cos(angle)-dz*math.sin(angle),3),
                       round(dx*math.sin(angle)+dz*math.cos(angle),3)])
    return result
flyer=dict(centre=[round(fx,3),round(fz,3)],angle=round(angle,6),
           slabs=[local_ring(terminal.buffer(-k,join_style='round')) for k in (0,.40,.82,1.26)],
           planting=local_ring(terminal.buffer(-2.35)),
           footprint=flat(list(terminal.exterior.coords)))
with open(destination, 'w') as f:
    json.dump(dict(about='OpenStreetMap contributors, ODbL; BBBike Singapore extract', paths=paths, parks=parks, trees=trees, crossings=crossings, mbfc=towers, museumFingers=fingers, museumPonds=ponds, merlionPark=merlion_park, merlion=statue_position, museumEntrance=canopy, merlionWalk=park_walk, merlionStairs=park_stairs, bayfront=bayfront, flyer=flyer), f, separators=(',', ':'))
print(len(paths), 'surface paths;', len(parks), 'greens;', len(trees) // 2, 'mapped trees')
