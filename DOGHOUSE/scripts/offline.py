"""Bundle the game into one portable file, including the original house drawings."""
import base64
from pathlib import Path

dist = Path(__file__).resolve().parents[1] / "dist"
page = (dist / "index.html").read_text()
for name in ("style.css", "activities.css"):
    page = page.replace(f'<link rel="stylesheet" href="{name}">',
                        "<style>" + (dist / name).read_text() + "</style>")
for name in ("world.js", "activities.js", "cast.js", "game.js"):
    script = (dist / name).read_text()
    if name == "game.js":
        for side in ("front", "back"):
            photo = base64.b64encode((dist / f"{side}.jpg").read_bytes()).decode()
            script = script.replace(f'src="{side}.jpg"', f'src="data:image/jpeg;base64,{photo}"')
        script = script.replace("if(location.protocol.startsWith('http'))", "if(false)")
    page = page.replace(f'<script src="{name}"></script>', "<script>" + script + "</script>")
(dist / "Doozies-Doghouse.html").write_text(page)
