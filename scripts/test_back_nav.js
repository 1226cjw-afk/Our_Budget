// 뒤로가기 = 이전 탭 — 실제 브라우저(헤드리스, 가짜 DB)에서 history.back() 으로 확인한다. ~10초.
//
//   node C:/Users/1226c/Projects/Our_Budget/scripts/test_back_nav.js [다른파일.html]
//   클라우드 리눅스: BROWSER=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node scripts/test_back_nav.js
//
// 왜: 2026-11-26 까지 탭 이동이 history 에 안 남아, 폰에서 뒤로가기를 누르면 앱이 통째로 닫혔다.
//   ① 탭을 눌러 옮긴 뒤 뒤로가기 → 이전 탭 (여러 번)
//   ② 같은 탭을 다시 눌러도 기록이 안 쌓인다
//   ③ 맨 앞(바닥)까지 오면 앱이 안 닫히고 안내 토스트
//   ④ 입력 시트·피커가 열려 있으면 뒤로가기가 탭 대신 레이어를 닫는다(피커 → 시트 순)
//   ⑤ 예산의 '내역 보기' 뒤 뒤로가기 → 예산
//   ⑥ 로그인 화면에선 뒤로가기가 아무것도 안 한다
// ⚠️ 실서비스 DB 를 건드리지 않는다(lib_mock.js).
const http = require("http"), os = require("os"), path = require("path"), fs = require("fs");
const { spawn } = require("child_process");
const ROOT = path.join(__dirname, "..");
const SRC = process.argv[2] || path.join(ROOT, "public", "index.html");
const { MOCK } = require(path.join(__dirname, "lib_mock.js"));
const PORT = 9417;
const EDGE = process.env.BROWSER || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const XARGS = process.platform === "linux" ? ["--no-sandbox"] : [];
const get = p => new Promise((res, rej) => { http.get({ host: "127.0.0.1", port: PORT, path: p }, r => { const b = []; r.on("data", d => b.push(d)); r.on("end", () => res(Buffer.concat(b).toString())); }).on("error", rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, "utf8").replace("</head>", "<script>" + MOCK + "</script>\n</head>");
  const tmp = path.join(os.tmpdir(), "ourbudget-back-nav.html"); fs.writeFileSync(tmp, html);
  const edge = spawn(EDGE, [...XARGS, "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(os.tmpdir(), "ob-back-nav")}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await get("/json/version"); break; } catch { await sleep(500); } }
  const page = JSON.parse(await get("/json/list")).find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl); let id = 0; const pend = new Map();
  const send = (m, p) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  await new Promise(r => ws.addEventListener("open", r));
  ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } });
  await send("Page.enable", {}); await send("Runtime.enable", {});
  await send("Network.enable", {}); await send("Network.setBlockedURLs", { urls: ["*@supabase/supabase-js*"] });
  const ev = async x => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true }); return r.result.value; };
  const tap = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
  // 하단 탭바의 버튼을 실제 좌표로 누른다(goTab 직접 호출이 아니라 사용자가 하는 그대로)
  const tapTab = async label => {
    const p = JSON.parse(await ev(`(function(){var b=[...document.querySelectorAll('#nav .tab')].find(x=>x.textContent.trim()===${JSON.stringify(label)}); var r=b.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()`));
    await tap(p.x, p.y); await sleep(350);
  };
  const back = async () => { await ev("history.back(); 1"); await sleep(400); };
  const st = async () => JSON.parse(await ev("JSON.stringify({tab, href:location.href, main:!!document.getElementById('main'), sheet:document.getElementById('overlay').classList.contains('open'), picker:document.getElementById('pickerOv').classList.contains('open'), toast:document.getElementById('toast').classList.contains('show')?document.getElementById('toast').textContent:'', len:history.length})"));
  let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + n + (d ? "  — " + d : "")); };

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: "file:///" + tmp.replace(/\\/g, "/") }); await sleep(2500);
  await ev("try{closeDeviceUser()}catch(e){}; 1");
  const href0 = (await st()).href;
  ok("시작 탭은 홈", (await st()).tab === "home");

  // ① 탭 세 번 이동 → 뒤로 세 번
  await tapTab("내역"); await tapTab("예산"); await tapTab("분석");
  ok("탭을 누르면 옮겨 간다", (await st()).tab === "analysis");
  await back(); ok("뒤로 → 예산", (await st()).tab === "budget", (await st()).tab);
  await back(); ok("뒤로 → 내역", (await st()).tab === "list", (await st()).tab);
  await back(); ok("뒤로 → 홈", (await st()).tab === "home", (await st()).tab);

  // ①-2 하단 탭에 없는 설정도 똑같이 쌓이고 돌아온다
  await tapTab("내역");
  const g = JSON.parse(await ev("(function(){var r=document.getElementById('hdSet').getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()"));
  await tap(g.x, g.y); await sleep(350);
  ok("헤더 버튼으로 설정이 열리고 버튼이 켜진다", (await st()).tab === "master" && await ev("document.getElementById('hdSet').classList.contains('on') && !document.querySelector('#nav .tab.on')"));
  await tapTab("계좌"); await back(); ok("계좌에서 뒤로 → 설정", (await st()).tab === "master", (await st()).tab);
  await back(); ok("설정에서 뒤로 → 내역", (await st()).tab === "list", (await st()).tab);
  await back();

  // ①-3 설정의 하위 화면 — 뒤로가기, '‹ 설정', 헤더 버튼이 모두 목록으로 돌아온다
  const press = async (sel, wait = 350) => {
    const p = JSON.parse(await ev("(function(){var e=" + sel + "; e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()"));
    await tap(p.x, p.y); await sleep(wait);
  };
  const row = nm => "[...document.querySelectorAll('.set-row')].find(function(e){return e.querySelector('.set-nm').textContent==='" + nm + "'})";
  const set = async () => JSON.parse(await ev("JSON.stringify({tab, set:setView, anView, len:history.length, list:document.querySelectorAll('.set-row').length})"));
  await press("document.getElementById('hdSet')"); await press(row("결제수단"));
  let g2 = await set(); ok("설정에서 결제수단을 누르면 그 화면", g2.set === "methods" && g2.list === 0, JSON.stringify(g2));
  await back(); g2 = await set(); ok("뒤로 → 설정 목록", g2.tab === "master" && !g2.set && g2.list === 12, JSON.stringify(g2));
  await press(row("계좌")); const l3 = (await set()).len;
  await press("document.querySelector('.s-back')"); g2 = await set();
  ok("'‹ 설정' → 목록, 기록은 안 늘어난다", g2.tab === "master" && !g2.set && g2.len === l3, JSON.stringify(g2));
  await back(); ok("그다음 뒤로 → 설정 전에 보던 화면(방금 나온 화면으로 되돌아가지 않는다)", (await set()).tab === "home", JSON.stringify(await set()));
  await press("document.getElementById('hdSet')"); await press(row("카테고리"));
  await ev("(function(){var b=document.querySelector('.s-back'); b.click(); b.click();})()"); await sleep(400);
  g2 = await set(); ok("'‹ 설정'을 빠르게 두 번 눌러도 한 칸만", g2.tab === "master" && !g2.set, JSON.stringify(g2));
  // 헤더의 X — 하위 화면에 있어도 설정을 열기 전 화면으로 한 번에 돌아가고, 그 뒤 뒤로가기가 설정을 다시 열지 않는다
  await press("document.getElementById('hdSet')"); ok("목록에서 X → 설정 전에 보던 화면", (await set()).tab === "home", JSON.stringify(await set()));
  await tapTab("내역"); await press("document.getElementById('hdSet')"); await press(row("카테고리")); await press("document.getElementById('hdSet')"); g2 = await set();
  ok("하위 화면에서 X → 설정 전에 보던 화면", g2.tab === "list" && !g2.set && !(await ev("document.getElementById('hdSet').classList.contains('on')")), JSON.stringify(g2));
  await back(); g2 = await set(); ok("그다음 뒤로 → 설정이 다시 열리지 않는다", g2.tab === "home", JSON.stringify(g2));
  await press("document.getElementById('hdSet')"); await press(row("카테고리")); await press("document.querySelector('.m-ico')");
  ok("(전제) 아이콘 고르기가 열렸다", (await st()).picker);
  await back(); g2 = await set(); ok("하위 화면에서 연 피커 → 뒤로 → 피커만 닫힌다", !(await st()).picker && g2.set === "categories", JSON.stringify(g2));
  await back(); g2 = await set(); ok("한 번 더 뒤로 → 목록", g2.tab === "master" && !g2.set, JSON.stringify(g2));
  await back();
  // 연말정산에서 바로 간 하위 화면은 연말정산으로 돌아온다
  await tapTab("분석"); await ev("MTMAP={}; setAnView('tax'); 1"); await sleep(200);
  await press("document.querySelector('.wc-btn')"); g2 = await set();
  ok("연말정산의 '설정에서 고르기' → 결제수단", g2.tab === "master" && g2.set === "methods", JSON.stringify(g2));
  await back(); g2 = await set(); ok("뒤로 → 연말정산", g2.tab === "analysis" && g2.anView === "tax", JSON.stringify(g2));
  await press("document.querySelector('.wc-btn')"); await press("document.querySelector('.s-back')"); g2 = await set();
  ok("거기서 '‹ 설정' → 설정 목록", g2.tab === "master" && !g2.set && g2.list === 12, JSON.stringify(g2));
  await back(); ok("그다음 뒤로 → 연말정산", (await set()).tab === "analysis", JSON.stringify(await set()));
  await ev("setAnView('spend'); 1"); await back();

  // ② 같은 탭 재탭은 기록을 안 쌓는다
  const l0 = (await st()).len; await tapTab("홈"); await tapTab("홈");
  ok("같은 탭을 다시 눌러도 기록이 안 쌓인다", (await st()).len === l0, `${l0} → ${(await st()).len}`);

  // ③ 바닥까지 → 앱이 안 닫히고 안내
  await back();
  const s3 = await st();
  ok("첫 화면에서 뒤로 → 페이지를 떠나지 않는다", s3.main && s3.href === href0, s3.href);
  ok("첫 화면에서 뒤로 → '한 번 더' 안내 토스트", /한 번 더/.test(s3.toast), s3.toast);

  // ④ 레이어: 피커 → 시트 순으로 닫히고 탭은 그대로
  await tapTab("예산");
  await ev("openSheet(); document.activeElement && document.activeElement.blur(); 1"); await sleep(300);
  await ev("openPicker('fCategory','카테고리'); 1"); await sleep(300);
  await back(); let s4 = await st();
  ok("피커가 열려 있으면 뒤로 → 피커만 닫힌다", !s4.picker && s4.sheet && s4.tab === "budget", JSON.stringify(s4));
  await back(); s4 = await st();
  ok("시트가 열려 있으면 뒤로 → 시트가 닫히고 탭은 그대로", !s4.sheet && s4.tab === "budget", JSON.stringify(s4));
  await back(); s4 = await st();
  ok("레이어를 다 닫은 뒤 뒤로 → 이전 탭(홈)", s4.tab === "home", s4.tab);

  // ④-2 잔액 맞추기 시트도 뒤로가기로 닫힌다
  await tapTab("계좌");
  await ev("document.querySelector('.a-fit').click(); 1"); await sleep(300);
  const balOpen = () => ev("document.getElementById('balOv').classList.contains('open')");
  ok("(전제) 잔액 맞추기 시트가 열렸다", await balOpen());
  await back();
  ok("잔액 맞추기 시트에서 뒤로 → 시트만 닫힌다", !(await balOpen()) && (await st()).tab === "acct" && !(await ev("document.body.classList.contains('sheet-open')")));
  await back();

  // ④-3 한도 제안 시트도 뒤로가기로 닫힌다
  await tapTab("예산");
  await ev("memberFilter='정우'; render(); openSug('정우'); 1"); await sleep(300);
  const sugOpen = () => ev("document.getElementById('sugOv').classList.contains('open')");
  ok("(전제) 한도 제안 시트가 열렸다", await sugOpen());
  await back();
  ok("한도 제안 시트에서 뒤로 → 시트만 닫힌다", !(await sugOpen()) && (await st()).tab === "budget" && !(await ev("document.body.classList.contains('sheet-open')")));
  await back();

  // ④-4 고정 지출: 입력 화면 → 목록 → 닫힘, 한 단계씩.
  // 일부러 '한 번 더 누르면 나가요'가 뜬 바닥에서 연다 — 예전엔 여기서 연 시트가 뒤로가기에 안 닫히고 앱이 닫혔다
  while (!(await ev("!!(history.state&&history.state.base)"))) await back();
  const fv = JSON.parse(await ev("(function(){var b=[...document.querySelectorAll('.sec-a')].find(function(e){return e.textContent==='고정 지출 보기'}); b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()"));
  await tap(fv.x, fv.y); await sleep(300);
  await ev("openFixForm(); document.activeElement.blur(); 1"); await sleep(300);
  const fixSt = async () => JSON.parse(await ev("JSON.stringify({open:document.getElementById('fixOv').classList.contains('open'), form:!!(fix&&fix.form), lock:document.body.classList.contains('sheet-open'), tab})"));
  let f4 = await fixSt(); ok("(전제) 고정 지출 입력 화면이 열렸다", f4.open && f4.form, JSON.stringify(f4));
  await back(); f4 = await fixSt();
  ok("고정 지출 입력 화면에서 뒤로 → 목록으로", f4.open && !f4.form && f4.lock, JSON.stringify(f4));
  await back(); f4 = await fixSt();
  ok("고정 지출 목록에서 뒤로 → 시트만 닫힌다", !f4.open && !f4.lock && f4.tab === "home", JSON.stringify(f4));
  await ev("openFix('정우'); recordFix(FIXED.find(function(f){return f.member==='정우'}).id); 1"); await sleep(300);
  await back(); f4 = await fixSt();
  ok("기록하려고 연 입력 시트에서 뒤로 → 고정 지출 목록으로", f4.open && !f4.form && f4.lock && !(await st()).sheet, JSON.stringify(f4));
  await back(); f4 = await fixSt();
  ok("거기서 뒤로 → 닫힌다", !f4.open && !f4.lock && f4.tab === "home", JSON.stringify(f4));

  // ⑤ 예산에서 내역 보기 → 뒤로 → 예산
  await tapTab("예산");
  await ev("document.querySelector('.b-row').click(); 1"); await sleep(300);
  const p5 = JSON.parse(await ev("(function(){var c=document.querySelector('.b-go'); c.scrollIntoView({block:'center'}); var r=c.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()"));
  await tap(p5.x, p5.y); await sleep(400);
  ok("예산에서 '내역 보기'를 누르면 내역으로", (await st()).tab === "list");
  await back(); ok("그 뒤 뒤로 → 예산", (await st()).tab === "budget", (await st()).tab);

  // ⑥ 로그인 화면에선 아무것도 안 한다
  await tapTab("계좌");
  await ev("showAuth(); 1"); await sleep(200);
  await back();
  const s6 = JSON.parse(await ev("JSON.stringify({tab, auth:document.getElementById('authOv').classList.contains('open')})"));
  ok("로그인 화면에서 뒤로 → 탭이 바뀌지 않고 게이트가 그대로", s6.tab === "acct" && s6.auth, JSON.stringify(s6));

  ws.close(); edge.kill();
  console.log(bad ? `\n${bad} FAILED` : "\nALL PASS");
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
