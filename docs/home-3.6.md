# 心上铃 3.6.0 · 房间近景和照片上传

## 小家

打开小家会直接看到人物所在房间。滑动画面可以环顾，双指捏合可以缩放，再点底部当前房间可回到常规近景。点左上角的房间名可回到整栋小家，在这里点「全景」看五处空间。两人相距较远时，点对方的位置标记可以找到对方。

原画和家具的存档坐标沿用 3.5。`server/web/home.js` 的 `roomLens` 以一层楼和工具栏之间的可见区域取景，`focusResidents` 在近景内兼顾两个人。跨房间和走楼梯时平滑跟拍。双人相隔太远时仍保持近景。全屋视图独立按屋脊和地基取景。

## 照片

打卡按配对累计，原有的 50 MiB 空间很快会被历史照片占满。历史餐食只读，不能靠用户删除旧打卡腾空间。现在每对的打卡照片额度为 2 GiB，聊天照片单独为 256 MiB。原有照片、配对、私密相册存储和密钥都沿用。数据库写照片前会检查可用磁盘空间，预留 1 GiB 和本次写入的空间。替换失败会保留原打卡。

打卡、聊天和私密相册的单张照片上限仍为 3 MiB。Nginx 与服务端单独限制 JSON 请求体，允许 Base64 中的斜杠转义。JPEG 带动态片段时只保留静态照片。打卡与聊天遇到回执丢失时沿用同一编号和请求内容重试。安卓从相册或相机读取打卡照片后限长边 2000 像素，iPhone 从相册按用途读取缩略图，打卡长边最多 2300 像素。服务端修复对已安装的旧客户端有效。小家取景和原生选图改动随手机安装包更新。

## 双人衣橱

两人各增加两件上装、两件下装，已逐件试穿确认。沿用原身体骨架，衣物只在自身网格上做贴合与动作调整。新款排在对应分类前面。原存档不自动换衣。

| 成员 | 搭配 | 上装 | 下装 |
| --- | --- | --- | --- |
| 超超 | 泡泡晚安 | 泡泡小鸭 `c13-top` | 泡泡蓝短裤 `ck13-bottom` |
| 萱萱 | 泡泡晚安 | 口袋奶兔 `x13-top` | 桃粉波点裤 `xk13-bottom` |
| 超超 | 书店日常 | 橡果菱格 `c14-top` | 灯芯短裤 `ck14-bottom` |
| 萱萱 | 书店日常 | 莓红开衫 `x14-top` | 枫糖格裙 `xk14-bottom` |

服装源文件在本机 `D:/RoyalGC-Services/heart-note-36/output/衣橱选款-20261226/`。查看 `Tripo分件资产.json` 核对单件任务、四视图、原件与手机模型的 SHA-256。Tripo HD 3.5 的 4K 原件在 `Tripo/编号/`。实际打包的是 `server/web/home-look-编号.glb`，贴图长边 1024 像素。两个长袖模型含随袖口到肩部变化的 `_SLEEVE` 权重。制作与试穿脚本在本机 `output/checks/`。

`client/home3d/couture.js` 对齐衣领、袖口、裤腰和裙摆，`knit-fit.js` 处理袖口与短裤遮挡，`movement.js` 让袖子和裤腿跟随原关节。修改后在 `client/home3d` 中运行 `npm run build`。图集通过 `tools/render_home_closet.cjs` 的 `--mode=split --publish` 参数更新。双端共享 `shared/home-assets.txt` 中的 125 份资源。iPhone 还需同步 `ios/NativeGame.swift` 中的模型清单。

存档仍按成员区分。新版发送 `collection:3`，旧版换帽子或发型时，即使把识别不了的新衣报成默认值，也会保留该槽的新衣。新版可主动换回默认。旧版设备显示不了新衣，需安装新版。

## 复测

使用本机临时配对。先在仓库根目录运行 `python tools/play_home.py --local-album --port 8318`。另开终端，按改动选取以下检查。界面只跑竖屏。

- `node tools/check_home_room_lens.cjs 8318` 检查近景、双人边距、捏合、回中和找人。
- `node tools/check_home_collection.cjs 8318` 用两个临时账号检查新款顺序、归属、缩略图、七种动作、试穿不写存档、保存与重开。
- `node tools/check_home_camera.cjs 8318` 检查连续走动和镜头变化。`node tools/check_home_manor.cjs` 自带临时服务，检查五处房间、楼梯和画面边界。
- `node tools/test_photo_flows.cjs 8318` 检查大图、丢失回执、重复提交、同伴预览与下载、替换与删除、聊天、合影和本机壁纸。`node tools/test_vault_batch.cjs 8318` 检查私密相册批量选图与失败重试。
- 在 `server` 目录运行 `python -B -m unittest discover`，含打卡空间将满、磁盘不足回滚和图片格式检查。用 `python tools/check_home_native_assets.py` 检查双端内置文件清单，生成安装包后在命令末尾追加包路径核对包内内容。
