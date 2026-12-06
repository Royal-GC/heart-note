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

## 存档与回退

旧四槽的索引按原目录映射。新版存储分开表达随造型默认搭配、已脱下和具体款式。旧端写回时按实际变化的槽位合并。新版允许成员主动选择两种体型、六款造型及独立的脸与头发，同时向原客户端投影它可识别的头像。对端写入自己角色时独立保存。整张素材缺失时加载随包的旧默认造型作为回退，重试后恢复此前装备的款式。

## 已执行的检查

| 检查 | 结果及证据 |
| --- | --- |
| 双独立浏览器会话 | 本机 Chrome 触屏模拟，经网页创建临时配对。通过单换上装和下装、换连体衣再脱回原搭配、恢复默认、撤销、保存、刷新和对端读取。见 [试穿](home-evidence/wardrobe-fitting.png) 与 [对端客厅](home-evidence/wardrobe-peer.png)。 |
| 自主选择体型和五官 | A 主动选择造型 5、发型 3、面部 1，B 的配对视图读到相同字段。客户端重新载入后保留衣物。 |
| 旧造型和动作 | [六种默认与脱下效果](home-evidence/wardrobe-defaults.webp)。两种体型各检查 21 件可选款式、六种动作、两个朝向，合计生成 504 格。见 [体型一](home-evidence/wardrobe-matrix-1.webp)、[体型二](home-evidence/wardrobe-matrix-2.webp) 和 [衣橱动作短片](home-evidence/wardrobe-motion.webm)。 |
| 素材失败 | 浏览器主动拦截裁片 WebP 后出现重试按钮，恢复资源并重试后按钮消失，存档中的 rose-cape 保持原值。 |
| 服务端回归 | `cd server && python3 -m unittest -v test_home_wardrobe` 的 4 项测试通过，覆盖十六个旧索引、回退期间的旧端写入、主动切换体型及非法提交的原子拒绝。 |

## 待复核

上述样张和短片来自最终鞋面裁切微调前的完整双会话运行。最后一轮沿鞋面轮廓修正了裁片，并扩展 `tools/check_home_wardrobe.cjs` 以连续检查同一套衣物的合坐、卧床、穿门、上下楼。打包时这轮运行未取得完整通过记录，卧床与合坐的新增截图也未收齐。504 格样张用于人工复核，不能据此确认所有动作均无穿插或脚底滑移。iOS、Android 真机上的视觉细节和性能仍待验收。

从仓库根目录启动 `python3 tools/play_home.py --port 8318`，在装有 Playwright 的环境运行 `node tools/check_home_wardrobe.cjs http://127.0.0.1:8318/heart-note/` 即可用新测试配对重跑。
