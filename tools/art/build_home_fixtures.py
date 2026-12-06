"""Build registered door/stair sprites from the painted masters. Requires Pillow and NumPy."""
from pathlib import Path
import json
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / "art/home-fixtures"
OUTPUT = ROOT / "server/web"
DOORS = {
    # Hinge, swing (toward viewer), x/y of the three hand-painted latch pivots in normalized art.
    "living-kitchen": ("left", True, [(0.93,.550),(.79,.540),(.49,.535)]),
    "kitchen-living": ("right", False, [(.102,.530),(.075,.509),(.24,.505)]),
    "kitchen-balcony": ("left", False, [(.91,.575),(.808,.565),(.54,.560)]),
    "balcony-kitchen": ("right", True, [(.083,.516),(.068,.510),(.24,.516)]),
    "bedroom-terrace": ("right", False, [(.08,.538),(.09,.522),(.17,.533)]),
    "terrace-bedroom": ("left", True, [(.92,.558),(.764,.55),(.50,.553)]),
}
ANGLES = [0, 2, 7, 15, 25, 38, 52, 64, 73, 81, 86, 89]
W, H = 184, 366
RESAMPLE = Image.Resampling.LANCZOS


def clean(im):
    im = im.convert("RGBA")
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 14 else v))
    return im


def isolated(im):
    bounds = im.getchannel("A").point(lambda a: 255 if a >= 95 else 0).getbbox()
    x, y, r, b = bounds
    return im.crop((max(0,x-2),max(0,y-2),min(im.width,r+2),min(im.height,b+2)))


class Atlas:
    def __init__(self, name):
        self.name = name
        self.images = []

    def add(self, im, left, top):
        im = clean(im)
        crop = im.getbbox()
        if crop is None:
            return None
        self.images.append((im.crop(crop), round(left)+crop[0], round(top)+crop[1]))
        return len(self.images)-1

    def save(self):
        width=800
        positions=[None]*len(self.images)
        shelves=[]
        bottom=0
        for idx,(im,left,top) in sorted(enumerate(self.images),key=lambda pair:-pair[1][0].height):
            shelf=next((row for row in shelves if row[0]+im.width<=width),None)
            if shelf is None:
                shelf=[0,bottom];shelves.append(shelf)
                bottom+=im.height+2
            x,y=shelf
            positions[idx]=[x,y,im.width,im.height,left,top]
            shelf[0]+=im.width+2
        atlas=Image.new("RGBA",(width,bottom))
        for (im,_,_), pos in zip(self.images,positions):
            atlas.paste(im,tuple(pos[:2]))
        atlas.save(OUTPUT/("home-"+self.name+".webp"),quality=89,method=5)
        for finish in ("cream","sage"):
            make_finish(atlas,finish).save(OUTPUT/("home-"+self.name+"-"+finish+".webp"),quality=88,method=5)
        return positions


def subtract(im,mask):
    alpha=np.array(im.getchannel("A"))
    m=np.array(mask)/255
    a,b=im.copy(),im.copy()
    a.putalpha(Image.fromarray(np.uint8(alpha*(1-m))))
    b.putalpha(Image.fromarray(np.uint8(alpha*m)))
    return a,b


def extract_handle(im,pivot,slot,key):
    # Lift the painted brass lever only. Its escutcheon remains attached to the wood.
    w,h=im.size
    x,y=pivot[0]*w,pivot[1]*h
    free_left=slot=="left" or key==2
    reach=w*([.23,.28,.48][key])*(-1 if free_left else 1)
    thickness=h*.0145
    mask=Image.new("L",im.size)
    d=ImageDraw.Draw(mask)
    d.ellipse((min(x,x+reach)-1,y-thickness,max(x,x+reach)+1,y+thickness),fill=255)
    mask=mask.filter(ImageFilter.GaussianBlur(.85))
    base,handle=subtract(im,mask)
    # Replace the tiny footprint under the lifting lever with adjoining grain.
    under=Image.new("RGBA",im.size)
    under.paste(im,(0,round(-h*.027)))
    under.alpha_composite(base)
    # Retain the original outline, including the outer edge at the nearly open key.
    under.putalpha(im.getchannel("A"))
    return under,handle


def normalize_key(im):
    # Undo the painter's oblique bottom edge before projecting a shared hinge.
    a=np.array(im.getchannel("A"))
    bottoms=[]
    for i in range(im.width):
        v=np.where(a[:,i]>90)[0]
        bottoms.append(v[-1] if len(v) else 0)
    n=im.width
    left=np.median(bottoms[int(n*.09):int(n*.20)])
    right=np.median(bottoms[int(n*.8):int(n*.91)])
    # Remove a linear perspective tilt; keep the painted arch and relief.
    slope=(right-left)/(n*.71)
    return (slope, left-slope*n*.145)


def project(im,source,angle,hinge,toward):
    theta=math.radians(angle)
    u=math.sin(theta)
    face=math.cos(theta)
    width=max(8,round(W*(face+.067*u)))
    depth=1 if toward else -1
    v=round(depth*H*.062*u)
    h=H+2*abs(v)+12
    dx=0 if hinge=="left" else W-width
    dy=-abs(v)-5
    # The free edge grows/shrinks in perspective while the hinge remains planted.
    mesh=[]
    strips=14
    slope,intercept=source
    for i in range(strips):
        l=round(i*width/strips)
        r=round((i+1)*width/strips)
        if l==r:
            continue
        src=[]
        for x,y in [(l,0),(l,h),(r,h),(r,0)]:
            t=x/width
            free=t if hinge=="left" else 1-t
            perspective=1+depth*.115*u*free
            source_x=(t*(1.08 if toward else .92))/(1+(.08 if toward else -.08)*t) if angle else t
            source_x*=im.width
            bottom=slope*source_x+intercept
            local=((y+dy-(v*free)-H*.46)/perspective+H*.46)/H
            source_y=bottom*(local-.998)+bottom
            src.extend((source_x,source_y))
        mesh.append(((l,0,r,h),tuple(src)))
    out=im.transform((width,h),Image.Transform.MESH,mesh,Image.Resampling.BICUBIC)
    return out,dx,dy


def motion_key(name,index):
    # Each cell is an independent pose drawing. Strip the matte outside the
    # two pale balcony sheets while retaining enclosed glass and reflections.
    source=Image.open(MASTERS/(name+"-motion.webp")).convert("RGBA")
    cw,ch=source.width//4,source.height/3
    col,row=index%4,index//4
    key=source.crop((cw*col,round(ch*row),cw*(col+1),round(ch*(row+1))))
    rgba=np.array(key)
    if name in ("terrace-bedroom","bedroom-terrace"):
        rgb=rgba[:,:,:3].astype(float)
        pale=(rgb.min(axis=2)>173) & ((rgb.max(axis=2)-rgb.min(axis=2))<39)
        clear=(rgba[:,:,3]<110) | pale
        matte=ImageOps.expand(Image.fromarray(np.uint8(clear)*255),1,fill=255)
        ImageDraw.floodfill(matte,(0,0),128)
        outside=np.array(matte)[1:-1,1:-1]==128
        rgba[:,:,3][outside]=0
    rgba[:,:,3][rgba[:,:,3]<60]=0
    return isolated(Image.fromarray(rgba))


def make_finish(im,finish):
    # Preserve zinc/brass, the highlights, cool leaded glass and black iron.
    rgba=np.array(im)
    rgb=rgba[:,:,:3].astype(np.float32)
    r,g,b=rgb[:,:,0],rgb[:,:,1],rgb[:,:,2]
    warm=(r>g)&(g>b)&(r-b>20)&(rgba[:,:,3]>0)
    mix=(np.clip((r-b-18)/38,0,1)*warm)[:,:,None]
    v=(r*.38+g*.48+b*.14)[:,:,None]/255
    bias,gain=([45,39,36],[213,208,189]) if finish=="cream" else ([20,36,25],[152,160,126])
    rgba[:,:,:3]=np.uint8(np.clip(rgb*(1-mix)+(np.array(bias)+v*np.array(gain))*mix,0,255))
    return Image.fromarray(rgba)


def make_door(name,spec):
    hinge,toward,pivots=spec
    master=clean(Image.open(MASTERS/(name+".webp")))
    sprites=[isolated(master.crop((l,0,r,1024))) for l,r in [(0,462),(462,794),(794,982),(982,1536)]]
    atlas=Atlas("door-"+name)
    frame=sprites[3]
    # Frame size derives from its transparent inner span at shoulder height.
    alpha=np.array(frame.getchannel("A"))
    middle=alpha[int(frame.height*.55)]>130
    columns=np.where(middle)[0]
    left=columns[columns<frame.width*.5].max()
    right=columns[columns>frame.width*.5].min()
    center=alpha[:,frame.width//2]>130
    band=np.where(center)[0]
    arch=band[band<frame.height*.4].max()
    sill=band[band>frame.height*.75].min()
    sx=W/(right-left);sy=H/(sill-arch)
    frame=frame.resize((round(frame.width*sx),round(frame.height*sy)),RESAMPLE)
    fx,fy=round(-left*sx),round(-arch*sy)
    sillrow=round(sill*sy)
    # Separate fixed inner reveal, outer carved trim, and the floor threshold.
    trim=frame.crop((0,0,frame.width,sillrow))
    reveal=Image.new("RGBA",trim.size)
    reveal.paste(ImageOps.colorize(trim.convert("L"),"#33251b","#a58760").convert("RGBA"),(0,0),trim.getchannel("A"))
    fixed=[atlas.add(reveal,fx+3,fy+3),atlas.add(trim,fx,fy),atlas.add(frame.crop((0,sillrow,frame.width,frame.height)),fx,fy+sillrow)]
    frames=[]
    for f,angle in enumerate(ANGLES):
        im=motion_key(name,f)
        progress=angle/89
        first_pivot,mid_pivot,edge_pivot=pivots
        pivot=tuple(np.interp(progress,[0,.58,1],[first_pivot[i],mid_pivot[i],edge_pivot[i]]) for i in (0,1))
        leaf,handle=extract_handle(im,pivot,hinge,2 if progress>.78 else int(progress>.45))
        geometry=normalize_key(im)
        parts=[]
        for layer in (leaf,handle):
            first,x,y=project(layer,geometry,angle,hinge,toward)
            parts.append(atlas.add(first,x,y))
        shadow=Image.new("RGBA",(W+88,52))
        mask=Image.new("L",shadow.size)
        tip=(x+first.width if hinge=="left" else x)+24
        pivot=(0 if hinge=="left" else W)+24
        depth=math.sin(math.radians(angle))
        ImageDraw.Draw(mask).polygon([(pivot,12),(tip,12+int(12*depth)),(tip+22,19+int(15*depth)),(pivot+10,15)],fill=108)
        shadow.paste((63,43,31),mask=mask.filter(ImageFilter.GaussianBlur(2+depth*2)))
        parts.append(atlas.add(shadow,-24,H-11))
        frames.append(parts)
    return dict(sprites=atlas.save(),fixed=fixed,frames=frames)


# Points are digitized on the source painting at 1536 x 1024. Each lies on a
# different actual tread. The upper view is ordered from the loft into the well.
STAIRS={
 "living-open":dict(cuts=[(348,925),(394,812),(453,718),(497,625),(543,537),(575,453),(616,381),(657,305),(693,239),(726,174),(750,112),(773,57)],
    limits=[(82,641),(160,675),(222,701),(287,737),(342,763),(399,793),(442,812),(489,837),(533,860),(564,878),(594,887),(635,899)],base=[875,565],end=[1049,119],gap=935,
    rail=[(1027,984),(1452,328),(619,945),(868,70),.41]),
 "living-solid":dict(cuts=[(333,903),(371,813),(399,731),(438,652),(475,581),(511,513),(540,452),(566,397),(592,340),(619,290),(637,243),(656,198),(678,156),(691,116),(711,76)],
    limits=[(96,563),(142,592),(176,608),(217,631),(256,648),(292,671),(329,690),(362,704),(396,724),(430,739),(457,752),(483,775),(514,783),(535,798),(566,813)],base=[875,565],end=[1049,119],gap=933,
    rail=[(1022,983),(1465,159),(568,936),(819,82),.42]),
 "bedroom-open":dict(cuts=[(790,284),(697,395),(614,480),(536,589),(454,686),(339,813)],
    limits=[(593,989),(494,883),(412,803),(330,735),(237,660),(122,553)],base=[292,712],end=[80,827],gap=1120,
    rail=[(1000,980),(1465,382),(480,935),(965,363),.52]),
 "bedroom-solid":dict(cuts=[(804,381),(687,479),(597,548),(501,625),(416,707),(306,812)],
    limits=[(604,971),(479,869),(373,803),(264,725),(166,636),(80,529)],base=[292,712],end=[80,827],gap=1120,
    rail=[(1016,987),(1466,396),(498,941),(961,452),.52]),
}


def make_stair(name,spec):
    raw=clean(Image.open(MASTERS/(name+".webp")))
    w,h=raw.size
    y,x=np.ogrid[:h,:w]
    lower=name.startswith("living")
    split=spec["gap"] if lower else spec["gap"]-.265*y
    rail_mask=Image.fromarray(np.uint8(x>=split)*255).resize(raw.size,Image.Resampling.NEAREST)
    body,rail=subtract(raw,rail_mask)
    cuts=np.array(spec["cuts"])
    start=np.array(spec["base"])
    scale=(np.array(spec["end"])-start)/(cuts[-1]-cuts[0])
    origin=start-cuts[0]*scale
    atlas=Atlas("stair-"+name)
    def add_world(im,origin,scale):
        box=im.getbbox()
        x,y,r,b=box
        return atlas.add(im.crop(box).resize((round((r-x)*scale[0]),max(1,round((b-y)*scale[1]))),RESAMPLE),*(origin+np.array([x,y])*scale))
    steps=[]
    # Remove individual tread surfaces from the base. Floor-contact markings and
    # near nosings follow the painted top contour of this view, including skew.
    for i,((cx,cy),(l,r)) in enumerate(zip(cuts,spec["limits"])):
        slope=(-.005 if lower else .32)
        rise=(10 if lower else 26)
        line=lambda xx:cy+(xx-cx)*slope
        mask=Image.new("L",raw.size)
        ImageDraw.Draw(mask).polygon([(l,line(l)-rise*.6),(r,line(r)-rise*.6),
            (r-2,line(r)+rise),(l-3,line(l)+rise)],fill=255)
        body,tread=subtract(body,mask)
        steps.append(add_world(tread,origin,scale))
    # Isolate the outer stringers from the riser joinery. The loft's far
    # balustrade was painted in perspective with the body and is lifted intact.
    order=np.argsort(cuts[:,1])
    edge=np.array(spec["limits"])
    left=np.interp(np.arange(h),cuts[order,1],edge[order,0])[:,None]
    right=np.interp(np.arange(h),cuts[order,1],edge[order,1])[:,None]
    rear_id=None
    if not lower:
        outline=[(0,0),(1100,0),(985,220)] if "open" in name else [(0,0),(1100,0),(985,318)]
        outline.extend([(int(x),int(cy-25)) for (x,_),(_,cy) in zip(edge,cuts)])
        outline.append((0,int(cuts[-1,1])+4))
        rear_mask=Image.new("L",raw.size)
        ImageDraw.Draw(rear_mask).polygon(outline,fill=255)
        body,rear=subtract(body,rear_mask)
        rear_id=add_world(rear,origin,scale)
    body,sides=subtract(body,Image.fromarray(np.uint8((x<left)|(x>right))*255))
    sides_id=add_world(sides,origin,scale)
    body_id=add_world(body,origin,scale)
    # Fit detached rail post feet to the two marked nosings; preserve post
    # thickness and adjust projection independently of the distance between posts.
    s0,s1,d0,d1,post_scale=spec["rail"]
    rail_sx=(d1[0]-d0[0])/(s1[0]-s0[0])
    source_slope=(s1[1]-s0[1])/(s1[0]-s0[0])
    dest_slope=(d1[1]-d0[1])/(d1[0]-d0[0])
    dx=d0[0]-rail_sx*s0[0]
    shear=dest_slope*rail_sx-post_scale*source_slope
    dy=d0[1]-post_scale*s0[1]-shear*s0[0]
    # Extend upward to include the top newel above the landing.
    padding=240
    mesh=[]
    # Shear the inclined beam between the two posts only. The turnings and
    # square caps on each end post stay vertical and keep their level tops.
    cap=39 if lower else 32
    for l in range(0,w,4):
        r=min(w,l+4)
        points=[]
        for xx,yy in [(l,0),(l,h+padding),(r,h+padding),(r,0)]:
            ux=(xx-dx)/rail_sx
            if ux<s0[0]+cap: pivot=s0[0]
            elif ux>s1[0]-cap: pivot=s1[0]
            else: pivot=np.interp(ux,[s0[0]+cap,s1[0]-cap],[s0[0],s1[0]])
            uy=(yy-padding-dy-shear*pivot)/post_scale
            points.extend((ux,uy))
        mesh.append(((l,0,r,h+padding),tuple(points)))
    rail=rail.transform((w,h+padding),Image.Transform.MESH,mesh,Image.Resampling.BICUBIC)
    rail_origin=origin-[0,padding*scale[1]]
    rail_id=add_world(rail,rail_origin,scale)
    if lower:
        # Bind the far run to the opposite nosing ends; the distant landing
        # tapers with the perspective already recorded on the tread paintings.
        low_width=spec["limits"][0][1]-spec["limits"][0][0]
        high_width=spec["limits"][-1][1]-spec["limits"][-1][0]
        far_shift=lambda y:np.interp(y,[cuts[-1,1],cuts[0,1]],[high_width,low_width])
        mesh=[]
        for t in range(0,rail.height,4):
            b=min(rail.height,t+4);dt=far_shift(t-padding);db=far_shift(b-padding)
            mesh.append(((0,t,w,b),(dt,t,db,b,w+db,b,w+dt,t)))
        far=rail.transform(rail.size,Image.Transform.MESH,mesh,Image.Resampling.BICUBIC)
        rear_id=add_world(far,rail_origin-[0,6],scale)
    path=(origin+cuts*scale).round(2).tolist()
    return dict(sprites=atlas.save(),base=body_id,sides=sides_id,rear=rear_id,steps=steps,rail=rail_id,path=path)


def main():
    catalog={}
    for name,spec in DOORS.items():
        catalog["door-"+name]=make_door(name,spec)
    for name,spec in STAIRS.items():
        catalog["stair-"+name]=make_stair(name,spec)
    lines=["// Generated by tools/art/build_home_fixtures.py from art/home-fixtures.", "window.HomeFixtureAtlas = {"]
    lines.extend("  "+json.dumps(key)+": "+json.dumps(value,separators=(",",":"))+"," for key,value in catalog.items())
    lines.append("};")
    (OUTPUT/"home-fixture-atlas.js").write_text("\n".join(lines)+"\n")


if __name__=="__main__":
    main()
