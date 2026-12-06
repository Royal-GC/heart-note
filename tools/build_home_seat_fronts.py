"""Trace furniture occluders on the same 320px canvas as the original props."""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

web = Path(__file__).resolve().parents[1] / 'server' / 'web'
source = Image.open(web / 'home-props.webp').convert('RGBA')
atlas = Image.new('RGBA', (1280, 320))

# The first two retain the sitting surfaces of the installed chair and sofa.
seats = [
    [(0,131),(32,128),(44,205),(173,237),(205,176),(253,154),(307,157),(320,214),(282,320),(13,320)],
    [(13,163),(58,144),(70,211),(160,240),(182,192),(214,173),(262,157),(291,182),(278,301),(80,320)],
    # Wood footboard, both finials, near-side rail. The fabric above the rail
    # belongs to the mattress behind the sleeper.
    [(0,156),(15,156),(20,155),(27,156),(32,159),(35,164),(35,171),(31,179),(28,181),
     (33,185),(31,191),(30,195),(40,194),(50,190),(59,187),(73,184),(85,185),
     (97,188),(108,193),(118,200),(129,209),(142,224),(149,231),(150,224),(154,218),
     (159,215),(166,215),(171,217),(175,222),(176,228),(174,234),(171,237),
     (176,240),(177,280),(187,275),(205,259),(231,238),(250,223),(271,204),
     (285,191),(286,208),(304,209),(306,320),(0,320)],
    # The chaise's right arm is in front of the feet. Follow the actual angled
    # top instead of carrying the far backrest across a reclining body.
    [(0,127),(13,128),(21,126),(26,130),(30,136),(30,143),(25,152),(26,158),
     (29,162),(29,194),(53,203),(80,215),(116,229),(152,242),(185,253),(210,259),
     (209,225),(211,221),(213,218),(211,213),(212,206),(216,200),(221,198),
     (227,199),(232,203),(235,208),(247,189),(264,165),(282,137),(286,126),
     (292,124),(295,118),(310,115),(312,320),(0,320)],
]
for index, outline in enumerate(seats):
    tile = source.crop((index * 320, 0, (index + 1) * 320, 320))
    mask = Image.new('L', (1280, 1280))
    ImageDraw.Draw(mask).polygon([(4*x, 4*y) for x, y in outline], fill=255)
    tile.putalpha(ImageChops.multiply(tile.getchannel('A'), mask.resize(tile.size, Image.Resampling.LANCZOS)))
    atlas.paste(tile, (index * 320, 0))
atlas.save(web / 'home-seat-fronts.webp', quality=90, method=6)
