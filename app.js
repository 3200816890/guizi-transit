(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const key = "guizi-wuhan-transit-v1";
  const badgeText = id => String(id).padStart(2, "0");
  const edgeName = e => e.a + " — " + e.b;
  let raw = WUHAN_DATA;
  let net = Transit.build(raw);
  const initial = () => ({
    from: net.trips[0].from,
    to: net.trips[0].to,
    mode: "stops",
    closed: new Set()
  });
  let state = initial(),
    route = null,
    selectedStation = null,
    importVersion = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) {
      if (saved.network) {
        const savedNet = Transit.build(saved.network);
        net = savedNet;
        raw = saved.network;
      }
      state = initial();
      if (Object.hasOwn(net.stations, saved.from) && Object.hasOwn(net.stations, saved.to)) {
        state = {
          from: saved.from,
          to: saved.to,
          mode: saved.mode === "few" ? "few" : "stops",
          closed: new Set((Array.isArray(saved.closed) ? saved.closed : []).filter(id => Object.hasOwn(net.byEdge, id)))
        };
      }
    }
  } catch {
    raw = WUHAN_DATA;
    net = Transit.build(raw);
    state = initial();
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({
        ...state,
        closed: [...state.closed],
        network: raw === WUHAN_DATA ? null : raw
      }));
    } catch {/* 无法使用存储时，当前页面仍可规划。 */}
  }
  const map = TransitMap.attach($("map-canvas"), $("map-stage"), $("map-stations"), openStation);
  const create = (tag, css, text) => {
    const el = document.createElement(tag);
    if (css) el.className = css;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function badge(line) {
    const el = create("span", "line-number", badgeText(line.id));
    el.style.setProperty("--route-color", line.color);
    return el;
  }
  const status = text => {
    $("map-status").textContent = text;
  };
  function feedback(message = "", error = false) {
    const el = $("data-feedback");
    el.hidden = !message;
    el.textContent = message;
    el.classList.toggle("error", error);
  }
  function buildControls() {
    for (const field of ["from", "to"]) {
      const select = $(field);
      select.replaceChildren();
      for (const id of Object.keys(net.stations)) select.add(new Option(id, id));
    }
    $("legend").replaceChildren();
    $("edge-choice").replaceChildren();
    $("trips").replaceChildren();
    for (const line of net.lines) {
      const item = create("span", "legend-part");
      item.append(badge(line), line.name);
      $("legend").append(item);
      const group = document.createElement("optgroup");
      group.label = line.name;
      for (const edge of net.edges.filter(e => e.line === line.id)) group.append(new Option(line.name + " · " + edgeName(edge), edge.id));
      $("edge-choice").append(group);
    }
    $("edge-choice").value = net.demoEdgeId;
    for (const trip of net.trips) {
      const button = create("button", "", trip.label);
      button.type = "button";
      button.addEventListener("click", () => {
        feedback();
        state = {
          from: trip.from,
          to: trip.to,
          mode: "stops",
          closed: new Set()
        };
        $("edge-choice").value = net.demoEdgeId;
        update("已载入行程，" + trip.from + " 至 " + trip.to + "。");
      });
      $("trips").append(button);
    }
    $("map-title").textContent = net.title;
    $("line-count").textContent = net.lines.length;
    $("station-count").textContent = Object.keys(net.stations).length;
    $("transfer-count").textContent = Object.values(net.stations).filter(s => s.lines.length > 1).length;
    $("source-note").textContent = net.title + "收录 " + net.lines.length + " 条线路的所选区段，共 " + Object.keys(net.stations).length + " 座车站。车站之间按实际相邻关系连接，示意图由项目绘制。";
    $("source-links").replaceChildren();
    for (const source of net.sources) {
      const li = create("li"),
        link = create("a", "", source.label);
      link.href = source.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      li.append(link);
      $("source-links").append(li);
    }
  }
  function renderTrip() {
    const summary = $("trip-summary"),
      list = $("legs"),
      hint = $("exit-hint");
    const hasSteps = Boolean(route?.steps.length);
    summary.replaceChildren();
    list.replaceChildren();
    list.hidden = !hasSteps;
    $("trip-message").hidden = hasSteps;
    $("play").disabled = !hasSteps;
    hint.hidden = !route || !net.hints[state.to];
    hint.textContent = net.hints[state.to] || "";
    if (!hasSteps) {
      const same = state.from === state.to;
      summary.append(create("strong", "trip-empty", same ? "已在终点" : "本线网内暂无可达路线"));
      $("trip-message").textContent = same ? "起终点相同，无需乘车。" : "试试取消绕行设置，或更换起终点。";
      return;
    }
    const hops = create("div", "duration");
    hops.id = "hops";
    hops.append(create("strong", "", route.hops), "站");
    const facts = create("div", "trip-facts");
    facts.append(create("b", "", route.transfers ? "换乘 " + route.transfers + " 次" : "直达 · 0 次换乘"), create("span", "", "站数不含出发站"));
    summary.append(hops, facts);
    const legs = Transit.groupLegs(net, route.steps);
    for (const [i, leg] of legs.entries()) {
      if (i) list.append(create("li", "leg-change", "在" + leg.from + "换乘"));
      const item = create("li", "leg");
      const detail = create("div"),
        header = create("div", "leg-title"),
        line = net.byLine[leg.line];
      header.append(badge(line), line.name, create("span", "leg-direction", "往" + leg.direction + "方向"));
      detail.append(header, create("div", "leg-path", leg.from + " 至 " + leg.to));
      item.append(detail, create("span", "leg-time", leg.hops + " 站"));
      list.append(item);
    }
    const last = create("li"),
      detail = create("details", "leg-stops");
    detail.id = "stop-list";
    detail.append(create("summary", "", "查看途经站点"), create("p", "", [state.from, ...route.steps.map(s => s.to)].join("　›　")));
    last.append(detail);
    list.append(last);
  }
  function edgeButton() {
    $("toggle-edge").textContent = state.closed.has($("edge-choice").value) ? "取消避开" : "避开区间";
  }
  function renderAvoided() {
    const list = $("closures");
    list.replaceChildren();
    list.hidden = !state.closed.size;
    $("service-state").textContent = state.closed.size ? "已避开 " + state.closed.size + " 处" : "未避开区间";
    $("service-state").classList.toggle("has-closures", Boolean(state.closed.size));
    for (const id of state.closed) {
      const edge = net.byEdge[id],
        li = create("li"),
        button = create("button", "", "取消避开");
      button.type = "button";
      button.setAttribute("aria-label", "取消避开" + edgeName(edge));
      button.addEventListener("click", () => {
        toggleEdge(id);
        $("toggle-edge").focus();
      });
      li.append(badge(net.byLine[edge.line]), edgeName(edge), button);
      list.append(li);
    }
    edgeButton();
  }
  // 播放节奏仅供展示，每个区间 1 秒，换乘停留 1.2 秒。
  let phases = [],
    playback = "idle",
    elapsed = 0,
    started = 0,
    frame = 0,
    announced = -1;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  function stop() {
    cancelAnimationFrame(frame);
    playback = "idle";
    elapsed = 0;
    announced = -1;
    $("play-label").textContent = "播放行程";
    $("play").classList.remove("playing");
    $("map-readout").classList.remove("is-playing");
  }
  function update(note = "点击图上车站可设置起点或终点") {
    stop();
    route = Transit.plan(net, state.from, state.to, state.mode, state.closed);
    phases = [];
    let time = 0,
      lastLine = null;
    for (const step of route?.steps || []) {
      if (lastLine && lastLine !== step.edge.line) {
        phases.push({
          start: time,
          end: time + 1200,
          station: step.from,
          line: step.edge.line
        });
        time += 1200;
      }
      phases.push({
        start: time,
        end: time + 1000,
        step
      });
      time += 1000;
      lastLine = step.edge.line;
    }
    $("from").value = state.from;
    $("to").value = state.to;
    $("mode-fast").setAttribute("aria-pressed", String(state.mode === "stops"));
    $("mode-few").setAttribute("aria-pressed", String(state.mode === "few"));
    [...$("trips").children].forEach((btn, i) => btn.setAttribute("aria-pressed", String(net.trips[i].from === state.from && net.trips[i].to === state.to)));
    renderTrip();
    renderAvoided();
    map.update({
      ...state,
      route,
      net
    });
    status(note);
    save();
  }
  function animate(now) {
    if (playback !== "playing") return;
    const t = Math.max(0, now - started),
      i = phases.findIndex(p => t < p.end);
    if (i < 0) {
      playback = "done";
      elapsed = 0;
      $("play-label").textContent = "重新播放";
      $("play").classList.remove("playing");
      $("map-readout").classList.remove("is-playing");
      const dest = net.stations[state.to];
      map.move([dest.x, dest.y]);
      status("已抵达" + state.to + "，全程 " + route.hops + " 站。");
      return;
    }
    const p = phases[i];
    if (p.step) {
      const {
          edge,
          from,
          to
        } = p.step,
        ratio = reduced.matches ? 0 : (t - p.start) / (p.end - p.start);
      map.move(TransitMap.pointAt(edge.points, edge.a === from ? ratio : 1 - ratio));
      if (i !== announced) status("正在乘坐" + net.byLine[edge.line].name + "，" + from + " 至 " + to);
    } else {
      const s = net.stations[p.station];
      map.move([s.x, s.y]);
      if (i !== announced) status("在" + p.station + "换乘" + net.byLine[p.line].name + "。");
    }
    announced = i;
    frame = requestAnimationFrame(animate);
  }
  $("play").addEventListener("click", () => {
    if (!phases.length) return;
    if (playback === "playing") {
      elapsed = performance.now() - started;
      playback = "paused";
      cancelAnimationFrame(frame);
      $("play-label").textContent = "继续播放";
      $("play").classList.remove("playing");
      $("map-readout").classList.remove("is-playing");
      status("行程已暂停。");
      return;
    }
    if (playback !== "paused") elapsed = 0;
    playback = "playing";
    announced = -1;
    started = performance.now() - elapsed;
    $("play-label").textContent = "暂停播放";
    $("play").classList.add("playing");
    $("map-readout").classList.add("is-playing");
    animate(performance.now());
  });
  function toggleEdge(id) {
    const hidden = state.closed.delete(id);
    if (!hidden) state.closed.add(id);
    const msg = (hidden ? "已取消避开" : "本次行程避开") + edgeName(net.byEdge[id]) + "。";
    update(msg);
    $("incident-feedback").textContent = msg;
  }
  $("edge-choice").addEventListener("change", edgeButton);
  $("toggle-edge").addEventListener("click", () => toggleEdge($("edge-choice").value));
  for (const field of ["from", "to"]) {
    $(field).addEventListener("change", () => {
      state[field] = $(field).value;
      update();
    });
    $("set-" + field).addEventListener("click", () => {
      state[field] = selectedStation;
      $("station-dialog").close();
      update();
    });
  }
  $("swap").addEventListener("click", () => {
    [state.from, state.to] = [state.to, state.from];
    update();
  });
  for (const [id, mode] of [["mode-fast", "stops"], ["mode-few", "few"]]) $(id).addEventListener("click", () => {
    if (state.mode !== mode) {
      state.mode = mode;
      update();
    }
  });
  function openStation(id) {
    selectedStation = id;
    $("station-name").textContent = id;
    $("station-lines").replaceChildren();
    for (const lineId of net.stations[id].lines) {
      const item = create("span", "station-line"),
        line = net.byLine[lineId];
      item.append(badge(line), line.name);
      $("station-lines").append(item);
    }
    $("station-dialog").showModal();
  }
  $("open-help").addEventListener("click", () => $("help-dialog").showModal());
  document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => btn.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach(dialog => dialog.addEventListener("click", e => {
    if (e.target === dialog) dialog.close();
  }));
  function zoom(on) {
    $("map-stage").classList.toggle("zoomed", on);
    $("map-stage").classList.toggle("fit-small", !on);
    $("zoom").setAttribute("aria-pressed", String(on));
    $("zoom").querySelector("span").textContent = on ? "查看全图" : "放大线网";
    if (!on) $("map-window").scrollLeft = 0;
  }
  $("zoom").addEventListener("click", () => zoom(!$("map-stage").classList.contains("zoomed")));
  function install(data, compiled, message) {
    raw = data;
    net = compiled;
    state = initial();
    selectedStation = null;
    zoom(false);
    buildControls();
    update(message);
    feedback(message);
  }
  $("load-demo").addEventListener("click", () => {
    importVersion++;
    install(WUHAN_DATA, Transit.build(WUHAN_DATA), "已恢复内置的华师周边线网。");
  });
  $("import-network").addEventListener("click", () => $("network-file").click());
  $("network-file").addEventListener("change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const revision = ++importVersion;
    try {
      if (file.size > 1024 * 1024) throw new Error("请选择 1 MB 以内的线网文件。");
      const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      const compiled = Transit.build(data);
      if (revision === importVersion) install(data, compiled, "已导入「" + compiled.title + "」，共 " + compiled.lines.length + " 条线路、" + Object.keys(compiled.stations).length + " 座车站。");
    } catch (err) {
      if (revision === importVersion) feedback("导入失败。" + (err instanceof SyntaxError ? "请确认文件是有效的 JSON。" : err.message) + " 当前线网已保留。", true);
    }
  });
  $("export-network").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(raw, null, 2)], {
      type: "application/json;charset=utf-8"
    }));
    const link = document.createElement("a");
    link.href = url;
    link.download = net.title + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  });
  zoom(false);
  buildControls();
  update();
})();
