"""Trace furniture occluders on the same 320px canvas as the original props."""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

web = Path(__file__).resolve().parents[1] / 'server' / 'web'
source = Image.open(web / 'home-props.webp').convert('RGBA')
atlas = Image.new('RGBA', (1280, 320))

# The loose throw and the rolled arms overlap the seated pair. Keep the
# cushion front open so their legs can hang over it.
seats = [
    [(2,155),(20,153),(35,160),(42,174),(39,238),(34,246),(0,248)],
    # Crescent rocker. Leave the legs and the cloud cushion visible between rails.
    [(146,320),(146,292),(160,286),(175,244),(184,236),(200,222),
     (219,201),(232,181),(242,154),(245,132),(244,111),(237,91),
     (227,77),(226,69),(233,63),(320,54),(320,320)],
    # The white turned-down edge of the duvet lies in front of both sleepers.
    # Leave their pillows, the headboard and all the space above the quilt open.
    [(0,164),(85,144),(90,141),(96,135),(101,132),(113,128),(123,125),
     (132,125),(153,129),(173,134),(199,141),(222,146),(239,151),(255,157),
     (263,163),(268,170),(274,189),(274,207),(320,207),(320,320),(0,320)],
    # Front edge of the scalloped seat. Both pillows sit behind the heads.
    [(0,210),(11,207),(15,211),(25,211),(29,222),(45,232),(55,231),
     (60,239),(75,247),(93,248),(100,244),(118,258),(139,262),(148,258),
     (160,268),(190,272),(202,266),(222,273),(248,270),(258,261),(269,261),
     (292,250),(302,235),(313,232),(320,220),(320,320),(0,320)],
]
for index, outline in enumerate(seats):
    tile = source.crop((index * 320, 0, (index + 1) * 320, 320))
    mask = Image.new('L', (1280, 1280))
    brush = ImageDraw.Draw(mask)
    brush.polygon([(4*x, 4*y) for x, y in outline], fill=255)
    if index == 0:
        throw = [(191,224),(195,213),(220,181),(242,161),(261,150),(283,151),
                 (307,167),(310,208),(290,226),(294,270),(225,278),(228,261),
                 (193,251)]
        brush.polygon([(4*x, 4*y) for x, y in throw], fill=255)
    tile.putalpha(ImageChops.multiply(tile.getchannel('A'), mask.resize(tile.size, Image.Resampling.LANCZOS)))
    atlas.paste(tile, (index * 320, 0))
atlas.save(web / 'home-seat-fronts.webp', quality=90, method=6)
