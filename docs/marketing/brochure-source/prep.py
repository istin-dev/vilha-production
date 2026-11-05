# Resizes the chosen photos and screenshots into brochure/img as print-sized JPEGs.
import sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).parent
REPO = Path(sys.argv[1])
OUT = HERE / 'img'
OUT.mkdir(exist_ok=True)
demo = REPO / 'apps/web/public/demo'
jobs = {
    'cover.jpg': (REPO / 'apps/web/public/hero-1600.jpg', 1600),
    'land.jpg': (HERE / 'img-dl/big-1500382017468-9049fed747ef.jpg', 1400),
    'keys.jpg': (HERE / 'img-dl/big-1560518883-ce09059eeffa.jpg', 1400),
    'rent.jpg': (HERE / 'img-dl/big-1560448204-e02f11c3d0e2.jpg', 1400),
    'sale.jpg': (HERE / 'img-dl/big-1613490493576-7fde63acd811.jpg', 1400),
    'kitchen.jpg': (HERE / 'img-dl/big-1484154218962-a197022b5858.jpg', 1400),
}
for name in ['list-sale-basics', 'list-sale-photos', 'list-sale-details', 'buy-house-filters', 'buy-house-open', 'unlock', 'contact']:
    jobs[name + '.jpg'] = (demo / f'{name}.jpg', 2000)
for name, (src, width) in jobs.items():
    im = Image.open(src).convert('RGB')
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(OUT / name, quality=88, optimize=True)
Image.open(REPO / 'docs/brand/vilha-symbol-transparent.png').save(OUT / 'symbol.png')
print('prepared', len(jobs) + 1, 'images')
