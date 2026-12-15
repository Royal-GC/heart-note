# 湖畔小家与日夜光线

## 使用

- 一楼从左到右是后花园、厨房和客厅。厨房到后花园走绿框玻璃门，到客厅走雕花木门。房间之间用整面墙隔开，门会在人物通过后合上。去二楼从客厅右侧的室内木梯上楼。楼上是卧室和面向湖面的宽阳台。
- 点地面、门、楼梯或底部的房间名开始走。途中可以点自己或「停下」，键盘也可以按 Esc。在室内楼梯上会停在最近的一级。在墙体后面停步时会落在最近可见的门边。再点一个房间可以继续往前或往回走。启用「减弱动态」时直接到达。
- 右侧的「光线」可以选择晴昼、晚霞或星夜。「随时间」按设备时间切换，6 点开始晴昼，17 点开始晚霞，19 点进入星夜。手选光线只影响本机。合影沿用当前天色，衣橱保留中性试衣光。

## 场景与存档

三张光照背景和门洞素材使用同一套 1672 × 941 场景坐标。门扇按铰链位置旋转，遮挡层与人物的通行顺序一致。楼梯逐级对齐踏面，只在选用其他楼梯样式时增加局部收边。五个空间的家具和行走点共用地面投影。调整门的位置后运行 `python tools/build_home_geometry.py` 更新客户端坐标。

厨房门使用 `home-leaves.webp` 中两张 510 × 1198 的正面原画。每次转动都从原画按当前角度投影，斜看时只对水平方向分级采样。门扇正侧向时显示门厚和锁舌。花园和客厅的门后景分别来自 `home-garden-view.webp` 和 `home-living-view.webp`，均按晴昼、晚霞、星夜从左到右排列。绿框门的玻璃格透出实际门后景。两扇门都使用同一套光线权重，厨房合影也沿用这套素材。

停步沿用原来的小家存档。普通走动保留房间、格点和姿势。在门边或楼梯上停步时额外保存 `actors[role].passage`，其中 `gate` 是相邻两处空间的连接名，`offset` 是从固定起点沿共用通道计算的千分位位置。继续走动后清除这两个附加字段。旧版可以继续读取房间和落脚点。升级无需迁移表结构、重新配对或重新摆放家具。

## 本地复测

使用 Node 22 和项目依赖。在 `client/home3d` 的源码修改后，用 `npm ci --prefix client/home3d` 安装锁定版本，再执行 `node client/home3d/build.mjs`。服务端测试和浏览器测试均使用临时配对。

1. 运行 `python -m unittest discover -s server`、`python tools/check_home_upgrade.py` 和 `python tools/check_home_native_assets.py`。
2. 启动 `python tools/play_home.py --port 8318 --local-album`。在另一终端执行 `node tools/check_home_light_peer.cjs 8318` 检查两端光照、两扇门的可见范围和在同一级楼梯停步后继续行走。
3. 运行 `node tools/check_home_stop.cjs 8318` 检查打断跨房间路线、点自己停步、重新进入、折返、门边停步，以及坐下请求延迟返回时的顺序。
4. 运行 `node tools/check_home_scenes.cjs 8318`、`node tools/check_home_manor.cjs` 和 `node tools/check_home_portrait.cjs`。检查各出入口往返、模型加载重试、八种窗口大小、缩放边界与合影。截图在 `output/playwright/`。
5. 安卓和 iPhone 出包后用 `python tools/check_home_native_assets.py APK文件 IPA文件` 逐项比对内置资源。指定私有构建仓的 `wardrobe` 模拟器场景会在进入衣橱前依次检查三档光线、途中停步、再次出发和抵达后花园。
6. 运行 `node tools/check_home_doors.cjs 8318`，在三种光线下分别检查两扇门打开和关闭的 726 个采样画面，核对门板分辨率、透景、侧边厚度、全开细节和往返画面。
