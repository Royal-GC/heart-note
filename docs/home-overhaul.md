# 小家改造验收记录

集成分支 codex/home-overhaul，从 Royal-GC/heart-note 的 main 创建。2026-12-06 核实 v2.8.7 与 main 均指向 d830901b6fbd4ae485c4efae691517f032583dd3。仓库没有 AGENTS.md。对照附件为《心上铃》小家体验审查与优化方案（场景与换装修订版）。测试使用独立临时 SQLite 与匿名测试配对。

|报告章节|实现位置|验收项|完成状态|
|---|---|---|---|
|01 手机竖屏|server/web/home.js、home.css|四种竖屏默认镜头、后花园、二楼阳台可点击|待验证|
|02 双人与手势|server/web/home.js、server/heart_home.py|双会话、第一次触摸保存、退出草稿、同平台角色|实施中|
|03 场景与镜头|server/web|净底、锚点、视差、稳定深度、按需加载及整组回退|实施中|
|04 五处空间|server/web|全景与五房，通道、座席、植物、相框、遮挡|实施中|
|04A 门与楼梯|server/web、server/heart_home.py|两侧门帧、通行帧，双结构、双端逐级脚点、材质及换款冻结|实施中|
|05 衣橱|server/web、server/heart_home.py|六造型、六槽、试穿保存撤销、三处统一合成|实施中|
|05A 衣物|server/web|两体型、十六旧品、动作与朝向矩阵、遮罩、独立穿脱|实施中|
|06 家具|server/web/home-path.js、server/heart_home.py|脚印、座席、触控与微调、历史布局、合并后通行及冲突选边|实施中|
|07 双人互动|server/heart_home.py、server/web/home.js|厨房接手重试、花束撤回、浇水去重、座位竞争、已读、配对相片|实施中|
|08 手机操作|server/web/home.js、home.css|双指打断拖动、抽屉滚动、软键盘、安全区、大字号、减弱动态|待验证|
|09 旧档与原生端|server、ios、android、.github/workflows/ios.yml|四房、五房、新版往返，原生打包桥接与 MIME、匿名库备份恢复|待验证|
|10 交付|本记录及测试证据|回归、双会话截图录像、性能与真机、Fork 和 Draft PR|实施中|
