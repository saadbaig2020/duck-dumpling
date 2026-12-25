#!/usr/bin/env python3
"""Run before every push. Gives the build a name made from the files' contents, so phones notice a new version and never mix old and new files."""
import hashlib, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
page = root / 'index.html'
html = page.read_text()
html = re.sub(r'\n<script>window\.BUILD=.*?</script>', '', html)
html = re.sub(r'(<script src="[^"?]+)\?v=[a-z0-9]+"', r'\1"', html)
digest = hashlib.sha256(html.encode())
for f in sorted(root.glob('*')) + sorted((root / 'vendor').glob('*')):
    if f.suffix in {'.js', '.jpg', '.webp', '.mp3', '.png'}: digest.update(f.name.encode() + f.read_bytes())
build = digest.hexdigest()[:10]
html = re.sub(r'(<script src="[^"?]+)"', rf'\1?v={build}"', html)
html = html.replace('\n<script src=', f"\n<script>window.BUILD='{build}'</script>\n<script src=", 1)
page.write_text(html); (root / 'version.txt').write_text(build + '\n'); print(build)
