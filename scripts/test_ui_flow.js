// 입력·목록 UI 동작을 실제 브라우저(Edge 헤드리스, 가짜 DB)에서 확인한다 — ~15초.
//
//   node C:/Users/1226c/Projects/Our_Budget/scripts/test_ui_flow.js [다른파일.html]
//
// 단위테스트(test_optimistic.js)는 마크업 '모양'만 본다. 여기서는 실제 좌표로 눌러서:
//   ① 내역 행을 누르면 수정 시트가 열리는가(행 전체 = 수정)
//   ② 삭제 글자 위·아래(넓힌 터치 영역)를 눌러도 삭제가 받고, 수정 시트는 안 열리는가(전파 차단)
//   ③ role=button 카드에 Enter → 동작하는가
//   ④ 375×667·390×844 에서 금액·카테고리·메모·저장 버튼이 스크롤 없이 다 보이는가
//   ⑤ 금액 칸 22px · '원'이 입력 영역과 안 겹치는가
//   ⑥ 이어 적기: 카테고리 → 메모 → 저장하고 계속, 세 번 누르면 한 건이 끝나는가(결제수단·날짜 유지)
//   ⑦ 필수 안내가 시트 '위에' 보이는가 — 2026-12-23까지 토스트가 시트 뒤에 가려 아무 일도 없는 것처럼 보였다
//   ⑧ 폰 키보드가 떠 있어도 저장 버튼과 적던 칸이 키보드 위에 있는가(visualViewport 흉내)
// ⚠️ 실서비스 DB 를 건드리지 않는다(lib_mock.js — 저장·삭제는 그 페이지의 메모리에만, 구글 시트 백업도 막는다).
const http = require("http"), os = require("os"), path = require("path"), fs = require("fs");
const { spawn } = require("child_process");
const ROOT = path.join(__dirname, "..");
const SRC = process.argv[2] || path.join(ROOT, "public", "index.html");
const { MOCK } = require(path.join(__dirname, "lib_mock.js"));
const PORT = 9416, EDGE = process.env.BROWSER || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const XARGS = process.platform === "linux" ? ["--no-sandbox"] : [];   // root 로 도는 클라우드 컨테이너용
const get = p => new Promise((res, rej) => { http.get({ host: "127.0.0.1", port: PORT, path: p }, r => { const b = []; r.on("data", d => b.push(d)); r.on("end", () => res(Buffer.concat(b).toString())); }).on("error", rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let html = fs.readFileSync(SRC, "utf8").replace("</head>", "<script>" + MOCK + "</script>\n</head>");
  const tmp = path.join(os.tmpdir(), "ourbudget-verify-ui.html"); fs.writeFileSync(tmp, html);
  const edge = spawn(EDGE, [...XARGS, "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(os.tmpdir(), "ob-verify-ui")}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await get("/json/version"); break; } catch { await sleep(500); } }
  const page = JSON.parse(await get("/json/list")).find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl); let id = 0; const pend = new Map();
  const send = (m, p) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  await new Promise(r => ws.addEventListener("open", r));
  ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } });
  await send("Page.enable", {}); await send("Runtime.enable", {});
  await send("Network.enable", {}); await send("Network.setBlockedURLs", { urls: ["*@supabase/supabase-js*", "*script.google.com*"] });
  const ev = async x => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true }); return r.result.value; };
  const tap = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
  let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + n + (d ? "  — " + d : "")); };

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: "file:///" + tmp.replace(/\\/g, "/") }); await sleep(2500);
  await ev("try{closeDeviceUser()}catch(e){}; goTab('list'); setScope('all'); 1");
  await sleep(500);
  const J = async x => JSON.parse(await ev("JSON.stringify(" + x + ")"));
  const mid = sel => J(`(function(){var r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2]})()`);
  // 화면 가운데로 데려온 뒤 그 자리를 실제로 누른다. sel 은 페이지 안에서 요소를 돌려주는 식
  const tapEl = async x => { await tap(...await J(`(function(){var e=${x}; e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2]})()`)); await sleep(350); };
  const rowOf = id => `[...document.querySelectorAll('.item')].find(function(e){return e.getAttribute('onclick').indexOf("'${id}'")>0})`;
  const sheet = () => J("({open:document.getElementById('overlay').classList.contains('open'), title:document.getElementById('sheetTitle').textContent})");

  // ① 행을 실제 좌표로 탭 → 수정 시트
  const rid = await ev("ROWS.find(function(r){return !isTransfer(r) && r.memo && r.member===memberFilter}).id"), n1 = await ev("ROWS.length");
  await tapEl(rowOf(rid));
  const t1 = await sheet();
  ok("행을 누르면 수정 시트가 열린다", t1.open && t1.title === "내역 수정" && (await ev("editId")) === rid, JSON.stringify(t1));

  // ② 시트의 삭제 → 묻지 않고 지워지고, 떠 있는 '되돌리기'를 누르면 돌아온다
  await tap(...await mid("#delBtn")); await sleep(400);
  const t2 = await J("({n:ROWS.length, dom:!!" + rowOf(rid) + ", toast:document.getElementById('toast').className, open:document.getElementById('overlay').classList.contains('open')})");
  ok("삭제하면 바로 사라지고 시트가 닫힌다", t2.n === n1 - 1 && !t2.dom && !t2.open && /show/.test(t2.toast), JSON.stringify(t2));
  const hit = await J("(function(){var r=document.querySelector('.t-act').getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {hit:e&&e.className,h:r.height}})()");
  ok("되돌리기 버튼이 가려지지 않고 44px 이상", hit.hit === "t-act" && hit.h >= 44, JSON.stringify(hit));
  await tap(...await mid(".t-act")); await sleep(400);
  ok("되돌리기를 누르면 돌아온다", (await ev("ROWS.length")) === n1 && (await ev("!!" + rowOf(rid))) === true);
  ok("안내가 사라진 자리는 눌리지 않는다(뒤 화면을 막지 않는다)", (await ev("(function(){toast('x');var t=document.getElementById('toast');return getComputedStyle(t).pointerEvents})()")) === "none");
  ok("시트 백업은 가짜로만 갔다", (await J("__sheet.map(function(x){return x.action})")).join() === "delete,upsert");

  // ②-2 이동은 한 줄이고, 누르면 두 계좌가 골라진 채 열린다
  const trf = await J("ROWS.filter(isTransfer).map(function(r){return r.id})");
  ok("이동 두 행이 한 줄로 보인다", (await ev(`[${trf.map(rowOf)}].filter(Boolean).length`)) === 1);
  await ev("closeSheet(); 1"); await tapEl(`(${rowOf(trf[0])}||${rowOf(trf[1])})`);
  const t3 = await J("({t:document.getElementById('sheetTitle').textContent, from:$('fFromAccount').value, to:$('fToAccount').value, types:[$('tgExp'),$('tgInc'),$('tgTrf')].filter(function(e){return e.offsetWidth}).length})");
  ok("이동을 누르면 두 계좌가 골라진 수정 시트", t3.t === "이동 수정" && t3.from === "국민은행" && t3.to === "현대카드" && t3.types === 1, JSON.stringify(t3));
  await ev("closeSheet(); 1");

  // ②-3 잔액 맞추기 — 누르고, 적고, 키보드가 떠도 버튼이 보이고, 저장된다
  await ev("goTab('acct'); 1"); await sleep(400);
  await tapEl("document.querySelector('.a-fit')");
  const bal1 = await J("({open:document.getElementById('balOv').classList.contains('open'), focus:document.activeElement.id, seen:bal.seen})");
  ok("맞추기를 누르면 그 줄이 펼쳐지고 금액 칸에 커서가 있다", !bal1.open && (await ev("document.querySelector('.a-fit').getAttribute('aria-expanded')")) === "true" && bal1.focus === "balAmt", JSON.stringify(bal1));
  await send("Input.insertText", { text: "1234567" }); await sleep(100);
  ok("쉼표가 붙고 차이가 보인다", (await ev("$('balAmt').value")) === "1,234,567" && (await ev("$('balNote').textContent")).includes((await ev("won(Math.abs(1234567-bal.seen))"))), await ev("$('balNote').textContent"));
  await ev("Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>innerHeight-300}); visualViewport.dispatchEvent(new Event('resize')); 1"); await sleep(400);
  const bal2 = await J("(function(){var r=document.getElementById('balBtn').getBoundingClientRect(),i=document.getElementById('balAmt').getBoundingClientRect();return {btn:r.bottom,top:i.top,vh:innerHeight}})()");
  ok("키보드가 떠도 맞추기 버튼과 입력칸이 보인다", bal2.btn <= bal2.vh - 300 && bal2.top > 0, JSON.stringify(bal2));
  await tap(...await mid("#balBtn")); await sleep(500);
  await ev("delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); 1");
  const bal3 = await J("({open:document.getElementById('balOv').classList.contains('open'), row:document.querySelector('.acard').innerText, lock:document.body.className, kb:document.documentElement.style.getPropertyValue('--kb')})");
  ok("맞추면 닫히고 그 계좌 잔액이 적은 값이 된다", !bal3.open && /1,234,567원/.test(bal3.row) && /맞췄어요/.test(bal3.row) && !/sheet-open/.test(bal3.lock) && parseInt(bal3.kb || 0) === 0, JSON.stringify(bal3));
  // 계좌 이름을 누르면 그 계좌 내역, 맨 위의 맞춘 기록을 누르면 안내가 뜬다
  await tapEl("document.querySelector('.a-go')");
  const bal4 = await J("({tab, scope, q:searchQ})");
  ok("계좌를 누르면 그 계좌의 전체 내역으로", bal4.tab === "list" && bal4.scope === "all" && bal4.q === "국민은행", JSON.stringify(bal4));
  const aid = await ev("ROWS.find(isAdjust).id");
  await tapEl(rowOf(aid));
  ok("맞춘 기록을 누르면 안내와 삭제만", (await ev("$('balBody').innerText")).includes("국민은행") && !(await ev("!!$('balAmt')")));
  await tapEl("$('balDel')");
  ok("거기서 삭제하면 닫히고 기록이 사라진다", !(await ev("ROWS.some(isAdjust)")) && !(await ev("document.getElementById('balOv').classList.contains('open')")));
  await ev("setSearch(''); toast(''); 1");

  // ③ 키보드: 예산 행에 포커스 → Enter → 펼쳐진다
  await ev("goTab('budget'); 1"); await sleep(400);
  await ev("document.querySelector('.b-row').focus(); 1");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(400);
  ok("예산 행에 Enter → 펼쳐진다", !!(await ev("budOpen")) && (await ev("document.querySelector('.b-row').getAttribute('aria-expanded')")) === "true");

  // ③-2 한도를 고쳐 저장 — 입력칸을 눌러도 행이 접히지 않는다
  await ev("setMemberFilter('정우'); toggleBud('식비'); 1"); await sleep(200);
  await tapEl("$('budLim')");
  ok("한도 칸을 눌러도 접히지 않고 커서가 간다", (await ev("document.activeElement.id")) === "budLim" && (await ev("budOpen")) === "식비");
  await ev("$('budLim').value=''; 1"); await send("Input.insertText", { text: "345000" });
  await tapEl("document.querySelector('.l-edit button')");
  ok("저장하면 접히고 새 한도로 보인다", (await ev("budOpen")) === null && (await ev("LIMITS['정우']['식비']")) === 345000 && (await ev("$('main').innerText")).includes("/ 34.5만원"));

  // ③-3 홈: 선을 짚으면 그날 값, 챙길 것을 누르면 그 카테고리로
  // 이번 달에 쓴 카테고리 하나를 넘긴 것으로 만든다 — 주기 첫날에는 저절로 넘은 예산이 없다
  await ev("(function(){var r=periodRows(0).find(function(r){return r.type==='지출'&&!isNeutral(r)}); LIMITS['정우'][r.category]=1; goTab('home')})(); 1"); await sleep(300);
  const tip0 = await ev("$('hmTip').innerText"), ch = await J("(function(){var e=$('hmChart');e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return [r.left+4,r.top+r.height/2]})()");
  await tap(...ch); await sleep(150);
  const tip1 = await ev("$('hmTip').innerText");
  ok("선을 짚으면 그날까지 쓴 돈이 나온다", tip1 !== tip0 && /까지 [\d,]+원/.test(tip1), tip1);
  await tapEl("[...document.querySelectorAll('.al')].find(function(e){return (e.getAttribute('onclick')||'').indexOf('openBudget')===0})");
  const bo = await J("(function(){var r=$('budOpen').getBoundingClientRect();return {tab:tab,open:budOpen,seen:r.top<innerHeight-60&&r.bottom>60}})()");
  ok("챙길 것을 누르면 예산에서 그 카테고리가 펼쳐져 보인다", bo.tab === "budget" && !!bo.open && bo.seen, JSON.stringify(bo));

  // ③-4 한도 제안 — 끄고 저장하고 되돌리기
  await ev("loadAll()"); await sleep(200);      // 위에서 억지로 줄인 예산을 되돌린다
  await ev("budOpen=null; window.__lims=JSON.stringify(LIMITS['정우']); openSug('정우'); 1"); await sleep(450);
  const ns = await ev("sug.items.length"), off = await ev("sug.items[0][0]");
  await tapEl("document.querySelector('.sug-r')");
  ok("누르면 꺼지고 개수가 준다", (await ev("$('sugBtn').textContent")).includes(" " + (ns - 1) + "개") && (await ev("document.querySelector('.sug-r').getAttribute('aria-pressed')")) === "false");
  await tap(...await mid("#sugBtn")); await sleep(400);
  ok("저장하면 닫히고 끈 것만 빠진다", !(await ev("navOpen('sugOv')")) && (await ev("Object.keys(LIMITS['정우']).length")) === Object.keys(JSON.parse(await ev("__lims"))).length + ns - 1 && (await ev("LIMITS['정우'][" + JSON.stringify(off) + "]")) === undefined);
  await tap(...await mid("#toast .t-act")); await sleep(400);
  ok("되돌리면 원래 한도로", (await J("Object.entries(LIMITS['정우']).sort()")).join() === Object.entries(JSON.parse(await ev("__lims"))).sort().join());

  // ③-5 고정 지출 — 챙길 것 → 목록 → 기록 → 저장 → 목록. 직접 추가는 키보드가 떠도 된다
  await ev("toast(''); goTab('home'); 1"); await sleep(300);
  await tapEl("[...document.querySelectorAll('.item')].find(function(e){return (e.getAttribute('onclick')||'').indexOf('openFix')===0})");
  const wait = () => ev("fixedOf('정우').filter(function(f){return f.wait}).length"), fixOn = () => ev("navOpen('fixOv')");
  const w0 = await wait(), r0 = await ev("ROWS.length"), free0 = await ev("budgetOf('정우').free");
  ok("챙길 것의 고정 지출을 누르면 목록이 열린다", (await fixOn()) && (await ev("$('fixBody').innerText")).includes("이번 달에 더 나갈 돈"));
  const recBtn = "[...document.querySelectorAll('#fixBody .fx-b')].find(function(e){return e.textContent==='기록'})";
  const recName = await ev(recBtn + ".getAttribute('aria-label')");
  await tapEl(recBtn);
  const r1 = await J("({fix:navOpen('fixOv'),sheet:navOpen('overlay'),memo:$('fMemo').value,amt:$('fAmount').value,focus:document.activeElement.id})");
  ok("기록을 누르면 채워진 입력 시트가 열리고 키보드는 안 뜬다", !r1.fix && r1.sheet && recName.startsWith(r1.memo) && !!r1.amt && !r1.focus && (await ev("ROWS.length")) === r0, JSON.stringify(r1));
  await tap(...await mid("#saveBtn")); await sleep(500);
  ok("저장하면 목록으로 돌아오고 하나가 기록된 것으로 바뀐다", (await fixOn()) && (await wait()) === w0 - 1 && (await ev("ROWS.length")) === r0 + 1 && !(await ev("navOpen('overlay')")));
  ok("더 쓸 수 있는 돈은 그대로다(뺀 돈이 쓴 돈이 됐을 뿐)", (await ev("budgetOf('정우').free")) === free0);
  await tapEl("[...document.querySelectorAll('#fixBody .fx-b')].find(function(e){return e.textContent==='등록'})");
  ok("후보를 등록하면 목록에 들어온다", (await ev("FIXED.some(function(f){return f.name==='인터넷'&&f.due_day===10&&f.amount===33000})")) && (await ev("$('toast').innerText")).includes("되돌리기"));
  await tap(...await mid("#toast .t-act")); await sleep(400);
  ok("등록을 되돌린다", !(await ev("FIXED.some(function(f){return f.name==='인터넷'})")));
  await tapEl("document.querySelector('#fixFoot .s-btn')");
  ok("직접 추가를 누르면 이름 칸에 커서", (await ev("document.activeElement.id")) === "fxName");
  await send("Input.insertText", { text: "가스비" });
  await ev("Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>innerHeight-300}); visualViewport.dispatchEvent(new Event('resize')); 1"); await sleep(400);
  await tapEl("$('fxAmt')"); await send("Input.insertText", { text: "35000" });
  await tapEl("$('fxDay')"); await send("Input.insertText", { text: "31" });
  const f5 = await J("(function(){var q=function(e){var r=e.getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom)]};return {day:q($('fxDay')),btn:q(document.querySelector('#fixFoot .main')),hd:q(document.querySelector('#fixOv .s-top')),vh:innerHeight,amt:$('fxAmt').value}})()");
  ok("키보드가 떠도 적는 칸과 추가 버튼이 보인다", f5.btn[1] <= f5.vh - 300 && f5.day[1] <= f5.btn[0] && f5.day[0] >= f5.hd[1] && f5.hd[0] >= 0 && f5.amt === "35,000", JSON.stringify(f5));
  await ev("delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); 1"); await sleep(300);
  await ev("$('fixBody').scrollTop=0; 1");
  await tap(195, 700); await sleep(200);
  ok("빈 곳을 눌러도 적던 것이 안 사라진다", (await fixOn()) && (await ev("$('fxName').value")) === "가스비");
  await tap(...await mid("#fixFoot .main")); await sleep(300);
  ok("빠진 칸을 알려준다", /카테고리/.test(await ev("$('toast').innerText")) && (await ev("document.activeElement.id")) === "fxCat");
  await ev("$('fxCat').value='공과금'; $('fxAcc').value='국민은행'; 1");
  await tap(...await mid("#fixFoot .main")); await sleep(400);
  ok("추가하면 목록에 보인다", (await ev("FIXED.some(function(f){return f.name==='가스비'&&f.method===null&&f.due_day===31})")) && (await ev("$('fixBody').innerText")).includes("가스비"));
  await tap(...await mid("#fixX")); await sleep(300);
  ok("목록에서 '닫기'를 누르면 닫힌다", !(await fixOn()) && !(await ev("document.body.classList.contains('sheet-open')")));

  // ④ 스크롤 없이 금액·카테고리·메모가 제목줄과 바닥 버튼 사이에 다 보이고, 저장 버튼이 눌린다
  const box = "(function(){var q=function(s){var r=document.querySelector(s).getBoundingClientRect();return {t:Math.round(r.top),b:Math.round(r.bottom)}};" +
    "var b=document.getElementById('saveBtn').getBoundingClientRect(), e=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);" +
    "return JSON.stringify({head:q('.s-top'),foot:q('#overlay .s-foot'),amount:q('#fAmount'),cat:q('#fCategoryChips'),memo:q('#fMemo'),acct:q('#fAccountChips'),vh:innerHeight,hit:e&&e.id})})()";
  for (const [w, h] of [[390, 844], [375, 667]]) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await ev("closeSheet(); openSheet(); document.activeElement.blur(); 1"); await sleep(400);
    const t = JSON.parse(await ev(box));
    ok(`${w}×${h}: 금액·카테고리·메모가 스크롤 없이 보인다`, t.amount.t >= t.head.b && t.memo.b <= t.foot.t && t.cat.b < t.memo.t, JSON.stringify(t));
    ok(`${w}×${h}: 저장 버튼이 화면 안에 있고 눌린다`, t.foot.b <= t.vh && t.hit === "saveBtn", JSON.stringify(t));
    await ev("(function(){var o=document.getElementById('overlay'); o.scrollTop=o.scrollHeight})()");
    const u = JSON.parse(await ev(box));
    ok(`${w}×${h}: 끝까지 내리면 마지막 칸(계좌)이 버튼에 안 가린다`, u.acct.b <= u.foot.t, JSON.stringify(u));
  }
  // 금액 칸 '원' 단위가 입력과 겹치지 않는다
  const t6 = JSON.parse(await ev("(function(){var i=document.getElementById('fAmount'); i.value='1,234,567,890'; var u=document.querySelector('#overlay .amt-u').getBoundingClientRect(), r=i.getBoundingClientRect(); var cs=getComputedStyle(i); return JSON.stringify({fs:cs.fontSize, padR:cs.paddingRight, uLeft:Math.round(u.left), contentRight:Math.round(r.right-parseFloat(cs.paddingRight))})})()"));
  ok("금액 글자 42px, '원'이 입력 영역 밖(오른쪽)에 있다", t6.fs === "42px" && t6.uLeft >= t6.contentRight, JSON.stringify(t6));


  // ⑥ 이어 적기 — 실제로 눌러서. 저장은 메모리에만 남는 가짜 insert 로 바꾼다
  await ev(`(()=>{const f=sb.from.bind(sb);let n=0;window.__ins=[];
    sb.from=t=>{const b=f(t);b.insert=p=>{const r={...p,id:"new"+(++n)};__ins.push(r);
      return {select:()=>({single:()=>new Promise(s=>setTimeout(()=>s({data:r,error:null}),80))})}};return b};
    window.backupToSheet=()=>{}; window.syncInBackground=async()=>{}; closeSheet(); openSheet(); return 1})()`);
  await sleep(300);
  const at = async sel => {
    await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}),r=e.getBoundingClientRect(),f=document.querySelector("#overlay .s-foot").getBoundingClientRect();
      if(!e.closest(".s-foot")&&(r.bottom>f.top||r.top<70))e.scrollIntoView({block:"center"})})()`);
    return JSON.parse(await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return JSON.stringify([r.left+r.width/2,r.top+r.height/2])})()`));
  };
  let taps = 0; const press = async sel => { taps++; await tap(...await at(sel)); await sleep(60); };
  const type = text => send("Input.insertText", { text });
  await press('.dnav-b[aria-label="하루 전"]');                 // 지난 날짜
  await press("#fMethodChips .opt:nth-child(2)");              // 첫 건에서만 결제수단을 고른다
  await ev("$('overlay').scrollTop=0; $('fAmount').focus(); 1");
  await type("12000"); await press("#fCategoryChips .opt:nth-child(1)"); await press("#fMemo"); await type("첫 건");
  const headH = await ev("document.querySelector('.s-top').offsetHeight");
  await press("#moreBtn"); await sleep(250);
  ok("저장 건수가 떠도 제목줄 높이가 그대로(아래 버튼이 안 밀린다)", (await ev("document.querySelector('.s-top').offsetHeight")) === headH);
  ok("저장 뒤 금액 칸에 커서가 있다", (await ev("document.activeElement.id")) === "fAmount");
  await ev("(function(){var r=render; window.__renders=0; render=function(){ window.__renders++; return r(); }})(); 1");      // 뒤 화면을 몇 번 그렸나
  taps = 0;
  await type("4500"); await press("#fCategoryChips .opt:nth-child(3)"); await press("#fMemo"); await type("둘째 건"); await press("#moreBtn"); await sleep(250);
  const s6 = JSON.parse(await ev("JSON.stringify({ins:__ins, open:document.getElementById('overlay').classList.contains('open'), done:document.getElementById('sheetDone').textContent, y:(()=>{const d=new Date();d.setDate(d.getDate()-1);return ymd(d)})()})"));
  // 적는 동안 뒤 화면을 다시 그리면(스크롤 복원 포함) 폰에서 키보드·화면이 흔들린다 → 닫을 때 한 번만
  const seq1 = await ev("__renders");
  ok("시트가 열려 있는 동안 뒤 화면을 다시 그리지 않는다", seq1 === 0, `${seq1}번 그렸다`);
  const [a1, b1] = s6.ins;
  ok("이어 적을 때 세 번 누르면 한 건이 끝난다", taps === 3 && s6.ins.length === 2 && b1.amount === 4500 && b1.memo === "둘째 건" && s6.open, JSON.stringify(s6));
  ok("날짜·결제수단이 이어지고 카테고리는 새로 고른 것", !!b1 && a1.date === s6.y && b1.date === s6.y && !!b1.method && b1.method === a1.method && b1.category !== a1.category);
  ok("2건 저장, 합계가 보인다", /^2건 저장, 합계 16,500원/.test(s6.done), s6.done);

  await ev("closeSheet(); 1");
  ok("시트를 닫으면 그때 한 번 그린다", (await ev("__renders")) === 1 && (await ev("ROWS.filter(r=>/^new[12]$/.test(r.id)).length")) === 2);

  // ⑦ 안내가 시트 위에 보인다
  const seen = "(()=>{const t=document.getElementById('toast');t.style.pointerEvents='auto';const r=t.getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);t.style.pointerEvents='';return JSON.stringify({text:t.textContent,on:t.classList.contains('show'),hit:e&&e.id})})()";
  await ev("closeSheet(); openSheet(); document.activeElement.blur(); saveEntry(); 1"); await sleep(400);
  const s7 = JSON.parse(await ev(seen));
  ok("금액이 비면 안내가 시트 위에 보인다", s7.on && s7.hit === "toast" && /금액/.test(s7.text), JSON.stringify(s7));
  await ev("$('fAmount').value='1,000'; pickChip('fCategory',0); saveEntry(); 1"); await sleep(400);
  const s7b = JSON.parse(await ev("(()=>{const r=document.getElementById('fMethodChips').getBoundingClientRect(),f=document.querySelector('#overlay .s-foot').getBoundingClientRect(),h=document.querySelector('.s-top').getBoundingClientRect();return JSON.stringify({top:r.top,bottom:r.bottom,foot:f.top,head:h.bottom,miss:document.getElementById('rowMethod').classList.contains('miss')})})()"));
  ok("결제수단이 비면 그 칸이 보이는 자리로 간다", s7b.miss && s7b.top >= s7b.head && s7b.bottom <= s7b.foot, JSON.stringify(s7b));

  // ⑧ 키보드 — 헤드리스엔 키보드가 없어 visualViewport 를 줄여 흉내낸다
  await ev("closeSheet(); openSheet(); 1"); await sleep(200);
  await ev("Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>innerHeight-260}); $('fMemo').focus(); visualViewport.dispatchEvent(new Event('resize')); 1"); await sleep(250);
  const s8 = JSON.parse(await ev(box));
  ok("키보드가 떠도 저장 버튼이 그 위에 있다", s8.foot.b <= s8.vh - 260 && s8.hit === "saveBtn", JSON.stringify(s8));
  ok("키보드가 떠도 적던 메모 칸이 보인다", s8.memo.b <= s8.foot.t && s8.memo.t >= s8.head.b, JSON.stringify(s8));
  await ev("delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); 1"); await sleep(150);
  const s8b = JSON.parse(await ev(box));
  ok("키보드가 내려가면 제자리로", Math.abs(s8b.foot.b - s8b.vh) <= 1, JSON.stringify(s8b));

  // ⑨ 분석 — 달라진 줄 → 내역, 월별 막대의 달 누르기, 펼친 칸은 다시 그려도 그대로
  await ev("closeSheet(); memberFilter='정우'; periodProgress=function(){return {day:15,len:30}}; setAnView('spend'); goTab('analysis'); 1"); await sleep(400);
  const nm9 = await ev("document.querySelector('.df-n').firstChild.textContent");
  await press(".df"); await sleep(300);
  ok("분석에서 달라진 줄을 누르면 그 카테고리 내역", (await ev("tab")) === "list" && (await ev("searchQ")) === nm9 && (await ev("document.querySelectorAll('#listResults .item').length")) > 0, nm9);
  await ev("searchQ=''; goTab('analysis'); setAnView('tax'); 1"); await sleep(300);
  await press(".more:nth-of-type(2) summary"); await sleep(200);
  const mo = "document.querySelector('.more:nth-of-type(2)')";
  ok("월별로 쓴 돈이 펼쳐진다", await ev(mo + ".open"));
  const i9 = await ev("_tyStash.months.length") - 2;
  await press(".mo button:nth-child(" + (i9 + 1) + ")"); await sleep(150);
  const s9 = JSON.parse(await ev("JSON.stringify({b:document.querySelector('#tyMonth b').textContent, on:[...document.querySelectorAll('.mo button')].findIndex(function(b){return b.classList.contains('on')}), t:document.getElementById('tyMonth').textContent, want:won(_tyStash.months[" + i9 + "][2])})"));
  ok("달을 누르면 그 달의 금액이 나온다", s9.b === (i9 + 1) + "월" && s9.on === i9 && s9.t.includes(s9.want), JSON.stringify(s9));
  await ev("renderKeepScroll(); 1"); await sleep(150);
  ok("다시 그려도 펼친 칸과 고른 달이 그대로", (await ev(mo + ".open")) && (await ev("document.querySelector('#tyMonth b').textContent")) === s9.b);

  // ⑩ 설정 — 구분을 고르면 그 자리에서 바뀌고(가짜 DB), 삭제 버튼은 옆 칸과 안 겹친다
  await ev("openSet('methods','정우'); 1"); await sleep(300);
  await ev("(function(){var s=document.querySelector('.tym-sel'); s.value='check'; s.dispatchEvent(new Event('change'));})(); 1"); await sleep(300);
  ok("결제수단 구분을 바꾸면 바로 반영된다", (await ev("MTMAP['정우'][MASTER['정우'].methods[0]]")) === "check" && (await ev("document.querySelector('.tym-sel').value")) === "check" && (await ev("setView")) === "methods");
  const gap = await ev("(function(){var r=document.querySelector('.m-item'), a=r.querySelector('.tym-sel').getBoundingClientRect(), b=r.querySelector('.m-del').getBoundingClientRect(); return b.left-a.right})()");
  ok("고르는 칸과 삭제 버튼 사이가 8px 이상", gap >= 8, String(gap));

  ws.close(); edge.kill();
  console.log(bad ? `\n${bad} FAILED` : "\nALL PASS");
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
