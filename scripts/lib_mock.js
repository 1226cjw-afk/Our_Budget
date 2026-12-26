// 렌더·기능 검증용 가짜 Supabase 클라이언트 + 합성 데이터.
// shot_theme.js 와 test_date_field.js 가 함께 쓴다 — 데이터를 두 벌 유지하면 어긋난다.
//
// ⚠️ 실서비스 DB 를 건드리지 않기 위한 장치다. 저장·수정·삭제는 이 페이지의 메모리(DATA)에만 남고 새로 열면 사라진다.
//    구글 시트 백업(fetch)도 여기서 막고 보내려던 것만 window.__sheet 에 적는다 — 진짜 시트에 가짜 행이 들어가면 안 된다.
// ⚠️ <head> 에 동기 삽입할 것. CDN(supabase-js)은 Network.setBlockedURLs 로 함께 막아야 한다 —
//    CDN 이 defer 라 나중에 실행되면 window.supabase 를 도로 덮어쓴다.

/* ══════ 가짜 데이터 — 실제 분포를 닮게 합성한다 (가족 실데이터를 쓰지 않는다) ══════ */
const MOCK = `
(function(){
  var CATS=[["식비",42],["장보기",14],["공과금",9],["교통/차량",11],["카페",13],
            ["의료",4],["문화",5],["구독",4]];
  var ACC={"정우":["국민은행","현대카드"],"지현":["신한은행","카카오뱅크"]};
  var MET={"정우":["현대카드","현금","자동이체"],"지현":["신한카드","카카오페이","자동이체"]};
  // 메모에 달(月)을 박지 말 것 — 위 앵커가 상대 날짜라 '8월 전기요금'이 9월 행에 붙는다
  var MEMO=["회사 근처 백반","주말 장보기","전기요금","주유","친구 만남","정기 검진","","",""];
  // ⚠️ 앵커를 고정 날짜로 두지 말 것 (2026-08-30 에 실제로 썩었다).
  //    원래 2026-08-24 고정이었는데, 그날이 지나자 합성 행이 전부 '이전 주기'로 떨어져
  //    shot_theme 의 내역·분류 스크린샷이 "내역이 없어요" 빈 화면으로 찍히고 있었다.
  //    앱이 죽은 게 아니라 검증 도구가 조용히 아무것도 안 보게 된 것이라 알아채기 어렵다.
  //    → 오늘 기준 상대 날짜로 만든다. 대신 스크린샷은 날마다 조금씩 달라진다(그게 정상).
  var ANCHOR = new Date(); ANCHOR.setHours(12,0,0,0);   // 정오 고정 — 타임존 경계에서 하루 밀리는 것 방지
  function d(off){var t=new Date(ANCHOR);t.setDate(t.getDate()-off);
    return t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0");}
  // 정우(25일 시작)의 k주기 전 시작일. more 는 거기서 며칠 더 — 리포트의 기간은 실제 주기와 맞아야 그 주기 내역으로 갈 수 있다
  function cyc(k,more){var t=new Date(ANCHOR.getFullYear(),ANCHOR.getMonth()-(ANCHOR.getDate()<25?1:0)-k,25+(more||0),12);
    return t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0");}
  var rows=[],id=0;
  function pick(a,i){return a[i%a.length];}
  for(var k=0;k<180;k++){
    var m = k%3===0 ? "지현" : "정우";
    var c = pick(CATS,(k*7)%CATS.length)[0];
    rows.push({id:"r"+(++id),date:d(Math.floor(k*0.62)),amount:(3+((k*37)%78))*1000,
      type:"지출",category:c,account:pick(ACC[m],k),member:m,method:pick(MET[m],k),memo:pick(MEMO,k)});
  }
  for(var j=0;j<6;j++){
    rows.push({id:"r"+(++id),date:d(j*30+2),amount:2800000,type:"입금",category:"월급",
      account:"국민은행",member:"정우",method:null,memo:"급여"});
  }
  // 계좌간 이동 한 쌍 (지출+입금 2건으로 풀린다 — type 에 '이동' 은 없다)
  rows.push({id:"r"+(++id),date:d(2),amount:500000,type:"지출",category:"계좌간 이동",
    account:"국민은행",member:"정우",method:null,memo:null});
  rows.push({id:"r"+(++id),date:d(2),amount:500000,type:"입금",category:"계좌간 이동",
    account:"현대카드",member:"정우",method:null,memo:null});

  var master=[];
  ["정우","지현"].forEach(function(m){
    CATS.concat([["월급",0]]).forEach(function(c){master.push({member:m,type:"category",value:c[0]});});
    MET[m].forEach(function(v){master.push({member:m,type:"method",value:v});});
    ACC[m].forEach(function(v){master.push({member:m,type:"account",value:v});});
  });

  // left = 오늘부터 며칠 뒤에 나가는가(음수면 지났다)
  function fx(m,name,cat,amt,left,met,acc){ return {id:"f"+(++id),member:m,name:name,category:cat,amount:amt,due_day:Number(d(-left).slice(8)),
    method:met,account:acc,done_period:null,created_at:"2026-01-01T00:00:00+00:00"}; }
  rows.push({id:"r"+(++id),date:d(1),amount:55000,type:"지출",category:"문화",account:"현대카드",member:"정우",method:"현대카드",memo:"헬스장"});
  // 매달 같은 날 나간 것 — 고정 지출 등록 후보로 뜬다
  for(var w=1;w<=3;w++){ var t0=new Date(ANCHOR.getFullYear(),ANCHOR.getMonth()-w,10,12);
    rows.push({id:"r"+(++id),date:t0.getFullYear()+"-"+String(t0.getMonth()+1).padStart(2,"0")+"-10",amount:33000,type:"지출",category:"공과금",
      account:"국민은행",member:"정우",method:"자동이체",memo:"인터넷"}); }

  var DATA={
    members:[{name:"정우"},{name:"지현"}],
    transactions:rows,
    category_limits:[
      {member:"정우",category:"식비",monthly_limit:600000},
      {member:"정우",category:"카페",monthly_limit:75000},
      {member:"정우",category:"교통/차량",monthly_limit:300000},
      {member:"지현",category:"장보기",monthly_limit:400000}
    ],
    master_data:master,
    app_settings:[
      {key:"billing_start_정우",value:"25"},{key:"billing_start_지현",value:"21"},
      {key:"warn_threshold",value:"80"},
      {key:"cat_icon_식비",value:"🍚"},{key:"cat_icon_카페",value:"☕"},
      {key:"cat_icon_공과금",value:"💡"},{key:"cat_icon_장보기",value:"🛒"},
      {key:"cat_icon_교통/차량",value:"⛽"},{key:"cat_icon_월급",value:"💰"},
      {key:"cat_icon_의료",value:"🏥"},{key:"cat_icon_문화",value:"🎬"},
      {key:"cat_icon_구독",value:"📺"}
    ],
    // 월간 리포트 — 렌더 검증용 합성 글(실제 리포트 아님). 첫 것은 펼쳐지고 둘째(긴 글)는 접힌 상태로 찍힌다
    monthly_reports:[
      {member:"정우",period_start:cyc(1),period_end:cyc(0,-1),headline:"식비와 카페가 늘어 평균을 조금 넘었어요",
       md:"## 한눈에\\n식비와 카페가 같이 늘어 평균을 조금 넘었어요. 나머지는 **평소대로**예요.\\n\\n## 어디에 썼나\\n- 식비가 늘어난 건 주말 외식 때문이에요.\\n\\n## 눈에 띈 것\\n- **카페 한도를 넘었어요** — 주중 점심 뒤에 산 것이 대부분이에요.\\n- **중복 입력 의심 1건**: 같은 날 같은 금액의 장보기가 두 번 적혀 있어요. 한 번 산 거라면 하나를 지워 주세요.\\n- 공과금 **3.3만원**은 매달 같은 날 나가요.\\n\\n## 다음 주기 제안\\n- **주말 외식 한 번 줄이기** — 한 번에 4만원쯤이라 식비가 평균으로 돌아와요.\\n- **카페 한도를 9만원으로 올리기** — 지난 세 주기 모두 7만원을 넘었어요.\\n\\n## 지난 제안 돌아보기\\n- **구독 하나 정리하기** — 이번에도 같은 금액이 나갔어요.",
       created_at:new Date(ANCHOR.getTime()-864e5).toISOString()},
      {member:"정우",period_start:cyc(2),period_end:cyc(1,-1),headline:"지출이 평균 수준으로 안정적이었어요",
       md:"## 한눈에\\n이 주기의 지출은 지난 주기와 비슷했고 평균보다 조금 적었어요. 늘어난 곳과 줄어든 곳이 서로 비슷한 크기라 합계는 거의 그대로예요. 이 주기의 지출은 지난 주기와 비슷했고 평균보다 조금 적었어요. 늘어난 곳과 줄어든 곳이 서로 비슷한 크기라 합계는 거의 그대로예요. \\n\\n이 주기의 지출은 지난 주기와 비슷했고 평균보다 조금 적었어요. 늘어난 곳과 줄어든 곳이 서로 비슷한 크기라 합계는 거의 그대로예요. \\n이 주기의 지출은 지난 주기와 비슷했고 평균보다 조금 적었어요. 늘어난 곳과 줄어든 곳이 서로 비슷한 크기라 합계는 거의 그대로예요. 이 주기의 지출은 지난 주기와 비슷했고 평균보다 조금 적었어요. 늘어난 곳과 줄어든 곳이 서로 비슷한 크기라 합계는 거의 그대로예요. \\n\\n## 어디에 썼나\\n- 식비가 가장 컸고 장보기가 그 다음이에요.\\n\\n## 눈에 띈 것\\n- 크게 튄 지출은 없었어요.",created_at:new Date(ANCHOR.getTime()-31*864e5).toISOString()}
    ],
    // 고정 지출 — 지난 것·곧 나갈 것·한참 남은 것·기록된 것·표시한 것이 한 화면에 다 나오게
    budgets:[
      {owner:"전체",category:"식비",period:"",amount:600000},{owner:"전체",category:"공용비",period:"",amount:300000},{owner:"전체",category:"카페",period:"",amount:150000},
      {owner:"전체",category:"식비",period:"q"+new Date().getFullYear()+"-"+(Math.floor(new Date().getMonth()/3)+1),amount:1500000}],
    fixed_expenses:[
      fx("정우","관리비","공과금",150000,-2,"자동이체","국민은행"), fx("정우","넷플릭스","구독",17000,1,"현대카드","현대카드"),
      fx("정우","자동차 보험","교통/차량",84000,9,null,"국민은행"), fx("정우","헬스장","문화",55000,-1,"현대카드","현대카드"),
      fx("지현","통신요금","공과금",48000,3,"자동이체","신한은행")
    ],
    tax_map:[
      {member:"정우",type:"method",value:"현대카드",kind:"credit"},
      {member:"정우",type:"method",value:"현금",kind:"cash"},
      {member:"정우",type:"method",value:"자동이체",kind:"none"},
      {member:"정우",type:"category",value:"월급",kind:"income"},
      {member:"지현",type:"method",value:"신한카드",kind:"check"},
      {member:"지현",type:"method",value:"카카오페이",kind:"check"}
    ]
  };

  var realFetch = window.fetch;
  window.__sheet = [];
  window.fetch = function(u, o){
    if(String(u).indexOf("script.google.com") < 0) return realFetch.apply(window, arguments);
    window.__sheet.push(JSON.parse(o.body));
    return Promise.resolve({});
  };
  function builder(table){
    var payload = DATA[table] || [];
    var op = null, body = null, keys = ["id"], skip = false, one = false, conds = [];
    function hit(r){ return conds.every(function(f){ return f(r); }); }
    function write(){
      var t = DATA[table] || (DATA[table] = []), out = [];
      if(op === "delete"){ DATA[table] = t.filter(function(r){ return !hit(r); }); return []; }
      if(op === "update") out = t.filter(hit).map(function(r){ return Object.assign(r, body); });
      else [].concat(body).forEach(function(p){
        var cur = op === "upsert" ? t.filter(function(r){ return keys.every(function(k){ return r[k] === p[k]; }); })[0] : null;
        if(cur && skip) return;                                                       // 이미 있으면 건드리지도 돌려주지도 않는다(ignoreDuplicates)
        if(cur) Object.assign(cur, p); else { cur = Object.assign({id:"new"+(++id), created_at:new Date().toISOString()}, p); t.push(cur); }
        out.push(cur);
      });
      return JSON.parse(JSON.stringify(out));
    }
    var b = {
      insert:function(p){ op="insert"; body=p; return b; }, update:function(p){ op="update"; body=p; return b; },
      upsert:function(p,o){ op="upsert"; body=p; if(o && o.onConflict) keys=o.onConflict.split(","); skip=!!(o && o.ignoreDuplicates); return b; },
      delete:function(){ op="delete"; return b; }, single:function(){ one=true; return b; },
      select:function(){return b;}, order:function(){return b;}, range:function(){return b;}, limit:function(){return b;},
      eq:function(c,v){ conds.push(function(r){ return r[c]===v; }); return b; },          // 거르기는 쓰기에만 — 읽기는 예전처럼 전부 준다
      in:function(c,v){ conds.push(function(r){ return v.indexOf(r[c])>=0; }); return b; },
      // 1차 로드가 최근 RECENT_DAYS일만 받아오는 데 쓴다. 실제로 걸러야 ROWS_PARTIAL 경로가
      // 목에서도 '부분 데이터'가 된다 — 전량을 돌려주면 그 경로를 검증하지 못한다.
      // ⚠️ 앱이 새 필터 메서드를 쓰기 시작하면 여기에도 추가할 것. 없으면 TypeError로
      //    앱 전체가 죽고, 목을 쓰는 검사들이 "JSON parse 실패"라는 엉뚱한 오류로 떨어진다
      gte:function(col,val){ payload = payload.filter(function(r){ return String(r[col]) >= String(val); }); return b; },
      then:function(res){
        // window.__noTable = "표" 로 그 표가 아직 없는 상태를 만든다
        if(window.__noTable === table){ res({data:null,error:{code:"PGRST205",message:"Could not find the table 'public."+table+"' in the schema cache"},count:null}); return Promise.resolve(); }
        if(op){ var w = write(); res({data:one ? w[0] : w, error:null}); return Promise.resolve(); }
        res({data:payload, error:null, count:payload.length}); return Promise.resolve(); }
    };
    return b;
  }
  window.supabase = { createClient:function(){
    return {
      from:builder,
      auth:{
        getSession:function(){return Promise.resolve({data:{session:{user:{email:"mock@local"}}}});},
        onAuthStateChange:function(){return {data:{subscription:{unsubscribe:function(){}}}};},
        signOut:function(){return Promise.resolve({});}
      }
    };
  }};
  try{ localStorage.setItem("ourbudget.deviceUser","정우"); }catch(e){}
})();
`;

// 브라우저 없는 단위테스트용 가짜 <select> — innerHTML 의 <option> 을 파싱하고 value/selectedIndex 를 맞춘다.
// 진짜 select 처럼 없는 값을 넣으면 selectedIndex 가 -1 이 된다('아직 안 고름'이 이걸로 표현된다)
function selectEl() {
  const s = { style: {}, classList: { add(){}, remove(){}, toggle(){}, contains: () => false }, options: [], _i: -1,
              addEventListener(){}, focus(){} };
  Object.defineProperty(s, "innerHTML", { set(h) {
    s.options = [...h.matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map(m => ({ value: m[1], text: m[2] }));
    s._i = s.options.length ? 0 : -1;
  }, get: () => "" });
  Object.defineProperty(s, "value", {
    get: () => (s.options[s._i] || { value: "" }).value,
    set(v) { s._i = s.options.findIndex(o => o.value === v); },
  });
  Object.defineProperty(s, "selectedIndex", { get: () => s._i, set(i) { s._i = i; } });
  s.add = o => s.options.push({ value: o.value, text: o.text });
  return s;
}
const SELECT_IDS = ["fCategory", "fMethod", "fAccount", "fFromAccount", "fToAccount"];

// shot_theme.js·audit_ux.js 가 함께 여는 화면 — "탭:이름" → [설명, 여는 식]
const VIEWS = {
  "home:all": ["홈(전체)", "setMemberFilter('전체');"], "home:list": ["홈 목록", "setHomeView('list');"], "home:who": ["누구 것 메뉴", "toggleWho();"],
  "home:alert": ["홈(알림)", "periodRows(0).filter(function(r){return r.type==='지출'}).forEach(function(r){LIMITS[r.member][r.category]=1000}); setMemberFilter('전체');"],
  "list:cat": ["내역 카테고리별", "setListBy('category'); toggleList(ROWS.find(function(r){return r.member==='정우'&&r.type==='지출'&&!isNeutral(r)}).category);"], "list:met": ["내역 결제수단별", "setListBy('method');"],
  "budget:all": ["부부 예산", "setMemberFilter('전체'); toggleBud('식비');"], "budget:q": ["분기 예산", "setMemberFilter('전체'); setBudUnit('q'); toggleBud('식비');"], "budget:y": ["년 예산", "setBudUnit('y');"],
  "budget:notable": ["예산 표 없음", "BUDGETS={}; BUD_STATE='missing'; setMemberFilter('전체');"], "acct:all": ["계좌(전체)", "setMemberFilter('전체');"],
  "analysis:mid": ["지출(비교)", "periodProgress=function(){return {day:15,len:30}}; render();"],
};
module.exports = { VIEWS, MOCK, selectEl, SELECT_IDS };
