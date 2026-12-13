# 2.12 联网小组件与双人衣橱

## 覆盖升级

安卓使用原签名 APK（30）。iPhone 使用未签名 IPA（32），签名时沿用原签名身份与应用标识，保留并签署 `PlugIns/HeartNoteWidgets.appex`。两端都直接覆盖安装，保留已配对的应用和历史。原本可用的 App Group 仍能读取本地快照。

### 没有共享权限的 iPhone

1. 打开更新后的心上铃，确认仍是原来的配对。若桌面缺少某种卡片，长按桌面空白处，在添加小组件里找到心上铃，左右滑动选择「纪念日」「吃饭打卡」或「小家门牌」。
2. 点任意一张显示编号的卡片。核对弹窗中显示的编号和刚才点的卡片相同，再点「确认连接」。一次授权供这台手机的三种卡片使用。
3. iOS 安排下一次刷新。已连接的卡片分别显示纪念日天数、今天双方已打卡的餐次、未读便签数和备菜状态。轻点卡片跳到对应页面。
4. 在设置的「iPhone 小组件」里重新检测，或按编号解除连接。解除后下次联网刷新会清除快照，原有配对保留。若显示缺少扩展，先检查签名时是否保留并签署了扩展。

扩展在自身容器生成 256 位随机凭证。桌面跳转仅携带摘要标识，由主应用核对后用现有登录态授权。服务端仅记录摘要并检查对应成员、会话和配对。每位成员最多连接六台设备，连续 90 天未读取需重新连接。

| 路径 | 用途 |
| --- | --- |
| `POST /widget/link` | 已登录成员确认本机扩展的摘要标识 |
| `GET /widget/devices` | 列出当前成员授权过的设备 |
| `POST /widget/unlink` | 按编号对应的标识撤销授权 |
| `GET /widget/feed` | 扩展凭证只读卡片摘要。接口不返回会话、聊天正文、图片、便签内容、位置和配对码 |

路径都在 `/heart-note/api` 下。临时断网可显示 24 小时内的缓存，认证被拒绝时清除缓存。所有卡片由同一扩展提供，使用系统调度。小组件联网与主应用本地共享是两条独立路径。

## 小家衣橱

支持单人试穿和双人对照。选套装可以一起预览两种搭配，保存只改变自己。换单件、转身、细看、切换动作均可在试穿中进行。细看时左右拖动转身，上下拖动调整取景。撤销可退回上一次试搭，「穿回原搭」回到进入衣橱时的装扮。每人可以收藏八套，收藏和正在穿的衣服分别保存。试穿下一套时保留当前画面，连续点选以最后一次为准。

八个主题共十六种搭配。超超与萱萱各自有独立的衣橱和造型选择，分别有 23 和 29 个衣饰选项，包含同款的不同配色。「配对方一套」按对方的穿搭选出自己衣橱里的对应款。四个新款均由四视图生成独立的 Tripo HD 模型，沿用已定稿的两位角色。初始导出为 4096 × 4096 贴图。手机和网页使用 1536 × 1536 贴图，压缩时保留每件的原始几何流。

| 款式 | 资源 | 三角面 | 包内字节数 |
| --- | --- | ---: | ---: |
| 蜂蜜连帽衫 | `home-honey.glb` | 134,474 | 1,202,228 |
| 松绿棒球服 | `home-varsity.glb` | 134,288 | 1,164,688 |
| 红茶格裙 | `home-plaid.glb` | 115,792 | 1,462,780 |
| 小熊腰包 | `home-teddy.glb` | 82,808 | 957,516 |

衣物位置见 `client/home3d/outfit.json`，骨骼动画、配饰挂点与衣物遮挡见同目录的 `movement.js`、`residents.js` 和 `knit-fit.js`。衣橱选项、单品缩略图顺序和双人搭配见 `server/web/home-wardrobe.js`。换模型后应检查两人的领口、袖口、腰头、裙摆、包的位置，尤其是侧身、挥手、坐下和上下楼的效果。

## 构建与验证

1. 在 Node 22 环境执行 `npm ci --prefix client/home3d`、`node client/home3d/build.mjs`。在单独的终端运行 `python tools/play_home.py --port 8318 --local-album`。
2. 使用 Playwright 的 Chromium 通道生成穿搭对照图和商品图。单件只渲染该部件，套装显示穿搭全身。检查输出再加 `--publish` 写入 `server/web/home-catalog.webp`。该命令不会创建新模型。
3. 在 `server/` 运行 `python -m unittest discover -v`。以下指令从仓库根目录执行。

```sh
node tools/render_home_closet.cjs 8318 output/playwright/closet --mode=sets,tiles
node tools/check_home_wardrobe.cjs http://127.0.0.1:8318/heart-note/ output/playwright/wardrobe
node tools/test_home_lookbook.cjs 8318 output/playwright/lookbook
python tools/check_home_upgrade.py
python tools/check_home_native_assets.py
```

4. `ops/ios-ui/widget-simulator.yml` 支持 `without_group=true`，以模拟器测试扩展独立联网、配对确认、跳转、缓存和撤销，另测原有共享方式。测试夹具仅用于模拟器。发布 IPA 使用正式工作流，不含测试入口。构建后再把 APK 和 IPA 路径依次传给 `tools/check_home_native_assets.py` 做逐文件比对。
5. 真机覆盖安装受签名服务、描述文件和扩展保留方式影响。验证时在应用内先检查原配对，再逐张检查桌面数据与跳转。
