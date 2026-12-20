# 湖畔小家 3.4

3.4.0 使用 Android 44，iPhone 和小组件使用 46。沿用原有配对、家具位置、角色外观、照片和楼梯停步记录，无需迁移数据。

## 全幅小家

- `server/web/home-manor.webp`、`home-manor-sunset.webp` 和 `home-manor-night.webp` 各自包含从天空到花园的完整场景。上午与午后共享白天原画，光线按本机时间渐变。合照和行走都调用 `HeartScenes.backdrop`。
- 房屋坐标仍为 2017 × 780，整幅画的纵坐标从 −186 到 1024。整画高度从 1808 缩到 1210。竖屏等比铺满，保留 2 像素边缘余量。厨房两侧的门在镜头移动时依次入画。
- 三扇门保留原有门扇。门后景色、半开的门扇、人物和前景柱子分层遮挡。门框、楼梯扶手和楼层交界均从同一幅画取景。楼梯按画上 17 级台阶校准。
- 行走时跟随当前画出的脚下位置。切换房间、服务器写入返回和过门折返都沿用同一段镜头运动。开门给门扇留出空间，停步后缓慢回到房间取景。再点目的地可以预览落点，横拖可选远端地板。原有减少动态效果设置仍有效。

## 试穿与动作

衣橱保留上装、下装、帽饰、鞋子、配饰、发型、面部。旧造型继续保存在各自的外观中。单指横拖旋转，纵拖调整视角，双指沿手指中心连续缩放和移动，放大后纵拖查看局部，双击切换全身和近景。原搭对照、双人试穿都保留。

角色使用 `client/home3d/movement.js` 的原有骨架。挥手由肩肘抬臂、前臂摆动和手腕跟随组成。坐下时两侧手腕各自朝腿面靠拢，打字等家具动作继续使用独立目标。修改动作或相机后用 `node client/home3d/build.mjs` 更新随包的 `server/web/home-residents.js`。

## 观星镜

每个天体都有三个细节定位点。圆镜支持双指缩放、拖动、双击和倍率按钮，「看全图」可查看完整构图。缩略图共用一张小图，打开时仅解码所选大图。影像跟随安装包，显示的是历史天文观测。韦布近红外影像经过配色。完整署名可在每个天体的「影像来源与说明」展开查看。

| 文件名中的天体标识 | 公开影像与说明 |
| --- | --- |
| moon | [月球正面 · LRO](https://science.nasa.gov/resource/lunar-near-side/) |
| jupiter | [木星 · 哈勃 2019](https://science.nasa.gov/asset/hubble/jupiter-2019/) |
| saturn | [土星 · 卡西尼](https://science.nasa.gov/resource/saturn-four-years-on/) |
| cliffs | [船底座宇宙悬崖 · 韦布近红外](https://science.nasa.gov/asset/webb/cosmic-cliffs-in-the-carina-nebula-nircam-image/) |
| pillars | [创生之柱 · 韦布近红外](https://science.nasa.gov/asset/webb/pillars-of-creation-nircam-image/) |
| ring | [环状星云 · 韦布近红外](https://science.nasa.gov/asset/webb/ring-nebula-nircam-image/) |
| orion | [猎户座大星云 · 哈勃](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-42/) |
| whirlpool | [涡状星系 · 哈勃](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-51/) |

## 复测

从仓库根目录启动 `python tools/play_home.py --local-album --port 8318`。以下脚本使用本机临时配对，仅检查手机竖屏。

- `node tools/check_home_camera.cjs 8318` 检查从客厅走到后花园，再跨越两扇门、楼梯和阳台门的逐帧坐标与倍率。在端口号后加上输出目录时，同时保存实录和帧数据。
- `node tools/check_home_redirect.cjs 8318` 检查延迟写入、过门中折返和多段改落点。`check_home_stop.cjs` 检查停步和恢复，`check_home_light_peer.cjs` 检查两端同步及四个时段。
- `node tools/check_home_sky.cjs 8318` 检查八张影像、二十四个定位点、缩放拖动、快速切换和邀请。
- `node tools/check_home_wardrobe.cjs http://127.0.0.1:8318/heart-note/` 检查试穿、原有外观、旋转、七种姿势和帽饰。`test_home_catalog.cjs`、`test_home_lookbook.cjs` 接受端口号，检查双方服饰和双指缩放。
- `node tools/check_home_manor.cjs` 与 `node tools/check_home_portrait.cjs` 自行启动临时服务，分别检查取景边缘与五个房间的合照。
- 使用 `python tools/check_home_native_assets.py 安装包路径` 逐文件核对两个平台的本地资源。iPhone 设备包仍须对主应用和小组件扩展一同签名。
