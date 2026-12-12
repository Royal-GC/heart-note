# 两层小家和 iPhone 小组件 · 2.11

## 小家里的空间和人物

房子用一幅连续的 1402 × 1122 分层剖面原画。左侧花园通过石拱门进厨房，跨过木柱前的开口到客厅。右侧楼梯从客厅地板起步，逐级到二楼卧室平台。卧室左边的玻璃门通向阳台。镜头可拖动、缩放和跟随，房子视角固定，衣橱里的人物可以转身。

- `server/web/home-scenes.js` 统一设定房间地面、投影反解、三条门路、20 级楼梯、门框和栏杆遮挡。上下楼沿同一条路正反采样，服务端地面网格由 `server/home_geometry.json` 定义。修改后运行 `python tools/build_home_geometry.py`。
- `server/web/home.js` 的取景函数限制缩放下界与平移范围。每帧向四边多铺至少两个 CSS 像素，房间切换和镜头插值也调用同一逻辑。比例不同时裁掉视野外的部分，可拖动看两侧。布置面板贴底并覆盖画布边界，按钮避开屏幕安全区。
- 现有配对和存档沿用原字段。老家具占住默认落脚点时，寻路先选择最近的可达地面，不挪动已保存的家具。老衣服编号映射到现有立体服装和配色，部分款式的外观有变。
- 超超与萱萱沿用已经试装过的 Tripo 模型和骨骼。人物、衣橱和照片共用 `client/home3d/` 的 Three.js 渲染器与 20 个本地 GLB。动作由骨骼和衣服一起完成。静止时复用角色的当前渲染帧，不再加载旧人物图集。浏览器需要 WebGL 2。首次进入时按装扮加载所需的模型。
- 在 Node 22 下执行 `npm ci --prefix client/home3d` 和 `node client/home3d/build.mjs` 生成 `server/web/home-residents.js`。随包保留 Three.js 与 Meshoptimizer 的许可说明。普通网页更新无需重复编译未改动的渲染器。
- Web 部署、Android 和 iPhone 都按 `shared/home-assets.txt` 取资源。Web 提供 GLB MIME 并允许本地 WebAssembly 解码。Android 按 ZIP 标准使用前斜线写入资源。iPhone 在随包页面中通过固定名单读取模型。

## 验证

使用临时配对与内存相册。不要把真实账号用于自动测试。Windows 的浏览器选择 `chromium.launch({ channel: 'chromium', headless: true })`。Python 需要服务端依赖和 Pillow。浏览器用例依赖 playwright-core 或 playwright 及对应 Chromium。

```sh
(cd server && python -m unittest discover)
python tools/check_home_upgrade.py
python tools/check_home_native_assets.py path/to/app.apk path/to/app.ipa
node tools/check_home_manor.cjs
node tools/check_home_portrait.cjs
node tools/check_offline_widget.cjs
```

另开本机临时服务 `python tools/play_home.py --port 8318 --local-album`，分别执行下列交互检查。测试会建立独立配对。

```sh
node tools/check_home_wardrobe.cjs http://127.0.0.1:8318/heart-note/
node tools/check_home_scenes.cjs 8318 output/playwright/passages
node tools/check_home_mobile.cjs 8318 output/playwright/mobile
node tools/test_home_piece_masks.cjs
node tools/test_home_editor.cjs 8318 output/playwright/editor
node tools/test_home_first_seat.cjs 8318
node tools/test_home_relay.cjs 8318 output/playwright/relay
```

2.11 验收覆盖 320 × 568 至 1540 × 700 的八种视口、双指缩放、极限拖动、四边透明度、门路往返、楼梯逐级命中和家具操作。另测大字、键盘与短屏安全区，试衣间的七种动作、四顶帽子和六套造型，以及合影保存中断后的幂等重试。`check_home_scenes.cjs` 在下载背景和模型时模拟断线，点击重试后沿画面中的门槛和楼梯完成八次双向通行，每次都用另一端的会话核实人物位置。旧版分房间贴图和 2D 剪影的截图仅用来查看当时版本。

## iPhone 原生小组件

主应用和 WidgetKit 扩展用 Xcode 两个目标编译。真机端构建只用 `.github/workflows/ios.yml` 和 `ops/ios-ui/device.sh`，要求手动签名。iPhone 和 iPad 的设备族、平台、架构、扩展点、版本、图标和清单内容都随构建检查。

模拟器单独使用 `ops/ios-ui/widget-simulator.yml`。在测试分支上将它放到手动工作流的位置，并一并同步 `ops/ios-ui/` 和构建所需文件。脚本在临时目录中把测试 App 指向本机样例服务，样例配对和 API 不会进入正式包。Xcode 16.4 对 iOS 18.5 模拟器采用 [WebKit 293831 建议的办法](https://bugs.webkit.org/show_bug.cgi?id=293831)，仅调整模拟器最低版本。真机安装包的最低系统仍是 iOS 15。

- 在 iPhone 16 Pro 模拟器打开应用后，进入系统主屏幕小组件图库，搜索「心上铃」，依次看到纪念日、吃饭打卡、小家门牌。把小家门牌加到主屏，确认测试便签与备菜状态，点击跳到小家，再到设置确认已添加数量及最近读取时间。继续添加吃饭打卡和纪念日，分别点击并核对当天餐次与设置页。最终 WidgetCenter 返回三个已配置组件，系统主屏可同时查看三张卡片。打卡快照使用示例数据，测试相册为空。
- 另以 `without_group=true` 移除两个测试目标的 App Group，并令模拟器的共享容器查询返回不可用。复测搜索、添加、门牌入口及提示。此时页面显示共享不可用，桌面保留快捷入口。
- 设置页的包检查、WidgetCenter 查询和最近一次快照读取是三项独立信息。尚未添加的组件是否在系统图库里，需要在手机上实际搜索。详见 [WidgetCenter](https://developer.apple.com/documentation/widgetkit/widgetcenter) 和 [App Groups](https://developer.apple.com/documentation/xcode/configuring-app-groups)。
- 模拟器不验证任一第三方签名。真机重签须保留扩展，主应用与扩展使用各自匹配的标识和描述文件。覆盖安装后打开一次主应用，再进入主屏幕查找。需要实时数据时两侧均要有 `group.fun.royalgc.heartnote`。设置中提供可选的 Scriptable 离线脚本，只做日期计算和跳转。
