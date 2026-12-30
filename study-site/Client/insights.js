// The dashboard runs instead of the study app. Only aggregate counts enter it.
async function showVisitInsights(loadReport) {
  document.title = "방문 통계 · 정처기 오답노트";
  const host = document.createElement("div");
  const root = host.attachShadow({mode:"open"});
  const icons = {
    back: "M20 12H4m7-7-7 7 7 7",
    lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
    refresh: "M3 5v6h6M3.5 10a9 9 0 1 1 1.6 8",
    chart: "M4 4v16h16M8 16v-4m5 4V5m5 11V9",
    visitor: "M4 21a8 8 0 0 1 16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    returning: "M8 4 3 9l5 5M3 9h12a5.5 5.5 0 0 1 0 11H9",
    rate: "M5 19 19 5M9 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"
  };
  const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>`;
  root.innerHTML = `
    <style>
      :host {display:block;min-height:100vh;background:#f4f7fa;color:#12283d;line-height:1.55;
        font:16px/1.55 "Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;
        font-variant-numeric:tabular-nums;word-break:keep-all;overflow-wrap:anywhere;
        --muted:#56667a;--line:#dce4ed;--blue:#174ea5;--sky:#8fbaff;--teal:#087565}
      * {box-sizing:border-box}
      [hidden] {display:none!important}
      h1,h2,p {margin:0}
      h1 {font-size:clamp(1.55rem,4vw,2.15rem);letter-spacing:-.055em}
      h2 {font-size:1.12rem;letter-spacing:-.04em}
      button,input,select {font:inherit;color:inherit}
      button,select,summary {cursor:pointer}
      button,a,select {touch-action:manipulation}
      :focus-visible {outline:3px solid #4180dc;outline-offset:3px}
      svg {width:1.15rem;height:1.15rem;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
      .row,button,a,.brand,.badge {display:flex;align-items:center;gap:8px}
      .row {justify-content:space-between;gap:16px;flex-wrap:wrap}
      header {background:#12283d;color:white}
      header>div,main {width:min(100% - 48px,1056px);margin:auto}
      header>div {min-height:68px;padding:10px 0}
      .logo,.badge {display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:#dceaff;color:#1a3e71;font-size:1.3rem}
      a {color:white;text-decoration:none;font-size:.9rem}
      a:hover {text-decoration:underline}
      main {padding:32px 0 40px}
      .card {border:1px solid var(--line);border-radius:16px;padding:22px;background:white;box-shadow:0 3px 10px #17345405}
      button,select,input {background:white;border:1px solid #cad6e4;border-radius:9px;min-height:42px;padding:8px 14px;font-size:.91rem;font-weight:700}
      button {justify-content:center}
      button:hover,select:hover {background:#edf4ff}
      button:disabled {opacity:.65;cursor:progress}
      form {margin:clamp(12px,9vh,104px) auto 0;max-width:430px}
      form.card {padding:clamp(20px,5vw,36px)}
      form .badge {width:48px;height:48px;margin-bottom:18px}
      form svg {width:24px;height:24px}
      form p,#period,.note {font-size:.9rem;color:var(--muted)}
      form label {font-size:.88rem;font-weight:700;display:block;margin-top:24px}
      form button,input {margin-top:8px;width:100%;min-height:48px;font-size:1rem}
      input {font-weight:400}
      form button {background:var(--blue);color:white;border:0;margin-top:14px}
      form button:hover {background:#123e84}
      .error {font-size:.9rem;color:#982431;margin-top:12px}
      .error:empty {display:none}
      .tools {display:flex;gap:8px}
      .filters {margin:24px 0 16px}
      .filters select {min-width:184px}
      #ranges {display:flex;border:1px solid var(--line);border-radius:12px;background:white;padding:3px}
      #ranges button {border:0;flex:1 0 auto;min-height:36px}
      #ranges [aria-pressed=true] {background:var(--blue);color:white}
      .numbers {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:16px}
      .numbers .card {display:grid;gap:10px;min-width:0}
      .numbers strong {font:700 clamp(1.65rem,4vw,2.3rem)/1.2 system-ui,sans-serif;letter-spacing:-.045em;overflow-wrap:anywhere}
      .numbers h2 {font-size:.96rem;color:#405269}
      .numbers .badge {color:var(--blue);background:#edf4ff}
      .numbers .card:nth-child(2) .badge {color:var(--teal);background:#dbf5ee}
      .numbers .card:last-child {background:#173957;border-color:#173957;color:white}
      .numbers .card:last-child h2 {color:#eff7ff}
      .numbers .card:last-child .badge {color:#b3f5e8;background:#ffffff18}
      .legend {display:flex;gap:16px;font-size:.85rem}
      .legend span:before {display:inline-block;content:"";width:10px;height:10px;border-radius:3px;background:var(--sky);margin-right:6px}
      .legend span:last-child:before {background:var(--teal)}
      #chart {margin:28px 0 34px 42px;height:190px;display:flex;position:relative;isolation:isolate}
      .grid {position:absolute;inset:auto 0;border-top:1px solid #e5ebf3;z-index:-1}
      .grid span,.tick {position:absolute;font-size:.75rem;color:var(--muted);font-weight:400}
      .grid span {right:calc(100% + 8px);transform:translateY(-50%)}
      .tick {top:calc(100% + 6px);white-space:nowrap}
      .bar {position:relative;flex:1;align-items:end;min-width:0;border-radius:4px;border:0;background:transparent;padding:0}
      .bar:hover,.bar[aria-pressed=true] {background:#2258a00c}
      .total {display:flex;align-items:end;max-width:54px;width:66%;border-radius:4px 4px 0 0;overflow:hidden;background:var(--sky)}
      .total>span {width:100%;background:var(--teal)}
      .bar[aria-pressed=true] .tick {color:var(--blue);font-weight:800}
      #point {border-radius:10px;background:#f4f7fa;font-size:.87rem;text-align:center;padding:10px 8px;line-height:1.8}
      summary {padding:18px 0 0;font-size:.92rem;font-weight:700;color:var(--blue)}
      table {width:100%;border-collapse:collapse;text-align:right;font-size:.87rem;margin-top:12px}
      th,td {border-bottom:1px solid var(--line);padding:9px 2px}
      tr>:first-child {text-align:left}
      .note {margin-top:16px;line-height:1.8}
      @media(max-width:700px) {
        header>div,main {width:calc(100% - 28px)}
        header>div {min-height:58px}
        .brand {font-size:.88rem}
        .logo {width:30px;height:30px}
        header a {font-size:.81rem}
        main {padding-top:20px}
        .tools button {padding:8px 10px;font-size:.82rem}
        .filters {margin:16px 0 10px;gap:8px}
        .filters select,#ranges {width:100%}
        #ranges button {padding:8px}
        .card {padding:16px}
        .numbers {gap:6px;margin-bottom:10px}
        .numbers .card {padding:14px 8px;border-radius:12px;text-align:center}
        .numbers .row {justify-content:center}
        .numbers h2 {font-size:.81rem}
        .numbers strong {font-size:clamp(1.12rem,5vw,1.6rem)}
        .numbers .badge {display:none}
        .legend,.note,#point,table {font-size:.78rem}
        #chart {height:155px;margin-left:32px;margin-right:10px}
        .grid span,.tick {font-size:.67rem}
      }
    </style>
    <header><div class="row">
      <strong class="brand"><span class="logo" aria-hidden="true">▤</span>정처기 오답노트</strong>
      <a href="/">${icon("back")}학습으로 돌아가기</a>
    </div></header>
    <main>
      <form class="card" autocomplete="off">
        <span class="badge">${icon("lock")}</span>
        <h1>방문 통계</h1>
        <p>운영자용 조회 코드를 입력하세요.</p>
        <label for="code">조회 코드</label>
        <input id="code" type="password" autocomplete="off" required placeholder="32자리 코드" aria-describedby="login-error">
        <button id="unlock" type="submit">통계 보기</button>
        <p class="error" role="alert" id="login-error"></p>
      </form>
      <section id="dashboard" hidden>
        <div class="row">
          <h1 tabindex="-1">방문 통계</h1>
          <div class="tools">
            <button id="refresh">${icon("refresh")}새로고침</button>
            <button id="lock">${icon("lock")}잠금</button>
          </div>
        </div>
        <div role="alert" class="error" id="retry-error"></div>
        <div class="row filters">
          <select id="site" aria-label="오답노트 버전">
            <option value="study">공유용 · 비로그인</option>
            <option value="note">로그인 지원</option>
            <option value="legacy">이전 주소</option>
          </select>
          <div role="group" aria-label="조회 기간" id="ranges">
            <button data-days="1">오늘</button><button data-days="7">최근 7일</button><button data-days="30">최근 30일</button>
          </div>
        </div>
        <div id="period" aria-live="polite" style="margin-bottom:12px"></div>
        <div class="numbers" aria-live="polite">
          ${[["visitor","순 방문자"],["returning","재방문자"],["rate","재방문율"]].map(([key,label])=>
            `<div class="card"><div class="row"><h2>${label}</h2><span class="badge">${icon(key)}</span></div><strong id="${key}"></strong></div>`
          ).join("")}
        </div>
        <section class="card">
          <div class="row"><h2>일별 방문 추이</h2><div class="legend"><span>전체 방문자</span><span>그중 재방문자</span></div></div>
          <div id="chart" role="group" aria-label="일별 방문자 수"></div>
          <p id="point" aria-live="polite"></p>
          <details>
            <summary>날짜별 수치 보기</summary>
            <table aria-label="일별 방문 현황"><thead><tr><th>날짜</th><th>방문자</th><th>재방문자</th><th>재방문율</th></tr></thead><tbody></tbody></table>
          </details>
        </section>
        <div class="note">
          <p>각 사이트에서 같은 브라우저는 선택한 기간에 한 번만 셉니다. 기기나 브라우저가 다르면 별도로 집계합니다.</p>
          <p>재방문율은 순 방문자 중 이전 날짜에도 방문한 브라우저의 비율입니다. 최근 90일 기록을 기준으로 하며, 같은 날 새로고침은 제외합니다.</p>
        </div>
      </section>
    </main>`;
  document.body.replaceChildren(host);
  const el = selector => root.querySelector(selector);
  const input = el("#code");
  const dashboard = el("#dashboard");
  const form = el("form");
  const site = el("#site");
  if (location.hostname === "jeongcheogi-note.onrender.com") site.value = "note";
  if (location.hostname === "jeongcheogi-note-mysql.onrender.com") site.value = "legacy";
  const number = n => n.toLocaleString("ko-KR");
  const percent = row => row.visitors ? (100 * row.returning / row.visitors).toFixed(1) + "%" : "—";
  const date = day => day.slice(5).replace("-", "/");
  const ranges = root.querySelectorAll("[data-days]");
  let report, accessCode = "", revision = 0, days = 7;

  function draw(rows) {
    const chart = el("#chart");
    chart.replaceChildren();
    const peak = Math.max(1,...rows.map(row=>row.visitors));
    const step = Math.ceil(peak / 4);
    const ticks = Math.ceil(peak / step);
    for (let i=0; i<=ticks; i++) {
      const line = document.createElement("div");
      line.className = "grid";
      line.style.bottom = 100 * i / ticks + "%";
      line.setAttribute("aria-hidden","true");
      line.innerHTML = "<span></span>";
      line.firstChild.textContent = number(step * i);
      chart.append(line);
    }
    const point = el("#point");
    let active;
    rows.forEach((row,i) => {
      const bar = document.createElement("button");
      bar.className = "bar";
      bar.setAttribute("aria-pressed","false");
      const description = `${date(row.day)}  ·  방문자 ${number(row.visitors)}  ·  재방문자 ${number(row.returning)}  ·  재방문율 ${percent(row)}`;
      bar.setAttribute("aria-label",description);
      bar.innerHTML = '<span class="total"><span></span></span><span class="tick"></span>';
      bar.firstChild.style.height = 100 * row.visitors / (ticks * step) + "%";
      bar.firstChild.firstChild.style.height = (row.visitors ? 100 * row.returning / row.visitors : 0) + "%";
      if (rows.length <= 7 || i%7 === 0 && i<28 || i===rows.length-1) {
        bar.lastChild.textContent = date(row.day);
      }
      const select = () => {
        if (active === bar) return;
        active?.setAttribute("aria-pressed","false");
        active = bar;
        bar.setAttribute("aria-pressed","true");
        point.textContent = description;
      };
      bar.onfocus = bar.onclick = bar.onmouseenter = select;
      chart.append(bar);
      if (i===rows.length-1) select();
    });
  }

  function render() {
    const selected = report.sites.find(item => item.site === site.value);
    const summary = selected.periods.find(row => row.days === days);
    const rows = selected.daily.slice(-days);
    for (const button of ranges) button.setAttribute("aria-pressed",String(+button.dataset.days === days));
    el("#period").textContent = `${days===1 ? report.today : rows[0].day + " ~ " + report.today} · 한국 시간`;
    el("#visitor").textContent = number(summary.visitors);
    el("#returning").textContent = number(summary.returning);
    el("#rate").textContent = percent(summary);
    draw(rows);
    if (!summary.visitors) el("#point").textContent = "이 기간에는 집계된 방문이 없습니다.";
    el("tbody").replaceChildren(...rows.reverse().map(row => {
      const tr = document.createElement("tr");
      for (const value of [date(row.day),number(row.visitors),number(row.returning),percent(row)]) {
        tr.insertCell().textContent = value;
      }
      return tr;
    }));
  }

  function lock() {
    revision++;
    accessCode = input.value = "";
    report = null;
    dashboard.hidden = true;
    form.hidden = false;
    el("#unlock").disabled = el("#refresh").disabled = false;
    for (const key of ["visitor","returning","rate","period","point","chart","login-error","retry-error"]) el("#"+key).replaceChildren();
    el("tbody").replaceChildren();
    el("details").open = false;
    input.focus();
  }

  async function load(code) {
    const request = ++revision;
    const unlock = dashboard.hidden;
    const alert = el(unlock ? "#login-error" : "#retry-error");
    const button = el(unlock ? "#unlock" : "#refresh");
    button.disabled = true;
    alert.textContent = "방문 통계를 불러오는 중입니다.";
    try {
      const result = await loadReport(code);
      if (request !== revision) return;
      const valid = row => Number.isSafeInteger(row.visitors) && Number.isSafeInteger(row.returning) &&
        row.returning >= 0 && row.returning <= row.visitors;
      for (const name of ["study","note","legacy"]) {
        const item = result.sites.find(s=>s.site===name);
        if (!item || item.daily.length !== 30 || !item.daily.every(row=>valid(row) && typeof row.day==="string") ||
          ![1,7,30].every(d=>item.periods.some(row=>row.days===d && valid(row)))) throw new Error("invalid_report");
      }
      report = result;
      accessCode = code;
      input.value = alert.textContent = "";
      render();
      form.hidden = true;
      dashboard.hidden = false;
      if (unlock) el("#dashboard h1").focus();
    } catch (error) {
      if (request !== revision) return;
      if (error?.message === "denied") {
        lock();
        el("#login-error").textContent = "조회 코드가 맞지 않습니다. 다시 입력해 주세요.";
      } else {
        alert.textContent = unlock ? "통계에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." :
          "새로고침에 실패했습니다. 이전 조회 결과를 표시합니다.";
      }
    } finally {
      if (request === revision) button.disabled = false;
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    const code = input.value.replace(/[\s-]/g,"").toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(code)) {
      el("#login-error").textContent = "숫자와 영문 a~f로 된 32자리 코드를 입력하세요.";
      input.focus();
      return;
    }
    load(code);
  };
  site.onchange = render;
  for (const button of ranges) button.onclick = () => {days = +button.dataset.days; render();};
  el("#refresh").onclick = () => load(accessCode);
  el("#lock").onclick = lock;
  window.addEventListener("pagehide",lock);
  input.focus();
}
