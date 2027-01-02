/*
 * 淘宝闪购/饿了么「幸运星」Loon 双模式脚本
 * 模式1 http-response：捕获 Cookie + x-umt/x-utdid/x-ele-ua，只存手机本地持久化，不回传、不打日志原文
 * 模式2 cron：幸运星签到 + 任务巡检(pageview/trigger) + 领奖 + 通知
 * 跳过：下单/邀请/付费类任务；夺宝抽奖与自动兑换未实现(默认关且无开关)
 * 接口与字段依据公开上游 shangou_daily.js v1.7 审查后重写，未实测前不保证可用
 */
const $ = new Env("淘宝幸运星");
const K = { cookie: "luckystar_cookie", device: "luckystar_device", meta: "luckystar_meta", copyId: "luckystar_copyid" };
const GATEWAY = "https://waimai-guide.ele.me";
const APP_KEY = "12574478", JSV = "2.7.5";
const PRIME_API = "mtop.alsc.user.session.ele.check";
const LUCKY = {
  bizScene: "interact_center", pageVersion: "1.4.34", fallbackCollectionId: "3112",
  home: "mtop.alsc.interact.et.interact.center.homepage",
  signInReceive: "mtop.alsc.interact.playapp.signin.component.signinandreceive",
  signInOnly: "mtop.alsc.interact.playapp.signin.component.recordsignin",
  signQuery: "mtop.alsc.interact.playapp.signin.component.querysignin",
};
const TASK = {
  query: "mtop.ele.biz.growth.task.core.querytask",
  pageview: "mtop.ele.biz.growth.task.event.pageview",
  trigger: "mtop.ele.biz.growth.task.event.trigger",
  prize: "mtop.ele.biz.growth.task.core.receiveprize",
};
const ASAC = { SIGNIN: "alsc3Lhy681SA5TT4iLHgL3", PRIZE: "alscadOjfleDPawx9zVoT0", PAGEVIEW: "alscFS8BNTO6jivYS7XOAM", TRIGGER: "2A21607NIIT1ND5C4YXJ6C" };
const CPN_CODES = ["PLAY_NOTICE_CPN","INTERACT_RESOURCE_CPN","MORE_MENU_CPN","STAR_MSG_CONTENT_CPN","PLAY_RESOURCE_CPN","INTERACT_CENTER_SKIN_COMPONENT","INTERACT_CENTER_BUBBLE","INTERACT_CENTER_LOTTERY"];
const RISK_RE = /FAIL_BIZ_USER_RISK|RISK_USER|USER_RISK|risk_check_error|用户存在风险/;
const SKIP_NAME_RE = /下单|邀请|付费|购买|开通|充值|助力/;

// ---------- MD5 (pure JS, RFC1321) ----------
function md5cycle(x, k) {
  let [a,b,c,d] = x;
  const ff=(a,b,c,d,xx,s,t)=>{a=a+((b&c)|(~b&d))+xx+t;return ((a<<s)|(a>>>(32-s)))+b;};
  const gg=(a,b,c,d,xx,s,t)=>{a=a+((b&d)|(c&~d))+xx+t;return ((a<<s)|(a>>>(32-s)))+b;};
  const hh=(a,b,c,d,xx,s,t)=>{a=a+(b^c^d)+xx+t;return ((a<<s)|(a>>>(32-s)))+b;};
  const ii=(a,b,c,d,xx,s,t)=>{a=a+(c^(b|~d))+xx+t;return ((a<<s)|(a>>>(32-s)))+b;};
  a=ff(a,b,c,d,k[0],7,-680876936); d=ff(d,a,b,c,k[1],12,-389564586); c=ff(c,d,a,b,k[2],17,606105819); b=ff(b,c,d,a,k[3],22,-1044525330);
  a=ff(a,b,c,d,k[4],7,-176418897); d=ff(d,a,b,c,k[5],12,1200080426); c=ff(c,d,a,b,k[6],17,-1473231341); b=ff(b,c,d,a,k[7],22,-45705983);
  a=ff(a,b,c,d,k[8],7,1770035416); d=ff(d,a,b,c,k[9],12,-1958414417); c=ff(c,d,a,b,k[10],17,-42063); b=ff(b,c,d,a,k[11],22,-1990404162);
  a=ff(a,b,c,d,k[12],7,1804603682); d=ff(d,a,b,c,k[13],12,-40341101); c=ff(c,d,a,b,k[14],17,-1502002290); b=ff(b,c,d,a,k[15],22,1236535329);
  a=gg(a,b,c,d,k[1],5,-165796510); d=gg(d,a,b,c,k[6],9,-1069501632); c=gg(c,d,a,b,k[11],14,643717713); b=gg(b,c,d,a,k[0],20,-373897302);
  a=gg(a,b,c,d,k[5],5,-701558691); d=gg(d,a,b,c,k[10],9,38016083); c=gg(c,d,a,b,k[15],14,-660478335); b=gg(b,c,d,a,k[4],20,-405537848);
  a=gg(a,b,c,d,k[9],5,568446438); d=gg(d,a,b,c,k[14],9,-1019803690); c=gg(c,d,a,b,k[3],14,-187363961); b=gg(b,c,d,a,k[8],20,1163531501);
  a=gg(a,b,c,d,k[13],5,-1444681467); d=gg(d,a,b,c,k[2],9,-51403784); c=gg(c,d,a,b,k[7],14,1735328473); b=gg(b,c,d,a,k[12],20,-1926607734);
  a=hh(a,b,c,d,k[5],4,-378558); d=hh(d,a,b,c,k[8],11,-2022574463); c=hh(c,d,a,b,k[11],16,1839030562); b=hh(b,c,d,a,k[14],23,-35309556);
  a=hh(a,b,c,d,k[1],4,-1530992060); d=hh(d,a,b,c,k[4],11,1272893353); c=hh(c,d,a,b,k[7],16,-155497632); b=hh(b,c,d,a,k[10],23,-1094730640);
  a=hh(a,b,c,d,k[13],4,681279174); d=hh(d,a,b,c,k[0],11,-358537222); c=hh(c,d,a,b,k[3],16,-722521979); b=hh(b,c,d,a,k[6],23,76029189);
  a=hh(a,b,c,d,k[9],4,-640364487); d=hh(d,a,b,c,k[12],11,-421815835); c=hh(c,d,a,b,k[15],16,530742520); b=hh(b,c,d,a,k[2],23,-995338651);
  a=ii(a,b,c,d,k[0],6,-198630844); d=ii(d,a,b,c,k[7],10,1126891415); c=ii(c,d,a,b,k[14],15,-1416354905); b=ii(b,c,d,a,k[5],21,-57434055);
  a=ii(a,b,c,d,k[12],6,1700485571); d=ii(d,a,b,c,k[3],10,-1894986606); c=ii(c,d,a,b,k[10],15,-1051523); b=ii(b,c,d,a,k[1],21,-2054922799);
  a=ii(a,b,c,d,k[8],6,1873313359); d=ii(d,a,b,c,k[15],10,-30611744); c=ii(c,d,a,b,k[6],15,-1560198380); b=ii(b,c,d,a,k[13],21,1309151649);
  a=ii(a,b,c,d,k[4],6,-145523070); d=ii(d,a,b,c,k[11],10,-1120210379); c=ii(c,d,a,b,k[2],15,718787259); b=ii(b,c,d,a,k[9],21,-343485551);
  x[0]=(a+x[0])|0; x[1]=(b+x[1])|0; x[2]=(c+x[2])|0; x[3]=(d+x[3])|0;
}
function md5hex(s) {
  const bytes = unescape(encodeURIComponent(s));
  const n = bytes.length, state = [1732584193,-271733879,-1732584194,271733878];
  let i; const words = [];
  for (i=0;i+64<=n;i+=64){ const k=[]; for(let j=0;j<16;j++){const o=i+j*4;k[j]=bytes.charCodeAt(o)|(bytes.charCodeAt(o+1)<<8)|(bytes.charCodeAt(o+2)<<16)|(bytes.charCodeAt(o+3)<<24);} md5cycle(state,k); }
  const tail = bytes.slice(i).split("").map(c=>c.charCodeAt(0));
  tail.push(0x80); while(tail.length%64!==56) tail.push(0);
  const bits=n*8; for(let j=0;j<8;j++) tail.push(Math.floor(bits/Math.pow(2,8*j))%256);
  for(i=0;i<tail.length;i+=64){ const k=[]; for(let j=0;j<16;j++){const o=i+j*4;k[j]=tail[o]|(tail[o+1]<<8)|(tail[o+2]<<16)|(tail[o+3]<<24);} md5cycle(state,k); }
  return state.map(v=>[0,8,16,24].map(sh=>("0"+((v>>>sh)&255).toString(16)).slice(-2)).join("")).join("");
}

// ---------- helpers ----------
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const rand = (a,b)=>a+Math.random()*(b-a);
function parseArgs(){ try{ if(typeof $argument==="object"&&$argument) return $argument; if(typeof $argument==="string"&&$argument){const o={};$argument.split("&").forEach(p=>{const i=p.indexOf("=");if(i>0)o[p.slice(0,i)]=decodeURIComponent(p.slice(i+1));});return o;} }catch(e){} return {}; }
const ARGS = parseArgs();
const CFG = {
  lat: Number(ARGS.lat || $.getdata("luckystar_lat") || 39.90923),
  lng: Number(ARGS.lng || $.getdata("luckystar_lng") || 116.397428),
  rounds: Math.min(3, Math.max(1, Number(ARGS.rounds || $.getdata("luckystar_rounds") || 2))),
  tasks: String(ARGS.tasks ?? $.getdata("luckystar_tasks") ?? "on") !== "off",
};
function cookieMap(str){ const m={}; String(str||"").split(";").forEach(p=>{const i=p.indexOf("=");if(i>0)m[p.slice(0,i).trim()]=p.slice(i+1).trim();}); return m; }
function cookieStr(m){ return Object.keys(m).map(k=>k+"="+m[k]).join("; "); }
function headerGet(headers,name){ if(!headers)return ""; const ln=name.toLowerCase(); for(const k in headers){ if(k.toLowerCase()===ln) return headers[k]; } return ""; }

// ---------- capture mode ----------
function capture(){
  try{
    const req = $request || {}, res = (typeof $response!=="undefined") ? $response : {};
    const saved = cookieMap($.getdata(K.cookie) || "");
    const fresh = cookieMap(headerGet(req.headers,"cookie"));
    let changed=false;
    for(const k in fresh){ if(fresh[k] && saved[k]!==fresh[k]){ saved[k]=fresh[k]; changed=true; } }
    const sc = headerGet(res.headers,"set-cookie");
    String(sc||"").split(/\n|,(?=[^;,]+=)/).forEach(line=>{ const first=line.split(";")[0]; const i=first.indexOf("="); if(i>0){ const n=first.slice(0,i).trim(); if(["_m_h5_tk","_m_h5_tk_enc","x5sec"].includes(n)){ saved[n]=first.slice(i+1).trim(); changed=true; } } });
    const dev = JSON.parse($.getdata(K.device) || "{}");
    ["x-umt","x-utdid","x-ele-ua"].forEach(h=>{ const v=headerGet(req.headers,h); if(v && dev[h]!==v){ dev[h]=v; changed=true; } });
    if(changed){
      $.setdata(cookieStr(saved), K.cookie);
      $.setdata(JSON.stringify(dev), K.device);
      const ready = !!(saved.SID && saved.cookie2 && saved.unb);
      const meta = JSON.parse($.getdata(K.meta) || "{}");
      const now = Date.now();
      if(ready && now-(meta.notifiedAt||0) > 6*3600*1000){
        $.setdata(JSON.stringify({notifiedAt:now, capturedAt:now}), K.meta);
        $.msg("淘宝幸运星", "CK 已捕获并存本地", "字段齐全" + (dev["x-umt"] ? "，含设备令牌" : "，未抓到 x-umt(领奖可能被风控)"));
      } else {
        $.setdata(JSON.stringify(Object.assign(meta,{capturedAt:now})), K.meta);
      }
      console.log("[幸运星] CK 已更新(本地)，字段数=" + Object.keys(saved).length + " 齐全=" + ready);
    }
  }catch(e){ console.log("[幸运星] 捕获异常: " + e); }
  $.done({});
}

// ---------- mtop client ----------
class Mtop {
  constructor(cookie, dev){
    this.cookies = cookieMap(cookie); this.dev = dev || {};
    this.lat = CFG.lat; this.lng = CFG.lng;
    this.uid = this.cookies.UTUSER || this.cookies.unb || "";
    this.dead=false; this.risky=false; this.riskClaim=false; this.limit405=false;
    const h = md5hex(cookie + "|mp");
    const models=["22081212C","PHB110","V2134A","SM-S9080","PJZ110","LIO-AN00","M2011K2C","PGT-AN10"];
    const vers=["13","12","14","11"];
    const model=models[parseInt(h.slice(0,2),16)%models.length], aver=vers[parseInt(h.slice(2,4),16)%vers.length];
    this.appid="wxece3a9a4c82f58c9";
    this.ua="Mozilla/5.0 (Linux; Android "+aver+"; "+model+" Build/TKQ1.220829.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/107.0.0.0 Mobile Safari/537.36 XWEB/1160 MMWEBSDK/20230805 MicroMessenger/8.0.58 WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64 MiniProgramEnv/android";
    this.utdid=(h+h).slice(0,24);
    this.eleUa="RenderWay/miniProgram MiniAppId/"+this.appid+" MiniAppVersion/12.8.8 DeviceId/"+this.uid+" AppName/Wechat Xiaomi/"+model+"/Android "+aver+" Wechat/8.0.58 channel/wechat_app subChannel/wechat_app.default Longitude/"+this.lng.toFixed(4)+" Latitude/"+this.lat.toFixed(4);
  }
  get token(){ const tk=this.cookies._m_h5_tk||""; return tk?tk.split("_")[0]:""; }
  headers(extra){
    const h={"cookie":cookieStr(this.cookies),"accept":"application/json,text/plain,*/*","accept-language":"zh-CN,zh;q=0.9",
      "content-type":"application/x-www-form-urlencoded","referer":"https://servicewechat.com/"+this.appid+"/831/page-frame.html",
      "origin":"https://servicewechat.com","x-tap":"wx","x-utdid":this.utdid,"x-ele-ua":this.eleUa,"user-agent":this.ua};
    if(this.uid) h["x-uid"]=this.uid;
    return Object.assign(h, extra||{});
  }
  absorb(headers){
    const sc=headerGet(headers,"set-cookie");
    String(sc||"").split(/\n|,(?=[^;,]+=)/).forEach(line=>{ const first=line.split(";")[0]; const i=first.indexOf("="); if(i>0){ const n=first.slice(0,i).trim(); if(n==="_m_h5_tk"||n==="_m_h5_tk_enc") this.cookies[n]=first.slice(i+1).trim(); } });
  }
  get aladdin(){ return {prodVersion:"12.8.8", ttid:"android@eleme_android_12.8.8", locationInfos:JSON.stringify([JSON.stringify({lng:this.lng,lat:this.lat})])}; }
  get locInfo(){ return JSON.stringify([JSON.stringify({lng:this.lng,lat:this.lat})]); }
  async prime(){
    if(this.token) return true;
    const path="/h5/"+PRIME_API+"/1.0/5.0/?jsv="+JSV+"&appKey="+APP_KEY+"&t="+Date.now()+"&sign=0&api="+PRIME_API+"&v=1.0&type=originaljson&dataType=json&data=%7B%7D";
    for(let i=0;i<3;i++){
      try{ const r=await $.post({url:GATEWAY+path,headers:this.headers(),body:""}); this.absorb(r.headers); }catch(e){}
      if(this.token) return true;
      await sleep(500);
    }
    return false;
  }
  async call(api, ver, data, opt){
    const o=opt||{}; let payloadObj = typeof data==="string"?JSON.parse(data):data;
    if(o.aladdin) payloadObj=Object.assign({},payloadObj,{platform:"android",product:"eleme",prodVersion:o.aladdin.prodVersion,ttid:o.aladdin.ttid,locationInfos:o.aladdin.locationInfos});
    const payload=JSON.stringify(payloadObj);
    let last=null;
    for(let attempt=0;attempt<3;attempt++){
      const t=String(Date.now());
      const sign=md5hex(this.token+"&"+t+"&"+APP_KEY+"&"+payload);
      const qs=["jsv="+JSV,"appKey="+APP_KEY,"t="+t,"sign="+sign,"api="+api,"v="+ver,"type=originaljson","dataType=json","data="+encodeURIComponent(payload)];
      if(o.aladdin){ qs.push("platform=android","product=eleme","prodVersion="+o.aladdin.prodVersion,"ttid="+encodeURIComponent(o.aladdin.ttid),"locationInfos="+encodeURIComponent(o.aladdin.locationInfos)); }
      const headers=this.headers(); if(o.asac) headers.asac=o.asac;
      headers["x-eleme-requestid"]=md5hex(t+Math.random()).toUpperCase()+"|"+t;
      const r=await $.post({url:GATEWAY+"/h5/"+api+"/"+ver+"/5.0/?"+qs.join("&"),headers,body:""});
      this.absorb(r.headers);
      let body={}; try{ body=JSON.parse(r.body||"{}"); }catch(e){}
      const ret=Array.isArray(body.ret)?(body.ret[0]||""):String(body.ret||"");
      last={ok:ret.startsWith("SUCCESS"),ret,raw:body,data:(body.data&&body.data.data)||body.data||{}};
      if(/SESSION_EXPIRED|NOT_LOGIN|USER_STATUS_ERROR/i.test(ret)){ this.dead=true; return last; }
      if(/TOKEN_EMPTY|TOKEN_EXOIRED|TOKEN_EXPIRED/i.test(ret)){ await this.prime().catch(()=>{}); await sleep(400); continue; }
      if(RISK_RE.test(ret) || RISK_RE.test(JSON.stringify(last.data).slice(0,400))){
        if(/receiveprize/i.test(api)) this.riskClaim=true; else this.risky=true;
      }
      return last;
    }
    return last||{ok:false,ret:"无响应",data:{}};
  }
}

// ---------- task scene ----------
function stageClaimable(task){
  const stages=task.missionStageDTOS||[];
  for(let i=0;i<stages.length;i++){ const st=stages[i]||{}; const sa=st.sourceAction||{};
    if(st.status==="FINISH"&&st.rewardStatus!=="SUCCESS"&&sa.actionSubtype!=="NO_REWARD"&&sa.actionSubSubType!=="REWARD_SEND_AUTO"&&sa.actionSubSubType!=="NOTIFY_REACH_STAGE") return st; }
  return null;
}
async function runTasks(c, collectionId){
  const biz=LUCKY.bizScene, aladdin=c.aladdin;
  const body={bizScene:biz,accountPlan:"HAVANA_COMMON",longitude:c.lng,latitude:c.lat,locationInfos:c.locInfo,missionCollectionId:collectionId,launchChannels:"[]"};
  const first=await c.call(TASK.query,"1.0",body,{aladdin});
  if(!first.ok){
    if(/USER_VALIDATE/.test(first.ret)) return {note:"任务接口要求人机验证(TMD滑块)，请打开活动页手动过一次再跑",acted:0,claimed:0,reward:0,details:[]};
    return {note:"任务查询失败 "+String(first.ret).slice(0,50),acted:0,claimed:0,reward:0,details:[]};
  }
  const list=first.data.mlist||[];
  let acted=0, skipped=0; const acts=[];
  for(const task of list){
    if(c.dead) break;
    const type=((task.actionConfig||{}).actionType||"").toUpperCase();
    const name=task.name||task.showTitle||String(task.missionDefId);
    if(SKIP_NAME_RE.test(name) || type==="ORDER" || type==="P2P"){ skipped++; continue; }
    const kv=(task.actionConfig||{}).actionValue||{};
    if(type==="PAGEVIEW"){
      const stageTime=parseInt(kv.pageStageTime,10);
      const payload={sync:true,bizScene:biz,accountPlan:"HAVANA_COMMON",longitude:c.lng,latitude:c.lat,locationInfos:c.locInfo,
        collectionId:task.missionCollectionId,missionId:task.missionDefId,pageFrom:kv.pageSpm||"",actionCode:"PAGEVIEW",
        viewTime:String(Number.isFinite(stageTime)&&stageTime>0?stageTime:15),asac:ASAC.PAGEVIEW};
      if(task.instanceId) payload.instanceId=task.instanceId;
      const r=await c.call(TASK.pageview,"1.1",payload,{aladdin,asac:ASAC.PAGEVIEW});
      if(r.ok){ acted++; acts.push(name); }
      else if(/405|行为受限/.test(r.ret)){ c.limit405=true; }
      await sleep(rand(3000,6000));
    } else if(type==="THIRD"){
      const scenceCode=kv.scenceCode||""; const finalStage=Math.min(5,Number(kv.finalStageCount)||1);
      let bizScene=String(task.missionDefId), done=false;
      for(let k=0;k<finalStage;k++){
        const now=Date.now();
        const payload={bizScene,latitude:c.lat,longitude:c.lng,riskScene:"duobao_external",eventType:"THIRD",eventSubType:"EVENT_FINISH",
          eventId:now,eventIdemPotent:now,eventTime:now,triggerType:"SYNC",collectionId:String(task.missionCollectionId),
          missionId:String(task.missionDefId),missionXId:task.missionXId||"",accountPlan:"HAVANA_COMMON",locationInfos:c.locInfo};
        const r=await c.call(TASK.trigger,"1.1",payload,{aladdin,asac:ASAC.TRIGGER});
        if(/417/.test(String(r.ret||""))&&scenceCode&&bizScene!==scenceCode){ bizScene=scenceCode; k--; await sleep(2000); continue; }
        if(r.ok) done=true; else break;
        await sleep(rand(2500,4500));
      }
      if(done){ acted++; acts.push(name); }
    } else skipped++;
  }
  await sleep(2500);
  let claimed=0, reward=0, blocked=0; const details=[];
  const second=await c.call(TASK.query,"1.0",body,{aladdin});
  const fresh=(second.data&&second.data.mlist)||[];
  for(const task of fresh){
    const st=stageClaimable(task); if(!st) continue;
    const name=task.name||task.showTitle||String(task.missionDefId);
    if(SKIP_NAME_RE.test(name)) continue;
    const payload={missionCollectionId:task.missionCollectionId,missionId:task.missionDefId,missionXId:task.missionXId,
      extInfo:JSON.stringify({triggerScene:"MISSION_LIST"}),asac:ASAC.PRIZE,bizScene:biz,accountPlan:"HAVANA_COMMON",
      latitude:c.lat,longitude:c.lng,locationInfos:c.locInfo};
    if(task.instanceId) payload.instanceId=task.instanceId;
    if(st.stageCount) payload.count=st.stageCount;
    if(st.stageSum) payload.sum=st.stageSum;
    const r=await c.call(TASK.prize,"1.0",payload,{aladdin,asac:ASAC.PRIZE});
    if(r.ok){ claimed++; const stars=(st.rewards||[]).reduce((n,it)=>n+(Number(it.value)||0),0); reward+=stars; details.push(name+" +"+stars); }
    else if(RISK_RE.test(JSON.stringify(r.data))){ blocked++; c.riskClaim=true; }
    await sleep(rand(2200,3100));
  }
  return {total:list.length,acted,claimed,reward,blocked,skipped,acts,details,note:""};
}


function deepFind(obj, pred, depth){
  if(!obj || typeof obj!=="object" || (depth||0)>8) return undefined;
  if(pred(obj)) return obj;
  for(const k in obj){ const v=obj[k]; if(v&&typeof v==="object"){ const r=deepFind(v,pred,(depth||0)+1); if(r!==undefined) return r; } }
  return undefined;
}
function findCopyId(){ for(const o of arguments){ const hit=deepFind(o,x=>x.copyId); if(hit) return hit.copyId; } return ""; }
function findStar(){ for(const o of arguments){ const hit=deepFind(o,x=>x.STAR&&typeof x.STAR==="object"&&(x.STAR.amount!==undefined||x.STAR.value!==undefined||x.STAR.balance!==undefined)); if(hit) return Number(hit.STAR.amount??hit.STAR.value??hit.STAR.balance)||0; } return 0; }

// ---------- cron main ----------
async function main(){
  const cookie=$.getdata(K.cookie)||"";
  const cm=cookieMap(cookie);
  if(!cm.SID||!cm.cookie2||!cm.unb){
    $.msg("淘宝幸运星","还没抓到 CK","打开淘宝闪购/饿了么幸运星活动页逛一下，看到 CK 已捕获通知后再等定时跑");
    return $.done();
  }
  const dev=JSON.parse($.getdata(K.device)||"{}");
  const c=new Mtop(cookie,dev);
  const lines=[];
  await c.prime();
  const homeBody={bizScene:LUCKY.bizScene,version:LUCKY.pageVersion,latitude:c.lat,longitude:c.lng,cpnCodes:JSON.stringify(CPN_CODES)};
  const home=await c.call(LUCKY.home,"1.0",homeBody);
  if(c.dead){ $.msg("淘宝幸运星","CK 已失效","打开活动页重新捕获后再跑"); return $.done(); }
  const lh=(home.data&&home.data.data)||home.data||{};
  const star0=findStar(lh,home.raw);
  lines.push("初始余额 "+star0);
  // sign
  let sq=await c.call(LUCKY.signQuery,"1.0",{bizScene:LUCKY.bizScene,latitude:c.lat,longitude:c.lng},{asac:ASAC.PAGEVIEW});
  if(!findCopyId(sq.raw) && !((sq.data||{}).signInQueryPrizeDTOS)){ await sleep(2000); sq=await c.call(LUCKY.signQuery,"1.0",{bizScene:LUCKY.bizScene,latitude:c.lat,longitude:c.lng},{asac:ASAC.PAGEVIEW}); }
  const sqData=(sq.data&&sq.data.data)||(sq.data||{}).data||{};
  const signModule=Object.keys(sqData).length?{success:true,data:sqData}:(lh.signIn||{});
  const sd=signModule.data||{};
  const signPayload=(sd.signInQueryPrizeDTOS||[]).find(x=>x&&x.today)||{};
  const liveCopyId=(sd.extInfo||{}).copyId||((signPayload.extInfo||{}).copyId)||findCopyId(sq.raw,home.raw)||"";
  if(liveCopyId) $.setdata(liveCopyId,K.copyId);
  const copyId=liveCopyId||$.getdata(K.copyId)||"";
  const award=((signPayload.extInfo||{}).stageAward||[])[0]||{};
  let signText="今日无签到模块";
  if(signPayload.signIn){ signText="今日已签到 dayNo="+(signPayload.dayNo||1); }
  else if(copyId){
    const payload={bizScene:LUCKY.bizScene,latitude:c.lat,longitude:c.lng,copyId};
    ["actCode","sceneCode","prizeMark","signInDay"].forEach(k=>{ if(award[k]!==undefined&&award[k]!=="") payload[k]=award[k]; });
    const order=sd.signInRewardStrategy==="SIGNIN_AND_RECEIVE"?[LUCKY.signInReceive,LUCKY.signInOnly]:[LUCKY.signInOnly,LUCKY.signInReceive];
    for(const api of order){
      const r=await c.call(api,"1.0",payload,{asac:ASAC.SIGNIN});
      const d=(r.data&&r.data.data)||r.data||{};
      const msg=[d.errorMsg,d.errorCode,r.ret].filter(Boolean).join(" | ");
      if(r.ok){ const sum=(d.rewards||[]).reduce((n,it)=>n+(Number(it.equityValue||it.prizeValue||it.value)||0),0); signText="签到成功 +"+sum+" 星"; break; }
      if(/ALREADY|已签到|HAS_SIGN/i.test(msg)){ signText="今日已签到"; break; }
      if(RISK_RE.test(msg)){ signText="签到被风控拦截"; break; }
      if(/REWARD_MODE|不支持独立领奖|ILLEGAL_ARGUMENT/i.test(msg)) continue;
      signText="签到未成 "+msg.slice(0,40); break;
    }
  } else if(signModule.success===false){ signText="签到组件查询失败(无 copyId)"; }
  lines.push(signText);
  // tasks rounds
  if(CFG.tasks && !c.dead){
    const cid=(((lh.resource||{}).data||{}).INTERACT_RESOURCE_CPN||[])[0];
    const collection=(cid&&cid.missionCollectionId)||LUCKY.fallbackCollectionId;
    for(let round=1;round<=CFG.rounds;round++){
      const r=await runTasks(c,collection);
      lines.push("第"+round+"轮 任务"+(r.total||0)+" 打点"+r.acted+" 领奖"+r.claimed+" +"+r.reward+"星"+(r.blocked?" 领奖被拦"+r.blocked:"")+(r.note?" "+r.note:""));
      if(r.details&&r.details.length) lines.push(r.details.slice(0,10).join("、"));
      if(c.dead||r.note) break;
      await sleep(1500);
    }
  }
  const home2=await c.call(LUCKY.home,"1.0",homeBody);
  const lh2=(home2.data&&home2.data.data)||home2.data||{};
  const star1=findStar(lh2,home2.raw)||star0;
  lines.push("余额 "+star0+" -> "+star1+" (+"+(star1-star0)+")"+(c.risky||c.riskClaim?" 风控=true":" 风控=false"));
  // persist refreshed _m_h5_tk
  $.setdata(cookieStr(c.cookies),K.cookie);
  $.msg("淘宝幸运星", signText, lines.join("\n"));
  $.done();
}

// ---------- Env ----------
function Env(name){
  const isLoon=typeof $loon!=="undefined", isQX=typeof $task!=="undefined";
  return {
    name,
    getdata(k){ try{ return isQX?$prefs.valueForKey(k):$persistentStore.read(k); }catch(e){ return null; } },
    setdata(v,k){ try{ return isQX?$prefs.setValueForKey(v,k):$persistentStore.write(v,k); }catch(e){ return false; } },
    msg(t,s,b){ try{ if(isQX)$notify(t,s,b); else $notification.post(t,s,b); }catch(e){} console.log("["+t+"] "+s+" "+b); },
    post(o){ return new Promise((resolve,reject)=>{
      if(isQX){ $task.fetch({url:o.url,method:"POST",headers:o.headers,body:o.body}).then(r=>resolve({status:r.statusCode,headers:r.headers,body:r.body}),e=>reject(new Error(e.error||"fetch fail"))); }
      else $httpClient.post(o,(err,resp,data)=>{ if(err)reject(new Error(String(err))); else resolve({status:resp.status||resp.statusCode,headers:resp.headers,body:data}); });
    }); },
    done(v){ try{ $done(v||{}); }catch(e){} },
  };
}

if(typeof $request!=="undefined" && $request && $request.url){ capture(); }
else { main().catch(e=>{ $.msg("淘宝幸运星","运行异常",String(e&&e.message||e).slice(0,120)); $.done(); }); }
