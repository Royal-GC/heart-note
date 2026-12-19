# 湖畔小家 3.2

安卓版本号为 42，iPhone 主应用与小组件构建号均为 44。继续使用 3.1 的配对、衣橱、相框、家具、门色和位置存档，客户端保持竖屏。

## 在小家里试一试

- 进入厨房，可以同时看到两边的门。左边去后花园，右边回客厅。卧室经过木框玻璃双扇门通往二楼阳台。用双指缩放，拖动画面看两侧。行进中点其他位置就能改道。
- 铃铛猫会在五个房间之间走走，自己玩球、低头闻闻、洗脸、看鸟、伸懒腰。有时会跟着一个人走一段。在客厅或卧室摆好云朵猫窝，猫困了会找窝睡觉，没有窝时它会找个角落。轻点猫或在「···」中打开「小奶猫」，能看到它在哪儿，也可以去找它或叫它过来。
- 点电脑桌，人物先坐上配套椅子。开机后「花砖叠叠」可以转向、移动、落底，满行和同色 2 × 2 方块都能消除。「星光弹球」用手指拖动挡板，有五关和三次机会。两款游戏都可以暂停、重玩。最高分留在本机，伙伴能看到电脑打开了哪款游戏。
- 二楼阳台的观星镜可以切换五幅真实天文影像。双指缩放、拖动或点图下方的按钮，可看射纹、云带、环带和伴星系。下方有邀请按钮。图片为航空航天任务公开影像，未经实时方位校准，不代表当晚当地的天象。
- 已经放好海棠唱片机的两人可以在客厅选歌，在其他房间继续播放、暂停和切歌。另一端须主动选择「一起听」才会出声。拖动进度会同步，本机静音只影响自己。当前曲目自动循环，离开小家或将页面切到后台会停止本机声音。

## 结构与资源

三套湖景原画为 `server/web/home-manor*.webp`。天空与花园延展为 `home-meadow*.webp`。它们采用内置 ImageGen 生成。房屋采用 2017 × 780 的世界坐标。原有三扇门的木柱和侧墙从 3.1 的背景和阁楼贴图整合为 `home-portals.webp`，门扇沿用 `home-leaves.webp`。旧版 `home-loft.webp` 留在历史源素材里，安装清单已用新图集替换。房间取景、合影、进出门、人物停步和猫咪移动共用 `home-scenes.js` 的投影。三扇门都支持旧存档的三种饰面。

`home-pet-life.js` 按小家时钟生成一段一段的行程，和人物共用 `home-path.js` 与 `home-actions.js`。主动互动优先，睡前按已保存布置找窝。短时跟随标记只随本来就要保存的行走写入。双人同步不需要额外上报每帧位置。骨骼姿态见 `client/home3d/kitten.js`。修改后运行 `node client/home3d/build.mjs` 生成 `home-residents.js`。

小游戏输入和物理在 `home-arcade.js`，关闭窗口会释放输入和定时器。桌面和场景内的屏幕图案在 `home-desktop.js`。服务端仍识别旧游戏名，客户端将它们映射为新游戏。观星镜的手势和署名在 `home-sky.js`。离线图片只做尺寸和格式转换，来源如下。

| 目标 | 源页面及署名 |
| --- | --- |
| 月球 | [Lunar Near Side](https://science.nasa.gov/resource/lunar-near-side/) · NASA/Goddard Space Flight Center/Arizona State University |
| 木星 | [Cassini Jupiter Portrait](https://science.nasa.gov/resource/cassini-jupiter-portrait/) · NASA/JPL/Space Science Institute |
| 土星 | [Saturn, Four Years On](https://science.nasa.gov/resource/saturn-four-years-on/) · NASA/JPL/Space Science Institute |
| 猎户座大星云 | [Messier 42](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-42/) · NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team |
| 涡状星系 | [Messier 51](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-51/) · NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA) |

## 唱片的安装和兼容

原曲仍由服务端保管，旧版应用仍可在配对验证后用原来的完整音频接口。新客户端调用 `home/records/playback` 获取本次曲库的版本、时长和解密材料，调用 `home/records/<版本>/<曲序>/<片序>` 拉取片段。每次访问都要核验成员及当前配对。客户端只在会话内保留音频，切换身份或退出时释放。即使旧版曲头与服务端版本不同，也能从有权限的首段开始。若旧服务没有分段接口，回退为原有整首读取。

在受限的本地目录中运行 `python tools/build_home_records.py 私有原曲目录 全新私有分段目录 server/web/home-intros.js --ffmpeg 可执行文件路径`。输入目录使用原来的 `tracks.json` 和按编号排列的 MP3。脚本先核验原曲摘要，再生成去掉标签的 112 kbps、48 kHz 双声道播放副本。每 240 帧为 5.76 秒，额外保留解码衔接帧。Web Audio 以同一个音频时钟拼接和循环，首段可从应用解密，后续片段提前读取。未加入曲库的家庭不会读取包内曲头。

仅加密后的 `home-intros.js` 可随应用分发。分段目录包含私密清单和解密材料，不能进入仓库、安装包或公开站点。将分段目录作为服务端原曲目录下的 `slices` 安装，只允许服务账号读取。更新曲库时要核验整套文件并原子切换，不覆盖原件。首段版本与曲库变更独立，升级前后均可使用原有配对。

## 验证入口

从仓库根目录运行 `python tools/play_home.py --local-album --port 8318`，只用临时数据。交互测试按改动选择，使用 Chromium 无界面竖屏模式。

```text
node tools/test_home_pet.cjs
node tools/test_home_arcade.cjs
node tools/check_home_records.cjs
node tools/check_home_doors.cjs 8318
node tools/check_home_terrace.cjs 8318
node tools/check_home_light_peer.cjs 8318
node tools/check_home_redirect.cjs 8318
node tools/check_home_stop.cjs 8318
node tools/test_home_editor.cjs 8318 output/playwright/editor
node tools/check_home_play.cjs 8318 output/playwright/play
node tools/check_home_play.cjs 8318 output/playwright/layout --layout
node tools/check_home_manor.cjs
node tools/check_home_portrait.cjs
python tools/check_home_native_assets.py
```

音频测试使用本机内存内合成的短音。服务端在 `server` 下运行 `python -m unittest discover`。打包后用 `python tools/check_home_native_assets.py APK路径 IPA路径` 核对归档中的小家资源。浏览器与归档检查不能验证手机扬声器、侧载签名或真机运行情况。
