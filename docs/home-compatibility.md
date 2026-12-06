# 双人试玩、移动适配与存档回退记录

本轮在 macOS 15.7.4（24G517，arm64）使用临时 SQLite、随机配对、进程内相册对象和一次性相册密钥。网页录制使用 Google Chrome 158.0.8127.108。两个隔离浏览器上下文的触屏视口分别为 390×844 和 393×852。所有地址均指向本机回环接口。

## 07 双人互动

|项目|实现位置|验收操作与实际结果|
|---|---|---|
|厨房接力|server/heart_home.py 的 _relay、home_relay_history，server/web/home.js 的 renderCook、resumeCooking|A 备番茄和鸡蛋后离开页面。B 接锅放第一样食材，刷新、重新进厨房时保留该食材。B 加第二样、翻炒、上桌，双方均可品尝。|
|重复与失序请求|server/test_home_relay.py|并发上菜返回同一版本，每人重复品尝只记一次。开始新菜后，旧的备菜、上菜、品尝请求被拒，冲突响应带当前任务。相同撤回请求可重放，迟到的旧留花请求无法复活旧花束。|
|花束与浇水|server/heart_home.py、server/web/home.js|A 后花园浇水，撤回未领花束后再留一束。B 从卧室领取。SQLite 并发领取与撤回只能有一方成功；时间测试覆盖上海当天最后一秒和次日首秒。|
|邀请与座位|server/heart_home.py、server/web/home.js|A 发出阳台邀请，B 实际进入后邀请标记已赴约。邀请 15 分钟过期；重发被取代的旧邀请无法替换新卡。两端同点阳台单椅只有一人坐下，另一人可在旁等候。回到客厅后两人可以同坐沙发。|
|纸条|server/heart_home.py 的 home_notes、server/web/home.js 的 renderNotes|A 留纸条，B 引用回复，A 收到内容并看到已读。同一成员的相同请求 ID 不产生第二张纸条。其它配对无法引用此纸条。|
|共享相框|server/heart_vault.py、server/heart_home.py、server/web/home.js|A 向临时加密相册上传合成 PNG，从相册挂图，B 在客厅看到解码后的相片。对缩略图请求分别模拟 403、404 和断网，UI 显示相应状态；恢复请求并点重试可读图。A 删除相片后两端相框撤下。服务端另测真实跨配对读图被拒。|

厨房用 prepare / serve 向旧客户端展示已备与已上桌，领取状态另存 phase。新客户端连接旧服务时，使用原有的本机下厨流程。未领取的食材和花束持续保留，发起者可撤回。接锅后，本机进度按当前角色和菜品 UUID 缓存；换设备可从服务端已确认的接锅阶段继续。新菜开始前，前一道已上桌的菜进入 SQLite 归档；菜单可查看最近 24 条记录。

浏览器脚本通过创建与加入按钮建立配对，通过小家控件完成操作；相册上传使用同一测试服务的 API 预置合成图片。截图见 [两人品尝](home-evidence/relay-meal.png)、[引用与已读](home-evidence/relay-notes.png)、[共享相框](home-evidence/relay-frame.png)及[双人座位](home-evidence/relay-seats.png)。

### 进客厅后首次入座

0a63335 的近景镜头用 620ms 从全景过渡到房间。按钮已经可以操作，此时画布正在混合两个镜头，每一帧都会清空可点区域。原先「坐一会儿」依赖该区域寻找沙发，结果抽屉关了，人物没有收到入座指令。纸条、厨房等快捷入口在同一时机还可能跳过走近家具的动作。

修复位于 server/web/home.js 的 pieceTarget、roomAction 和 interact。快捷按钮从已确认的房间布局取出实例键、款式、位置及当前布局版本；画布也使用同一个实例定义。过场仍锁定跨房命令，旧版本的入座仍由服务端拒绝。

下面是对真实触摸的测量。两个隔离浏览器打开独立的临时配对，普通动作模式从默认全景进客厅。测试通过 Chromium 的 Input.dispatchTouchEvent 发出触摸，在捕获阶段确认点中 living → more → rest，并在网络层统计 POST /home?scene=2 中的坐姿 walk。

|操作|0a63335|修复版|
|---|---|---|
|快速点客厅、房间互动、坐一会儿|360ms 内完成三次点按，入座请求 0 次|359ms 内完成三次点按，入座请求 1 次，对端看到已坐下|
|镜头稳定后再点坐一会儿|这时首次实际入座，请求 1 次|成员已坐在同一实例，重复提交 0 次，显示「已经坐好了」|
|触摸按下与抬起间，收到对端浇水的新长轮询快照|入座请求 1 次|入座请求 1 次|
|双人沙发与跨房|—|进入客厅途中操作锁定，禁用按钮触摸发出 0 次入座。抵达后两人成功共用同一座席实例|
|未返回时连选同一座位，对端翻面改变布局版本|—|两次选择共提交 1 次旧版本请求，显示布局变化，原在座成员退出坐姿。再次短按只提交 1 次，用新版本坐下|
|减弱动态下，短间隔连续两次真实触摸阳台「坐坐」|—|两次触摸共提交 1 次入座|
|进客厅立即点纸条|—|先提交 1 次走近茶几的请求，再打开纸条|
|进卧室立即休息、进厨房立即下厨、进后花园立即浇水|—|三个入口各提交 1 次对应房间的 walk；卧室请求包含 sleep，厨房进入制作界面，花园服务端次数增加 1|

macOS WKWebView 也已复验相同入口。测试把资源按 iOS 规则复制到临时 HomeScene，在 WKWebView 中激活「客厅 → 房间互动 → 坐一会儿」按钮。首点通过现有 Swift Coordinator 发出恰好 1 次带正确 place、seat、version 的坐姿 POST，等待写入响应后从服务端读回该成员的 sit 与 seat 实例。WebKit 用例使用 DOM 按钮激活，真实触摸时序由上述 Chromium 测试覆盖。

复跑当前版执行 `node tools/test_home_first_seat.cjs 18321`。复跑缺陷时从 Git 提交 0a63335 导出 server 目录，用 `tools/play_home.py --source <快照目录> --port 18341` 启动，再执行 `node tools/test_home_first_seat.cjs 18341 --baseline`。两次测试使用不同的临时数据库。

## 08 大字号、短屏和键盘

独立 home.html 跟随 VisualViewport 可见高度。小家控件与正文使用相对字号。Chrome 开启 24px 浏览器标准字号，在 360×640 注入上、右、下、左各 27、12、30、8px 安全区。检查默认页面和衣橱的可见按钮，最小宽高均达到 44 CSS px。将键盘可见区缩至 370px，布局随之收缩，可以提交纸条；收起键盘后切换 360×465 短屏，编辑器关闭与保存按钮仍能触达。各步骤页面均无横向溢出。[键盘可见区](home-evidence/mobile-keyboard.png) · [短屏编辑](home-evidence/mobile-short-editor.png)

测试中的键盘高度为仿真值，系统输入法候选栏、厂商安全区和系统级动态字体仍需原生设备复验。

## 09 匿名存档的升级与回退

运行 tools/check_home_upgrade.py 时，脚本直接从 Git 提交 d830901b6fbd4ae485c4efae691517f032583dd3 取出当时的服务端代码，并建立全新的配对。原端写入两成员、五房精细家具与 extra 实例、旧四槽衣物、卧室相框、纸条和未上桌餐点。原版相册使用临时密钥及对象容器加密一张合成 PNG。

1. 新服务打开旧库，逐字段核对角色、旧衣物、五房布局与版本、照片 ID、纸条及餐点。成员凭证仍能进入原配对。
2. 新端另存独立下装、体型、脸和头发并接锅。初次升级的旧奶油色楼梯映射到实芯结构，改成开放结构后奶油材质不变。四房客户端读出卧室投影，在卧室原地 walk 和 wave 后，五房端仍读到真实的二楼阳台。
3. 通过 SQLite backup API 一致性备份，再恢复到第三个临时文件。运行 integrity_check 与 foreign_key_check，恢复库通过检查，两成员状态中的所有被测字段与备份时一致。
4. 原版服务重新打开已升级的同一数据库。原端上菜、换帽、改楼梯配色；新版再打开，帽子和材质反映旧端写入，新下装、独立体型/脸/头发、开放式楼梯结构、厨房门的旧配色及精确家具坐标保留。新服务把旧端上菜投影成已上桌阶段，使用原测试密钥仍可解密相框照片并核对内容摘要。

客户端回退时可使用旧版资源并保持同一数据库、相册对象和密钥。服务端新存储由可选 JSON 字段和独立归档表组成。发布前的正式备份与签名覆盖安装应由发布者在授权环境中进行。此处的复测均使用可丢弃数据。

## 桥接与构建条件

iOS HomeScene 的读请求沿用 GET /home、/home/notes、/vault 和 /vault/photos/{id}，写入沿用 POST /home?scene=2，新动作放进 JSON 请求体。Swift 桥保留原路径白名单。Android 的同源 API 由 WebView 发出，包内静态 GET 使用 HomePage.java 的文件匹配和 MIME 映射；home*.js、home-*.webp 在两端打包脚本平铺。该项目服务端为 Python，iOS 桥为 Swift，Android 场景宿主为 Java。

本机 xcode-select 指向 /Library/Developer/CommandLineTools，提供 macOS SDK 与 Swift 6.1.2。未安装完整 Xcode、iOS SDK、iOS 模拟器运行时、Android SDK 35、Build Tools 35.0.1 或 PowerShell 7。MuMuPlayer 自带 adb 和 mumutool 1.0.0。启动管理器后，mumutool info all 确认现有设备 0 处于 stopped；mumutool open 0 返回设备内层错误 40405、Error.userUnauthroized。当前无法进入模拟器访客系统。未使用原有配对或生产签名。

最终门梯曾在桌面 HTTP 页面正常换色，而在包内 file: 页面选择非橡木材质时出现 “The operation is insecure.”。原因是换色需要读取已绘制的本地图片像素。现在构建阶段输出奶油与鼠尾草两套材质，包内 WebKit 直接绘制相应 WebP。复验按真实文件名核对六个门面每个 12 帧、两种楼梯在客厅和卧室的前后层、每处的三种材质，共 30 张门梯图集。对雾蓝夹克、梅紫褶裙、焦糖短靴和斜挎包的混穿样本，还逐一核对站、走、坐、躺、上楼、下楼的左右朝向均取到服装和头部图集。

本机还编译并运行了一个临时 macOS WKWebView 宿主。tools/check_home_webkit.py 直接取 ios/NativeGame.swift 的 JavaScript 桥及 Coordinator 请求实现，沿用原路径校验和回调处理，将 API 基址指向本地临时服务。在 WebKit 加载磁盘上的 home.html 后，实际完成 scene=2 长轮询首次读取、POST 纸条及写入回调、历史纸条读取、相册列表与二进制 PNG 响应校验。宿主使用 macOS SDK；iOS UIKit 页面生命周期、IPA 签名和覆盖安装仍需 iOS 环境。

尚需补验的项目包括 iPhone 与较旧 Android 的覆盖安装、签名、系统键盘、WebView 冷启动、实际解码峰值、15 秒拖动与 5 次跨房的 P95 帧时间、真实对象存储可达性。可通过保留旧应用数据的覆盖安装和相同配对账户，复查上述匿名存档脚本已验证的数据不变量。

## 本地复跑

从仓库根目录运行。Python 解释器需能导入 cryptography；浏览器脚本通过 Node 加载 Playwright。macOS 脚本使用已安装的 Google Chrome，Windows 使用 chromium 通道。

```sh
python3 tools/check_home_upgrade.py
(cd server && python3 -m unittest discover -v)
python3 tools/play_home.py --port 18321 --local-album
```

保持测试服运行，在另一个终端执行。各脚本使用独立新配对。Chrome 脚本可在端口后提供另一个截图目录，默认写入 docs/home-evidence。

```sh
node tools/test_home_relay.cjs 18321
node tools/check_home_mobile.cjs 18321
python3 tools/check_home_webkit.py 18321  # macOS 与 Command Line Tools
```

移除 --local-album 重新启动测试服可复测未配置存储时的错误提示。停止进程后，临时 SQLite、对象和密钥随进程清理。

## 文件来源页面的家具透明点选

打包时由 `tools/build_home_geometry.py` 将 12 块家具的 alpha 缩至各 40 × 40，按 65 取阈值，在每块内部向八邻域扩张 1 像素，并按每格 1 位写入 `home-geometry.js`。旧几何清单缺少蒙版时沿用矩形点选。服务端存档和 API 均无需增加字段。Chrome 与 macOS WKWebView 从磁盘加载游戏时，以禁止画布像素读回的条件逐格对照旧 Chromium 画布命中结果，各通过 115,200 个组合，涵盖 12 件、三种显示尺寸、正向和翻面，以及透明角。Chrome 回归可运行 `node tools/test_home_piece_masks.cjs`。
