// 美团每日领券（自有版）：首次手动领存请求，每天 8:30 重放，通知报领券结果
// 凭证 key 与上游 Xiang-0925 版一致（meituan_coupon_req），换装不用重新抓包
var KEY = "meituan_coupon_req";

function pick(obj, names) {
  if (!obj || typeof obj !== "object") return undefined;
  for (var i = 0; i < names.length; i++) {
    if (obj[names[i]] !== undefined && obj[names[i]] !== null && obj[names[i]] !== "") return obj[names[i]];
  }
  return undefined;
}

// 递归找券面额/名称类字段（响应结构无公开文档，通用提取，找不到就兜底摘要）
function findCouponFields(obj, out, depth) {
  if (!obj || typeof obj !== "object" || depth > 4) return;
  var amountKeys = ["couponAmount", "amount", "discountAmount", "faceValue", "couponValue", "value", "money"];
  var nameKeys = ["couponName", "couponTitle", "title", "name", "couponDesc", "desc"];
  var a = pick(obj, amountKeys), n = pick(obj, nameKeys);
  if (a !== undefined && out.amount === undefined && (typeof a === "number" || /^[0-9.]+$/.test(String(a)))) out.amount = a;
  if (n !== undefined && out.name === undefined && typeof n === "string" && n.length <= 40) out.name = n;
  Object.keys(obj).forEach(function (k) { findCouponFields(obj[k], out, depth + 1); });
}

function summarize(data) {
  var text = String(data || "");
  var json = null;
  try { json = JSON.parse(text); } catch (e) {}
  if (!json || typeof json !== "object") return { ok: false, title: "结果未知", body: text.slice(0, 120) || "响应为空" };
  var code = pick(json, ["code", "status", "ret", "errno"]);
  var msg = pick(json, ["msg", "message", "errMsg", "errorMsg", "tips", "desc"]);
  var success = json.success === true || code === 0 || code === "0" || code === 200 || code === "200";
  var fields = {};
  findCouponFields(json.data !== undefined ? json.data : json, fields, 0);
  var parts = [];
  if (fields.name) parts.push(fields.name);
  if (fields.amount !== undefined) parts.push("面额 " + fields.amount + " 元");
  if (msg) parts.push(String(msg));
  if (code !== undefined) parts.push("code=" + code);
  if (!parts.length) parts.push(text.slice(0, 120));
  // 2027-01-01 实测：今早已领成功后重复 drawCoupon，服务端 msg 为「活动火爆」类文案，
  // 属今日已领/限流提示而非真失败，按已领报并如实带上 msg。
  var msgText = String(msg || "");
  var hardFail = /未登录|登录失效|登录过期|凭证|token|活动已结束|活动结束|已结束|不存在|参数错误|风控|验证码|验证失败/i.test(msgText);
  var already = !hardFail && /活动火爆|已领取|已领|已经领取|重复|明日再来|明天再来|今日已|already|claimed/i.test(msgText);
  return {
    ok: success,
    title: success ? (already ? "今日已领" : "领券成功") : (already ? "今日已领" : "领券失败"),
    body: parts.join(" · ")
  };
}

if (typeof $request !== "undefined" && $request && $request.url) {
  var h = {}, src = $request.headers || {};
  Object.keys(src).forEach(function (k) { if (k[0] !== ":") h[k] = src[k]; });
  $persistentStore.write(JSON.stringify({ url: $request.url, headers: h, body: $request.body || "" }), KEY);
  $notification.post("美团领券", "请求已保存", "每天 8:30 自动领券");
  $done({});
} else {
  var raw = $persistentStore.read(KEY);
  if (!raw) {
    $notification.post("美团领券", "还没存请求", "先在美团主 App 手动领一次（我的→会员中心→普通会员权益→每日领券）");
    $done();
  } else {
    var r = null;
    try { r = JSON.parse(raw); } catch (e) {}
    if (!r || !r.url) {
      $notification.post("美团领券", "存的请求损坏", "先在美团主 App 手动领一次重新保存（我的→会员中心→普通会员权益→每日领券）");
      $done();
      return;
    }
    $httpClient.post({ url: r.url, headers: r.headers, body: r.body, timeout: 15000, node: "DIRECT" }, function (e, resp, data) {
      if (e) {
        $notification.post("美团领券", "领券失败", "网络错误：" + String(e));
      } else {
        var s = summarize(data);
        $notification.post("美团领券", s.title + "（HTTP " + (resp ? resp.status : "?") + "）", s.body);
      }
      $done();
    });
  }
}
