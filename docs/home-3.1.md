# 湖畔小家 3.1

仅支持竖屏。Android 使用 versionCode 41，iPhone 主应用和桌面组件使用 CFBundleVersion 43。

## 在小家里玩

- 走路中可以直接点地面、家具或底部房间改道，经过门和楼梯也能折返。要停在原处，点「停下」。全景和房间顶部显示对方在小家里的位置，轻点可前往。
- 进入房间，点右上角「… → 小奶猫」。也能直接点猫或猫窝。没摆窝时，小猫默认在客厅。两个人共享一只猫，可以叫过来、挠下巴、击掌、玩毛线球、伸懒腰和打盹。把窝摆在客厅或卧室，待在该房间时可以让它回窝。
- 家具编号沿用改动前的对照图。02 月牙摇椅入座后自动摇动，可以停摇、再摇和起身。系统减少动态效果或小家静态模式会关掉摇动。08 晨光面包厨房支持黄油可颂、奶油挞和牛奶吐司，揉三次面，配杏仁片、草莓或蜂蜜，选择出炉时机。烘焙可以独自完成或交给对方继续。原双人做饭仍在「下厨」。
- 10 小龟漫游花园和 11 天鹅情书花器退出目录。已有布局和本地草稿也会过滤这两种摆件。雨靴花阶可以浇水，送花和纸条保留。
- 20 云朵猫窝放大。22 燕尾电脑桌自带可坐的转椅，桌、椅、键鼠和显示器一起摆放。点桌子会先走去入座。开机后可换湖畔、星夜和花野壁纸，玩翻翻乐、摘星星，或者打开纸条、衣橱和唱片机。桌面主题、开关和应用同步，小游戏的每局进度只在当前面板内保存。
- 对首次布置的房间，点「…」可以预摆家具，检查位置后点「保存布置」。已有房间不自动挪动其他家具。
- 回家手记入口及记录功能移除，不再发送手记内容，历史数据未做破坏性清理。iOS 和 Android 的「小家门牌」改为显示对方在小家中的房间、楼层或所在通道。刷新由桌面系统调度，显示最近一次获取的状态。实际地理位置仍在单独的「对方位置」组件里。

## 布置小家

打开「布置」，从「添家具」「已摆」「地毯」进入。点房内家具可直接选中，拖动或点空地移动。选中后可旋转、翻面、替换，「更多」里可以微调、复制或收起。没有对应选项时，操作会自动隐藏。顶栏可以撤销、保存和退出。退出时可保留草稿或放弃修改。

| 场合 | 可摆放的家具 | 可选地毯 |
| --- | --- | --- |
| 一楼客厅 | 雾蓝沙发、月牙摇椅、小舟茶几、铃兰夜灯、鸟屋书柜、唱片机、暖炉、猫窝、转椅、电脑桌 | 铃兰花庭毯、星月云绒毯 |
| 二楼卧室 | 奶油木床、贝壳榻、旅行书桌、铃兰夜灯、鸟屋书柜、梳妆台、猫窝、转椅、电脑桌 | 星月云绒毯 |
| 一楼厨房 | 荷塘餐桌、面包厨房、果酱推车 | 莓果烘焙垫 |
| 一楼后花园 | 月牙摇椅、小舟茶几、荷塘餐桌、双人秋千、雨靴花阶 | 无 |
| 二楼阳台 | 月牙摇椅、小舟茶几、双人秋千、雨靴花阶、观星镜 | 无 |

旧款地毯全部下架，升级后旧地毯位置显示原地板。原有布局只保留适合该房间的家具。家具目录与服务端共用同一份房间规则，旧版请求也会校验。新地毯与家具一起预览、撤销和保存。两个人同时换毯时，先保存的款式生效，另一端保留家具草稿并提示重新选择。

## 资源与同步

- 3.1 基于已上线的衣橱分件版本，移动端带齐新增的 8 件上衣、14 件下装和二楼阳台门调整。衣橱成员隔离、分件选择和旧版存档保护继续生效。
- 共享资源清单在 `shared/home-assets.txt`。改动建模和动画后，先在 `client/home3d` 安装锁定依赖，再从根目录执行 `node client/home3d/build.mjs`。模型资源名需与 `ios/NativeGame.swift` 和安卓原生读取规则一致。
- 共养的橘白铃铛猫按第一版原画制作。Tripo HD 3.1 模型带四足骨骼，另加尾巴和铃铛关节，修正蒙皮并加入闭眼形变。应用使用 `server/web/home-kitten.glb`、`client/home3d/kitten.js` 与 `server/web/home-kitten.js`。运行时按骨骼计算足端、脊柱、头部与尾巴，再由小家的寻路和投影放入房间。4K 原件和独立动画版单独归档。
- `server/web/home-layout.js` 管理分层布置菜单。三款地毯使用 Tripo 实模，按地面朝向和厚度校正后压缩为 `home-rug-lily.glb`、`home-rug-moon.glb`、`home-rug-toast.glb`。房间、锚点和宽度见 `server/home_geometry.json` 的 `rugs`，渲染见 `client/home3d/residents.js`。
- 20 件家具的目录、碰撞、朝向、座位和交互点在 `server/home_geometry.json`。如改变模型、缩略图或顺序，先启动本地测试服务，再用带 Playwright 与 sharp 的 Node 运行 `node tools/build_home_props.cjs 8318`，接着运行 `python tools/build_home_geometry.py` 生成触摸遮罩。电脑桌、月牙摇椅及坐姿在 `client/home3d/furnishings.js`、`movement.js` 和 `server/web/home.js`。
- `server/web/home-bakery.js` 和 `home-desktop.js` 负责烘焙、桌面和游戏。服务端按房间、布局版本、家具槽和操作序号核验状态。每台烤箱分别存盘，互不覆盖晚餐接力。共养猫按配对发送口令并附时间。房间位置只通过已授权的 cards 摘要下发，旧摘要不扩权。

## 竖屏验证

启动 `python tools/play_home.py --local-album --port 8318` 后，在根目录运行以下检查。脚本创建独立测试配对，不使用正式登录信息。

```powershell
node tools/check_home_redirect.cjs 8318
node tools/check_home_stop.cjs 8318
node tools/check_home_play.cjs 8318
node tools/check_home_play.cjs 8318 output/playwright/layout --layout
node tools/test_home_editor.cjs 8318
node tools/test_home_texture_upload.cjs 8318
node tools/test_home_catalog.cjs 8318
python tools/check_home_native_assets.py
```

发布前还要在 `server` 目录运行 `python -m unittest discover -v`。出包后把 APK 和 IPA 路径传给资源检查脚本，按文件逐字节核对。iPhone 安装前需要同一团队签署主应用和 WidgetKit 扩展。浏览器触屏检查及包内资源核验无法代替真机安装和系统桌面刷新验证。
