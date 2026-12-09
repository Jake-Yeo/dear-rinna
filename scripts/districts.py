"""Bake the distant street/land-use map and sample terrain in the same frame as marina.json.
Usage: python scripts/districts.py singapore.pbf N01E103.hgt.gz
"""
import gzip
import json
import math
import sys
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import Polygon

root = Path(__file__).resolve().parents[1]
elements = json.loads((root / 'data/marina-bay-osm.json').read_text())['elements']
mlon = 111320 * math.cos(math.radians(1.2834))

def tower(number):
    way = next(e for e in elements if e.get('tags', {}).get('name') == f'Marina Bay Sands Tower {number}')
    return Polygon([((p['lon']-103.86)*mlon, (p['lat']-1.2834)*110574) for p in way['geometry']]).centroid

a, origin, b = map(tower, (1, 2, 3))
length = a.distance(b)
s = length / 42
ux, uy = (a.x-b.x)/length, (a.y-b.y)/length
extent, size = 3200, 2048
def pixel(n):
    dx = (n.lon-103.86)*mlon-origin.x
    dy = (n.lat-1.2834)*110574-origin.y
    return ((1+(dx*ux+dy*uy)/s/extent)*size/2, (1+((dx*uy-dy*ux)/s-12)/extent)*size/2)

roads = Image.new('L',(size,size))
plots = Image.new('RGB',(size,size),(10,14,19))
lines, fill = ImageDraw.Draw(roads), ImageDraw.Draw(plots)
classes = {'motorway':(3,188),'trunk':(2,174),'primary':(2,145),'secondary':(1,145),'tertiary':(1,108),'residential':(1,64),'unclassified':(1,58)}
class Districts(osmium.SimpleHandler):
    def way(self, w):
        tags = w.tags
        hw = (tags.get('highway') or '').removesuffix('_link')
        building = tags.get('building')
        green = tags.get('natural') in ('wood','scrub','grassland') or tags.get('leisure') in ('park','garden')
        if hw not in classes and not (building or green):
            return
        if len(w.nodes)<2 or not all(n.location.valid() for n in w.nodes):
            return
        pts = [pixel(n) for n in w.nodes]
        if hw in classes:
            if tags.get('tunnel') != 'yes':
                width, value = classes[hw]
                lines.line(pts, fill=value, width=width)
        elif len(pts)>3 and w.is_closed():
            fill.polygon(pts,fill=(24,27,30) if building else (6,13,12))
Districts().apply_file(sys.argv[1],locations=True)
road = np.asarray(roads,dtype=float)
halo = np.asarray(roads.filter(ImageFilter.GaussianBlur(1.9)),dtype=float)
out = np.asarray(plots,dtype=float) + road[:,:,None]*np.array([.77,.56,.35]) + halo[:,:,None]*np.array([.24,.17,.10])
Image.fromarray(np.uint8(np.clip(out,0,255))).save(root/'models/surfaces/districts.webp',quality=90)

# The satellite surface includes city roofs. Sample neighbourhood medians before
# applying the coarse relief so single high-rises cannot become hills underneath the model.
dem = np.frombuffer(gzip.open(sys.argv[2],'rb').read(),dtype='>i2')
n = math.isqrt(dem.size)
dem = dem.reshape((n,n))
from shapely import contains_xy
from shapely.ops import unary_union
land = json.loads((root/'src/data/marina.json').read_text())['land']
def points(flat):
    return list(zip(flat[::2],flat[1::2]))
island = unary_union([Polygon(points(r[0]),[points(h) for h in r[1:]]).buffer(0) for r in land])
grid, step = [], 32
for z in range(-extent,extent+1,step):
    for x in range(-extent,extent+1,step):
        lon = 103.86+(origin.x+s*(ux*x+uy*(z+12)))/mlon
        lat = 1.2834+(origin.y+s*(uy*x-ux*(z+12)))/110574
        i,j = round((2-lat)*(n-1)), round((lon-103)*(n-1))
        sample = dem[max(0,i-3):i+4,max(0,j-3):j+4]
        field = sample[(sample>=0)&(sample<240)]
        height = float(np.percentile(field,25)) if len(field) else 0
        transition = max(0,min(1,(math.hypot(x,z)-370)/270))
        grid.append(round(height*transition) if contains_xy(island,x,z) else -1)
(root/'src/data/relief.json').write_text(json.dumps({'extent':extent,'step':step,'metres':grid},separators=(',',':')))
