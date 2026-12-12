// 心上铃 · 离线纪念日
// 添加 Scriptable 小组件，编辑小组件并选择本脚本。
// 可选参数为 2025-05-20 这样的日期，也可填「小家」或「吃饭打卡」。
// 不联网，不读取配对信息。天数按北京时间计算，第一天计为 1。
const savedDate = "";
const input = String(args.widgetParameter || "").trim();
const shortcut = input === "小家" ? "home" : ["吃饭", "吃饭打卡"].includes(input) ? "meals" : "";
const start = shortcut ? savedDate : input || savedDate;
const day = 86400000;
const offset = 8 * 60 * 60 * 1000;
const today = Math.floor((Date.now() + offset) / day);
const valid = /^\d{4}-\d{2}-\d{2}$/.test(start);
const ms = valid ? Date.parse(start + "T00:00:00Z") : NaN;
const real = Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === start;
const count = real ? today - ms / day + 1 : 0;
const card = new ListWidget();
const wide = config.widgetFamily === "medium" || config.widgetFamily === "large";
card.backgroundColor = new Color("#FFF1EC");
card.setPadding(14, 15, 14, 15);
card.url = "heartnote://" + (shortcut || "anniversary");
card.refreshAfterDate = new Date((today + 1) * day - offset + 30000);
function text(view, content, size, tint, emphasis) {
  const item = view.addText(content);
  item.textColor = new Color(tint);
  item.font = emphasis ? Font.boldSystemFont(size) : Font.mediumSystemFont(size);
  item.lineLimit = 1;
  item.minimumScaleFactor = 0.66;
  return item;
}
const main = card.addStack();
main.centerAlignContent();
const area = main.addStack();
area.layoutVertically();
text(area, "♥  心上铃", 14, "#A84862", true);
area.addSpacer(12);
if (shortcut) {
  text(area, shortcut === "home" ? "回小家" : "吃饭打卡", 23, "#542F38", true);
  area.addSpacer(5);
  text(area, count > 0 ? "在一起第 " + count + " 天" : "轻点打开", 12, "#935F62", false);
} else if (count > 0) {
  text(area, "第 " + count + " 天", 27, "#542F38", true);
  area.addSpacer(5);
  text(area, start.replace(/-/g, " · "), 12, "#935F62", false);
} else {
  text(area, "我们的纪念日", 18, "#542F38", true);
  area.addSpacer(5);
  text(area, start ? "请检查日期" : "在小组件参数里填日期", 12, "#935F62", false);
  text(area, "格式  YYYY-MM-DD", 11, "#935F62", false);
}
if (wide) {
  main.addSpacer();
  const links = main.addStack();
  links.layoutVertically();
  for (const [title, route] of [["回小家", "home"], ["吃饭打卡", "meals"]]) {
    const link = links.addStack();
    link.url = "heartnote://" + route;
    link.backgroundColor = new Color("#FFE1D8");
    link.setPadding(8, 11, 8, 11);
    link.cornerRadius = 12;
    text(link, title, 13, "#813C4F", true);
    if (route === "home") links.addSpacer(7);
  }
}
Script.setWidget(card);
if (!config.runsInWidget) await card.presentSmall();
Script.complete();
