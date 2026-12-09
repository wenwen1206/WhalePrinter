// ※ 跟 ToranoanaShipping.gs、MelonShipping.gs 放在同一個 GAS 專案（會用到那兩個檔案裡的共用函式和設定）。
//   用時間觸發每小時跑 checkBoothShipping。

// ===== BOOTH 出貨追蹤 =====
// 抓 BOOTH 的出貨信 → 依「注文番号＋品名」在 BOOTH 表填 E 出貨日、F 追蹤號碼，
// 再到本子資訊用書名（＋店名）找 BOOTH 的那幾列填「出貨日」（BOOTH 的信沒有商品編號，只能比書名）
var BOOTH_SHIP_LABEL = "BOOTH出貨已處理";
var BOOTH_SHIP_COL = 5;   // BOOTH 表 E：出貨日
var BOOTH_TRACK_COL = 6;  // BOOTH 表 F：追蹤號碼

// 三種出貨信，內文格式都一樣：
var BOOTH_SHIP_SUBJECTS = [
  "商品を発送しました [BOOTH]",                              // BOOTH 倉庫寄出（有追蹤號碼）
  "ご注文の商品が発送されました [BOOTH]",                      // 店家自己寄（沒有追蹤號碼）
  "ご注文の商品がヤマト運輸にて発送を開始いたしました [BOOTH]"   // 店家用黑貓寄的第二封：只補追蹤號碼，出貨日不動
];

// 從出貨信內文拆出每張單：{ num, shop, shopHost, items:[{name, qty}] }，以及追蹤號碼
function parseBoothShipMail(body) {
  var m, tracks = [], heads = [], shops = [], hosts = [];
  var trackRe = /\[伝票番号\]\s*([0-9-]+)/g;
  while ((m = trackRe.exec(body)) !== null) tracks.push(m[1]);
  var shopRe = /\[ショップ名\]\s*([^\n]+)/g;
  while ((m = shopRe.exec(body)) !== null) shops.push({ at: m.index, v: m[1].trim() });
  var hostRe = /\[ショップURL\]\s*https?:\/\/([^\/\s]+)/g;
  while ((m = hostRe.exec(body)) !== null) hosts.push({ at: m.index, v: m[1].trim() });
  var headRe = /\[注文番号\]\s*(\d+)/g;
  while ((m = headRe.exec(body)) !== null) heads.push({ num: m[1], at: m.index });

  function lastBefore(list, at) {
    var v = "";
    list.forEach(function (x) { if (x.at < at) v = x.v; });
    return v;
  }

  var orders = heads.map(function (h, k) {
    var part = body.slice(h.at, k + 1 < heads.length ? heads[k + 1].at : body.length);
    var items = [];
    var detail = part.match(/\[発送詳細\][^\n]*\n([\s\S]*?)(?=\n[ \t　]*\n|\n\+|$)/);
    if (detail) {
      detail[1].split("\n").forEach(function (line) {
        var it = line.trim().match(/^(.+)\s+[xｘ×]\s*(\d+)\s*点$/);
        if (it) items.push({ name: it[1].trim(), qty: Number(it[2]) });
      });
    }
    return { num: h.num, shop: lastBefore(shops, h.at), shopHost: lastBefore(hosts, h.at), items: items };
  });
  return { orders: orders, track: tracks.join("、") };
}

// 在同一張單的列裡挑品名最像的那列；品名對不太上、但只剩一列又只寄一樣時，就是它。找不到回傳 -1
function pickBoothRow(list, name, itemCount) {
  var wants = nameKeys(name), best = -1, bestScore = 0;
  list.forEach(function (p, k) {
    var score = 0;
    p.keys.forEach(function (h) { wants.forEach(function (w) { score = Math.max(score, nameScore(h, w)); }); });
    if (score > bestScore) { best = k; bestScore = score; }
  });
  if (best < 0 && list.length === 1 && itemCount === 1) best = 0;
  return best;
}

function checkBoothShipping() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BOOTH");
    if (!sheet || sheet.getLastRow() === 0) return;

    // 防摺疊：用信件 ID 記住處理過的信（newShipMessages 在 ToranoanaShipping.gs）
    // 三種主旨都抓，再照收信時間排好：先處理「已寄出」，之後的黑貓信才補追蹤號碼
    var mails = [], seenId = {};
    BOOTH_SHIP_SUBJECTS.forEach(function (subject) {
      newShipMessages(subject, "boothShipDone").forEach(function (x) {
        if (!seenId[x.msg.getId()]) { seenId[x.msg.getId()] = true; mails.push(x); }
      });
    });
    if (!mails.length) return;
    mails.sort(function (a, b) { return a.msg.getDate() - b.msg.getDate(); });
    var label = GmailApp.getUserLabelByName(BOOTH_SHIP_LABEL) || GmailApp.createLabel(BOOTH_SHIP_LABEL);

    // BOOTH 表：注文番号 → 還沒標出貨的列 / 已出貨但還沒有追蹤號碼的列
    var data = sheet.getRange(1, 1, sheet.getLastRow(), BOOTH_TRACK_COL).getValues();
    var pending = {}, noTrack = {}, knownOrder = {};
    data.forEach(function (r, i) {
      if (!r[0]) return;
      var num = String(r[0]).trim();
      knownOrder[num] = true;
      var p = { row: i + 1, keys: nameKeys(r[1]) };
      if (!r[BOOTH_SHIP_COL - 1]) (pending[num] = pending[num] || []).push(p);
      else if (!r[BOOTH_TRACK_COL - 1]) (noTrack[num] = noTrack[num] || []).push(p);
    });

    var tz = Session.getScriptTimeZone();
    var shipped = [], missing = [], tracked = 0;
    mails.forEach(function (x) {
      var mail = parseBoothShipMail(x.msg.getPlainBody());
      var date = Utilities.formatDate(x.msg.getDate(), tz, "yyyy/MM/dd");
      mail.orders.forEach(function (o) {
        var list = pending[o.num] = pending[o.num] || [];
        var waiting = noTrack[o.num] = noTrack[o.num] || [];
        o.items.forEach(function (it) {
          // ① 還沒出貨的列 → 填出貨日＋追蹤號碼
          var k = pickBoothRow(list, it.name, o.items.length);
          if (k >= 0) {
            var p = list.splice(k, 1)[0];
            sheet.getRange(p.row, BOOTH_SHIP_COL, 1, 2).setValues([[date, mail.track]]);
            if (!mail.track) waiting.push(p); // 自家寄的：之後黑貓信來了再補號碼
            shipped.push({ name: it.name, date: date, shop: o.shop, shopHost: o.shopHost });
            return;
          }
          // ② 已經出貨、只差追蹤號碼的列（黑貓的第二封信）→ 只補號碼，出貨日不動
          if (mail.track) {
            k = pickBoothRow(waiting, it.name, o.items.length);
            if (k >= 0) {
              sheet.getRange(waiting.splice(k, 1)[0].row, BOOTH_TRACK_COL).setValue(mail.track);
              tracked++;
              return;
            }
          }
          if (!knownOrder[o.num] || list.length) missing.push(o.num + " " + it.name);
          // 其他：這張單都處理完了 → 不用報
        });
      });
    });

    var notFound = markBookShippedByName(shipped, /booth\.pm/); // 在 MelonShipping.gs
    rememberShipMessages("boothShipDone", mails, label);      // 寫完才記成處理過
    Logger.log("出貨信 " + mails.length + " 封：BOOTH 表標了 " + shipped.length + " 本、補了 " + tracked + " 本追蹤號碼，本子資訊標了 " + (shipped.length - notFound.length) + " 列");
    if (missing.length) Logger.log("BOOTH 表裡找不到（可能下單信沒抓到）：\n" + missing.join("\n"));
    if (notFound.length) Logger.log("本子資訊對不到書名（請手動填出貨日）：\n" + notFound.join("\n"));
  } finally {
    lock.releaseLock();
  }
}
