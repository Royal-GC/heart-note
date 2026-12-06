"""Rebuild the five architecture plates. Run after build_home_fixtures.py."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps, ImageFilter, ImageChops, ImageEnhance
ROOT=Path(__file__).resolve().parents[2]
web=ROOT/'server/web'
masters=ROOT/'art/home-fixtures/rooms'
panes={
'living':[[(258,278),(260,251),(272,231),(293,228),(316,240),(333,267),(349,287),(349,439),(259,439)],
 [(369,438),(369,199),(382,157),(404,131),(431,123),(460,131),(483,154),(508,204),(508,438)],
 [(529,437),(529,264),(542,237),(564,225),(586,229),(605,254),(612,277),(612,437)]],
'bedroom':[[(461,193),(533,193),(533,297),(439,297)],[(545,193),(652,193),(652,296),(545,296)],[(666,192),(734,189),(748,295),(666,295)],[(445,316),(535,316),(535,429),(445,429)],[(546,316),(652,316),(652,429),(546,429)],[(667,316),(746,317),(746,430),(667,430)]],
'kitchen':[[(540,126),(659,125),(654,323),(540,323)]],
'balcony':[[(369,84),(414,79),(555,64),(654,62),(726,73),(735,131),(699,203),(646,252),(522,303),(459,305),(365,285)]],
'terrace':[[(292,207),(350,131),(433,111),(514,109),(555,108),(766,107),(854,118),(933,109),(1006,117),(1106,105),(1162,143),(1178,207),(1178,311),(287,311)]]}
# The two faces of each opening show independent glimpses of the adjoining room.
doors={'living':{'kitchen':(42,229,205,539)},'kitchen':{'balcony':(27,230,180,548),'living':(1000,228,1160,549)},'bedroom':{'terrace':(1002,204,1161,534)},'terrace':{'bedroom':(43,195,190,565)},'balcony':{'kitchen':(982,175,1153,534)}}
def portal_mask(art,key,w,h):
    # Recover the actual clear opening from the painted jamb inner contour.
    meta=art['door-'+key]
    sheet=Image.open(web/('home-door-'+key+'.webp')).convert('RGBA')
    trim=Image.new('RGBA',(324,446))
    for index in meta['fixed'][1:]:
        x,y,sw,sh,l,t=meta['sprites'][index]
        trim.alpha_composite(sheet.crop((x,y,x+sw,y+sh)),(l+70,t+40))
    barrier=trim.getchannel('A').point(lambda a:255 if a>45 else 0)
    ImageDraw.floodfill(barrier,(162,205),128)
    mask=barrier.point(lambda a:255 if a==128 else 0).crop((70,40,254,406))
    return mask.filter(ImageFilter.MaxFilter(5)).resize((w,h),Image.Resampling.LANCZOS)


def main():
    js=(web/'home-fixture-atlas.js').read_text()
    atlas=json.loads('{'+js.split(' = {',1)[1].split(',\n};')[0]+'}')
    for room in panes:
        im=Image.open(masters/(room+'.webp')).convert('RGBA')
        holes=Image.new('L',im.size); draw=ImageDraw.Draw(holes)
        for polygon in panes[room]:
            draw.polygon(polygon,fill=255)
        im.putalpha(ImageOps.invert(holes.filter(ImageFilter.GaussianBlur(10 if room in ('balcony','terrace') else .6))))
        for other,(l,t,r,b) in doors[room].items():
            dest=Image.open(masters/(other+'.webp')).convert('RGB')
            size=(r-l+1,b-t+1)
            glimpse=ImageEnhance.Brightness(ImageOps.fit(dest,size,centering=(.52,.49))).enhance(.67)
            im.paste(glimpse,(l,t),portal_mask(atlas,room+'-'+other,*size))
        if room in ('living','bedroom'):
            if room=='living':
                boundary=[(970,125),(1122,124),(1140,99),(987,98)]
                visible_edge=boundary[:3]
            else:
                boundary=[(0,813),(44,775),(235,689),(349,681),(376,708),(160,858),(0,848)]
                visible_edge=boundary[:5]
            hole=Image.new('L',im.size)
            ImageDraw.Draw(hole).polygon(boundary,fill=255)
            reveal=Image.open(masters/(('bedroom' if room=='living' else 'living')+'.webp')).convert('RGB')
            reveal=ImageEnhance.Brightness(reveal).enhance(.36)
            im.paste(reveal,(0,0),hole)
            d=ImageDraw.Draw(im)
            d.line(visible_edge,fill='#8b6746',width=6,joint='curve')
            d.line([(px,py-2) for px,py in visible_edge],fill='#d1aa76',width=2,joint='curve')
        im.save(web/('home-plate-'+room+'.webp'),quality=85,method=6)


if __name__=='__main__':
    main()
