# 廣東話歇後語大挑戰

200 句地道廣東話歇後語：出上半句，你估下半句。識幾多句，先知自己有幾「港」。

Cantonese xiehouyu (two-part allegorical sayings) quiz — 200 questions, free, no account needed.

## 點玩 / How to play

開 `index.html` 就玩得（或者去部署好嘅網址）。模式包括：

- 練習模式、60 秒計時挑戰、朋友對戰（同一部手機輪流玩）、每日一題、高手亂鬥
- 分類挑戰（日常／諧音／動物／人物）、闖關地圖、每週挑戰賽、錯題重溫、自訂挑戰
- 廣東話朗讀、語音答題、粵拼、典故＋例句、提示、收藏夾、自訂題目
- 成就徽章、每日連勝、每日任務、成績圖卡分享、家長打印練習紙
- 離線安裝（PWA，加到手機主畫面）、進度備份（匯出／匯入 JSON）、重設全部進度

進度、收藏、錯題全部存喺自己瀏覽器，唔會上傳。全球排行榜、報錯、每日一題同步、玩法統計就要後端（見下面）。

### 進度點計

- **每日一題鎖定**：答完即刻鎖定，結果（答啱／答錯、分數、題目同答案、完成時間）存入 `progress.dailyResults[日期]`；主頁個掣會變成「今日已完成」兼顯示返今日結果，同一日唔可以再答，聽日先有新題。舊版只記低答啱日子（`dailyDone`）嘅紀錄一樣當已完成。
- **每日連勝**：完成一場先計（任何模式玩完、或者答完每日一題），淨係開局唔玩完唔計；同一日完成多場都只計一日，斷咗一日就由 1 日重新計，顯示亦唔會再show舊連勝。
- **錯題本**：每題記低錯咗幾多次同最近答錯日期（`wrongMeta`，顯示喺錯題本每題下面）；喺「錯題重溫」答啱嗰題會自動移出錯題本（連次數紀錄一齊清），亦可以手動撳「識咗」移出或者清空成個錯題本。舊版錯題（冇次數紀錄）會顯示「最少 1 次／未有紀錄」，再錯就會開始記次數同日期。
- **重設全部進度**：工具箱入面有「🧹 重設全部進度」，兩次確認之後清走所有 `xhy_` 本地紀錄（分數、連勝、徽章、收藏、錯題、每日一題紀錄、自訂題目、每週成績、每日任務同星星），冇得復原，建議先匯出備份。備份 JSON 而家亦包括錯題次數／日期同每日一題紀錄，匯入舊備份都兼容。

## 檔案 / Files

| 檔案 | 用途 |
| --- | --- |
| `index.html` | 成隻遊戲（單一 HTML，題庫內嵌） |
| `assets/questions.json` | 200 題題庫（JSON，見 API 一節） |
| `og-cover.png` | 分享封面圖 1200×630 |
| `icon-192.png`、`icon-512.png`、`icon-maskable-512.png` | PWA 圖示 |
| `manifest.webmanifest` | PWA 設定 |
| `sw.js` | 離線快取 service worker（`/api/*` 永不快取） |
| `api/*.js` | Vercel serverless functions（見下面） |

## 題庫 / questions.json

`GET /assets/questions.json` — 唔使 key，任攞：

```js
fetch('assets/questions.json').then(r => r.json())
// { name, description, count: 200, fields, questions: [...] }
```

每題格式：

```json
{
  "q": "老鼠拉龜",
  "a": "唔知點入手",
  "m": "隻龜個殼又圓又滑……",
  "c": "動物",
  "d": 1,
  "jyutping": { "question": "lou5 syu2 laai1 gwai1", "answer": "m4 zi1 dim2 jap6 sau2" },
  "origin": "源自日常觀察……",
  "example": "份計劃書千頭萬緒，我老鼠拉龜，唔知點入手。"
}
```

- `q` 上半句、`a` 下半句、`m` 意思、`c` 分類（日常／諧音／動物／人物）、`d` 難度（1 簡單 · 2 中等 · 3 刁鑽）
- `jyutping` 粵拼、`origin` 典故出處、`example` 日常例句

## API

全部回 JSON，CORS 已開（任何網域都 call 得）。冇連 KV 嘅話，`/api/leaderboard`、`/api/report`、`/api/stats` 會回 `503 {error:"KV_UNAVAILABLE"}`，遊戲本身照玩（每日一題會用返本地日期種子做後備）。

### `GET /api/leaderboard` — 全球排行榜頭 10 名

```json
{ "entries": [{ "nickname": "阿強", "score": 850, "correct": 9, "mode": "timed", "level": 0, "date": "2026-11-29" }], "total": 42 }
```

### `POST /api/leaderboard` — 上傳分數

```json
{ "nickname": "阿強", "score": 850, "correct": 9, "mode": "timed", "level": 0, "date": "2026-11-29" }
```

- `nickname` 1–20 字、`score` 0–100000 整數、`mode` 限：practice / timed / weekly / daily / battle / hard / category / wrong / level / custom
- 每 IP 每分鐘最多 10 次；只保留頭 100 名；回 `{ok:true, rank}`。

### `POST /api/report` — 報錯

```json
{ "question": "狗咬呂洞賓", "answer": "不識好人心", "type": "錯字", "note": "「不」字寫錯咗", "date": "2026-11-29" }
```

- `type` 限：錯字 / 錯答案 / 錯解釋；每 IP 每分鐘最多 5 次；最多存 500 條。
- `GET /api/report` 只回 `{count}`，唔會公開列出報錯內容。

### `GET /api/daily` — 今日一題（全球同一題）

```json
{ "date": "2026-11-29", "index": 123, "questionIndex": 123, "q": "老鼠拉龜", "question": { "q": "…", "a": "…", "m": "…", "c": "動物", "d": 1, "jyutping": {}, "origin": "…", "example": "…" } }
```

用香港日期（Asia/Hong_Kong）做種子，全日固定，午夜換題。唔用 KV。

### `GET /api/stats` — 玩法統計

```json
{
  "totalGames": 120, "totalAnswers": 1150, "totalCorrect": 800,
  "byMode": { "timed": 60, "practice": 40 },
  "hardest": [{ "q": "…", "a": "…", "wrong": 25, "wrongRate": 0.42, "attempts": 6 }]
}
```

`wrongRate` 係估算值：每題被答次數用總答題數平均分落 200 題計（題目隨機出）。

### `POST /api/stats` — 每場完結送一次

```json
{ "mode": "timed", "questions": 10, "correct": 8, "wrong": ["老鼠拉龜|唔知點入手"] }
```

`wrong` 係 `"上半句|下半句"` 字串。每 IP 每分鐘最多 30 次。

## 部署 / Deploy

1. 推去 GitHub（public repo，例如 `xiehouyu-game`）。
2. Vercel → Add New Project → Import 呢個 repo → Deploy。
3. **KV（排行榜／報錯／統計先用到）：** Vercel dashboard → Storage → Create Database → KV，揀返呢個 project 連結。`KV_REST_API_URL` 同 `KV_REST_API_TOKEN` 會自動寫入 env var，唔使手動填。再部署一次就生效。
   - 未連 KV 嗰陣遊戲照玩，只係排行榜／報錯／統計會顯示「後端未部署」。
   - 注意：`@vercel/kv` 已被 Vercel 棄用，新 project 嘅 Storage 可能只提供 **Upstash Redis**（Marketplace 整合），佢會設 `UPSTASH_REDIS_REST_URL`／`UPSTASH_REDIS_REST_TOKEN`——`api/_lib.js` 已經識得將呢兩個變數對應返 KV 用，唔使改 code。
4. 每日一題、題庫 JSON 唔使 KV，部署完即刻用得。

本地試 API：`npm install` 然後 `npx vercel dev`（要裝 Vercel CLI；未連 KV 嗰陣 API 會回 503，係正常）。

## 授權 / License

題庫內容同遊戲程式免費使用。API 唔保證永久運作；排行榜分數如發現作弊可清除。
