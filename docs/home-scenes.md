# 小家场景与门梯验收

验收对应报告 01、02、03、04、04A、08、09、10。对照版本为 d830901。浏览器使用 macOS 上的无头 Chrome、触屏模拟、两个匿名成员和回环地址上的临时 SQLite。代码、图版、实测和仍需复核的范围分别列在下表。

| 报告项目 | 实现与资产 | 实测结果与证据 |
| --- | --- | --- |
| 竖屏全景 | `server/web/home-portrait-overview.webp` 使用 960×1440 画板，`home-scenes.js` 登记五处区域，`home.js` 的 cameraTarget、paintScene、panoramaRoom 共用投影。 | 360×640、390×844、393×852、430×932 各从默认画布直接轻触五个房名。20 次都进入了目标房间。见 `docs/home-evidence/scene-overview-*.png`。 |
| 五处近景 | `server/web/home-plate-{living,bedroom,kitchen,balcony,terrace}.webp` 以 1200×900 为画板。窗洞使用透明通道。`home-layer-hills.webp`、`home-layer-trees.webp` 和 `home-layer-vine.webp` 为独立绘制的位图。室内家具、角色、光及门梯在运行时合成。 | 五张 `docs/home-evidence/scene-房间名.png` 截图使用真实房间资源与保存的家具。半透明窗区、远景和花枝响应相机，系统减弱动态时关闭位移。真机帧时间与内存峰值待测。 |
| 首开与回退 | 全景先加载，进入目标房间时请求近景，三个共用位图复用解码结果。必要层下载或解码失败时选择整间旧画板、坐标与门梯。 | 四个首屏静态 WebP 请求体合计均为 2,432,388 字节。强制中断花枝请求后，客厅加载旧版整间图，未启用部分新版近景。见 `docs/home-evidence/scene-fallback.png`。 |
| 三道门、六个门面 | `home-scenes.js` 中的 interiors、leafFrame 与 doorLayer 为每个门面建立铰链与开向，预绘制 12 个角度的几何轮廓。门扇、五金、框、槛、透光和投影按层绘制。穿行在门已打开后开始。 | 客厅至厨房及返程实测均出现 0 至 11 的全部角度键。见 `docs/home-evidence/door-toward-*.png`。花园门和阳台门随五房通行覆盖，两个门面的逐帧人工美术复核待完成。 |
| 两款楼梯 | `home-scenes.js` 的 makeStair、stairLayer 在客厅和卧室分别提供实芯侧板与开放踏板。踏面、前后栏杆、接地阴影与斜梁由矢量部件组成。下端分别登记 14 / 12 个踏点，上端登记 8 / 7 个。`home.js` 的 travelLeg 在出发时冻结结构和材质。 | 曾实际切换两种结构并完成双向通行，见 `docs/home-evidence/stair-{solid,open}-{bedroom,living}.png`。第一轮整段旅程采样包含到达后对端更新的类型。最后一次调整已将相机跟随逐级落点，并将自动断言收紧至人物实际踩梯的帧。最终冻结断言的退出状态未在打包前复核，须重跑。 |
| 存档和回退 | `server/heart_home.py` 沿用 fixture 命令，独立处理 type 与 finish。未保存结构时显示 solid，旧端仅提交 finish 的写入保留已存结构。 | 真实旧端、五房版本及回退再升级核对见 [存档兼容记录](home-compatibility.md)。 |

## 重跑

在仓库根目录运行 `python3 tools/play_home.py --port 18333`，另开终端运行 `node tools/check_home_scenes.cjs 18333`。需要 Playwright 和可启动的 Chromium。脚本先执行四尺寸画布触点验收，再执行开合门、双向上下楼、同一过场另一成员更改楼梯类型、缺层回退的检查，截图写入 `docs/home-evidence/`。可指定第三个参数将新截图放到独立目录。脚本仅连接 127.0.0.1。

## 美术复核范围

全景与五房净底使用内置图像生成制作。客厅、卧室及厨房分别围绕壁炉、落地帘和蓝砖台面构图，户外采用石板花园和木地阳台。门和楼梯采用可独立绘制与换材质的矢量组件。全景采用重新绘制的独立构图，室内图的家具与角色使用玩家状态投影。仍需在签名原生安装的实际屏幕上复核低性能画面、字体、安装回退，以及所有门面双向穿行中鞋底、门槛、扶手和过场遮挡的逐帧观感。
