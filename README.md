# 🀄 HKMJ — 港式麻雀 AI 助手

[![CI](https://github.com/kentai1114/HKMJ/actions/workflows/ci.yml/badge.svg)](https://github.com/kentai1114/HKMJ/actions/workflows/ci.yml)
[![Deploy](https://github.com/kentai1114/HKMJ/actions/workflows/pages.yml/badge.svg)](https://github.com/kentai1114/HKMJ/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

真人打港式麻雀時用：撳牌輸入手牌，即刻話你**打邊隻最好**，仲會計番、睇防守。

**👉 網頁版：https://kentai1114.github.io/HKMJ/**

> 📱 **加入主畫面**：iPhone 用 Safari 開 → 分享 → 「加入主畫面」；Android 用 Chrome 開 → ⋮ → 「安裝應用程式」。開過一次之後冇網都用得。

> A Hong Kong mahjong discard advisor for real-table play. Tap in your hand and it recommends the best discard, considering tile efficiency, fan (番) routes and defence. Pure HTML + JavaScript, runs entirely in the browser — no server, no AI API, no cost.

---

## 功能

- **揀牌建議**：計每個打法嘅向聽數同入章（仲剩幾多隻有用牌），再配合番數揀期望值最高嗰隻
- **做番路線**：雞糊、平糊、對對糊、混一色、清一色（＋對對／平糊）、字一色、十三么、七對子（可選）
- **字牌番**：中發白、門風、圈風；小三元、大三元、小四喜、大四喜；手上字牌對子會顯示「碰到再加幾番」
- **食糊計番**：自動數番，可以剔自摸、槓上自摸、海底撈月
- **防守**：用未見牌計每隻牌出銃危險度（兩面、嵌張、邊張、對碰、單吊、壁）；牌局越後越重防守
- **對手副露**：記低上家／對家／下家碰上槓，估佢做緊一色、對對糊、大三元、四喜
- **轉風**：「新一局」自動轉門風，轉返去起手門風就轉圈風；「連莊」唔轉
- **攻守取向**：進攻／平衡／防守
- **撤銷**：撳錯牌撳「↩️ 撤銷」，最多返 50 步（連「新一局」轉咗嘅風都還原）
- **離線用**：開過一次之後冇網都用得；加入主畫面會好似 app 咁全螢幕開

## 點用

1. 揀**圈風、門風、起手**門風、**起糊**番數（0／1／3）、**花／額外番**（預設 1 番＝無花）
2. **✋ 手牌**：摸牌後撳齊 14 隻（有副露就少啲）
3. **🀄 我碰上**：碰／上／槓，會自動由手牌扣返；加槓、暗槓都得（暗槓保留門前清）
4. **🎯 對手碰上**：揀邊個對手，記低佢嘅副露
5. **👀 已見**：記低人哋打出嘅牌（記得越多，入章同防守越準；唔想記可以喺「進度」揀前／中／後段）
6. 撳 **✅ 打出**，隻牌會移去已見；跟住撳新摸嗰隻
7. 一鋪完：莊家落莊撳 **新一局**（撳兩下），連莊撳 **連莊**

## AI 點諗

```
分數 = 食糊機會 × 番數分（半辣上） − 出銃機會 × 要賠幾多 × 攻守權重
```

- **食糊機會**：由向聽數、入章、牌牆剩幾多估計；叫糊之後可以食三家打出嘅牌，所以叫糊價值高好多
- **番數分**：港式「半辣上」（0–10 番：1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128）；未夠起糊番數大幅扣分；自摸當 30% 機會 +1 番
- **出銃機會**：危險度 1.5 次方 × 實測出銃率曲線（隨已見牌數上升）；落得多組副露嘅對手更危險；碰咗兩組三元／風嘅對手，剩低嗰隻牌直接當極危險
- 出銃率曲線係用下面嘅模擬打咗 72 圈、約 4 萬隻打出嘅牌實測校正

### 規則假設（唔同屋企規矩可能唔同）

| 番種 | 番 | 番種 | 番 |
|---|---|---|---|
| 門前清 | 1 | 對對糊 | 3 |
| 平糊 | 1 | 混一色 | 3 |
| 自摸 | 1 | 小三元 | 5 |
| 中發白／門風／圈風刻 | 各 1 | 清一色 | 7 |
| 海底撈月 | 1（另加自摸） | 大三元 | 8 |
| 槓上自摸 | 2（包自摸） | 字一色 | 10 |
| 七對子（可選） | 4 | 小四喜 | 10 |
| | | 大四喜、十三么 | 爆棚（13） |

## 開發

純 HTML + JavaScript，唔使 build、唔使裝任何套件。

```bash
npm start            # 開本機伺服器 http://localhost:8765
npm test             # 單元測試
npm run simulate     # 四個 AI 打 12 圈
```

### 模擬測試

`test/simulate.js` 會俾四個 AI（平衡／進攻／防守／純效率）用個引擎打足 N 圈，包括摸牌、碰、上、暗槓、加槓、截糊、自摸、流局、連莊、轉風，並自動檢查：

- 牌數守恆（一直 136 隻）
- 食糊判斷同獨立算法對照
- 建議嘅牌一定喺手
- 唔會打第三隻三元俾碰咗兩組三元嘅人

```bash
node test/simulate.js 12 1 --calib   # 12 圈、seed 1、加埋危險度校正數據
```

### 檔案

| 檔案 | 用途 |
|---|---|
| `engine.js` | 麻雀引擎：向聽、入章、番數路線、防守 |
| `app.js` | 介面邏輯 |
| `index.html` | 頁面同樣式 |
| `sw.js`、`manifest.webmanifest`、`icons/` | 離線用（PWA） |
| `test/engine.test.js` | 單元測試 |
| `test/simulate.js` | 12 圈模擬 |
| `.github/workflows/ci.yml` | 每次 push 自動跑測試同模擬 |
| `.github/workflows/pages.yml` | push 去 main 自動部署 GitHub Pages |

## License

[MIT](LICENSE)
