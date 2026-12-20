# 湖畔小家 3.3

安卓构建 43，iPhone 主应用与小组件构建 45。手机继续只支持竖屏。两端都更新后，可看到相同的猫咪步速、帽子和游戏桌面。

## 在小家里试一试

- 点一个房间出发。落点在画面里时会显示圆圈和小红标，点另一处地板就能改道。看不到目标房间时，点边缘的方向牌，或再点一次底栏里描边的房间。预览中点地板选落点，再点同一房间可回到跟拍。过门、上下楼或连续穿过多个房间时都可以改。点「停下」仍会记住停留位置。
- 天空和草地的上下拖动范围各缩短一半。房屋、三扇门、人物与家具维持原比例。厨房取景保留两侧门，长屏或缩远时用静态背景补齐边缘。
- 楼梯沿用原画的 17 级踏面，去掉叠画的横线，楼梯配色、行走和合影共用同一组坐标。
- 铃铛猫闲逛速度调为上一版的 62%，穿门、上楼也随之变慢。叫它过来、追玩具时仍用原速，跟人时会稍微加快。
- 渔夫帽、贝雷帽、针织帽按头型和发型调整帽沿。五款针织帽分别带莓果、星星、蜜蜂、雪花和小花。衣橱、试穿和小家使用同一套模型。
- 电脑桌只保留「花砖叠叠」和「星光弹球」，点电脑后坐下玩。小家移除纸条入口、读写、回复、未读提醒和历史翻页。聊天和对方的小家门牌保留。

## 升级和复测

新版使用 `scene=4&wardrobe=separates`。旧客户端读取小家时仍能拿到兼容的空列表，旧版小组件的未读计数固定为零。旧纸条接口关闭，新数据库不建纸条表。升级不会删除旧数据库中的历史记录。请在保留原配对、签名与数据的前提下覆盖安装，iPhone 主应用和小组件需使用同一团队签署。

- 在存储库根目录运行 `python -B -m unittest discover -s server`、`python tools/check_home_upgrade.py` 和 `node tools/test_home_pet.cjs`。竖屏移动、缩放、过门和踏步检查使用 `node tools/check_home_manor.cjs`。
- 用 `python tools/play_home.py --local-album --port 18433` 建临时空间。运行 `node tools/check_home_redirect.cjs 18433` 检验开门中改落点、楼梯中改落点、快速掉头、延迟回包和跨两道门。游戏、衣橱和短屏分别用 `check_home_play.cjs`、`test_home_catalog.cjs` 与 `check_home_mobile.cjs` 复查。
- 帽饰源文件在 `client/home3d/headwear.js`。改动后先执行 `node client/home3d/build.mjs`，再用 `node tools/render_home_closet.cjs 18433 output/playwright/closet --mode=tiles --publish` 同步衣橱图集。
- 安装包使用 `python tools/check_home_native_assets.py <APK路径> <IPA路径>` 对照源码核验所有清单资源。
