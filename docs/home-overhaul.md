# 小家改造验收记录

集成分支 codex/home-overhaul，从 Royal-GC/heart-note 的 main 创建。2026-12-06 核实 v2.8.7 与 main 均指向 d830901b6fbd4ae485c4efae691517f032583dd3。仓库没有 AGENTS.md。对照附件为《心上铃》小家体验审查与优化方案（场景与换装修订版）。测试使用独立临时 SQLite 与匿名测试配对。

[第二版补丁复测](home-review-r2.md)记录了评审指出的进房首点、衣物卧姿、床沿遮挡和门梯美术修订。以下各章合并列出两轮实施结果。

|报告章节|实现位置|验收项|完成状态|
|---|---|---|---|
|01 手机竖屏|server/web/home.js、home.css|四种竖屏默认镜头、后花园、二楼阳台可点击|已验证 4 种尺寸、共 20 次默认画布点击|
|02 双人与手势|server/web/home.js、server/heart_home.py|双会话、第一次触摸保存、退出草稿、同平台角色|已验证双会话保存、草稿选择与同平台归属|
|03 场景与镜头|server/web|净底、锚点、视差、稳定深度、按需加载及整组回退|已接入；已留关键层失败回退截图和首屏性能记录|
|04 五处空间|server/web|全景与五房，通道、座席、植物、相框、遮挡|五处近景均已接入并留图；真机光影、遮挡仍待复核|
|04A 门与楼梯|art/home-fixtures、tools/art、server/web/home-fixture-atlas.js、home-scenes.js、server/heart_home.py|两侧门帧、通行帧，双结构、双端逐级脚点、材质及换款冻结|三道门的六个门面、两款楼梯上下行、过场中对方换型、关键素材缺失回退均已在本机复测。见[场景验收](home-scenes.md)。|
|05 衣橱|server/web、server/heart_home.py|六造型、六槽、试穿保存撤销、三处统一合成|已验证独立槽位、保存、重载和对端显示|
|05A 衣物|server/web/home-wardrobe.js、home-head-layers.webp、home-tailoring.webp、home-seat-fronts.webp|两体型、十六旧品、动作与朝向矩阵、遮罩、独立穿脱|已留 504 格动作朝向样张与 WebM。已复测两人合坐、侧卧、翻床及换躺椅，见[房间实拍与衣样](home-wardrobe.md)。逐件美术终审留给审核者。|
|06 家具|server/web/home-path.js、server/heart_home.py|脚印、座席、触控与微调、历史布局、合并后通行及冲突选边|已验证实际拖动、首次保存、撤销、冲突选边；服务端已覆盖阻路合并和旧档修复|
|07 双人互动|server/heart_home.py、server/web/home.js|厨房接手重试、花束撤回、浇水去重、座位竞争、已读、配对相片|双会话通过；相册使用本地加密测试对象，详见兼容记录|
|08 手机操作|server/web/home.js、home.css|双指打断拖动、抽屉滚动、软键盘、安全区、大字号、减弱动态|已验证 Chrome 短屏、双指取消、抽屉、模拟键盘可见区和大字号；系统输入法及真机待测|
|09 旧档与原生端|server、ios、android、.github/workflows/ios.yml|四房、五房、新版往返，原生打包桥接与 MIME、匿名库备份恢复|已验证旧库往返及一致性备份试恢复；原生真机签名覆盖安装待测|
|10 交付|本记录及测试证据|回归、双会话截图录像、性能与真机、Fork 和 Draft PR|交付基线差异补丁；真机验收和远端 Draft PR 待完成|

## 第一版性能对照与复现

在同一台 Mac 的 Chrome 158 无头触控环境、390 × 844、DPR 2 测量。首屏 WebP 从 13 张降至 6 张，统计的 CSS、JS 及 WebP 响应体从 5,702,366 B 降至 2,618,534 B。两次单次冷启动到可操作分别为 1196 ms 和 1034 ms。改造版连续 15 秒拖动和 5 次跨房的帧间隔 P95 分别为 16.7 ms 和 16.8 ms。这组浏览器测试不能替代旧款 Android 或 iPhone 的实际解码峰值与触摸延迟测量。

在新建测试配对的客厅拖动茶几，另一端同时保存书柜翻面，再在第一端点一次保存。原标签在该时序发出 0 次 arrange，改造版发出 1 次，第二端读到新茶几坐标及自己的书柜翻面。tools/test_home_editor.cjs 还验证继续编辑、跨页保留、恢复撤销、放弃草稿和双指打断拖动。

证据集中在 docs/home-evidence。tools/play_home.py 提供临时双人环境，tools/measure_home.cjs 可重复上述性能采样。升级、回退、相册、原生桥及环境限制见 [双人与兼容验收](home-compatibility.md)。
