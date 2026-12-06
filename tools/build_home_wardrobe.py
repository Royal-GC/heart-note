"""Rebuild the layered character sheets from the tracked v2.8.7 paintings.

For art development only. Requires Python, Pillow with WebP and NumPy.
Does not touch the original paintings or any saved game.
"""
import json
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

web = Path(__file__).resolve().parents[1] / "server" / "web"

def build_heads():
    image=Image.open(web/'home-people.webp').convert('RGBA')
    # Head silhouettes cut at the collar. Default hair ornaments occupy separate frames.
    heads=[
     [(70,0),(285,0),(285,125),(221,125),(213,129),(201,133),(189,135),(171,131),(162,137),(155,134),(160,129),(145,128),(125,124),(96,121)],
     [(82,0),(286,0),(286,144),(227,144),(207,137),(199,130),(186,131),(177,128),(169,141),(137,146),(102,142)],
     [(73,0),(286,0),(286,131),(230,128),(219,129),(202,134),(187,133),(172,130),(159,126),(140,125),(126,120),(113,119)],
     [(80,0),(285,0),(285,148),(250,146),(240,141),(243,128),(246,117),(235,120),(225,128),(216,130),(201,132),(187,128),(179,133),(162,140),(155,157),(148,173),(140,192),(133,209),(114,211),(111,192),(111,158),(109,135),(84,129)],
     [(75,0),(280,0),(280,135),(230,135),(219,131),(207,134),(191,136),(182,134),(169,131),(159,139),(158,135),(162,130),(147,129),(130,126),(110,120)],
     [(75,0),(285,0),(285,157),(239,155),(219,148),(208,146),(195,143),(184,140),(170,144),(154,153),(129,153),(94,148)],
    ]
    faces=[
     [(135,109),(142,102),(152,106),(158,111),(163,98),(177,83),(182,73),(183,88),(178,101),(193,96),(207,82),(214,64),(220,76),(225,88),(227,103),(226,116),(220,124),(206,132),(188,134),(173,131),(162,128),(148,129),(137,123)],
     [(145,102),(150,99),(159,103),(162,111),(163,99),(168,86),(186,78),(192,61),(192,79),(187,87),(204,82),(216,67),(219,63),(219,78),(232,75),(235,88),(234,105),(229,115),(218,121),(203,126),(188,126),(175,124),(161,121),(151,120),(146,116)],
     [(137,108),(144,103),(155,108),(161,112),(162,98),(173,87),(181,76),(183,88),(179,97),(194,94),(205,84),(212,61),(220,58),(225,72),(223,80),(228,86),(230,99),(229,114),(222,123),(210,129),(198,133),(185,133),(174,130),(158,126),(147,125),(138,122)],
     [(150,111),(157,105),(167,110),(174,120),(176,106),(179,93),(190,88),(201,74),(199,85),(213,79),(222,69),(221,88),(235,80),(240,85),(240,105),(237,118),(228,124),(216,130),(202,130),(188,127),(177,125),(164,124),(156,122)],
     [(141,114),(148,108),(157,111),(163,117),(163,105),(174,94),(184,79),(185,95),(180,106),(197,101),(207,89),(212,70),(219,79),(221,91),(231,94),(232,113),(227,123),(214,131),(200,135),(185,134),(172,130),(157,129),(148,127),(141,124)],
     [(147,122),(154,115),(163,117),(169,124),(170,108),(180,99),(193,94),(197,77),(200,84),(198,97),(211,94),(224,82),(227,76),(227,91),(242,89),(245,110),(239,125),(225,134),(213,141),(194,141),(181,137),(168,136),(154,134)],
    ]
    ornaments={1:[(126,62),(131,51),(143,49),(149,56),(157,56),(160,65),(155,71),(153,78),(141,80),(134,74),(126,73)],3:[(94,68),(116,63),(132,69),(146,61),(158,64),(157,81),(148,89),(137,84),(134,122),(120,119),(122,96),(108,127),(91,119),(108,88),(98,85)],5:[(99,95),(107,70),(143,27),(188,7),(212,10),(232,22),(236,38),(229,45),(210,35),(190,38),(161,51),(143,73),(150,82),(146,97),(136,101),(139,120),(128,121),(122,105),(117,118),(108,118),(111,101)]}
    def mask(pts):
     m=Image.new('L',(360,360));ImageDraw.Draw(m).polygon(pts,fill=255)
     return m.filter(ImageFilter.GaussianBlur(.45))
    def cut(im,m):
     out=im.copy();out.putalpha(ImageChops.multiply(out.getchannel('A'),m));return out
    # Coordinates reference the 360 px source portraits. A new face tile supplies
    # closed lids and retains each face's own lashes, cheek colour and jaw.
    eye_centres = [
        [(176,104,12,12),(216,98,9,13)], [(182,97,13,12),(225,89,9,13)],
        [(178,102,13,12),(219,96,10,13)], [(190,102,12,12),(231,93,10,12)],
        [(180,105,14,13),(219,100,9,13)], [(184,105,12,13),(225,99,10,13)],
    ]
    atlas=Image.new('RGBA',(6*210,5*213))
    for k in range(6):
     x=k%3*360;y=k//3*360
     head=cut(image.crop((x,y,x+360,y+360)),mask(heads[k]))
     fm=mask(faces[k]);om=mask(ornaments[k]) if k in ornaments else Image.new('L',(360,360))
     hair=cut(head,ImageChops.invert(ImageChops.lighter(fm,om)))
     # Fill underneath removable flowers and bows with nearby painted hair.
     if k==1:
      # Interpolate the painted hair around the old daisy, keeping colour continuous
      # when the flower is unequipped; the original flower is retained in the trim layer.
      import numpy as np
      area=om.filter(ImageFilter.MaxFilter(5))
      pixels=np.asarray(head.convert('RGB')).astype(float);inside=np.asarray(area)>0
      for _ in range(420):
       avg=sum(np.roll(pixels,n,axis=axis) for n,axis in [(1,0),(-1,0),(1,1),(-1,1)])*.25
       pixels[inside]=avg[inside]
      repaired=Image.fromarray(pixels.astype('uint8')).convert('RGBA')
      repaired.putalpha(head.getchannel('A'))
      hair=Image.composite(repaired,hair,area)
      clean_bob=hair.copy()
     if k in (3,5):
      # Rebuild the area hidden by the original ribbon/beret with the clean painted
      # bob. Preserve the braid itself as a separate silhouette behind the left ear.
      palette=('#413334','#927568') if k==3 else ('#593c37','#d69d79')
      tint=ImageOps.colorize(ImageOps.grayscale(clean_bob),*palette).convert('RGBA')
      tint.putalpha(clean_bob.getchannel('A'))
      bob=Image.blend(clean_bob,tint,.89 if k==3 else .55)
      hair=Image.new('RGBA',head.size)
      if k==3:
       braid=cut(head,mask([(122,126),(147,129),(151,142),(144,164),(138,178),(137,191),
                            (130,203),(123,207),(118,203),(111,198),(112,181),(115,155)]))
       hair.alpha_composite(braid)
      hair.alpha_composite(bob,(11,4) if k==3 else (8,12))
     face = cut(head, fm)
     sleeping = face.copy()
     for ex, ey, rx, ry in eye_centres[k]:
      soft = Image.new('L', head.size)
      ImageDraw.Draw(soft).ellipse((ex-rx-2,ey-ry-2,ex+rx+2,ey+ry+2), fill=255)
      soft = soft.filter(ImageFilter.GaussianBlur(1.1))
      # A soft glaze fills the socket. The lid rises towards the temple in this view.
      skin = (250, 216, 187, 255)
      sleeping.paste(Image.new('RGBA',head.size,skin),(0,0),soft)
      ink = ImageDraw.Draw(sleeping)
      ink.line([(ex-rx+1,ey),(ex-rx//2,ey+2),(ex,ey+3),(ex+rx//2,ey+2),(ex+rx-1,ey-1)],fill=(98,69,58,255),width=2)
      ink.line([(ex+rx-3,ey+1),(ex+rx,ey-2)],fill=(116,77,60,255),width=1)
     sleeping.putalpha(face.getchannel('A'))
     # Hair on the pillow. The long braid lies along the mattress instead of
     # hanging through it. Upper and lower sections share a pin at the nape.
     resting_hair = hair.copy()
     if k == 3:
      strand = hair.crop((104,143,153,213))
      erase = ImageDraw.Draw(resting_hair)
      erase.rectangle((104,143,153,213), fill=(0,0,0,0))
      strand = strand.rotate(63, Image.Resampling.BICUBIC, expand=True)
      resting_hair.alpha_composite(strand,(113,117))
     layers = [hair,face,cut(head,om),sleeping]
     if k == 3:
      layers.append(resting_hair)
     for row,part in enumerate(layers):
      atlas.paste(part.crop((78,0,288,213)),(k*210,row*213))
    atlas.save(web/'home-head-layers.webp',lossless=True,method=6)


def build_patterns():
    people=Image.open(web/'home-people.webp').convert('RGBA')
    wear=Image.open(web/'home-wearables.webp').convert('RGBA')
    parts={}
    def polygon(im,points):
     m=Image.new('L',im.size);ImageDraw.Draw(m).polygon(points,fill=255)
     r=im.copy();r.putalpha(ImageChops.multiply(im.getchannel('A'),m));return r
    def add(name,im,pts=None):
     if pts: im=polygon(im,pts)
     box=im.getchannel('A').getbbox()
     parts[name]=im.crop(box)
    # Patterns use original texture coordinates and preserve collar, lining, cuff and sole detail.
    tops=[
     [(157,140),(169,135),(180,145),(197,136),(211,142),(220,160),(225,189),(225,216),(207,224),(147,229),(147,211),(154,183),(153,155)],
     [(169,143),(178,135),(195,142),(206,135),(216,146),(223,158),(228,178),(176,183),(171,174),(171,158)],
     [(140,125),(148,129),(157,124),(177,133),(191,143),(206,134),(220,130),(227,145),(222,167),(226,186),(231,217),(226,231),(149,235),(145,226),(154,188),(151,161),(132,161)],
     [(174,146),(184,134),(198,144),(215,134),(224,140),(233,160),(231,179),(239,218),(244,234),(228,240),(222,208),(212,240),(162,239),(151,232),(159,208),(167,175)],
     [(160,141),(174,134),(186,144),(201,137),(221,143),(226,157),(221,174),(228,216),(219,226),(190,230),(160,223),(162,193),(156,165)],
     [(159,150),(175,141),(191,151),(203,144),(215,141),(225,157),(224,180),(229,193),(211,198),(167,195),(161,183)]]
    sleeves=[
     [(152,149),(163,150),(157,182),(147,219),(130,218),(123,207),(124,195),(135,178)],
     [(162,143),(170,148),(171,164),(165,184),(158,210),(147,214),(133,208),(137,192),(143,168)],
     [(139,155),(152,158),(153,180),(142,222),(127,217),(122,205),(123,195)],
     [(167,150),(177,151),(173,177),(164,208),(153,214),(140,208),(145,193),(158,165)],
     [(151,148),(164,148),(162,168),(154,195),(150,219),(128,215),(129,195),(135,175)],
     [(162,151),(174,153),(171,184),(160,213),(146,210),(137,200),(140,188)]]
    skirts={1:[(177,177),(226,177),(230,203),(244,242),(252,251),(237,262),(209,268),(181,268),(152,262),(129,254),(137,236),(151,228),(166,195)],3:[(158,241),(199,248),(213,213),(229,244),(249,239),(254,253),(262,267),(243,276),(216,280),(182,280),(151,274),(141,269)],5:[(167,193),(224,190),(229,211),(244,235),(251,247),(243,257),(213,265),(181,264),(151,256),(137,250),(145,233)]}
    pants={0:[(153,232),(180,231),(181,254),(178,281),(179,307),(168,313),(141,311),(140,301),(140,277),(146,250)],2:[(151,236),(181,240),(183,266),(183,300),(180,316),(160,321),(142,315),(142,296),(142,277)],4:[(153,251),(183,248),(183,276),(181,318),(165,320),(145,316),(147,280)]}
    feet=[
     [(144,326),(147,323),(155,327),(162,322),(169,322),(174,325),(174,329),(180,331),(186,338),(187,346),(180,352),(165,356),(148,351),(139,344)],
     [(151,329),(154,324),(156,329),(162,331),(166,325),(173,322),(180,323),(184,329),(188,334),(193,345),(192,351),(185,356),(172,357),(157,352),(149,347)],
     [(145,332),(155,332),(160,329),(171,326),(178,327),(181,332),(186,334),(191,340),(192,348),(182,354),(167,356),(150,351),(142,347)],
     [(159,329),(162,325),(166,329),(172,330),(179,324),(183,324),(190,327),(193,333),(198,337),(201,345),(199,352),(192,356),(177,355),(164,350),(156,344)],
     [(149,325),(158,327),(163,330),(174,326),(180,326),(184,330),(186,334),(193,338),(198,345),(197,351),(188,356),(172,356),(153,350),(147,345)],
     [(155,327),(159,324),(164,329),(173,330),(178,325),(183,324),(190,327),(193,334),(199,340),(200,348),(196,353),(188,356),(175,354),(161,349),(153,342)]]
    for k in range(6):
     x=k%3*360;y=k//3*360
     im=people.crop((x,y,x+360,y+360))
     if k==4:
      # Keep the coat independent of the old illustration's satchel strap.
      jacket=wear.crop((0,256,256,512)); luminance=ImageOps.grayscale(jacket)
      tint=ImageOps.colorize(luminance,'#754933','#edb581').convert('RGBA')
      tint.putalpha(jacket.getchannel('A'))
      add(f'body{k}',tint,[(70,15),(170,13),(185,40),(190,126),(207,208),(196,238),(57,243),(53,213),(67,125)])
     else: add(f'body{k}',im,tops[k])
     add(f'arm{k}',im,sleeves[k])
     if k in skirts:add(f'skirt{k}',im,skirts[k])
     if k in pants:add(f'leg{k}',im,pants[k])
     add(f'foot{k}',im,feet[k])
    # Old closet pieces. Sleeves and soles have independent pivots.
    for i in range(4):
     def cell(row): return wear.crop((i*256,256*row,(i+1)*256,256*(row+1)))
     add('hat'+str(i),cell(0))
     top=cell(1)
     shapes=[
     [(62,14),(188,15),(189,44),(180,98),(193,161),(199,219),(177,240),(66,240),(47,226),(65,135),(70,76)],
     [(57,13),(88,13),(129,71),(167,22),(191,11),(201,34),(190,75),(217,119),(226,208),(175,236),(131,217),(84,244),(38,223),(43,128),(60,93)],
     [(56,22),(87,15),(124,95),(162,29),(183,11),(195,28),(186,84),(199,140),(202,230),(146,241),(61,237),(55,211),(68,136)],
     [(58,19),(119,7),(184,12),(200,42),(186,70),(207,169),(211,229),(159,244),(61,237),(42,215),(65,127)]]
     add('coat'+str(i),top,shapes[i])
     if i!=1:add('sleeve'+str(i),top,[(58,25),(77,37),(69,78),(57,130),(48,183),(36,202),(4,191),(2,169),(18,118),(36,61)])
     # Cut along the visible instep rather than bisecting the tile. Each toe and
     # heel then stays intact as the ankle turns on the next stair.
     instep=[
      [(139,22),(139,75),(138,119),(139,151),(135,183),(136,222)],
      [(142,14),(145,56),(138,80),(140,101),(123,144),(116,173),(114,222)],
      [(129,15),(129,62),(128,112),(130,136),(116,151),(103,163),(97,183),(97,223)],
      [(129,22),(122,72),(121,111),(120,161),(117,184),(117,223)],
     ][i]
     ymin,ymax=instep[0][1],instep[-1][1]
     add(f'shoe{i}-0',cell(2),[(0,ymin),*instep,(0,ymax)])
     add(f'shoe{i}-1',cell(2),[*instep,(255,ymax),(255,ymin)])
     if i==1:
      add('bag',cell(3),[(30,151),(62,127),(101,115),(136,111),(166,118),(201,137),(208,156),(212,186),(201,213),(178,237),(142,253),(108,243),(74,224),(64,196),(60,179),(34,169)])
     else:add(f'trim{i}',cell(3))
    # Shelf packing, 2px transparent gutter protects neighbouring garment edges under interpolation.
    width=1024; x=y=2; row=0; frames={}
    for key,im in sorted(parts.items(),key=lambda p:-p[1].height):
     if x+im.width+2>width:x=2;y+=row+4;row=0
     frames[key]=[x,y,*im.size]
     x+=im.width+4;row=max(row,im.height)
    out=Image.new('RGBA',(width,y+row+2))
    for key,r in frames.items():out.paste(parts[key],tuple(r[:2]))
    out.save(web/'home-tailoring.webp',method=6,quality=91)
    rig=web/'home-wardrobe.js'
    data=json.dumps(frames,ensure_ascii=False,separators=(',',':'))
    content,count=re.subn(r"  const frames = [^;]+;",'  const frames = '+data+';',rig.read_text(),count=1)
    if count!=1:raise ValueError('Missing atlas frame table in home-wardrobe.js')
    rig.write_text(content)


if __name__ == "__main__":
    build_heads()
    build_patterns()
