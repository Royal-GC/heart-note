# 第 05、05A 节衣橱审查记录

## 实现位置

`server/web/home-wardrobe.js` 包含基础身体、独立内搭、关节、旧造型和单品的合成逻辑。关节以脚底为原点，肩、肘、腕、胯、膝、踝分别控制袖片、裤管和鞋面。衣橱、房间人物及穿门、上下楼过场都调用同一个 draw 函数。`server/web/home.js` 负责衣橱入口、动作预览、转身、保存和草稿。`server/heart_home.py` 按配对和角色保存搭配。

`server/web/home-head-layers.webp` 保存六种造型的脸、发和可拆下的默认发饰。`server/web/home-tailoring.webp` 包含旧单品与默认造型的裁片。裙摆分前后层，坐姿调整裙摆宽度与腰线，挎包按方向调整在近侧手臂之前或之后绘制的位置。基础着装独立绘制，两种连体款使用独立版型。美术裁片坐标及图集生成程序在 `tools/build_home_wardrobe.py`。

| 槽位 | 可选款式 ID | 绑定或占用 |
| --- | --- | --- |
| 帽子 | straw、moss-beret、berry-bonnet、star-cap | 头部与发片 |
| 上装 | mist-jacket、sage-vest、cable-cardigan、rose-cape | 胸、肩、肘与腕 |
| 下装 | linen-trousers、plum-pleats、denim-shorts | 腰胯、膝、踝 |
| 连体衣 | daisy-dress、indigo-overalls | 覆盖上装和下装，两槽原选择仍保存 |
| 鞋子 | cream-slippers、caramel-boots、sage-wellies、berry-maryjanes | 左右脚踝与鞋底 |
| 配饰 | wheat-scarf、acorn-bag、cherry-pin、lavender | 颈、肩和胯、胸口、手 |

## 侧卧与家具遮挡

角色侧卧使用独立的近侧、远侧两列肩、肘、手、胯、膝和踝。远侧手托住脸颊，近侧膝屈起，另一条腿沿床面伸展。六款脸各有闭眼图层，长辫另有向枕侧铺开的裁片。头部只绕颈部转动，其余关节在床面坐标中独立定位。

| 部位 | 卧姿适配 |
| --- | --- |
| 上装 | 夹克、背心、开衫和雨衣分别登记胸围、腰围、下摆长度和袖口宽度。每件的前片沿肩、肋、腰、下摆四个截面贴合，袖片沿肘弯曲。背心保留裸露前臂。 |
| 裤管与裙摆 | 长裤分别沿两条大腿、小腿贴合，短裤露出膝与小腿。褶裙保留下层后摆，前摆跨过屈膝，近侧裙脚落向床面。 |
| 连体款 | 工装裤连接胸前兜布和左右裤腿。茶裙用独立胸片、袖泡和前后裙片。佩戴连体款时，隐藏的内搭继续保存在槽中。 |
| 鞋帽和配饰 | 四双鞋各有踝角和宽高，远近足分别定位。四顶帽子分别调整受枕挤压的高度与侧偏。围巾贴胸，挎包贴胯，胸针随胸片，花束随近侧手。 |
| 坐卧家具 | 奶油木床与蜜桃躺椅各有两个床面落点，以及朝枕头方向的角度和角色比例。翻面同步变换人物、接触影与前沿。角色先画，木床脚板、侧挡和躺椅扶手的像素遮罩随后覆盖。源坐标在 `server/home_geometry.json`，前沿由 `tools/build_home_seat_fronts.py` 生成。 |

[衣橱侧卧试穿](home-evidence/wardrobe-side-fit.png) 与 [84 格侧卧放大图](home-evidence/wardrobe-side-patterns.webp) 展示两种体型、21 件衣物和两个朝向。

## 存档与回退

旧四槽的索引按原目录映射。新版存储分开表达随造型默认搭配、已脱下和具体款式。旧端写回时按实际变化的槽位合并。新版允许成员主动选择两种体型、六款造型及独立的脸与头发，同时向原客户端投影它可识别的头像。对端写入自己角色时独立保存。站、走、坐的图集缺失时可回退到随包旧造型。卧姿保留床面关节和基础着装，按可用资源补画衣物。重试后按已存款式重新合成。

## 已执行的检查

| 检查 | 结果及证据 |
| --- | --- |
| 双独立浏览器会话 | 本机 Chrome 触屏模拟，经网页创建临时配对。通过单换上装和下装、换连体衣再脱回原搭配、恢复默认、撤销、保存、刷新和对端读取。见 [试穿](home-evidence/wardrobe-fitting.png) 与 [对端客厅](home-evidence/wardrobe-peer.png)。 |
| 自主选择体型和五官 | A 主动选择造型 5、发型 3、面部 1，B 的配对视图读到相同字段。客户端重新载入后保留衣物。 |
| 旧造型和动作 | [六种默认与脱下效果](home-evidence/wardrobe-defaults.webp)。两种体型各检查 21 件可选款式、六种动作、两个朝向，合计生成 504 格。见 [体型一](home-evidence/wardrobe-matrix-1.webp)、[体型二](home-evidence/wardrobe-matrix-2.webp) 和 [衣橱动作短片](home-evidence/wardrobe-motion.webm)。 |
| 素材失败 | 浏览器主动拦截裁片 WebP 后出现重试按钮，恢复资源并重试后按钮消失，存档中的 rose-cape 保持原值。 |
| 服务端回归 | `cd server && python3 -m unittest -v test_home_wardrobe` 的 4 项测试通过，覆盖十六个旧索引、回退期间的旧端写入、主动切换体型及非法提交的原子拒绝。 |

## 连续双人试玩

在 390 × 844 和 393 × 852 的独立触屏浏览器会话中，A 穿雨衣、短裤、雨靴并带斜挎包，B 选择另一种体型并穿茶裙。两人先在客厅同一张沙发坐下。A 穿门到厨房、返回客厅、上楼，在卧室与 B 躺入同一张奶油木床，然后下楼。脚本分别核对服务端坐席与搭配、实际绘制的走路／坐／躺／上下楼动作。双人截图在同一浏览器最近 900 毫秒内已分别绘出两人的相应姿态后采集。[客厅双人合坐](home-evidence/wardrobe-sofa.png)、[卧室双人侧卧](home-evidence/wardrobe-bed.png)。

在同一临时配对中，A 又用布置面板翻转木床、保存、让两人重新躺下，再切换为蜜桃躺椅并让两人再次休息。每次更换后均先确认旧座位释放，再等两人的卧姿实际绘出，核对枕头方向、衣摆与近侧床栏的位置。[翻面木床](home-evidence/wardrobe-bed-flipped.png)、[双人躺椅](home-evidence/wardrobe-daybed.png)。

桌面 Chrome 已通过上述整条路径及缺素材重试，四项服务端衣橱用例通过。iOS 和 Android 真机的帧时间、系统 WebView 内存及逐件视觉复核仍需真实设备。

从仓库根目录启动 `python3 tools/play_home.py --port 8318`，在装有 Playwright 的环境运行 `node tools/check_home_wardrobe.cjs http://127.0.0.1:8318/heart-note/` 可使用全新临时配对重跑。
