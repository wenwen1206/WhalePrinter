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
ORD 虎穴 A:F / 蜜瓜 A:E / BOOTH A:E --IMPORTRANGE (inside one formula)--> DOU 核對 A1 <-- DOU 登記表 B,C,D,H,M
```

## ORD 訂單處理
Tabs: 虎穴 | 蜜瓜 | BOOTH | まんだらけ | 駿河屋 | 待登記  (old rows archived monthly to ARC xx歸檔, see "ORD 訂單處理 archive")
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
Visible: 本子資訊 | 登記表 | 發送內容(新)2612- | EMAIL | 發送狀況 | 自動計算價格 | 信箱 | 到貨統計 | 雜費 | 委託數量 | 公告 | 計數器 | 賣貨便監視 | 核對 (added 2026-12-20, last tab)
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

發送內容(新)2612- (current shipment table, she appends rows; 124 rows; batch 2612 in rows 2-117, I cover formula filled to row 124 — extend when appending):
A運回批次 B追蹤號碼 C商店 D下單帳號 E名稱 F數量 G重量(she fills) H附註 I封面圖=XLOOKUP(E,本子資訊F,E) (per-row formula, fill down)
- Read by SHIP 物品!B1 IMPORTRANGE(A2:G), filter A = 物品!K2. Uses col positions 1,5,6,7 => don't insert/move cols A:G.
- NOT read by 發送狀況 or 喊單本數 (they read old 發送內容).
發送內容 (hidden, old, restructured 12/17 to same 9 cols A..I): read by 發送狀況 B = XLOOKUP(A, 發送內容!B:B, D:D, "其他") and 喊單本數 F = SUMIF(發送內容!E, name, F).
喊單本數 (hidden): RETIRED per her 2026-12-17. Its job (訂了幾本 vs 喊了幾本) is now 登記表 T:V (SUMIF of 虎穴訂單/蜜瓜訂單/BOOTH訂單 = 下單信 data from ORD) + W 統計 (want vs got). Leave it alone; don't fix its links.
發送狀況: A番號 B下單帳號(formula) C回台 D商品合計 E送料 F手數料 G折價 H刷卡台幣 I匯率=H/D J送料台幣. Manual otherwise.
雜費: B團名 C虎穴境內運 D手續費 E箱重 F包材費. Read by 自動計算價格 G:J via MATCH(O4, 雜費!B).
賣貨便監視: A1 = IMPORTRANGE(MYS,"訂單表!A1:S"); S = KEY. Read by 登記表 P (VLOOKUP S -> A:D).
核對 (NEW 2026-12-20, her ask: check registrations vs order mails; sessions read only A1 for the summary):
- A1 = ONE LET formula spilling everything (A:F). Never type in 核對. Row 1 = summary ("✅ 全部對上" or "⚠️ ① N 本對不上 ② M 本有下單信沒登記").
- Reads 登記表 B書名 C團名 D數量 H下單網站 M下單日期 by letter, and IMPORTRANGE(ORD) 虎穴!A2:F, 蜜瓜!A2:E, BOOTH!A2:E by col position (虎 1注文番号 2code 3品名 4數量 6出貨日; 蜜/BOOTH 1番号 2品名 3數量 5出貨日). => moving those cols breaks it.
- Scope (her words): 登記表 C = 已下單 or 蹲入荷中; H in 虎/蜜瓜/B only (まんだらけ M, 駿河屋 駿, others not covered).
- Dedup (corrected 2026-12-20 after her note): 虎 mails can list one item twice as two 數量1 lines = 2 copies, so identical rows are real from 虎 order 20261003 on and count as-is. 虎 orders up to 20261002 (bug era: copies in big runs, e.g. one order x60; last dup row ORD row 3358) and all 蜜瓜/BOOTH rows are deduped by store|注文番号|code(虎) or name (蜜瓜 order 123463441 mail = 捕食ディベート 數量2 in one line, ORD had it twice). Exception list inside the formula: 虎|20251213-008156|40031283620 (Give me more., mail shows 2 lines = 2 copies). ORD 虎 code column drops the leading 0 of the item code. ORD 虎穴 orders go back to 2023-11. 登記表 T/U/V and W do not dedupe.
- Name match: lowercase, remove spaces . ・ - ( ) ; BOOTH registry AND order names drop trailing " [shop]" (order side since 2026-12-23); BOOTH order names also match with trailing "(variant)" removed (after the shop tail).
- ① per in-scope book: 虎 = in-scope D vs 虎 orders dated >= (earliest 登記表 M of the in-scope rows - 14 days; blank M = all orders); 蜜瓜/BOOTH (no order dates) = in-scope D + other rows with M >= 2026/7/5 vs all deduped orders. ② recent order lines (no 出貨日 on any dup, order no. >= oldest order no. shipped in last 45 days per store) whose name has no in-scope row.
- Known noise in ①: 蹲入荷中 rows dated 12/30 (not yet orderable) show 少訂; books ordered again for groups whose rows are no longer in 登記表 show 下單信比較多.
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
- Shop tail (2026-12-23, her ask): BOOTH order names = 品名 + " [" + mail 「ショップ名：」 + "]"; まんだらけ = 品名 + " [" + subject 【まんだらけ X】's X + "]". Same format as WhalePrinter (half-width space + []), so 登記表 T:V SUMIF matches. Variants stay in BOOTH names ("名 (variant) [shop]") while WhalePrinter has no variant -> those still mismatch (she hand-fixes). ORD BOOTH rows before order 91130466 and まんだらけ rows before 9403500 have no tail (their registry rows have none either). まんだらけ cleanMandarakeName / mandarakeItemName now strip any "：CODE]" prefix (was nitem- only). Backups + after copies: /mnt/project-files/booth-shopname/.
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
1. 發送內容(新) -> 物品: connected. She clicked 允許存取 12/17; 物品!L2 now shows 運回批次. Batch 2612 (116 item rows) written 12/18; 物品 B2:D117 shows them.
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
- ORD 虎穴 (orders up to 20261002) and 蜜瓜/BOOTH have GAS-duplicated rows; 虎 from 20261003 has none, and there two identical rows can be a real 2-copy order. Anything summing qty without this rule is off. Not fixed (GAS is hers).

## Archive (歸檔), live since 2026-12-21
- ARC test = 【問問你要不要買】備份資料 `1EIIs9EkKZF4vR7hJZD1MlYotEEpBecGkpfR4BHag7mw`: tabs 登記表歸檔 (A:S = 登記表 letters, T歸檔月份 U月份依據 V列類型 W來源 X來源列號 Y歸檔說明), 本子資訊歸檔 (A:R = 本子資訊 letters, S來源 T來源列號 U歸檔原因). Sample rows only so far.
- Old backup `14Mqxczop81XKNb3s1MhNFA0j1Gzs3OLiv7qhUoxfxzE` = 同人開團資料-1019 (copy of DOU on 10/19; its IMPORTRANGE cols are 0/blank).
- 登記表 row identity = 喊單帳號+書名+下單日期 (團名/狀態 change over time). Blank-date rows: match by 帳號+書名.
- Readers that need FULL 登記表 history: 計數器 A2/C2 (hand-frozen constants 1950+1076 and 161+114 + live counts; 1076 ≈ rows removed after 10/19 backup), 計數器 B3 (avg days), 委託數量 (monthly counts by M), 到貨統計 (per-customer arrived count), 本子資訊 A, 登記表 W. 核對 needs 登記表 rows with M >= 2026/7/5 (蜜瓜/BOOTH matching).
- Repo copy (WhalePrinter docs/sheets-map.md) synced 2026-12-23.
- LIVE 2026-12-21: archiveOld + moveOrphanBooksOnce ran on DOU (DELETE_FROM_SOURCE=true). DOU 登記表 1173->552 data rows (621 moved: 2605-2609團 已出貨 + 2), 本子資訊 2383->491 (1892 moved). Archive now 登記表歸檔 3496 rows (header incl.), 本子資訊歸檔 ~2072+1892 dedup'd. Archive has no rows duplicating live. Rule: 團名 older than 3 months AND 狀態=已出貨 -> moved; books move when no live registration uses them and not in 發送內容(新)2612- col E. DOU 登記表/本子資訊 filters: she left them OFF on purpose ("讓它攤開").
- 核對 A1 (DOU) now reads archive too: reg* = VSTACK(live 登記表 cols, rows of IMPORTRANGE(ARC,"登記表歸檔!A2:M") with 下單日期 >= startd), IMPORTRANGE wrapped in IFERROR (access granted 12-21). After archiving it shows 57/16.
- 計數器 rewritten 2026-12-21 (her ask) to count live 登記表 + ARC 登記表歸檔 via IMPORTRANGE (no more hand constants 1950+1076 / 161+114): A2 = rows with 數量>0, not wen120606, archive rows marked 正式表已刪掉的未完成列 excluded (3852); C2 = unique 喊單帳號 across both, same exclusion (479); B3 = avg(雜費 通知日期 by 團名 − 下單日期) over both, archive dates are text -> DATEVALUE (43; B2 = B3-10 = 33). Before archiving the old formulas showed 4198 / 31 / 452. Note: LET name 'm0' broke the formula (#ERROR!); use longer names.
- GAS for archive: /mnt/project-files/archive-gas/歸檔.gs, pasted by her into ARC test sheet's Apps Script (bound) on 2026-12-21, run once in test mode (DELETE_FROM_SOURCE=false). ARC tabs now hold the full merge (登記表歸檔 1743 rows, 本子資訊歸檔 1949) + 歸檔紀錄 log. 歸檔月份 col T is TEXT.

## ORD 訂單處理 archive (live since 2026-12-21)
- Script 訂單歸檔.gs (copy /mnt/project-files/archive-gas/訂單歸檔.gs) in ARC 備份資料's bound project, beside 歸檔.gs (names o-prefixed). Functions: oPreviewOrderArchive (read only), oArchiveOrders (O_CFG.TEST false = live: write -> re-read verify -> delete bottom-up, 4-min budget, resume-safe), oInstallOrderMonthlyTrigger (1st 05:00). No reset function.
- Rules (her pick 12-21 "三種一起搬"): A 出貨日 older than 3 months AND 運匠已登記 TRUE; B unshipped exact twin (no+code+name+qty+amt; 蜜/BOOTH/まんだらけ/駿 no code) of an A row (bug duplicates); C no 出貨日, order older than store's first tracked order (虎 20250412, 蜜 122372755, BOOTH 88575751) AND >= 6 months old (虎/駿 by date in order no.; 蜜/BOOTH by 訂單號日曆 in script props ORD_NUMCAL_*, seeded 蜜 122225562@2026/06/17, BOOTH 83052587@2026/06/19).
- Safe with mail GAS: order mails read only 30 days (ORDER_SEARCH_DAYS 30, dedupe by col A); shipping mails fill existing rows only (unfound -> log). Shipping scripts write by row index: big deletes must not overlap runAllMailJobs (hourly).
- ARC tabs 虎穴歸檔 (A:H = 虎穴 cols) / 蜜瓜歸檔 / BOOTH歸檔 (A:G) / まんだらけ歸檔 / 駿河屋歸檔 (A:H), then 來源列號 歸檔原因 歸檔日; all text (display values). Log in 歸檔紀錄.
- 2026-12-21 live run: 虎穴 3503->351 (moved 3152: A1156 B1379 C617), 蜜瓜 174->105 (69), BOOTH 293->163 (130). Verified every archived row == pre-delete row. 虎穴's column-C filter (no criteria) disappeared during the delete.
- DOU 核對 A1 tora/melo/boothd now = VSTACK(IMPORTRANGE(ORD tab), IFERROR(IMPORTRANGE(ARC "xx歸檔!A2:F/E"), blanks)). Result back to ① 57 ② 5 (was ① 65 between delete and swap).
- DOU 登記表 T:V (SUMIF on 虎穴訂單/蜜瓜訂單/BOOTH訂單) now count live ORD rows only: old orders and the dup overcount are gone from them.
