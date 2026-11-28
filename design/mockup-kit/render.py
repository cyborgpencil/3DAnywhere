# Renders every .frame in one HTML page.
# Inner-screen frames (752 x 835 CSS): rendered at 3x and trimmed to the native inner-screen size, 2256 x 2504.
# Other sizes (e.g. desktop 2560 x 1600 at 100% scaling): rendered at 1x and trimmed to the frame's CSS size.
# Usage: python render.py <page.html>   PNGs are written next to the HTML file, named from data-slug.
import asyncio, os, re, sys
from playwright.async_api import async_playwright
from PIL import Image

def frame_size(html_path):
    text=open(html_path,encoding="utf-8").read()
    m=re.search(r'class="frame"[^>]*style="width:(\d+)px;height:(\d+)px"', text)
    if not m:
        m=re.search(r'style="width:(\d+)px;height:(\d+)px"', text)
    if not m:
        return 752, 835
    return int(m.group(1)), int(m.group(2))

async def main(html):
    html=os.path.abspath(html)
    out=os.path.dirname(html)
    cw, ch = frame_size(html)
    if (cw, ch) == (752, 835):
        scale, tw, th = 3, 2256, 2504
    else:
        scale, tw, th = 1, cw, ch
    async with async_playwright() as p:
        b=await p.chromium.launch()
        pg=await b.new_page(viewport={"width":cw, "height":ch+40}, device_scale_factor=scale)
        await pg.goto("file://"+html); await pg.wait_for_timeout(400)
        for f in await pg.query_selector_all(".frame"):
            fn=os.path.join(out,(await f.get_attribute("data-slug"))+".png")
            await f.screenshot(path=fn)
            im=Image.open(fn)
            im.crop((0,0,tw,th)).save(fn)
            print(os.path.basename(fn), Image.open(fn).size)
        await b.close()

asyncio.run(main(sys.argv[1]))
