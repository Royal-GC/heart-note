# 心上铃 3.5.0 · 小家与电脑

小家按竖屏设计。白天、晚霞、夜景各用一幅完整原画。上午与午后共用白天原画。默认视图以屋脊和地基决定倍率，画面上下多余部分只为拖动与近景预留。点「全景」在同一画幅内看五个房间，点「近看」回到常规视图。默认视图可横拖，放大后可纵向移动。

- 原画位于 server/web/home-manor*.webp。画面坐标宽 971、高 1619，屋脊 y=360，地基 y=1160。家具、人物仍存原来的网格。home-scenes.js 维护投影、三扇门、楼梯与遮挡，home.js 维护取景。门关闭时直接使用原画，过门从同一张画投影门扇。合影与小家共用原画。
- 电脑在 home-desktop.js 和 home-arcade.js 内。花砖每块可暂存一次，星光弹球有五关、连击、十秒加宽和一次护盾。湖畔翻牌依次配四、六、八对，预览可以跳过。最高分存放在各自设备，双方共享正在打开的游戏。旧 pairs 与 stars 标识沿用原有映射。
- 本地测试用 python tools/play_home.py --local-album --port 8365。运行 node tools/check_home_play.cjs 8365 和 node tools/test_home_arcade.cjs 验证游戏。check_home_camera、check_home_doors、check_home_terrace、check_home_scenes、check_home_redirect、check_home_stop、check_home_light_peer 同样接收端口号。check_home_manor 和 check_home_portrait 自带临时服务。
- Android 45、iPhone 及扩展 47 为源码版本。原生应用内置小家文件，网页更新不替换手机安装包。用 python tools/check_home_native_assets.py 加安装包路径校验 117 个资源。
