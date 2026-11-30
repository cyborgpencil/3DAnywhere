# Renders main UI v2 / sketch v2 pages (868 x 964 CSS px) with headless Chrome at 2.6x,
# then crops with Pillow to the native inner-screen size, 2256 x 2504.
# Usage: python render_v2.py <page.html> [...]   PNGs are written next to each HTML file.
import os, shutil, subprocess, sys
from PIL import Image
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chrome')
for html in sys.argv[1:]:
    html = os.path.abspath(html); png = html[:-5] + '.png'
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2.6',
                    '--window-size=868,964', f'--screenshot={png}', 'file://' + html],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    im = Image.open(png).convert('RGB'); im.crop((0, 0, 2256, 2504)).save(png)
    print(os.path.basename(png), Image.open(png).size)
