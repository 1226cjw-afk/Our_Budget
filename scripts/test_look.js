// 화면 색 검사 — 브라우저가 '라이트'라고 알리면서 화면을 강제로 어둡게 칠할 때(삼성 인터넷)도 우리 다크 화면이 나오는가.
//   2026-12-24: 다크 색을 두 번 고쳤는데 사용자 폰은 그대로였다. 그 폰은 다크 규칙을 한 번도 쓰지 않고 있었다.
//   다른 검사들은 prefers-color-scheme 을 dark 로 흉내 내서 이 경우를 못 봤다.
//   ⚠️ 여기서 켜는 강제 다크는 크로뮴의 것이다. 삼성 인터넷의 칠하는 방식과 완전히 같지는 않다.
//   사용: node scripts/test_look.js [검사할 html]
const http = require("http"), os = require("os"), path = require("path"), fs = require("fs");
const { spawn } = require("child_process");
const { MOCK } = require(path.join(__dirname, "lib_mock.js"));
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const EDGE = process.env.BROWSER || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const XARGS = process.platform === "linux" ? ["--no-sandbox"] : [];
const PORT = 9437;
const get = p => new Promise((res, rej) => { http.get({ host: "127.0.0.1", port: PORT, path: p }, r => { const b = []; r.on("data", d => b.push(d)); r.on("end", () => res(Buffer.concat(b).toString("utf8"))); }).on("error", rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + n + (c || !d ? "" : "  — " + d)); };
  const tmp = path.join(os.tmpdir(), "ourbudget-look.html");
  fs.writeFileSync(tmp, fs.readFileSync(SRC, "utf8").replace("</head>", () => "<script>" + MOCK + "</script>\n</head>"));
  const edge = spawn(EDGE, [...XARGS, "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(os.tmpdir(), "ob-look")}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  try {
    for (let i = 0; i < 100; i++) { try { await get("/json/version"); break; } catch { await sleep(100); } }
    const ws = new WebSocket(JSON.parse(await get("/json/list")).find(t => t.type === "page").webSocketDebuggerUrl);
    let id = 0; const pend = new Map();
    const send = (m, p = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
    await new Promise(r => ws.addEventListener("open", r));
    ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || { error: m.error }); pend.delete(m.id); } });
    const ev = async x => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return "오류: " + (r.exceptionDetails.exception.description || "").slice(0, 120); return r.result.value; };
    await send("Page.enable"); await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["*@supabase/supabase-js*", "*script.google.com*"] });
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send("Emulation.setScrollbarsHidden", { hidden: true });   // 스크롤바가 잠깐 찍히면 똑같은 화면도 다르게 나온다
    // os = 브라우저가 알리는 값, force = 브라우저가 멋대로 어둡게 칠하는가
    const open = async (os_, force) => {
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: os_ }] });
      const f = await send("Emulation.setAutoDarkModeOverride", force ? { enabled: true } : {});
      if (f.error) throw new Error("이 브라우저는 강제 다크를 흉내 낼 수 없다");
      await ev("window.__old=1"); await send("Page.navigate", { url: "file:///" + tmp.replace(/\\/g, "/") });
      for (let i = 0; i < 80; i++) { await sleep(100); if (await ev("!window.__old && typeof ROWS!=='undefined' && ROWS.length>0 && !ROWS_PARTIAL") === true) break; }
      await ev("document.fonts.ready.then(()=>1)");
      await ev("try{closeDeviceUser()}catch(e){}; setMemberFilter('정우'); goTab('home'); 1"); await sleep(450);
    };
    const shot = async () => (await send("Page.captureScreenshot", { format: "png" })).data;
    const bg = () => ev("getComputedStyle(document.body).backgroundColor");
    const DARK = "rgb(14, 15, 18)", LIGHT = "rgb(242, 243, 245)";

    await ev("1"); await open("dark", false);
    await ev("try{localStorage.removeItem('ourbudget.look')}catch(e){}; 1"); await open("dark", false);
    const real = await shot();
    ok("자동: 폰이 다크라고 알리면 우리 다크 화면", await bg() === DARK, await bg());
    await open("light", false);
    ok("자동: 라이트라고 알리면 밝은 화면", await bg() === LIGHT, await bg());

    // 2026-12-26 폰 사진: '자동'인 채로 라이트 화면이 덧칠돼 있었다. 고르지 않아도 우리 다크가 나와야 한다
    await open("light", true);
    ok("자동: 라이트라고 알리면서 덧칠하는 브라우저면 우리 다크 화면", await bg() === DARK, await bg());
    ok("그 화면이 진짜 다크 화면과 똑같다", await shot() === real);
    const ua = await ev("navigator.userAgent");
    await send("Network.setUserAgentOverride", { userAgent: ua + " SamsungBrowser/29.0" }); await open("light", false);
    ok("자동: 삼성 인터넷이면 우리 다크 화면", await bg() === DARK, await bg());
    await ev("setLook('light'); 1"); await open("light", false);
    ok("삼성 인터넷에서도 '밝게'를 고르면 밝다", await bg() === LIGHT, await bg());
    await ev("setLook('auto'); 1"); await send("Network.setUserAgentOverride", { userAgent: ua });

    await open("light", true);
    ok("강제 다크에서 하얀 테두리로 남을 글자가 없다", await ev("[...document.querySelectorAll('svg text')].length>0 && [...document.querySelectorAll('svg text')].every(t=>getComputedStyle(t).stroke==='none')") === true);

    // 설정에서 실제로 눌러 고른다
    await ev("goTab('master'); openSet('look'); 1"); await sleep(250);
    const tap = async label => {
      const p = JSON.parse(await ev(`(()=>{const b=[...document.querySelectorAll('#main .seg button')].find(b=>b.textContent==='${label}'); if(!b) return 'null'; const r=b.getBoundingClientRect(); return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()`) || "null");
      if (!p) return false;
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: p[0], y: p[1], button: "left", clickCount: 1 });
      await sleep(200); return true;
    };
    ok("설정에 '어둡게'가 있다", await tap("어둡게"));
    ok("누르면 바로 우리 다크 화면이 된다", await bg() === DARK, await bg());
    ok("고른 칸이 표시된다", await ev("[...document.querySelectorAll('#main .seg button')].filter(b=>b.classList.contains('on')).map(b=>b.textContent).join()") === "어둡게");
    ok("상태 표시줄 색도 어둡다", await ev("[...document.querySelectorAll('meta[name=\"theme-color\"]')].every(m=>m.content==='#0E0F12')") === true);

    await open("light", true);
    ok("다시 열어도 어둡다", await bg() === DARK, await bg());
    ok("강제로 칠하는 브라우저에서도 진짜 다크 화면과 똑같이 그려진다", await shot() === real);

    // 2026-12-26: '어둡게'를 골라도 폰에서는 그대로라고 했다. 삼성 인터넷은 이미 어두운 화면의 바탕색도 다시 칠하고 어두운 글자를 희게 바꾼다.
    // 이 크로뮴의 강제 다크는 그보다 약해서, 바탕색과 글자색을 통째로 빼앗고도 색이 남는지를 본다
    await ev("goTab('home'); 1"); await sleep(450);
    const clip = async sel => {
      const r = JSON.parse(await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return JSON.stringify([r.x,r.y,r.width,r.height])})()`) || "null");
      if (!r || r[2] < 1 || r[3] < 1) return null; await sleep(80);
      return (await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false, clip: { x: Math.ceil(r[0] + r[2] * .2), y: Math.ceil(r[1] + r[3] * .2), width: Math.max(1, Math.floor(r[2] * .6)), height: Math.max(1, Math.floor(r[3] * .6)), scale: 1 } })).data;
    };
    // 칠해진 면은 전부 #141414 로, 어두운 글자는 전부 흰색으로 — 덧칠하는 브라우저가 할 수 있는 가장 심한 짓이다
    const rob = on => ev(on ? `(()=>{ const n=c=>(c.match(/[\\d.]+/g)||[]).map(Number); window.__rob=[...document.querySelectorAll('body,body *')].map(e=>[e,e.getAttribute('style'),getComputedStyle(e).backgroundColor,getComputedStyle(e).color]);
      __rob.forEach(([e,,b,c])=>{ b=n(b); c=n(c); if(b.length<4||b[3]>0) e.style.setProperty('background-color','#141414','important'); if(c[0]+c[1]+c[2]<200) e.style.setProperty('color','#fff','important'); }); })(); 1`
      : "__rob.forEach(([e,s])=>s===null?e.removeAttribute('style'):e.setAttribute('style',s)); 1");
    const same = async (name, sel) => { const a = await clip(sel); await rob(true); await sleep(60); const b = await clip(sel); await rob(false); ok("바탕색을 다시 칠해도 그대로: " + name, a !== null && a === b, a === null ? sel + " 가 화면에 없다" : "색이 바뀐다"); };
    await same("적기 버튼(노랑과 그 위의 +)", ".fab"); await same("달력의 쓴 돈 막대", ".cd-b .c0"); await same("고른 메뉴", ".tab.on"); await same("카드", ".card .cal-h");
    await ev("goTab('analysis'); 1"); await sleep(450);
    await same("가장 많이 쓴 요일의 노란 막대", ".wk-b i.top"); await same("다른 요일의 막대", ".wk-b i:not(.top)");
    await ev("goTab('budget'); 1"); await sleep(450); await same("예산 막대", ".l-bar-w");
    await ev("openSheet(); 1"); await sleep(450); await same("저장 버튼", "#overlay .s-btn.main"); await ev("closeSheet(); 1");

    // 앱 글꼴을 못 쓰는 폰(글꼴 요청을 막아 흉내 낸다) — 설정에서 까닭을 알려준다
    const notice = () => ev("goTab('master'); openSet('look'); document.getElementById('main').textContent.includes('폰 글꼴로 보여요')");
    ok("앱 글꼴을 쓰는 폰에는 글꼴 안내가 없다", await ev("fontOn()") === true && await notice() === false);
    await send("Network.setBlockedURLs", { urls: ["*@supabase/supabase-js*", "*script.google.com*", "*pretendard*"] }); await send("Network.setCacheDisabled", { cacheDisabled: true });
    await ev("setLook('light'); 1"); await open("light", false);
    ok("앱 글꼴을 못 쓰면 설정 › 화면 색에서 알려준다", await notice() === true);
    await send("Network.setBlockedURLs", { urls: ["*@supabase/supabase-js*", "*script.google.com*"] });

    await ev("setLook('light'); 1"); await open("dark", false);
    ok("'밝게'를 고르면 폰이 다크여도 밝다", await bg() === LIGHT, await bg());
    await ev("setLook('auto'); 1"); await sleep(100);
    ok("'자동'으로 돌리면 다시 폰을 따른다", await bg() === DARK && await ev("localStorage.getItem('ourbudget.look')") === null, await bg());
    ws.close();
  } catch (e) { bad++; console.log("FAIL 검사가 멈췄다 — " + e.message); }
  finally { edge.kill(); try { fs.unlinkSync(tmp); } catch {} }
  console.log(bad ? `\n${bad}건 FAIL` : "\nALL PASS"); process.exit(bad ? 1 : 0);
})();
