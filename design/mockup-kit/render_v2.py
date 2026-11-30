# Renders v2 pages with headless Chrome and crops with Pillow.
# Inner screen (default): 868 x 964 CSS px at 2.6x, cropped to the native 2256 x 2504.
# Desktop: --size 1280x720 --scale 1 renders a 1280 x 720 frame.
# Usage: python render_v2.py [--size WxH --scale S] <page.html> [...]   PNGs are written next to each HTML file.
import os, shutil, subprocess, sys
from PIL import Image
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chrome')
args = sys.argv[1:]; size = (868, 964); scale = 2.6; crop = (2256, 2504)
if '--size' in args:
    i = args.index('--size'); w, h = map(int, args[i + 1].split('x')); size = (w, h); del args[i:i + 2]; crop = None
if '--scale' in args:
    i = args.index('--scale'); scale = float(args[i + 1]); del args[i:i + 2]
for html in args:
    html = os.path.abspath(html); png = html[:-5] + '.png'
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--force-device-scale-factor={scale}',
                    f'--window-size={size[0]},{size[1]}', f'--screenshot={png}', 'file://' + html],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    c = crop or (int(size[0] * scale), int(size[1] * scale))
    im = Image.open(png).convert('RGB'); im.crop((0, 0, c[0], c[1])).save(png)
    print(os.path.basename(png), Image.open(png).size)
