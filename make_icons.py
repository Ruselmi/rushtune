import os
from playwright.sync_api import sync_playwright
from PIL import Image

web_ui_dir = r"C:\Users\rusel\.gemini\antigravity\scratch\rushtify\web-ui"
svg_path = os.path.join(web_ui_dir, "favicon.svg")
artifact_dir = r"C:\Users\rusel\.gemini\antigravity\brain\fd2e4899-dc90-426d-aa33-dd8210930179"

with open(svg_path, "r", encoding="utf-8") as f:
    svg_content = f.read()

html_content = f"""<!DOCTYPE html>
<html>
<head>
<style>
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: 512px; height: 512px; background: transparent; overflow: hidden; }}
  svg {{ width: 512px; height: 512px; display: block; }}
</style>
</head>
<body>
{svg_content}
</body>
</html>
"""

temp_html = os.path.join(web_ui_dir, "temp_render_logo.html")
with open(temp_html, "w", encoding="utf-8") as f:
    f.write(html_content)

out_512 = os.path.join(web_ui_dir, "icon-512.png")
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 512, "height": 512}, device_scale_factor=1)
    page.goto(f"file:///{temp_html.replace(os.sep, '/')}")
    page.screenshot(path=out_512, omit_background=True)
    browser.close()

if os.path.exists(temp_html):
    os.remove(temp_html)

img512 = Image.open(out_512)

# Generate icon-192.png
img192 = img512.resize((192, 192), Image.Resampling.LANCZOS)
img192.save(os.path.join(web_ui_dir, "icon-192.png"), "PNG")

# Generate favicon.png (64x64)
img64 = img512.resize((64, 64), Image.Resampling.LANCZOS)
img64.save(os.path.join(web_ui_dir, "favicon.png"), "PNG")

# Generate multi-size favicon.ico (256, 128, 64, 48, 32, 16)
ico_sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
ico_path = os.path.join(web_ui_dir, "favicon.ico")
img512.save(ico_path, format="ICO", sizes=ico_sizes)

# Copy to artifacts so user can view directly in chat
artifact_logo = os.path.join(artifact_dir, "rushtify_official_logo.png")
img512.save(artifact_logo, "PNG")

print(f"SUCCESS: Generated 512x512, 192x192, 64x64, and multi-size ICO from Rushtify SVG!")
