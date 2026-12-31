/**
 * 高德地图签到（Loon）
 *
 * 功能：
 *   1. 打车「福利中心」每日签到，领取里程
 *   2. 会员成长值签到（可选，默认开启）
 *   3. 通知里附带里程余额（抓到会员卡请求后）
 *
 * 抓取方式（插件的 request/response 脚本触发）：
 *   - 打开高德地图 App → 打车 →「福利中心」，抓 sessionid / uid / adiu
 *   - 打开「我的」→ 点头像旁的会员等级小字，抓成长值相关请求
 * 凭据只保存在本机 $persistentStore，只发送给 m5.amap.com。
 *
 * 接口与活动参数参考公开抓包整理（MaYIHEI/paperclip，MIT）。
 * 活动 ID 从 activity/current/query 响应自动提取并保存在本机，
 * 换期后进一次「福利中心」即可更新；未抓到时回退到下面的写死值。
 * 福利中心签到失败不会中断成长值签到与里程余额查询，通知会汇总。
 */

"use strict";

/* ---------------- 常量 ---------------- */

const STORE_COOKIE = "amap_checkin_cookie"; // {sessionid, adiu, userId, t}
const STORE_REPLAY = "amap_checkin_replay"; // {card, calendar, growth}
const STORE_ACTIVITY = "amap_checkin_activity"; // {actID, playID, t}
const API_BASE = "https://m5.amap.com/ws/";
// 写死值仅作回退：优先使用抓取到的当期活动 ID
const ACT_ID = "5DRBxfzndQq";
const PLAY_ID = "5DRBxfFiaXN";
const CHANNEL = "amap";
const SIGN_SALT = "@oEEln6dQJK7lRfGxQjlyGthZ4loXcRHR";
const RSA_MODULUS = BigInt(
  "0xbef300cfa40f68ae05c916b6595e36c44d5a5d688955dba02eab8ebe577a254a29b2401a537ca10a2942dc680f9c679a1750167ba35683563ec811a74128e1f67820d4c9d7c9f4f00180b76e5baebcb3c8eb6ea415336bf330ee85dac5bfdb759ce2f6acd117b3f7d3825a0aa712722f9b142e33896b28ed3072f5f4dba89cd9"
);
const RSA_EXPONENT = 65537n;
const USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 " +
  "(KHTML, like Gecko) Mobile/15E148 amap/17.06.0.1365 AliApp(amap/17.06.0.1365) NetType/WiFi";

const args = typeof $argument === "object" && $argument ? $argument : {};
const OPT_GROWTH = args.growth !== false;
const OPT_NOTIFY = args.notify !== false;

/* ---------------- 基础工具 ---------------- */

function log(msg) {
  console.log("[高德签到] " + msg);
}

function notify(subtitle, body) {
  if (OPT_NOTIFY && typeof $notification !== "undefined") {
    $notification.post("高德地图签到", subtitle || "", body || "");
  }
  log((subtitle || "") + " " + (body || ""));
}

function readJSON(key) {
  try {
    const raw = $persistentStore.read(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeJSON(key, value) {
  $persistentStore.write(JSON.stringify(value), key);
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function mask(value) {
  if (!value || value.length < 10) return "***";
  return value.slice(0, 4) + "…" + value.slice(-4);
}

// 北京时间的日期部件
function beijingParts(ts) {
  const d = new Date(ts + 8 * 3600 * 1000);
  return {
    month: String(d.getUTCMonth() + 1).padStart(2, "0"),
    day: String(d.getUTCDate()).padStart(2, "0"),
  };
}

/* ---------------- 抓取：登录信息 ---------------- */

function headerValue(headers, name) {
  const wanted = name.toLowerCase();
  const parts = [];
  for (const key of Object.keys(headers || {})) {
    if (key.toLowerCase() === wanted) parts.push(headers[key]);
  }
  return parts.join("; ");
}

// 在响应 JSON 里递归找某个字段（不同版本层级可能不同）
function findField(obj, names, depth) {
  if (!obj || typeof obj !== "object" || depth > 4) return "";
  for (const name of names) {
    if (obj[name] !== undefined && obj[name] !== null && obj[name] !== "") {
      return String(obj[name]);
    }
  }
  for (const key of Object.keys(obj)) {
    const found = findField(obj[key], names, depth + 1);
    if (found) return found;
  }
  return "";
}

/* ---------------- 抓取：当期活动 ID ---------------- */

function currentActivity() {
  const saved = readJSON(STORE_ACTIVITY) || {};
  return {
    actID: saved.actID ? String(saved.actID) : ACT_ID,
    playID: saved.playID ? String(saved.playID) : PLAY_ID,
  };
}

function firstString(obj, names) {
  for (const name of names) {
    const v = obj[name];
    if (typeof v === "string" && v) return v;
    if (typeof v === "number" && v) return String(v);
  }
  return "";
}

// 递归收集 actID/playID 候选，按与每日签到的相关性打分
function collectActivityCandidates(obj, depth, inherited, out) {
  if (!obj || typeof obj !== "object" || depth > 6) return;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      collectActivityCandidates(item, depth + 1, inherited, out);
    }
    return;
  }
  const actID =
    firstString(obj, ["actID", "actId", "activityId", "activityID"]) ||
    inherited.actID;
  let playID =
    firstString(obj, ["playID", "playId", "play_id"]) || inherited.playID;
  if (!playID && typeof obj.playIDs === "string" && obj.playIDs) {
    playID = obj.playIDs.split(",")[0];
  }
  let score = 0;
  const typeText = [
    obj.playType,
    obj.playTypes,
    obj.type,
    obj.bizType,
    obj.name,
    obj.title,
    obj.playName,
  ]
    .filter((v) => typeof v === "string")
    .join(" ");
  if (/dailySign/i.test(typeText)) score += 10;
  if (/签到/.test(typeText)) score += 5;
  if (obj.signList || obj.signTerm !== undefined) score += 8;
  if (actID && playID) score += 2;
  // activity/current/query 响应只有 content.actId、无签到关键词，
  // 单边候选也保留（score 0 排最后），靠排序优先成对/高分候选
  if (actID || playID) {
    out.push({ actID: actID, playID: playID, score: score });
  }
  const next = { actID: actID, playID: playID };
  for (const key of Object.keys(obj)) {
    collectActivityCandidates(obj[key], depth + 1, next, out);
  }
}

// 只记录字段名结构（不记录值），字段未知时供排查
function structureKeys(obj, depth) {
  if (!obj || typeof obj !== "object" || depth > 3) return null;
  if (Array.isArray(obj)) {
    return obj.length ? [structureKeys(obj[0], depth + 1)] : [];
  }
  const out = {};
  for (const key of Object.keys(obj).slice(0, 40)) {
    const v = obj[key];
    out[key] =
      v && typeof v === "object"
        ? structureKeys(v, depth + 1)
        : typeof v === "string"
          ? "string(" + v.length + ")"
          : typeof v;
  }
  return out;
}

function captureActivity(body) {
  // 先看请求 URL/Body 里有没有明文 actID/playID
  const rawRequest =
    (($request && $request.url) || "") +
    "&" +
    (typeof $request.body === "string" ? $request.body : "");
  const fromRequest = (name) => {
    const m =
      rawRequest.match(
        new RegExp("[?&]" + name + "=([A-Za-z0-9_-]{6,})", "i")
      ) ||
      rawRequest.match(
        new RegExp('"' + name + '"\\s*:\\s*"([A-Za-z0-9_-]{6,})"', "i")
      );
    return m ? decodeURIComponent(m[1]) : "";
  };
  let actID = fromRequest("actID");
  let playID = fromRequest("playID");

  // car-place/show 响应：data.playMap.dailySign 里是当期每日签到玩法
  const daily =
    body && body.data && body.data.playMap && body.data.playMap.dailySign;
  if (daily && typeof daily === "object") {
    playID =
      playID || firstString(daily, ["playID", "playId", "id"]);
    actID =
      actID ||
      firstString(body.data, ["actID", "actId", "activityId"]) ||
      firstString(daily, ["actID", "actId", "activityId"]);
  }

  const isShow = /\/car-place\/show/i.test(($request && $request.url) || "");
  if (isShow && !daily) {
    // show 响应里没有 dailySign 玩法时不保存任何 ID：
    // 此前抓到的活动/玩法对不上每日签到，查询返回空 playMap。
    const playMap =
      body && body.data && body.data.playMap ? body.data.playMap : null;
    writeJSON("amap_checkin_activity_debug", {
      t: Date.now(),
      stage: "capture-show-no-daily",
      playMapKeys: playMap ? Object.keys(playMap) : null,
      dataKeys: body && body.data ? Object.keys(body.data) : null,
      actName: body && body.data ? body.data.actName : null,
    });
    log("show 响应无 dailySign，未更新活动 ID，已记录结构");
    return;
  }
  if ((!actID || !playID) && body && typeof body === "object") {
    const candidates = [];
    collectActivityCandidates(body, 0, { actID: "", playID: "" }, candidates);
    candidates.sort((a, b) => b.score - a.score);
    // 只接受与每日签到明确相关的成对候选，避免抓到抽奖等其他玩法
    const best = candidates.find((c) => c.actID && c.playID && c.score >= 10);
    if (best) {
      actID = actID || best.actID;
      playID = playID || best.playID;
    } else if (!isShow) {
      // activity/current/query 只有 actId：只更新活动，玩法待签到时发现
      const withAct = candidates.find((c) => c.actID);
      actID = actID || (withAct && withAct.actID) || "";
    }
  }

  if (!actID && !playID) {
    const prevDebug = readJSON("amap_checkin_activity_debug");
    const debug = {
      t: Date.now(),
      hasActID: false,
      hasPlayID: false,
      url: (($request && $request.url) || "").split("?")[0],
      structure: structureKeys(body, 0),
    };
    writeJSON("amap_checkin_activity_debug", debug);
    log("活动 ID 未抓到（已记录字段结构）：" + JSON.stringify(debug));
    if (!prevDebug || Date.now() - (prevDebug.t || 0) > 10 * 60 * 1000) {
      notify("⚠️ 活动 ID 没抓到", "福利中心响应里没有可用的活动 ID，已记录字段结构待排查");
    }
    return;
  }
  const prev = readJSON(STORE_ACTIVITY) || {};
  const next = {
    actID: actID || prev.actID || "",
    // 活动换了就清掉旧玩法，避免新活动配旧 playID 查询为空
    playID: playID || (actID && actID !== prev.actID ? "" : prev.playID || ""),
    t: Date.now(),
  };
  if (prev.actID === next.actID && prev.playID === next.playID) {
    log("活动 ID 未变化");
    return;
  }
  writeJSON(STORE_ACTIVITY, next);
  log("已保存当期活动 ID（playID " + (next.playID ? "已抓到" : "待签到时发现") + "）");
  notify("✅ 活动 ID 已更新", "福利中心当期活动已抓取，之后自动签到");
}

function captureCookie() {
  const headers = $request.headers || {};
  let sessionid = headerValue(headers, "sessionid");
  if (!sessionid) {
    const m = headerValue(headers, "cookie").match(/(?:^|[;,\s])sessionid=([^;,\s]+)/);
    sessionid = m ? m[1] : "";
  }
  const rawBody = typeof $response.body === "string" ? $response.body : "";
  const body = parseJSON(rawBody);
  // 无论登录信息是否变化，都尝试提取当期活动 ID
  try {
    captureActivity(body);
  } catch (e) {
    log("抓取活动 ID 异常：" + e);
  }
  // car-place/show 只用于提取当期活动 ID/玩法 ID，不抓登录信息
  if (/\/car-place\/show/i.test(($request && $request.url) || "")) return;
  const userId = findField(body, ["uid", "userId", "user_id"], 0);
  const adiu = findField(body, ["adiu", "diu"], 0);
  if (!sessionid) {
    sessionid = findField(body, ["sessionid", "sessionId"], 0);
  }
  if (!sessionid) {
    // 活动查询没带 sessionid 时，借用会员页请求里抓到的
    const saved = readJSON(STORE_REPLAY) || {};
    for (const key of Object.keys(saved)) {
      const value = headerValue(saved[key].headers || {}, "sessionid");
      if (value) {
        sessionid = value;
        break;
      }
    }
  }
  if (!sessionid || !userId || !adiu) {
    // 只记录结构（字段名），不记录任何值，方便排查版本差异
    const debug = {
      t: Date.now(),
      hasSession: !!sessionid,
      hasUserId: !!userId,
      hasAdiu: !!adiu,
      bodyLen: rawBody.length,
      topKeys: body && typeof body === "object" ? Object.keys(body) : [],
      contentKeys:
        body && body.content && typeof body.content === "object"
          ? Object.keys(body.content)
          : [],
      dataKeys:
        body && body.data && typeof body.data === "object"
          ? Object.keys(body.data)
          : [],
      code: body && body.code !== undefined ? String(body.code) : "",
    };
    const prevDebug = readJSON("amap_checkin_debug");
    writeJSON("amap_checkin_debug", debug);
    log("抓取未齐全：" + JSON.stringify(debug));
    if (!prevDebug || Date.now() - (prevDebug.t || 0) > 10 * 60 * 1000) {
      notify(
        "⚠️ 登录信息没抓全",
        "福利中心页面已触发抓取，但缺少" +
          [!sessionid && "sessionid", !userId && "uid", !adiu && "adiu"]
            .filter(Boolean)
            .join("/") +
          "，已记录结构待排查"
      );
    }
    return;
  }
  const next = {
    sessionid: sessionid,
    adiu: adiu,
    userId: userId,
    t: Date.now(),
  };
  const prev = readJSON(STORE_COOKIE);
  if (prev && prev.sessionid === next.sessionid && prev.userId === next.userId) {
    log("登录信息未变化");
    return;
  }
  writeJSON(STORE_COOKIE, next);
  notify("✅ 登录信息已抓取", "sessionid " + mask(sessionid) + "，之后每天自动签到");
}

/* ---------------- 抓取：可重放请求 ---------------- */

// 这几个接口的请求参数由 App 生成、脚本无法自行构造，
// 因此保存 App 发出的原请求，签到时原样重发；进对应页面即可刷新。
const REPLAY_RULES = [
  { key: "card", label: "里程余额", re: /\/vip\/marketing-center\/member-card/ },
  { key: "calendar", label: "成长值签到", re: /\/user\/mileage\/signin\/calendar/ },
  { key: "growth", label: "成长值签到", re: /\/member\/growth-value\/auto\/receive/ },
];

function captureReplay() {
  const rule = REPLAY_RULES.find((r) => r.re.test($request.url));
  if (!rule) return;
  const headers = {};
  for (const key of Object.keys($request.headers || {})) {
    if (/^(host|content-length|connection|accept-encoding)$/i.test(key)) continue;
    headers[key] = $request.headers[key];
  }
  const all = readJSON(STORE_REPLAY) || {};
  const isFirstOfKind = !REPLAY_RULES.some(
    (r) => r.label === rule.label && all[r.key]
  );
  all[rule.key] = {
    url: $request.url,
    method: ($request.method || "POST").toUpperCase(),
    headers: headers,
    body: $request.body || "",
    t: Date.now(),
  };
  writeJSON(STORE_REPLAY, all);
  log("已保存" + rule.label + "请求");
  if (isFirstOfKind) notify("✅ 已抓取" + rule.label, "之后每天自动处理");
}

function replay(saved) {
  return new Promise((resolve) => {
    const send = saved.method === "GET" ? $httpClient.get : $httpClient.post;
    send(
      { url: saved.url, headers: saved.headers, body: saved.body },
      (err, resp, data) => {
        if (err) {
          log("重放请求失败：" + err);
          return resolve(null);
        }
        resolve(parseJSON(data || ""));
      }
    );
  });
}

/* ---------------- 打车福利中心接口 ---------------- */

// 参数按 key 字母序拼成 a=b&c=d 后整体加密（与 H5 页面一致）
function sortedForm(obj) {
  return Object.keys(obj)
    .sort()
    .map((k) => k + "=" + obj[k])
    .join("&");
}

function randomKey() {
  const chars = "ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678";
  let out = "";
  for (let i = 0; i < 16; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function dacheApi(cookie, path, extra) {
  const key = randomKey();
  const sign = md5Hex(CHANNEL + SIGN_SALT).toUpperCase();
  const query = sortedForm({
    adiu: cookie.adiu,
    env: "prod",
    in: encodeURIComponent(xxteaEncrypt(sortedForm({ channel: CHANNEL, sign: sign }), key)),
    node: "Amap",
    xck: encodeURIComponent(rsaEncrypt(key)),
    xck_channel: "default",
  });
  const payload = Object.assign({}, extra, {
    actID: currentActivity().actID,
    adCode: "",
    adiu: cookie.adiu,
    bizVersion: "080700",
    channel: CHANNEL,
    diu: cookie.adiu,
    dip: "20020",
    eId: "",
    enterprise: "0",
    h5version: "8.87.10",
    idfa: cookie.adiu,
    imei: cookie.adiu,
    node: "Amap",
    platform: "ios",
    sign: sign,
    tid: cookie.adiu,
    ts: Date.now(),
    uid: cookie.userId,
    userId: cookie.userId,
  });
  const request = {
    url: API_BASE + path + "?" + query,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
      sessionid: cookie.sessionid,
      Cookie: "sessionid=" + cookie.sessionid,
      Origin: "https://dache.amap.com",
      Referer: "https://dache.amap.com/",
    },
    body: "in=" + encodeURIComponent(xxteaEncrypt(sortedForm(payload), key)),
  };
  return new Promise((resolve) => {
    $httpClient.post(request, (err, resp, data) => {
      if (err) {
        log(path + " 请求失败：" + err);
        return resolve(null);
      }
      const json = parseJSON(data || "");
      if (!json) log(path + " 响应不是 JSON，HTTP " + (resp && resp.status));
      resolve(json);
    });
  });
}

function isAuthFailure(json) {
  return json && String(json.code) === "14"; // Not login.
}

/* ---------------- 签到主流程 ---------------- */

async function checkin() {
  const lines = [];
  let partial = false;
  let gained = 0;

  // 1) 福利中心每日签到：失败只记录，不中断后续成长值/里程
  try {
    const cookie = readJSON(STORE_COOKIE);
    if (!cookie || !cookie.sessionid) {
      partial = true;
      lines.push(
        "每日签到：还没有登录信息，打开高德 → 打车 →「福利中心」抓取"
      );
    } else {
      const activity = currentActivity();
      const show = await dacheApi(cookie, "car-place/show", {
        playIDs: activity.playID,
        playTypes: "dailySign",
      });
      if (!show) {
        partial = true;
        lines.push("每日签到：查询无响应，网络可能不通");
      } else if (String(show.code) !== "1") {
        partial = true;
        lines.push(
          isAuthFailure(show)
            ? "每日签到：登录已失效，重新打开高德 → 打车 →「福利中心」抓取"
            : "每日签到：查询失败 " + (show.message || "code=" + show.code)
        );
      } else {
        let daily =
          show.data && show.data.playMap && show.data.playMap.dailySign;
        const parts = beijingParts(Date.now());
        const todayText = parts.month + "月" + parts.day + "日";
        let today =
          daily &&
          (daily.signList || []).find((item) => item.date === todayText);
        if (!daily || !today) {
          // 活动换期后 playID 可能已变：不带 playIDs 再查一次自动发现
          const retry = await dacheApi(cookie, "car-place/show", {
            playIDs: "",
            playTypes: "dailySign",
          });
          const retryDaily =
            retry &&
            String(retry.code) === "1" &&
            retry.data &&
            retry.data.playMap &&
            retry.data.playMap.dailySign;
          const retryToday =
            retryDaily &&
            (retryDaily.signList || []).find(
              (item) => item.date === todayText
            );
          writeJSON("amap_checkin_activity_debug", {
            t: Date.now(),
            stage: "show-retry",
            actName: show.data && show.data.actName,
            startTime: show.data && show.data.startTime,
            endTime: show.data && show.data.endTime,
            result: show.data && show.data.result,
            showKeys: structureKeys(show.data, 2),
            retryCode: retry && retry.code,
            retryKeys: structureKeys(retry && retry.data, 2),
          });
          if (retryDaily && retryToday) {
            daily = retryDaily;
            today = retryToday;
            const foundPlayID =
              firstString(daily, ["playID", "playId", "id"]) || "";
            if (foundPlayID && foundPlayID !== activity.playID) {
              activity.playID = foundPlayID;
              const savedAct = readJSON(STORE_ACTIVITY) || {};
              writeJSON(STORE_ACTIVITY, {
                actID: savedAct.actID || activity.actID,
                playID: foundPlayID,
                t: Date.now(),
              });
              log("已自动发现当期 playID 并保存");
            }
          }
        }
        if (!daily || !today) {
          partial = true;
          lines.push(
            "福利中心每日签到：没找到今日签到，活动可能已换期，进一次打车「福利中心」刷新活动 ID"
          );
        } else if (today.isSign === 1) {
          lines.push("福利中心每日签到：今日已签");
          if (daily.continuousDays) {
            lines[lines.length - 1] += "（连签 " + daily.continuousDays + " 天）";
          }
        } else {
          const result = await dacheApi(
            cookie,
            "alice/activity/daily_sign/do_sign",
            {
              div: "",
              playID: activity.playID,
              signDay: today.day,
              signTerm: daily.signTerm,
              signType: "1",
            }
          );
          if (
            result &&
            String(result.code) === "1" &&
            result.data &&
            result.data.signResult === 1
          ) {
            gained = (result.data.award && result.data.award.amount) || 0;
            lines.push("福利中心每日签到：+" + gained + " 里程");
            const continuousDays =
              result.data.continuousDays || daily.continuousDays;
            if (continuousDays) {
              lines[lines.length - 1] += "（连签 " + continuousDays + " 天）";
            }
          } else {
            partial = true;
            const why = !result
              ? "无响应"
              : isAuthFailure(result)
                ? "登录已失效，请重新抓取"
                : result.message || "code=" + result.code;
            lines.push("每日签到：签到失败 " + why);
          }
        }
      }
    }
  } catch (e) {
    partial = true;
    lines.push("每日签到：运行异常 " + String(e).slice(0, 100));
  }

  const saved = readJSON(STORE_REPLAY) || {};

  // 2) 会员成长值：先看签到日历确认今日状态，再领取
  if (OPT_GROWTH) {
    try {
      if (saved.calendar || saved.growth) {
        const calendar = saved.calendar ? await replay(saved.calendar) : null;
        const growth = saved.growth ? await replay(saved.growth) : null;
        const calData =
          calendar && String(calendar.code) === "1" ? calendar.data : null;
        const growthValue =
          growth && String(growth.code) === "1" && growth.data
            ? growth.data.growth_value || 0
            : null;
        if (calData && calData.today_signed && growthValue !== null) {
          lines.push(
            "会员成长值签到：已签（连签 " +
              calData.continuity_days +
              " 天）" +
              (growthValue ? "，领取 +" + growthValue : "")
          );
        } else {
          partial = true;
          lines.push(
            "会员成长值签到：没完成，打开「我的」点头像旁的会员等级刷新抓取"
          );
        }
      } else {
        lines.push("会员成长值签到：未抓取，打开「我的」点头像旁的会员等级即可");
      }
    } catch (e) {
      partial = true;
      lines.push("成长值：运行异常 " + String(e).slice(0, 100));
    }
  }

  // 3) 里程余额
  if (saved.card) {
    try {
      const card = await replay(saved.card);
      const cardData = card && String(card.code) === "1" ? card.data : null;
      if (cardData) {
        lines.push(
          (cardData.memberTitle || "会员") + " · 里程余额 " + cardData.mileage
        );
      } else {
        partial = true;
        lines.push("里程余额：请求已过期，进一次打车「福利中心」刷新");
      }
    } catch (e) {
      partial = true;
      lines.push("里程余额：运行异常 " + String(e).slice(0, 100));
    }
  }

  notify(
    partial ? "⚠️ 部分没完成" : gained ? "✅ 签到成功" : "✨ 今日已签到",
    lines.join("\n")
  );
}

/* ---------------- 加密：MD5 / XXTEA / RSA ---------------- */

function utf8Bytes(str) {
  const encoded = unescape(encodeURIComponent(str));
  const bytes = [];
  for (let i = 0; i < encoded.length; i++) bytes.push(encoded.charCodeAt(i));
  return bytes;
}

const B64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64Encode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_CHARS[a >> 2];
    out += B64_CHARS[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64_CHARS[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? B64_CHARS[c & 63] : "=";
  }
  return out;
}

// 与高德 H5 页面一致的 XXTEA 变体：
// 明文与密钥末尾各补一个 0 字节，字节打包时用「补齐字节数」填充。
function packWords(bytes) {
  const pad = 4 - (bytes.length % 4);
  const words = [];
  const wordCount = Math.floor(bytes.length / 4) + 1;
  for (let i = 0; i < wordCount; i++) {
    words[i] = (pad | (pad << 8) | (pad << 16) | (pad << 24)) >>> 0;
  }
  for (let i = 0; i < bytes.length; i++) {
    const shift = (i & 3) << 3;
    words[i >> 2] =
      ((words[i >> 2] & ~(255 << shift)) | (bytes[i] << shift)) >>> 0;
  }
  return words;
}

function xxteaEncrypt(text, key) {
  const v = packWords(utf8Bytes(text).concat(0));
  const keyBytes = utf8Bytes(key).concat(0);
  while (keyBytes.length < 16) keyBytes.push(0);
  const k = packWords(keyBytes);
  const n = v.length;
  const DELTA = 0x9e3779b9;
  let sum = 0;
  let z = v[n - 1];
  const rounds = Math.floor(6 + 52 / n);
  for (let round = 0; round < rounds; round++) {
    sum = (sum + DELTA) >>> 0;
    const e = (sum >>> 2) & 3;
    for (let p = 0; p < n; p++) {
      const y = v[(p + 1) % n];
      const mx =
        ((((z >>> 5) ^ (y << 2)) + ((y >>> 3) ^ (z << 4))) ^
          ((sum ^ y) + (k[(p & 3) ^ e] ^ z))) >>>
        0;
      z = v[p] = (v[p] + mx) >>> 0;
    }
  }
  const out = [];
  for (let i = 0; i < n * 4; i++) {
    out.push((v[i >> 2] >>> ((i & 3) << 3)) & 255);
  }
  return base64Encode(out);
}

// RSA-1024 公钥加密，PKCS#1 v1.5 填充
function rsaEncrypt(message) {
  const size = 128;
  const msg = utf8Bytes(message);
  const block = [0x00, 0x02];
  while (block.length < size - msg.length - 1) {
    block.push(1 + Math.floor(Math.random() * 255));
  }
  block.push(0x00);
  for (const b of msg) block.push(b);

  let value = 0n;
  for (const b of block) value = (value << 8n) | BigInt(b);
  let result = 1n;
  let base = value % RSA_MODULUS;
  let exponent = RSA_EXPONENT;
  while (exponent > 0n) {
    if (exponent & 1n) result = (result * base) % RSA_MODULUS;
    exponent >>= 1n;
    base = (base * base) % RSA_MODULUS;
  }
  const hex = result.toString(16).padStart(size * 2, "0");
  const out = [];
  for (let i = 0; i < size; i++) {
    out.push(parseInt(hex.slice(i * 2, i * 2 + 2), 16));
  }
  return base64Encode(out);
}

function md5Hex(str) {
  const shifts = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const rotate = (x, c) => (x << c) | (x >>> (32 - c));
  const bytes = utf8Bytes(str);
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) {
    bytes.push(Math.floor(bitLength / Math.pow(2, 8 * i)) & 0xff);
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < bytes.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      words[i] =
        bytes[j] |
        (bytes[j + 1] << 8) |
        (bytes[j + 2] << 16) |
        (bytes[j + 3] << 24);
    }
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const k = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
      f = (f + a + k + words[g]) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotate(f, shifts[i])) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const hexLE = (x) => {
    let out = "";
    for (let i = 0; i < 4; i++) {
      out += ((x >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
    }
    return out;
  };
  return hexLE(a0) + hexLE(b0) + hexLE(c0) + hexLE(d0);
}

/* ---------------- 入口 ---------------- */

if (typeof $done !== "undefined") {
  if (typeof $response !== "undefined") {
    try {
      captureCookie();
    } catch (e) {
      log("抓取登录信息异常：" + e);
    }
    $done({});
  } else if (typeof $request !== "undefined") {
    try {
      captureReplay();
    } catch (e) {
      log("抓取请求异常：" + e);
    }
    $done({});
  } else {
    checkin()
      .catch((e) => notify("❌ 运行异常", String(e).slice(0, 200)))
      .finally(() => $done());
  }
}

// 供本地测试引用（Loon 环境无 module，不影响运行）
if (typeof module !== "undefined" && module.exports) {
  module.exports = { md5Hex, xxteaEncrypt, rsaEncrypt, sortedForm };
}
