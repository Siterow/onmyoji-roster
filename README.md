# 阴阳师正式服式神图鉴

统计截止日：2026-12-18

可直接打开 `index.html` 查看，无需安装依赖。数据、头像和脚本均已放在本地，不依赖运行时联网。

## 收录口径

- 正式服可玩式神：278 位
- UR：2
- SP：52
- SSR：89
- SR：67
- R：38
- N：30
- 技能条目：805 条

不包含达摩等 5 个养成素材。另排除：

- 知世&小可、雪兔&月：定于 2026-12-30 上线，晚于统计截止日。
- 玉取：档册明确注明最终未上线。
- 文车妖妃：截至统计日尚未作为可玩式神实装。

## 数据来源

- 名单与档期：<https://wiki.biligame.com/yys/式神档册>
- 技能效果、升级效果与机制释义：`https://yys.huijiwiki.com/wiki/式神名`
- 斗技对位统计：[yysrank-lite 公开仓库](https://github.com/la123698xyz/yysrank-lite)
- 12 月 30 日联动定档核对：<https://www.taptap.cn/moment/882367893231108098>
- 刻世命 12 月 9 日上线核对：<https://yys.163.com/news/official/20261202/22592_1321686.html>

## 斗技克制口径

- 只展示 UR、SP、SSR 的克制与受制名单；SR、R、N 不展示。
- 统计区间：2026-10-23 至 2026-11-30。
- 仅统计 3000 分及以上对局。
- 两个式神分处对阵双方时，至少需要 50 场样本。
- 胜方胜率至少 55%，且 Wilson 95% 置信区间下限高于 50%。
- 卡面按证据强度显示前 4 位；详情弹窗默认显示前 8 位，其余可展开。
- 该指标反映完整阵容、御魂和玩家环境下的统计相关性，不代表单卡技能必然克制。
- 刻世命在快照结束后的 2026-12-09 才上线，因此显示“暂无公开快照数据”。

`yysrank.win` 原站的“克制关系”模块当前需要登录/升级权限。本网页没有抓取其受限内容，而是使用独立的公开 `yysrank-lite` 脱敏战报快照计算。

## 热门阵容与阵容对抗

- “热门阵容”按完整五人阵容的出场场次排序，展示前 40 套。
- 阵容按最常见的翻牌顺序显示；点击任意式神可以打开该式神的技能与克制详情。
- “阵容对抗”可以选择任意热门阵容，查看能反制它的阵容以及它压制的阵容。
- 同一页支持任选两套热门阵容，直接查看双方交手场数与各自胜率。
- 阵容选择器支持关键词搜索：可按 `T01` 编号、单个式神名或多个式神名组合过滤，多个关键词按“同时包含”匹配。
- 反制关系要求至少 10 场直接交手、胜方胜率至少 55%，且 Wilson 95% 置信区间下限高于 50%。
- 数据覆盖 2026-10-23 至 2026-11-30、3000 分及以上对局。

## 自选五人阵容

- 顶部提供独立的“自选阵容”页签，可以自选 5 个不同式神作为我方阵容，查询实际交手记录。
- 五人匹配只看式神集合，选择顺序不影响结果。
- 结果包括：实际对局数、胜负与胜率、不同对手阵容数量、按交手场次排列的对手阵容，以及对方式神曝光排行。
- 对手列表每次展示 12 套，可以继续加载；对方式神排行展示最常见的 12 位。
- 每个式神选择框支持名称、稀有度或角色编号搜索，重复式神会被禁用。
- 热门阵容卡片新增“用这套查实际对手”，可以一键带入并查询。
- 离线索引收录快照内至少交手 3 场的阵容组合；不足 3 场时明确提示样本不足。

## 我的阵容

- 顶部提供独立的“我的阵容”页签。
- 表单左右两列分别为“对方阵容”和“我的阵容”，每列都可以搜索并选择 5 位不同式神。
- 提交一次按一行加入“阵容记录”，每行并排展示双方阵容，并支持单独删除。
- 记录保存在当前浏览器的 `localStorage` 中，刷新页面后仍会保留；不会上传到服务器。

## 本地更新

抓取公开资料需要本机 `ego-browser`：

```bash
ego-browser nodejs < scripts/scrape-data.mjs
node scripts/build-data.mjs
node scripts/build-counters.mjs /path/to/yysrank-data
node scripts/build-teams.mjs /path/to/yysrank-data
node scripts/build-custom-lineups.mjs /path/to/yysrank-lite/data
```

`scripts/scrape-data.mjs` 生成 `data/scraped.json`；`scripts/build-data.mjs` 下载头像并生成浏览器可直接加载的 `data/roster-data.js`。
`scripts/build-counters.mjs` 读取 yysrank-lite 的 `battles-compact.json` 和 `dicts.json`，生成 `data/counter-data.js`。
`scripts/build-teams.mjs` 使用同一份输入生成 `data/team-data.js`，包括热门阵容、反制阵容和直接交手数据。
`scripts/build-custom-lineups.mjs` 从本地 yysrank-lite 数据生成 `data/custom-lineup-data.js`，供离线查询任意五人组合的实际对手。
