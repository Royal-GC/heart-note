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
    "import AppKit\nimport WebKit",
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
var didWrite = false
let game = NativeGame(token: readLine()!, openMeals: {}, didWrite: {didWrite=true}, didLoad: {loaded in
    guard loaded else { print("HomeScene failed to load"); exit(1) }
    let script = """
      const read = async path=>{const r=await fetch('/heart-note/api/'+path);if(!r.ok)throw Error(r.status);return r.json()};
      const live=await read('home?live=1&scene=2');
      // Exercise WebKit decoding and the native file URL for every room in the packed set.
      for(const place of ['living','bedroom','kitchen','balcony','terrace']){
        await window.HeartScenes.loadRoom(place);
        if(!window.HeartScenes.plates[place]?.plate?.naturalWidth) throw Error('room art '+place);
      }
      const write = await fetch('/heart-note/api/home?scene=2',{method:'POST',body:JSON.stringify({action:'note',id:noteID,text:'WebKit 回环验证'})});
      if(!write.ok) throw Error('write '+write.status);
      const notes=await read('home/notes?before=9999');
      const list=await read('vault');
      const photo=await fetch('/heart-note/api/vault/photos/'+list.photos[0].id);
      const png=new Uint8Array(await photo.arrayBuffer());
      return !!live.role && notes.notes[0].text==='WebKit 回环验证' && photo.headers.get('Content-Type')==='image/png' && png[0]===137 && png[1]===80;
    """
    view.callAsyncJavaScript(script, arguments: ["noteID": UUID().uuidString.lowercased()], in: nil, in: .page) { result in
        switch result {
        case .success(let value):
            guard value as? Bool == true && didWrite else {print("Bridge assertion failed");exit(1)}
            print("macOS WKWebView: file HomeScene, five complete room loads, live scene=2 GET, note POST + write callback, notes, album and binary image/png all passed.")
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
