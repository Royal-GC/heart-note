# 心上铃构建与发布

`Royal-GC/heart-note` 的 `main` 是正式源码分支。开始前确认目标提交、版本和本地改动，从 `main` 的目标提交开独立工作树。已有配对、聊天、相册、打卡及小家数据跨版本沿用。升级时覆盖安装应用，并保留原有数据库、签名身份和存储配置。

## 仅支持竖屏

心上铃只做竖屏。**禁止横屏适配和横屏检查**，包括界面、取景、预览、截图、录屏和自动化回归。以手机竖屏为准，按本次修改选择必要检查。后续对话先读[项目约定](AGENTS.md)。

## 小家双人试玩

本轮房间近景与照片上传的改动和复测方法见[心上铃 3.6](docs/home-3.6.md)。湖畔全幅原画与电脑小游戏见[心上铃 3.5](docs/home-3.5.md)。

在已安装 `cryptography` 的 Python 环境中，从仓库根目录运行 `python3 tools/play_home.py --local-album --port 8318`。用两个独立浏览器会话打开 [本机试玩入口](http://127.0.0.1:8318/heart-note/)，一端创建配对，另一端输入邀请码，然后分别进入「小家」。本地试玩使用临时 SQLite 和内存相册，退出服务后清理，无需生产账号。

全幅湖畔背景、跨房间连续跟拍、衣橱自由试穿、手臂动作与观星镜见[湖畔小家 3.4](docs/home-3.4.md)。背景取景、跨房间改落点、楼梯、帽饰、猫咪步速及移除纸条的升级说明见[湖畔小家 3.3](docs/home-3.3.md)。新版背景、原样式的三扇门、小猫自主行为、电脑小游戏、观星镜和跨房间唱片见[湖畔小家 3.2](docs/home-3.2.md)。3.1 的橘白铃铛猫、分房布置、三款地毯、家具互动、行走和位置门牌见[湖畔小家 3.1](docs/home-3.1.md)。3.0 的玩法、资源与升级见[湖畔小家 3.0](docs/home-3.0.md)。2.15 的时间划分、阳台门、键盘、撤回与多选复测见[阳台、聊天与私密相册](docs/home-2.15.md)。2.14 的光线、门扇、行走与停步复测见[湖畔小家与日夜光线](docs/home-2.14.md)。2.13 的合照、位置、想你了、衣橱手势和撤回复测见[桌面卡片与小家试穿](docs/home-2.13.md)。2.12 的小组件连接、双人衣橱和复测方法见[联网小组件与双人衣橱](docs/home-2.12.md)。2.11 的资源构建、空间关系、存档兼容和小组件测试见[立体小家与 iPhone 小组件](docs/home-2.11.md)。此前版本的美术、玩法、存档和原生端的验证范围见[按报告章节列出的验收记录](docs/home-overhaul.md)。针对上一轮试玩反馈的改动和画面见[第二版补丁复测](docs/home-review-r2.md)。

## 换对话交接

一句话交接只写仓库、分支、最新已发布版本，并请新对话先读 README，再按用户在新对话里提出的需求继续。已发布功能留在版本记录里，交接时省略功能清单。确有未完成工作时，明确标为「待办」并写明当前进度。只需要用户另提新需求时，交接写到版本和入口即可。

### 衣橱分件审核定稿

- 3.0.0 后的衣橱改为单件选装。旧 15 款连体和全身衣分别拆成 30 件。2026-12-18 按用户审核结果删除 19 款，3.0.1 当时展示 34 款（超超 14 款、萱萱 20 款），含 58 个衣饰及配色 ID。组内可独立选色，套装推荐、连体槽与收藏已撤下，保留试穿、撤销和独立保存。
- 分件目录在 `server/web/home-wardrobe.js` 与 `server/heart_home.py`，GLB 裁片及关节处理在 `client/home3d/`，静态图集为 `server/web/home-catalog-separates.webp`。3.3 使用 `scene=4&wardrobe=separates`。旧版仍使用兼容投影。
- 已拆除 7 份整款 GLB，并从剩余的铃兰学院、柠檬汽水、蓝莓摩卡源模型分别裁除被删部分，保留审核通过的半裙或上衣。共享材质继续服务保留款。缩略图重新生成，仅收录审核通过的款色。存档中已删除的上装或下装自动回到该槽默认值，其余穿着继续保存。

### 3.0.1 后的衣橱和二楼露台门

- 衣橱去掉「身上」和「随造型」入口。接入 22 件新衣后，80 个衣饰 ID 合为 48 款（超超 20、萱萱 28），10 个发型 ID 合为 6 款（各 3 款）。按同一版型归并配色、面料和印花，分成员展示。旧存档继续用原 ID，原有默认值仅在界面解析为对应款色。
- 卧室通往露台的玻璃门加深了门格边缘和中缝，放大了黄铜把手。网页与手机共用小家源码，手机端从 3.1.0 起包含本批调整。
- 2026-12-18 选定超超 C05、C08、C09、C10 和萱萱 X02、X04、X05、X06。后续只沿用这些方向，避开其余未选款的风格。8 件上衣已完成 Tripo HD 3.5 多视图建模并导出 GLB，已按各自领口、袖口和下摆位置试穿。X06 采用选稿作正面，搭配自动生成的左右及背面。
- 本机资产根目录为 `D:/RoyalGC-Services/heart-note/output/衣橱与露台-20261218/`。在 `已选上衣-Tripo/上衣实模预览.html` 查看原件和参考比例，`上衣资产.json` 收录模型编号、任务和哈希。对齐袖展后，C09 下摆偏宽，X02 与 X05 偏窄，应用版按各款尺寸单独调整。
- 2026-12-18 下装确认超超 CK02、CK03、CK05、CK08、CK09 和萱萱 XK01、XK02、XK04、XK05、XK06、XK07、XK08、XK09、XK10。仅延续入选版型，原选款页中的其他款式不再沿用。14 件均已导出 Tripo HD 3.5 多视图 GLB。XK09 和 XK10 以选稿为正面，保留三张自动生成的侧面及背面输入。
- 在同一资产根目录的 `已选下装-Tripo/下装实模预览.html` 离线查看下装和同一成员的上衣搭配。`下装资产.json` 记录输入映射、任务和文件校验值，原件和参照图保存在各编号文件夹。查看 `尺寸检查.json`、`下装腰头俯视.png` 及 `衣物说明.md` 复查比例。按已有长裤腰头外宽对齐，CK02、CK09 前后偏浅，XK01、XK06 偏深。CK03 和 XK10 的原件留有腰口封面，应用版已清除遮挡，14 件下装的腰口九点射线均通过。

- 2026-12-18 网页版已接入本批 8 件上衣和 14 件下装。穿着 ID 为小写编号加 `-top` 或 `-bottom`，对应 `server/web/home-look-编号.glb`。GLB 为 1024 像素贴图版，4K 原件另存。独立衣物在 `client/home3d/couture.js` 中按角色坐标适配，复用手臂、腿部与裙摆动作。分件图集通过 `tools/render_home_closet.cjs --mode=split` 生成。新版保存穿着发送 `collection:2`，旧客户端回写的默认值保留未识别的新衣。
- 本机资产根目录下的 `正式接入/` 包含应用版 GLB 处理脚本 `rep.cjs`、腰口验证脚本 `verify.cjs`、竖屏试穿记录和双人保存检查 `round.cjs`。本轮验证包含逐款试穿、双人预览和保存、换色、转身、走路、坐姿、挥手和新旧款抽样混搭。本批衣物随 3.1.0 进入安卓和 iOS 完整资源清单。真机验证需在安装新包后进行。

## 版本记录

| 版本 | 发布方式与注意点 |
| --- | --- |
| 2.0–2.4 | 双端原生信箱、语音、相册和小家陆续进入客户端。本机已有历史安装包。发布流程逐步固定为 Windows 本地签名 APK 与 macOS 真机目标未签名 IPA，服务端数据通过原配对继续读取。 |
| 2.5.x | 安卓在 Windows 用原发布密钥构建 APK。iPhone 用 GitHub Actions 的 macOS runner 编译未签名 IPA。 |
| 2.6.x–2.7.x | 延续 APK、IPA 分别构建的方式。iPhone 构建开始随包放入小家场景与共享图标，发布前曾并行跑模拟器回归。主仓 macOS Actions 后来出现账单或额度拦截，旧私有构建仓 `Chaochao-yes/heart-note-ios-build` 产出过 IPA 与模拟器报告。 |
| 2.8.0 | 安卓 `versionCode=14`，iPhone `CFBundleVersion=16`。iPhone 加入 WidgetKit 扩展，必须与主 App 同包并对齐版本。该版 iPhone 发布改用已授权的私有构建仓 `Chaochao-test/heart-note111`，一次手动构建完整 IPA。 |
| 2.8.1 | 安卓 `versionCode=15`，iPhone `CFBundleVersion=17`。聊天未读数使用服务端已有的已读进度。位置后台更新由设备用户单独开启。 |
| 2.8.2 | 安卓 `versionCode=16`，iPhone `CFBundleVersion=18`。键盘展开时保留底部导航，四种快捷消息统一用浅紫气泡；前台其他页面的新消息走系统通知，角标跟随已读进度。 |
| 2.8.3 | 安卓 `versionCode=17`，iPhone `CFBundleVersion=19`。安卓位置页改为大幅地图，地点详情按需展开。小家更新手机端界面、走动与家具反馈，并为厨房接力增加选材、制作和上桌体验。 |
| 2.8.4 | 安卓 `versionCode=18`，iPhone `CFBundleVersion=20`。保留小家全景，进入房间时切换到四张独立长屏近景。房间之间增加走到门口、穿门和上下楼的过程，手记只显示生活互动。iPhone 位置刷新显示读取结果并让地图回到对方的位置。 |
| 2.8.5 | 安卓 `versionCode=19`，iPhone `CFBundleVersion=21`。小家重绘宽幅全景和房间，人物及家具放大，换房沿固定门与楼梯，门和楼梯各自可换样式。客厅、卧室和花园有独立相框。统一小家按钮样式。 |
| 2.8.6 | 安卓 `versionCode=20`，iPhone `CFBundleVersion=22`。小家采用后花园、厨房、客厅、卧室、阳台相连的五处空间，调整人物与家具比例。衣橱加入按类别搭配和实时试穿。 |
| 2.8.7 | 安卓 `versionCode=23`，iPhone `CFBundleVersion=25`。聊天图片按原比例适配气泡，按下说话按钮立即给出触感和动画，按满 50 毫秒启动录音，并用颜色提示录音及上滑取消状态，设置标题固定在滚动区上方。 |

| 2.9.0 | 安卓 `versionCode=24`，iPhone `CFBundleVersion=26`。小家重绘竖屏全景和五处空间，加入逐帧门扇、两种楼梯结构、独立换装、家具草稿与冲突恢复，扩充厨房接力和双人休息。升级沿用已有配对和存档。 |
| 2.9.1 | 安卓 `versionCode=25`，iPhone `CFBundleVersion=27`。撤回时双方的消息粉碎消失，服务端删除正文与附件。吃饭打卡左右滑动切换日期，四种快捷消息 24 小时后消失，语音在接收方播放后才标为已读。 |
| 2.9.2 | 安卓 `versionCode=26`，iPhone `CFBundleVersion=28`。修复 iPhone 返回应用后底部偶尔空出键盘高度的问题，打卡翻日加入滑动过渡，消息回执统一用未读和已读，语音点开即记录已读。 |
| 2.9.3 | 安卓 `versionCode=27`，iPhone `CFBundleVersion=29`。打卡采用跟手的连续分页，预加载相邻日期的照片，滑动和点开照片使用独立手势。 |
| 2.10.0 | 安卓 `versionCode=28`，iPhone `CFBundleVersion=30`。小家从上次的房间打开，可直接换装、比心、布置地毯和拍双人合影。合影可保存到共享相册并挂进相框。 |
| 2.11.0 | 安卓 `versionCode=29`，iPhone `CFBundleVersion=31`。小家用同一幅两层剖面场景连接五处空间，3D 骨骼人物走过房门和楼梯。iPhone 设置页可检查小组件安装和共享情况。 |
| 2.12.0 | 安卓 `versionCode=30`，iPhone `CFBundleVersion=32`。三种 iPhone 小组件可独立联网，核对桌面编号后只需连接一次。小家衣橱加入八组双人搭配、单件混搭、撤销和个人收藏。 |
| 2.13.0 | 安卓 `versionCode=31`，iPhone `CFBundleVersion=33`。纪念日中大卡可放双方共用的合照，新增想你了与对方位置，保留小家门牌。设置记住位置、衣橱支持对比与双指缩放，撤回特效对齐可见气泡。 |
| 2.13.1 | 安卓 `versionCode=32`，iPhone `CFBundleVersion=34`。修复了从 iPhone 相册设置纪念日合照时，部分有效 JPEG 被拒收的问题。移除 iPhone 小组件设置中的备用离线方案。 |
| 2.13.2 | 安卓 `versionCode=33`，iPhone `CFBundleVersion=35`。纪念日合照按原图比例排版，去掉模糊补边。照片与天数在卡片上自动换位，原有合照无需重新上传。 |
| 2.13.3 | 安卓 `versionCode=34`，iPhone `CFBundleVersion=36`。修复衣橱缩略图串图和拉伸，改进双人试穿取景、小屏横向布局和单件细看。 |
| 2.13.4 | 安卓 `versionCode=35`，iPhone `CFBundleVersion=37`。修复 iPhone 衣橱试穿时部分衣物全黑、眼睛与嘴巴缺失的显示问题，保留 2.13.3 的缩略图和取景调整。 |
| 2.14.0 | 安卓 `versionCode=36`，iPhone `CFBundleVersion=38`。扩大后花园和阳台，厨房两侧用整面墙和活动门隔开。小家可以切换晴昼、晚霞和星夜。点自己或「停下」可以中途停步，重进后还能接着走。 |
| 2.15.0 | 安卓 `versionCode=37`，iPhone `CFBundleVersion=39`。阳台增加双扇玻璃门。小家按本地时间切换上午、午后、晚霞和星夜。优化键盘展开时的消息跟随与翻阅，放慢撤回粒子的消散，私密相册支持多选和失败补传。 |
| 2.15.1 | 安卓 `versionCode=38`，iPhone `CFBundleVersion=40`。重做卧室通往阳台的侧墙与拱形玻璃门。四个快捷按钮反馈一致，键盘升降时底栏、输入区与最新消息同步移动。下方有至少五条完全看不到的消息时，左下角显示「回到最新」。 |
| [3.0.0](docs/home-3.0.md) | 安卓 `versionCode=39`，iPhone 与小组件 `CFBundleVersion=41`。重绘二楼与阳台门，更新 22 件家具和房间互动，加入双人秋千、电脑、私有唱片机、五对套装与四款发型。 |
| 3.0.1 | 安卓 `versionCode=40`，iPhone 与小组件 `CFBundleVersion=42`。衣橱改为独立上下装和同款选色，按审核定稿保留 34 款、58 个款色，移除套装与收藏，改善分件混搭的腰部接缝。 |
| [3.1.0](docs/home-3.1.md) | 安卓 `versionCode=41`，iPhone 与小组件 `CFBundleVersion=43`。分房布置家具，更新三款地毯，加入橘白铃铛猫、摇椅、烘焙、电脑椅和小游戏，放大猫窝，移除两件摆件和手记。途中可点按改道，门牌显示对方在小家的位置。包含 3.0.1 后已上线的 22 件衣物。 |
| [3.2.0](docs/home-3.2.md) | 安卓 `versionCode=42`，iPhone 与小组件 `CFBundleVersion=44`。房屋和厨房加宽，保留三扇门的原样式。小猫会散步、跟人和回窝睡觉。电脑新增花砖叠叠、星光弹球，观星镜可放大五张天文影像。唱片支持分段播放和跨房间控制。 |
| [3.3.0](docs/home-3.3.md) | 安卓 `versionCode=43`，iPhone 与小组件 `CFBundleVersion=45`。天空和草地的可拖动范围各减半。过门、上下楼途中可预览和更换落点。放慢猫咪闲逛，修复楼梯重影，改进十款帽子的试戴。移除纸条，电脑只保留两款游戏。 |
| [3.4.0](docs/home-3.4.md) | 安卓 `versionCode=44`，iPhone 与小组件 `CFBundleVersion=46`。重绘满屏湖畔小家，保持房子比例。跨房间连续跟随人物。衣橱可直接旋转缩放，调整挥手与坐姿。观星镜可浏览八组影像和二十四处细节。 |
| [3.5.0](docs/home-3.5.md) | 安卓 `versionCode=45`，iPhone 与小组件 `CFBundleVersion=47`。湖畔原画覆盖五处房间，电脑只保留游戏。 |
| [3.6.0](docs/home-3.6.md) | 安卓 `versionCode=46`，iPhone 与小组件 `CFBundleVersion=48`。进入小家先看当前房间，修复长期打卡后照片空间不足的问题，双人衣橱新增 8 件可混搭衣物。 |
| 3.6.1 | 安卓 `versionCode=47`，iPhone 与小组件 `CFBundleVersion=49`。恢复 3.4 湖畔整幅原画与宽房型，竖屏全景左右滑动看两侧，缩短屋外上下可拖范围。房间内短距离走动保持镜头稳定，过门和上下楼连续跟随。 |

## 主站项目更新日志

每次发布《心上铃》新版本时，同步更新主站的[《心上铃》项目版本日志](https://royalgc.fun/projects/heart-note#project-changelog)。在主站仓库的 `royalgc-web/app/content/projects/heart-note.md` 中，把新版本加到「版本更新日志」顶部，沿用现有格式填写北京时间的发布日期、GitHub Release 链接和用户可见的改动。同步发布后打开项目页，确认新条目显示。

## iPhone 完整 IPA

iPhone 设备包和模拟器验收均使用维护者指定的私有构建仓。正式仓保留源码、原生构建脚本和版本记录，已停用这里的打包任务。旧版本表和历史报告中的构建链接仅用于追溯。

**节省构建额度。** 先在本机完成修改和专项检查。仅在需要交付新 IPA 且无法复用已有包时，为最终版本启动一次设备包构建。文档、服务端或未打入 App 的网页改动无需重新打包。先查本地安装包、正式发布和已有工件，下载中断按原运行编号续收。默认关闭云端预检和模拟器，只有用户明确要求时才单独运行相关模拟器场景。模拟器失败不重打设备包。

1. 从 `Royal-GC/heart-note` 的 `main` 确认正式提交号，在指定构建仓的 `main` 手动运行 `heart-note.yml`，将完整提交号填入 `source`。工作流只读检出指定版本的 iOS 工程、构建脚本、图标与小家资源，直接执行 `ops/ios-ui/stage.sh` 和 `ops/ios-ui/device.sh`。编译机可选 Intel 或 Apple Silicon，设备目标均为 iPhoneOS arm64。服务端数据库、签名材料和生产环境配置不用同步。
2. 按运行编号查看进度，避免为同一提交并发启动重复任务。下载 `HeartNote-unsigned-IPA` 工件，先核对 `source.txt` 中的提交号与 `SHA256SUMS`，再检查 ZIP、版本和平台信息。工作流的 `headSha` 标识构建仓自身的工作流版本，应用源码以 `source.txt` 为准。使用对应工作树执行 `python3 tools/check_home_native_assets.py <IPA 路径>`，逐字节比对资源。
3. 设备包 `HeartNote-unsigned.ipa` 的主包位于 `Payload/HeartNote.app/`，含 `HomeScene/` 与 `hn_*.png` 图标，扩展位于 `PlugIns/HeartNoteWidgets.appex/`，扩展点为 `com.apple.widgetkit-extension`。主 App 和扩展支持 iOS 15 及以上，核对两者 arm64 架构、版本号和 bundle ID。
4. 模拟器检查按需单独运行 `heart-simulator.yml`，复用本仓库 `ops/ios-ui/widget-simulator.yml` 的模拟器步骤。模拟器专用地址和测试权限不得进入设备包。

真机安装前须对主 App `fun.royalgc.heartnote` 和扩展 `fun.royalgc.heartnote.widgets` 分别签名，两者使用同一团队及匹配的 provisioning profile。如果有 App Group 权限，两侧可用同一个 App Group `group.fun.royalgc.heartnote`，对应模板为 `ios/HeartNote.entitlements` 和 `ios/Widgets/HeartNoteWidgets.entitlements`。从 2.12 起，缺少 App Group 的安装也可以联网读取摘要。打开已配对的应用，再回桌面轻点显示编号的组件，核对编号并确认。签名工具需保留并签署 `.appex`。覆盖升级须沿用此前安装的签名身份和 App 标识。签名后验证真机安装、原配对与历史、小家打开和四种桌面组件跳转。IPA 构建成功仅表示已生成可签名的包。

iPhone 前台提醒、声音和图标角标使用系统通知权限，可从 iPhone 的「设置 → 通知 → 心上铃」管理。安卓在底栏长按「聊天」管理聊天通知。安卓桌面是否显示数字角标取决于桌面启动器的支持。

### 排队约 15 分钟仍未分到 Mac

2.13.4 和 2.14.0 两次发布都遇到过 GitHub 托管 Mac 分配失败。先看运行的 Annotations 和 Jobs。出现 `The job was not acquired by Runner of type hosted even after multiple attempts`，同时运行机为空、没有步骤执行，说明编译或模拟器测试尚未开始。等待 15 分钟本身不能作为取消任务的依据。

- 仍在排队或运行时继续跟进原编号。本机断线后按编号续收，已有工件先下载并校验。
- 确认失败任务已经结束、未分配到机器且没有所需工件后，在同一指定私有构建仓保留完整的 `source` 提交号和测试场景，仅替换失败任务的 `runner`。2.13.4 换用 `macos-15-intel` 成功，2.14.0 换用 `macos-26-intel` 后成功出包，模拟器也分到了机器。不要切回源码仓或旧构建仓。
- 若已开始执行，查看失败步骤的日志。遇到账单、预算或额度拦截时停止重试，由构建仓所有者处理。

功能验证用已有安装包、本机模拟器或获准使用的真机，保持与发布构建分开。

## 安卓 APK

- 安卓由 Windows 的 `android/build.ps1` 在本机构建，消耗 0 分钟 GitHub Actions 额度。只有安卓源码或它打包的共享资源变动需要发版时，才构建一次本地签名 APK。普通回归可用独立本地测试环境，复用已经验签、且对应当前安卓源码的上一版 APK。
- 用 PowerShell 7 运行脚本，默认使用 JDK 17、本机 Android 35 平台及 Build Tools 35.0.1。根据需要传入 `-SdkRoot`、`-JavaHome` 和 `-OutputApk`。默认产物是工作树下的 `output/心上铃.apk`，当前支持 Android 8.0（API 26）及以上。
- 构建脚本使用当前 Windows 用户本地保存的发布密钥与 DPAPI 口令。维护已有安装时先确认原发布密钥可正常读取。换电脑或账户时先恢复同一密钥及受保护口令，保留现有签名证书以支持覆盖安装。
- 用同一套 SDK 的 `apksigner verify --verbose --print-certs <APK>` 验签并和上一版比较证书。检查包名 `fun.royalgc.heartnote`、Android 版本号、APK 哈希和覆盖升级后的配对记录。若本次只发 iPhone IPA，沿用现有安卓包。
- 安卓有纪念日、想你了、对方位置和小家门牌四类桌面小组件，另列纪念日合照与对方位置地图两个大号入口。支持固定小组件的桌面可以从 App 设置直接添加。HarmonyOS 7 经卓易通运行 APK 时，鸿蒙系统桌面的原生服务卡片需要独立的鸿蒙应用或元服务扩展。

```powershell
pwsh -NoProfile -File android/build.ps1 -OutputApk ./output/HeartNote-Android-2.8.0.apk
```

Windows 上使用 Playwright 时，用 `chromium.launch({ channel: 'chromium', headless: true })`。

## 服务端上线

1. 先确认正式分支、待发布差异及当前运行版本，在 `server/` 运行 `python -m unittest discover -v`。本地功能联调用独立测试库和测试配对。
2. 用现有 root 运维链路检查服务状态、`/opt/heart-note/current`、Nginx 路由和盘上空间。若修改数据读写，部署前对服务器 `/var/lib/heart-note/heart-note.sqlite3` 做一致性备份，并核对备份可读。部署脚本自动备份 Nginx 与 systemd 配置，数据库备份需单独完成。生产数据库留在服务器。禁止重置配对、删除或覆盖生产数据库、清除加密密钥或相册存储。
3. 从核对过的目标工作树运行 `ops/Deploy-HeartNote.ps1`。独立工作树若没有正确解析共享运维目录，传入 `-OperationsDirectory <RoyalGC-Services 的 _ops 目录>`。如果线上发布含有仓库以外的生产补丁，先核对差异，按本次变更叠加发布。脚本用已有 SSH 配置走 root，在服务端锁定部署、切换发布目录里的代码和资源，并在验证失败时回滚代码链接及配置。
4. 确认 systemd 正常运行，本机 `127.0.0.1:8317/healthz` 和 HTTPS 源站 `/heart-note/api/healthz` 返回 `{"ok":true}`，线上页面对应目标发布，已有记录仍可读取。正式主页保持正常日志策略，验收从服务器使用脚本已有的源站检查，不另访问主站首页。心上铃服务端是 Python；只有同次改到需要 Node 的主站任务时，才分别核对本机和服务器 Node 版本及主站发布规则。

## iPhone IPA 构建记录

### 2.13.2 (35)

- [发布源码](https://github.com/Royal-GC/heart-note/tree/fde9dd83c37b1323494d16e0d3ce911686c78975) 和 [主仓真机目标构建](https://github.com/Royal-GC/heart-note/actions/runs/49228403032) 对应 [v2.13.2](https://github.com/Royal-GC/heart-note/releases/tag/v2.13.2)。两份公开下载的文件均已与本地包核对 SHA-256。Android 为构建 33，iPhone 主应用与小组件均为构建 35，两端 39 份小家资源与源码一致。
- [iPhone 桌面验收](https://github.com/Royal-GC/heart-note/actions/runs/49226502622) 在未开通 App Group 的模拟环境下，检查了中号、大号组件的四类实际照片和 3,200 组布局尺寸。[相册上传复测](https://github.com/Royal-GC/heart-note/actions/runs/49228887034) 验证了选择、替换、移除和另一方读取。相册测试等待可用的缩略图后再点选，测试脚本不进入正式包。Android 14 模拟器已验证原签名 APK 覆盖升级，另用临时配对检查组件比例。个人设备的签名与桌面刷新仍以实机表现为准。

### 2.13.1 (34)

- [v2.13.1](https://github.com/Royal-GC/heart-note/releases/tag/v2.13.1) 从 [主仓 1b64c55](https://github.com/Royal-GC/heart-note/actions/runs/49222802267) 构建。用 2.13.0 模拟器从相册选出的有效 JPEG 复现了上传错误，修正服务端校验后同一份文件通过了独立配对的读写测试。

### 2.11.0 (31)

- [发布源码](https://github.com/Royal-GC/heart-note/tree/3101deb57acf69d1753dabfa60e2a40e8d90cf79) 的 77 份打包输入和构建快照 `865364d` 一致，两份权限文件仅有 CRLF 与 LF 的区别，解析后的 App Group 相同。[构建 48977898913](https://github.com/Chaochao-test/heart-note111/actions/runs/48977898913) 生成了 [v2.11.0 未签名 IPA](https://github.com/Royal-GC/heart-note/releases/tag/v2.11.0)。主应用和扩展均为 arm64、iOS 15 及以上、构建号 31。Android 使用原签名，构建号 29。两包各 34 份小家资源都与源码逐字节一致。
- 安装包 SHA-256 为 `61fa3f976745deebae26f64a4cbfe88bd34eccded18fb1228960eb7230f67716`（APK）和 `6c3ce41c3fee26b7cfbdaaf4553d901ef49e47688b03681fa1c70a3117e0d187`（IPA）。
- iPhone 16 Pro 模拟器在 iOS 18.5 上通过了[共享可用](https://github.com/Chaochao-test/heart-note111/actions/runs/48976773119)和[模拟无共享权限](https://github.com/Chaochao-test/heart-note111/actions/runs/48977398634)两轮图库与桌面检查。[三种组件联合验收](https://github.com/Chaochao-test/heart-note111/actions/runs/48979684518) 使用测试数据从系统图库添加了全部三种小组件，确认各自跳转到纪念日设置、当天打卡页和小家，WidgetCenter 返回三个已配置组件。Android 14 模拟器安装正式 APK 后成功冷启动，系统列出了三个桌面组件。小家和衣橱用同版本资源、原生 WebView 及独立测试数据检查。两端均未做个人设备覆盖安装，模拟器无法验证用户的第三方签名。详见[验收记录](docs/home-2.11.md)。

### 2.10.0 (30)

- [发布源码](https://github.com/Royal-GC/heart-note/tree/6a52a149489266cb662d5084c176cd5615a1e697) 与构建快照 `baf75c4` 的 113 个打包输入一致。[Actions 运行 48961084191](https://github.com/Chaochao-test/heart-note111/actions/runs/48961084191) 已生成 [v2.10.0 的未签名 IPA](https://github.com/Royal-GC/heart-note/releases/tag/v2.10.0)。主应用与桌面组件均为 arm64，构建号 30。APK 构建号 28，证书与 v2.9.3 一致。两包均核对了 77 份小家资源。
- 安装包 SHA-256 为 `9d45ad897dc9c98d797c9978e7e27d5b681bdfc821edd81316c2508121864e6e`（APK）和 `13a3b2d957a534afd7178a0aa07a996cbd19cfa6d1ab7bca622bb3d2a85e807b`（IPA）。
- 在安装了 Playwright Core 和 Python 依赖的环境中执行 `node tools/check_home_portrait.cjs` 可用临时配对复测地毯、换装、合影断线重试与挂相框。两端真机覆盖安装、应用跳转和 iPhone 相册写入仍待实测。

### 2.9.3 (29)

- 正式发布源码为 `6df60b4`。私有构建仓的快照为 `e9ac3f9`。[Actions 运行 48237862585](https://github.com/Chaochao-test/heart-note111/actions/runs/48237862585)
- Android APK 沿用原签名，iPhone 构建包含 arm64 主 App 与桌面组件。[v2.9.3 下载](https://github.com/Royal-GC/heart-note/releases/tag/v2.9.3)

### 2.9.2 (28)

- 正式发布源码为 `4c3bd77`。私有构建仓的快照为 `79caed4`。[Actions 运行 48235343346](https://github.com/Chaochao-test/heart-note111/actions/runs/48235343346)
- 主 App 与桌面组件均为 iPhoneOS arm64。iPhone IPA 使用原签名身份签名后覆盖安装。[v2.9.2 下载](https://github.com/Royal-GC/heart-note/releases/tag/v2.9.2)

### 2.9.1 (27)

- 正式发布源码为 `870894c`。私有构建仓的快照为 `d885a6d`，单次手动打包成功。[Actions 运行 48229396804](https://github.com/Chaochao-test/heart-note111/actions/runs/48229396804)
- 已校验主 App 与桌面组件的 arm64 架构、构建号和 Bundle ID。[v2.9.1 下载](https://github.com/Royal-GC/heart-note/releases/tag/v2.9.1)

### 2.8.0 (16)

- 2026-12-05，正式源码基线 `7f98b65`，版本 `2.8.0 (16)`。
- 私有构建仓 `Chaochao-test/heart-note111`，构建快照 `71ffcf3`。手动运行一次，唯一的 `ipa` 任务通过。 [Actions 运行 47503630483](https://github.com/Chaochao-test/heart-note111/actions/runs/47503630483)
- `HeartNote-unsigned.ipa` 已补到正式发布。ZIP、主 App 和扩展的 arm64 架构与版本、编入的小家资源和共享图标均已校验。SHA-256 为 `ecd8df165eb2794acd2a847a124b3c06a1d5480d41f9be19f3a916e3c6c5b69f`。Android APK 沿用已发布的签名包。 [v2.8.0 下载](https://github.com/Royal-GC/heart-note/releases/tag/v2.8.0)
- 这次只验证正式 IPA 构建和包内容。最终版 iPhone 的键盘滚动、覆盖安装与桌面组件添加待签名后用真机确认。
