// ※ 放在「下單信／出貨追蹤」那個 GAS 專案裡。
//   觸發條件只要設這一個：runAllMailJobs，每小時跑一次（原本那 8 個觸發條件可以刪掉）。

// ===== 總開關：依序跑全部的下單信、出貨信 =====
// 先跑下單信再跑出貨信，這樣同一小時內「剛下單又剛出貨」的書也對得到。
// 每一家都包起來：一家出錯不會擋到下一家；全部跑完後如果有出錯，
// 最後會丟出一個錯誤，讓 GAS 寄「觸發條件執行失敗」的通知信給你。
var MAIL_JOBS = [
  "processToranoanaOrders",
  "processMelonOrders",
  "processBoothOrders",
  "processMandarakeOrders",
  "checkToranoanaShipping",
  "checkMelonShipping",
  "checkBoothShipping",
  "checkMandarakeShipping"
];
var RUN_ALL_TIME_LIMIT_MS = 5 * 60 * 1000; // GAS 一次最多跑 6 分鐘，留 1 分鐘緩衝

function runAllMailJobs() {
  var start = Date.now();
  var root = globalThis; // 同一個專案裡所有檔案的函式都在這裡找得到
  var failed = [];

  MAIL_JOBS.forEach(function (name) {
    if (Date.now() - start > RUN_ALL_TIME_LIMIT_MS) {
      Logger.log("⏰ 時間快到了，" + name + " 留到下一輪");
      return;
    }
    var fn = root[name];
    if (typeof fn !== "function") {
      Logger.log("⚠ 找不到 " + name + "（那個檔案還沒貼進來？）先跳過");
      return;
    }
    var t = Date.now();
    try {
      fn();
      Logger.log("✓ " + name + "（" + Math.round((Date.now() - t) / 1000) + " 秒）");
    } catch (e) {
      failed.push(name + "：" + (e && e.message ? e.message : e));
      Logger.log("✗ " + name + " 出錯：" + (e && e.stack ? e.stack : e));
    }
  });

  if (failed.length) throw new Error("有 " + failed.length + " 個出錯：\n" + failed.join("\n"));
}
