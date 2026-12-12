"""Exercise the iOS HomeScene JS bridge and Swift coordinator in a macOS WKWebView."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen
from uuid import uuid4

root = Path(__file__).resolve().parents[1]
port = int(sys.argv[1]) if len(sys.argv) > 1 else 18321
base = f"http://127.0.0.1:{port}/heart-note/api"
game = (root / "ios/NativeGame.swift").read_text()
inbox = (root / "ios/NativeInbox.swift").read_text()


def between(source, start, end):
    return source[source.index(start):source.index(end, source.index(start))]


def request(route, body, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    with urlopen(Request(base + route, data=json.dumps(body).encode(), headers=headers), timeout=8) as response:
        return json.load(response)


sources = [
    "import AppKit\nimport ImageIO\nimport WebKit",
    between(inbox, "final class HeartNoRedirect", "struct NativeAPI"),
    'enum NativeAPI { static let base = "http://127.0.0.1:" + CommandLine.arguments[1] + "/heart-note/api" }',
    "enum HeartNativeSession {\n" + between(inbox, "    static func valid", "    static func album") + "}",
    """struct NativeGame {
    let token: String
    let openMeals: () -> Void
    let didWrite: () -> Void
    let didLoad: (Bool) -> Void
    static let page: URL? = URL(fileURLWithPath: CommandLine.arguments[2])
""",
    between(game, "    private static let widgetActions", "    fileprivate static var page"),
    # The request allowlist, session, reply handler and navigation callbacks come from the real implementation.
    game[game.index("    private static let bridge"):].replace("private static let bridge", "static let bridge", 1),
    '''
@main struct Smoke {
@MainActor static func main() {
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: config)
let window = NSWindow(contentRect: view.frame, styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = view
window.orderBack(nil)
var didWrite = false
let game = NativeGame(token: readLine()!, openMeals: {}, didWrite: {didWrite=true}, didLoad: {loaded in
    guard loaded else { print("HomeScene failed to load"); exit(1) }
    let script = """
      try {
      const read = async path=>{const r=await fetch('/heart-note/api/'+path);if(!r.ok)throw Error(r.status);return r.json()};
      const live=await read('home?live=1&scene=2');
      // Exercise WebKit decoding and the native file URL for every room in the packed set.
      for(const place of ['living','bedroom','kitchen','balcony','terrace']){
        await window.HeartScenes.loadRoom(place);
        if(!window.HeartScenes.plates[place]?.plate?.naturalWidth) throw Error('room art '+place);
      }
      const until = async (label,predicate)=>{
        const deadline=Date.now()+6500;
        while(!predicate()){
          if(Date.now()>deadline)throw Error('Timeout: '+label+'; '+document.querySelector('.house-opening p')?.textContent);
          await new Promise(resolve=>setTimeout(resolve,12));
        }
      };
      const scenes=window.HeartScenes, wardrobe=window.HomeWardrobe;
      const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=900;
      const context=canvas.getContext('2d'), draw=context.drawImage.bind(context);
      const decoded=new Set();
      context.drawImage=(source,...args)=>{
        if(source instanceof HTMLImageElement){
          if(!source.complete || !source.naturalWidth)throw Error('Undecoded bitmap '+source.src);
          decoded.add(source.src.split('/').pop());
        }
        draw(source,...args);
      };
      const faces=[['living','kitchen'],['kitchen','living'],['kitchen','balcony'],
        ['balcony','kitchen'],['bedroom','terrace'],['terrace','bedroom']];
      for(const finish of ['oak','cream','sage']){
        const selection=Object.fromEntries(['balcony-kitchen','kitchen-living','bedroom-living','bedroom-terrace'].map(key=>[key,finish]));
        for(const place of Object.keys(scenes.interiors)){
          await scenes.loadMaterials(place,selection);
          if(!scenes.materialsReady(place,selection))throw Error('Material incomplete '+place+' '+finish);
        }
        for(const [place,to] of faces){
          const gate=scenes.interiors[place].gates[to], key='door-'+place+'-'+to;
          const file='home-'+key+(finish==='oak'?'':'-'+finish)+'.webp';
          for(let frame=0;frame<12;frame++){
            decoded.clear();
            for(const layer of ['back','frame'])scenes.doorLayer(context,gate,finish,frame/11,layer);
            if(!decoded.has(file))throw Error('Door face did not draw '+file+' at frame '+frame);
          }
        }
        for(const place of ['living','bedroom']){
          for(const type of ['open','solid']){
            const stairs=scenes.stairs[place][type], key='stair-'+place+'-'+type;
            const file='home-'+key+(finish==='oak'?'':'-'+finish)+'.webp';
            for(const front of [false,true]){
              decoded.clear();
              scenes.stairLayer(context,stairs,finish,front);
              if(!decoded.has(file))throw Error('Stair layer did not draw '+file);
            }
          }
        }
      }
      const look=wardrobe.resolve(live,live.role);
      look.garments={...look.garments,hat:'straw',top:'mist-jacket',bottom:'plum-pleats',shoes:'caramel-boots',accessory:'acorn-bag'};
      await until('clothing and head sheets',()=>{
        for(const pose of ['idle','walk','sit','sleep','up','down']){
          for(const facing of [-1,1]){
            decoded.clear();
            wardrobe.draw(context,look,400,500,110,pose,facing,.45);
            if(!decoded.has('home-head-layers.webp') || !decoded.has('home-tailoring.webp'))return false;
          }
        }
        return true;
      });
      await until('opening',()=>document.querySelector('.house-opening.entered'));
      const nativeFetch=window.fetch, seats=[];
      window.fetch=(path,options={})=>{
        const reply=nativeFetch(path,options);
        if(options.method==='POST' && path==='/heart-note/api/home?scene=2'){
          const body=JSON.parse(options.body);
          if(body.action==='walk' && body.pose==='sit')seats.push({body,reply});
        }
        return reply;
      };
      document.querySelector('[data-room=living]').click();
      const more=document.querySelector('[data-command=more]');
      await until('room controls',()=>!more.hidden && !more.disabled);
      more.click();
      document.querySelector('.house-drawer [data-command=rest]').click();
      await until('seat POST',()=>seats.length>0);
      if(!(await seats[0].reply).ok)throw Error('Seat write rejected');
      const confirmed=await read('home?scene=2');
      const seat=seats[0].body, actor=confirmed.actors[confirmed.role];
      if(seats.length!==1 || seat.place!=='living' || seat.seat!=='seat' ||
          seat.version!==(confirmed.layoutVersions.living || 0) || actor?.seat!=='seat' || actor.pose!=='sit')
        throw Error('First room entry seat request mismatch');
      window.fetch=nativeFetch;
      const write = await fetch('/heart-note/api/home?scene=2',{method:'POST',body:JSON.stringify({action:'note',id:noteID,text:'WebKit 回环验证'})});
      if(!write.ok) throw Error('write '+write.status);
      const notes=await read('home/notes?before=9999');
      const list=await read('vault');
      const photo=await fetch('/heart-note/api/vault/photos/'+list.photos[0].id);
      const png=new Uint8Array(await photo.arrayBuffer());
      const rejected=async (request,label)=>{
        try { await request; } catch { return; }
        throw Error('Native bridge allowed '+label);
      };
      // A separate canvas must remain exportable after every permitted file-based resource.
      const booth=document.createElement('canvas');booth.width=720;booth.height=960;
      for(const name of ['figures','people','head-layers','tailoring','layer-hills','layer-trees',
                         'plate-living','plate-terrace','plate-balcony','plate-bedroom','plate-kitchen']){
        const image=new Image();
        image.src=await window.heartHomePhotoAsset(name);
        if(!image.src.startsWith('data:image/webp;base64,'))throw Error('Missing data URL for '+name);
        await image.decode();
        booth.getContext('2d').drawImage(image,0,0,720,960);
      }
      await rejected(window.heartHomePhotoAsset('furniture'),'other bundled WebP');
      await rejected(window.heartHomePhotoAsset('../figures'),'path instead of asset name');
      const upload=(fields,path='vault')=>fetch('/heart-note/api/'+path,{method:'POST',body:JSON.stringify(fields)});
      const capture={id:photoID,mime:'image/jpeg',data:booth.toDataURL('image/jpeg',.92).split(',')[1]};
      if(capture.data.length<32768)throw Error('Expected a photo larger than the ordinary write limit');
      await rejected(upload(capture,'home?scene=2'),'oversize home request');
      await rejected(upload(capture,'vault?extra=1'),'query in upload path');
      await rejected(upload({...capture,mime:'image/png'}),'wrong MIME');
      await rejected(upload({...capture,id:'00000000-0000-0000-0000-000000000000'}),'non-v4 UUID');
      await rejected(upload({...capture,data:'bm90LWEtanBlZw=='}),'invalid JPEG');
      await rejected(upload({...capture,extra:'unexpected'}),'unexpected field');
      const saved=await upload(capture);
      if(!saved.ok || (await saved.json()).photo.id!==photoID)throw Error('Photo upload failed');
      const jpeg=await fetch('/heart-note/api/vault/photos/'+photoID);
      if(jpeg.headers.get('Content-Type')!=='image/jpeg' ||
         (await jpeg.arrayBuffer()).byteLength!==atob(capture.data).length)throw Error('Photo readback failed');
      return !!live.role && notes.notes[0].text==='WebKit 回环验证' && photo.headers.get('Content-Type')==='image/png' && png[0]===137 && png[1]===80;
      }catch(error){return String(error.message || error)}
    """
    view.callAsyncJavaScript(script, arguments: ["noteID": UUID().uuidString.lowercased(), "photoID": UUID().uuidString.lowercased()], in: nil, in: .page) { result in
        switch result {
        case .success(let value):
            guard value as? Bool == true && didWrite else {print("Bridge assertion failed:",value as? String ?? "unexpected result");exit(1)}
            print("macOS WKWebView: file HomeScene, five rooms, six doors (12 frames) and four stair ends in oak/cream/sage, clothing and head atlases (six poses, two directions), first room-entry control sent one confirmed sit, live scene=2 GET, note POST + write callback, notes, album and binary image/png all passed.")
            exit(0)
        case .failure(let error): print("Bridge failure:",error.localizedDescription);exit(1)
        }
    }
})
let coordinator = NativeGame.Coordinator(game)
view.navigationDelegate=coordinator
config.userContentController.addScriptMessageHandler(coordinator, contentWorld: .page, name: "heartHomeAPI")
config.userContentController.addUserScript(WKUserScript(source:NativeGame.bridge,injectionTime:.atDocumentStart,forMainFrameOnly:true))
let page = NativeGame.page!
view.loadFileURL(page, allowingReadAccessTo:page.deletingLastPathComponent())
DispatchQueue.main.asyncAfter(deadline:.now()+28){print("Timed out waiting for WebKit");exit(1)}
app.run()
}
}
''',
]

with tempfile.TemporaryDirectory(prefix="heart-home-webkit-") as temp:
    folder = Path(temp)
    source = folder / "main.swift"
    binary = folder / "home-bridge"
    source.write_text("\n".join(sources))
    subprocess.run(["xcrun", "swiftc", "-parse-as-library", "-module-cache-path", str(folder / "modules"),
                    str(source), "-o", str(binary)], check=True)
    pair = request("/rooms", {})
    request("/join", {"invite": pair["invite"]})
    request("/vault", {"id": str(uuid4()), "mime": "image/png",
                       "data": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPIiOkBAAKAAVERyUGTAAAAAElFTkSuQmCC"},
            pair["token"])
    # Match the iOS workflow's flat HomeScene directory; a source-tree-only
    # dependency must not make a missing bundle resource appear available.
    bundle = folder / "HomeScene"
    bundle.mkdir()
    for pattern in ("home.html", "home.css", "home*.js", "home-*.webp"):
        for asset in (root / "server/web").glob(pattern):
            shutil.copyfile(asset, bundle / asset.name)
    subprocess.run([str(binary), str(port), str(bundle / "home.html")],
                   input=pair["token"]+"\n", text=True, timeout=40, check=True)
