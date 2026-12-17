# 代購試算表 / GAS 關聯清單 (sheets-map)
For AI sessions. Read before changing any column, header, tab name, or tab order in these sheets.
Two copies, keep in sync: Claude Duet project folder /mnt/project-files/sheets-map.md and repo wenwen1206/WhalePrinter docs/sheets-map.md (public repo).
Built 2026-12-17 (read-only survey: row 1-2 formulas of every tab + WhalePrinter repo gas/ @a77c89c + .task-notes).
"未確認" = not seen directly. Rows below row 2 may hold per-row formulas not listed here.

## IDs
- ORD = 訂單處理 `1aFqKgJaxmL8O3MFu5Viz12EZ4UXhwWtNGWxhXuk2mL0`
- DOU = 【問問你要不要買】同人開團資料 `1t03SscgwEC2cGQD5jL2vN2RAzfU6YQwXrX1fS9m8U0o`
- SHIP = 境內運換算器 `11jr__htLPtmUxGwFr3cNWbGkRXIVNHGVCoH9zZWhd8w` (she also calls it 國際運轉換器/境內運轉換器)
- MYS = 賣貨便監視 `12qXi5Aoo4b4bj3Ewfcx8IXo4N97XDY1e_LUpVbkrfYg`
- (unrelated to 代購) JO翁商品 `1p9C9dMFIOnSBFbc2xB1d_GJAbpt1ndEiu82hLQO6wVs`: stall checklist, not published (her word 12/17).
- (out of scope) Her yellow ESP32 board reads the published CSV of a different sheet, 自介網頁 (ID not recorded here). Don't rename/move its tabs.

## Data flow (big picture)
```
Gmail 下單信/出貨信 --GAS(ORD bound)--> ORD 店家分頁 --IMPORTRANGE--> DOU 虎穴訂單/蜜瓜訂單/BOOTH訂單 --> DOU 登記表 T:V
                                     \--GAS writes 出貨日--> DOU 本子資訊 Q
Chrome 外掛 WhalePrinter --POST--> DOU Web App(Code.gs) --> DOU 本子資訊 + 登記表 (append)
DOU 發送內容(新)2612- --IMPORTRANGE--> SHIP 物品 B:D (filtered by 物品!K2 batch)
SHIP 國際運換算器 D,I --IMPORTRANGE--> DOU 本子資訊 P (平均國際運) --> K --> 登記表 F
MYS 訂單表 --IMPORTRANGE--> DOU 賣貨便監視 --> 登記表 P:S (by KEY 團名@帳號)
ORD 待登記 (FILTER) --> read by routine 運匠待登記提醒 (trig_01ECagAaBnuFmwqFbachBX6z)
```

## ORD 訂單處理
Tabs: 虎穴 | 蜜瓜 | BOOTH | まんだらけ | 駿河屋 | 待登記
Columns (row 1 headers partly blank on 虎穴/蜜瓜/BOOTH):
- 虎穴: A注文番号 B商品code C品名 D數量 E金額(line total) F出貨日 G追蹤號碼 H運匠已登記(checkbox)
- 蜜瓜, BOOTH: A注文番号 B品名 C數量 D金額 E出貨日 F追蹤 G運匠已登記
- まんだらけ: A注文番号 B注文内容 C數量 D金額 E出貨日 F追蹤號碼 G出貨方式 H運匠已登記. Sorted newest-on-top by her: sort WHOLE rows only.
- 駿河屋: A取引番号 B品名 C數量 D金額 E出貨日 F追蹤號碼(お問い合わせ番号, else 取引番号) G出貨方式 H運匠已登記
- 待登記: A1 single LET/VSTACK formula. Reads 虎穴 A,C:G,H; 蜜瓜/BOOTH A:F,G; まんだらけ/駿河屋 A:F,H. Output cols: 來源 訂單號 品名 數量 金額 出貨日 追蹤號碼. Rule: tracking non-empty AND checkbox<>TRUE.
Read by others:
- DOU 虎穴訂單 = IMPORTRANGE(ORD,"虎穴!A:E"); DOU 蜜瓜訂單 = "蜜瓜!A:D"; DOU BOOTH訂單 = "BOOTH!A:D". DOU 登記表 T/U/V SUMIF on those by fixed col letter (虎穴 C名/D量, 蜜瓜&BOOTH B名/C量).
  => Inserting/moving cols in A:E of 虎穴 or A:D of 蜜瓜/BOOTH breaks 登記表 T:V 統計.
GAS writers: see GAS section. All by fixed column numbers.

## DOU 同人開團資料
Visible: 本子資訊 | 登記表 | 發送內容(新)2612- | EMAIL | 發送狀況 | 自動計算價格 | 信箱 | 到貨統計 | 雜費 | 委託數量 | 公告 | 計數器 | 賣貨便監視
Hidden: 發送內容 | 虎穴訂單 | 蜜瓜訂單 | BOOTH訂單 | 喊單本數 | 工作表23 | 歸檔 | 下單資料 | 工作表14 | 目前下單中書籍 | 報價單

本子資訊 (one row per book; key = F 名稱, matched by exact name everywhere):
A開團狀況(array, reads 登記表 B,C,J + own Q) B購買網站 C封面網址 D CP E封面=IMAGE(C) F名稱 G委託/喊單噗 H購買連結 I日幣價格 J開團價格 K國際運費=ARRAYFORMULA(P2:P) L匯率 M/N/O price calc (D="兔赤" uses N) P平均 Q出貨日 R出貨日經過時長(array on Q)
- P2 (changed 2026-12-17 on her ask "平均新舊"): LET old=IMPORTRANGE(SHIP,"國際運換算器!D2:I"), new=IFERROR(IMPORTRANGE(SHIP,"物品!B2:G"), 1x6 blanks), VSTACK, name=col1, price=col6, BYROW(F2:F) ROUNDUP(AVERAGE(FILTER(price, name=row)),0) else "". Averages old+new rows together. Verified values unchanged right after the switch (物品 was empty).
- Q written by GAS (ORD bound) by header "出貨日", row found by header "購買連結"/"商品連結" URL (虎穴) or "名稱"/"書名" fuzzy (蜜瓜/BOOTH/まんだらけ).
- Rows appended by Code.gs Web App by header name: 購買網站 封面網址 名稱 委託/喊單噗 購買連結 日幣價格 開團價格. It copies formulas from rows above into other cols (FORMULA_LOOKBACK 30).
  => Renaming these headers or 出貨日/購買連結 breaks GAS. Moving cols is OK for GAS (header lookup) but breaks letter-based formulas below.
Readers of 本子資訊 by letter: 登記表 E,F,H,I,K,L (XLOOKUP F->J,K,B,E,C,G); 下單資料 D,F (F->I,J); 目前下單中書籍 B (F->C); 喊單本數 A=UNIQUE(F) (tab retired); 發送內容(新) I (F->E).

登記表 (one row per buyer x book; data starts row 3 in some formulas):
A喊單帳號 B書名 C團名(status: 已下單/蹲入荷中/團名 like 2512團) D數量 E價格 F國際運費 G備註 H下單網站 I封面 J狀態(未出貨...) K封面圖 L委託噗 M下單日期 N經過時長 O KEY=C&"@"&A P:S from 賣貨便監視 by KEY (cols A:D = 訂單編號 訂單日期 賣場名稱 收件門市) T虎/U蜜/V B = SUMIF hidden 訂單 tabs W統計(want vs got)
- Appended by Code.gs by header: 喊單帳號 書名 團名 數量 備註 下單日期 (+價格 for 運費 rows).
- Read by: 本子資訊 A; 到貨統計 (A,C,D); 委託數量 (M); 自動計算價格 (A,C,E,F,H; selector O4=團名); 喊單本數 (B,C,D); 目前下單中書籍 (B,C,D); 計數器 (A,D).

發送內容(新)2612- (current shipment table, she appends rows; 44 rows):
A運回批次 B追蹤號碼 C商店 D下單帳號 E名稱 F數量 G重量(she fills) H附註 I封面圖=XLOOKUP(E,本子資訊F,E) (per-row formula, fill down)
- Read by SHIP 物品!B1 IMPORTRANGE(A2:G), filter A = 物品!K2. Uses col positions 1,5,6,7 => don't insert/move cols A:G.
- NOT read by 發送狀況 or 喊單本數 (they read old 發送內容).
發送內容 (hidden, old, restructured 12/17 to same 9 cols A..I): read by 發送狀況 B = XLOOKUP(A, 發送內容!B:B, D:D, "其他") and 喊單本數 F = SUMIF(發送內容!E, name, F).
喊單本數 (hidden): RETIRED per her 2026-12-17. Its job (訂了幾本 vs 喊了幾本) is now 登記表 T:V (SUMIF of 虎穴訂單/蜜瓜訂單/BOOTH訂單 = 下單信 data from ORD) + W 統計 (want vs got). Leave it alone; don't fix its links.
發送狀況: A番號 B下單帳號(formula) C回台 D商品合計 E送料 F手數料 G折價 H刷卡台幣 I匯率=H/D J送料台幣. Manual otherwise.
雜費: B團名 C虎穴境內運 D手續費 E箱重 F包材費. Read by 自動計算價格 G:J via MATCH(O4, 雜費!B).
賣貨便監視: A1 = IMPORTRANGE(MYS,"訂單表!A1:S"); S = KEY. Read by 登記表 P (VLOOKUP S -> A:D).
Static/manual: EMAIL, 信箱, 公告, 歸檔, 工作表14, 工作表23, 報價單.
Bound Apps Script: renamed "同人開團資料" on 12/16; Web App doPost = WhalePrinter gas/Code.gs (deployed version 未確認).

## SHIP 境內運換算器
Visible: 日本境內運手續費換算器 | 國際運換算器 | 箱子 | 物品 | 包裹資料. Hidden: monthly archives (2510, 2509, 5月 ... 228包裹, 特典, 境內運換算器) — self-contained (未確認 per tab).
- 日本境內運手續費換算器: per-row calc A..N (C日幣 D境內運 E台幣 F=E*1.5% G=E/C H=D*G I人數 J=H/I K=F/I L收款 M淨利). No links.
- 國際運換算器 (OLD, data to ~row 2901, frozen in use): A備註 B包裹總重 C總運費 D包裹名稱 E重量 F=E/B G=F*C H物品數量 I=G/H. Box-end rows: D=箱重, H=買家人數. J:L scratch.
  Read by DOU 本子資訊 P2 (range D2:I, uses 1st and 6th col) => don't insert/move cols D:I.
- 箱子 (NEW): A箱號 B備註 C總重 D總運費 E箱重=C-SUMIF(物品H,A,物品C) F箱重運費(G override) G手動箱重運費 H買家人數 I每人箱重費. E1/F1/I1 are array formulas incl. header.
- 物品 (NEW; read by DOU 本子資訊 P2 via B2:G, name=B price=G => keep B..G order): A箱號(manual, first item of each box) B:D = ONE spill formula in B1 (包裹名稱 重量 物品數量) from DOU 發送內容(新)2612-!A2:G filtered by K2 => never type in B:D. E手動國際運(manual) F國際運價格 G單一物品價格 H實際箱號(fill-down of A) — F1/G1/H1 array formulas. K1 label, K2 = batch (2612). L2 = IMPORTRANGE connection check.
  F uses VLOOKUP(H, 箱子!A:D, 3/4) => 箱子 A:D order matters.
- 包裹資料: headers only (包裹名稱 包裹重量 箱重), no formulas.

## MYS 賣貨便監視 (separate file)
Tabs seen: 訂單表 (A1 QUERY 賣貨便訂單表 A:J where C contains '問問你要不要買'; K狀態 from 狀態通知表; M:Q REGEX split of E; S KEY=M&"@"&N), 賣貨便訂單表 (A訂單編號..K處理狀況), 狀態通知表 (A訂單編號 B狀態 C時間 D備註).
Writer: standalone GAS "賣貨便訂單信抓取" (parses 賣貨便 mails into MyShip sheet; target tab 未確認, likely 賣貨便訂單表). 狀態通知表 writer 未確認.

## GAS
ORD bound project ("訂單處理", formerly 未命名的專案). Files: ALLURN, 程式碼, BOOTH, 虎穴出貨日追蹤, 蜜瓜出貨日追蹤, booth出貨日追蹤, まんだらけ, まんだらけ出貨日追蹤, 框框新增 (+ 駿河屋 functions; file name 未確認).
- Trigger: runAllMailJobs (ALLURN). Repo comment says hourly; memory says every 12h. 未確認.
- MAIL_JOBS (bound version): processToranoanaOrders, processMelonOrders, processBoothOrders, processMandarakeOrders, check*Shipping x4, addMissingCheckboxes; 駿河屋 processSurugayaOrders + checkSurugayaShipping exist (whether in MAIL_JOBS 未確認). Repo RunAll.gs is older (no checkbox/駿河屋).
- Order scripts (process*Orders): append at getLastRow()+1, dedupe by col A. 虎穴 writes A:E, まんだらけ A:D (others 未確認, said same pattern).
  => Never put checkboxes/FALSE/formulas on empty rows below data in ORD tabs: getLastRow jumps and new orders land far down.
- Shipping scripts (fixed col numbers): 虎穴 F出貨日 G追蹤 (TORA_SHIP_COL 6/7); 蜜瓜 E/F (5/6); BOOTH E/F (5/6), 3 subjects, 2nd ヤマト mail only fills F; まんだらけ E/F/G (5, width 3); 駿河屋 E/F/G? (未確認). Match by 注文番号 + item code/name. Then write DOU 本子資訊 出貨日 via openById(BOOK_SS_ID) (repo has placeholder; bound version has real id, 未確認).
  Dedupe by Gmail message IDs in script properties (toraShipDone, melonShipDone, boothShipDone, mandarakeShipDone) + labels "XX出貨已處理". SHIP_SEARCH_DAYS 60.
- addMissingCheckboxes: CHECK_COLS 虎穴 8, 蜜瓜 7, BOOTH 7, まんだらけ 8 (駿河屋 not listed in repo copy; bound 未確認). Moving the 運匠已登記 col requires editing this.
DOU bound project: Code.gs Web App (doPost from Chrome extension WhalePrinter; testConnection). Header-name based, see 本子資訊/登記表.
- Passphrase (repo 583231e, 2026-12-17): extension sends `secret` (stored in Chrome storage `gasSecret`, never in repo); doPost rejects if Script Property WP_SECRET is set and differs. WP_SECRET unset = accepts all (transition). Live (2026-12-17): check pasted into 同人開團資料's bound script file 自動填單.gs (that's where the live doPost lives, not a file named Code.gs), deployment 自動填單1208 redeployed as 8 版, same URL. WP_SECRET not set yet (hers). Whether the extension points at 自動填單1208 or a 0727-x deployment: 未確認.
Other Apps Script projects (exist, links 未確認): 出貨管理系統, 自動發信, MyShip自動貼單機, 物流追蹤系統, 自動重量系統, 噗浪自動填入系統, 噗浪留言分析系統, 問問的代購工具, wennabuy, 計數器, 排球少年徽章代購(+網頁 web app), 同人開團資料-1019, 同人開團登記表2.0版, 同人開團資料原始檔, 列印用, 訂單表, 問問你要不要買2025, 測試用跟團查詢表, 跟團查詢表, Claude Usage.

## Non-sheet readers
- Routine 運匠待登記提醒 (every 3 days 19:52): reads ORD 待登記 + BOOTH rows 出貨日>10d, no tracking, unticked.
- ESP32 yellow board: published CSV of sheet 自介網頁 (not mapped here).

## Planned / not yet connected (as of 2026-12-17)
1. 發送內容(新) -> 物品: connected. She clicked 允許存取 12/17; 物品!L2 now shows 運回批次. 物品 B:D empty only because 發送內容(新) has no rows yet.
2. 物品 -> 本子資訊 P: connected 2026-12-17 (old + new averaged together, see 本子資訊).
3. 發送狀況 B still reads old hidden 發送內容; new batches' 番號 won't find 下單帳號 there. Not discussed with her. (喊單本數 retired, ignore.)
5. Design gap: 物品 shows ONE batch (K2 filter). When K2 changes, previous batch's prices leave 物品, so anything averaging 物品 alone loses them. P2 now averages old+new, so nothing goes blank, but a book's new-batch price leaves P2 when K2 moves to the next batch. Fix later: archive finished batches (e.g. paste 物品 B:G values into a history tab and add it to P2's VSTACK). Not built.
4. 發送內容(新) is filled by Claude per batch from 運匠 集運單 + ORD lookups (values, not formulas); G重量 by her.

## Landmines (quick list)
- Tab names are hard-coded everywhere (GAS getSheetByName, IMPORTRANGE strings, formulas). Renaming any listed tab breaks things. 發送內容(新)2612- name is inside 物品!B1/L2.
- ORD: don't insert cols in 虎穴 A:E / 蜜瓜,BOOTH A:D (IMPORTRANGE + 登記表 T:V); don't move tracking/date/checkbox cols (GAS fixed numbers, 待登記 letters).
- DOU 本子資訊: header names used by GAS (名稱, 購買連結, 出貨日, 購買網站, 封面網址, 委託/喊單噗, 日幣價格, 開團價格). Col letters F,E,C,G,I,J,K,B used by many XLOOKUPs.
- DOU 登記表: header names used by Web App; letters used by 7 tabs.
- SHIP 國際運換算器 D/I used by DOU P2; 物品 B:D is spill; 箱子 A:D order used by 物品 F.
- Same book name across rows = intended (averaging / SUMIF by name). Changing a name in one place breaks lookups.
