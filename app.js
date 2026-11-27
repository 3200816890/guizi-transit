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
    via: [...net.trips[0].via],
    mode: "stops",
    closed: new Set()
  });
  let state = initial(),
    route = null,
    selectedStation = null,
    importVersion = 0;
  function readState(saved, compiled) {
    const known = id => typeof id === "string" && Object.hasOwn(compiled.stations, id);
    if (!known(saved.from) || !known(saved.to)) return null;
    const via = Array.isArray(saved.via) ? saved.via : [];
    return {
      from: saved.from, to: saved.to,
      via: [...new Set(via)].filter(id => known(id) && id !== saved.from && id !== saved.to).slice(0, Transit.maxVia),
      mode: saved.mode === "few" ? "few" : "stops",
      closed: new Set((Array.isArray(saved.closed) ? saved.closed : []).filter(id => Object.hasOwn(compiled.byEdge, id)))
    };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) {
      if (saved.network) {
        const savedNet = Transit.build(saved.network);
        net = savedNet;
        raw = saved.network;
      }
      state = readState(saved, net) || initial();
    }
  } catch {
    raw = WUHAN_DATA;
    net = Transit.build(raw);
    state = initial();
  }
  const entryUrl = new URL(location.href);
  if (entryUrl.searchParams.has("trip")) {
    const builtIn = Transit.build(WUHAN_DATA);
    const preset = builtIn.trips.find(t => t.label === entryUrl.searchParams.get("trip"));
    if (preset) {
      raw = WUHAN_DATA;
      net = builtIn;
      state = {from: preset.from, via: [...preset.via], to: preset.to, mode: "stops", closed: new Set()};
      entryUrl.searchParams.delete("trip");
      // 读取一次后清除入口参数，刷新时才能继续此前编辑的行程。
      try { history.replaceState(history.state, "", entryUrl.href); } catch { /* 文件预览器可能限制修改地址。 */ }
    }
  }
  function snapshot() {
    return {
        ...state,
        via: [...state.via],
        closed: [...state.closed],
        network: raw === WUHAN_DATA ? null : raw
    };
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(snapshot()));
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
    $("place-query").value = "";
    $("place-feedback").hidden = true;
    for (const trip of net.trips) {
      const button = create("button", "", trip.label);
      button.type = "button";
      if (trip.via.length) button.className = "outing-shortcut";
      button.addEventListener("click", () => {
        feedback();
        state = {
          from: trip.from,
          to: trip.to,
          via: [...trip.via],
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
  function action(label, handler, css = "small-button") {
    const button = create("button", css, label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }
  function viaLabel(id) {
    if (id === state.from) return "当前起点";
    if (id === state.to) return "当前终点";
    if (state.via.includes(id)) return "已加入经停";
    return state.via.length >= Transit.maxVia ? "经停已满" : "加入经停";
  }
  function addVia(id) {
    if (!Object.hasOwn(net.stations, id) || viaLabel(id) !== "加入经停") return;
    state.via.push(id);
    update("已将" + id + "加入经停，排在第 " + state.via.length + " 处。");
  }
  function setEndpoint(field, id) {
    state[field] = id;
    state.via = state.via.filter(station => station !== id);
    update("已将" + id + "设为" + (field === "from" ? "起点" : "终点") + "。");
  }
  function renderVias() {
    const list = $("via-list"), select = $("via-choice"), previous = select.value;
    $("via-count").textContent = state.via.length + " / " + Transit.maxVia;
    $("visit-key").hidden = !state.via.length;
    list.replaceChildren();
    for (const [i, id] of state.via.entries()) {
      const row = create("li"), name = create("span", "via-name", id);
      row.append(create("b", "visit-no", i + 1), name);
      for (const [label, delta] of [["上移", -1], ["下移", 1], ["移除", 0]]) {
        const target = i + delta;
        const button = action(label, () => {
          if (delta) [state.via[i], state.via[target]] = [state.via[target], state.via[i]];
          else state.via.splice(i, 1);
          update("已更新经停顺序。");
          const row = list.children[Math.min(target, list.children.length - 1)];
          (row?.querySelector("button:enabled") || select).focus();
        }, "via-action");
        button.setAttribute("aria-label", label + id);
        button.disabled = target < 0 || target >= state.via.length;
        row.append(button);
      }
      list.append(row);
    }
    select.replaceChildren(new Option("选择要下车游览的站", ""));
    for (const id of Object.keys(net.stations)) {
      if (viaLabel(id) === "加入经停") select.add(new Option(id, id));
    }
    select.value = [...select.options].some(o => o.value === previous) ? previous : "";
    select.disabled = select.options.length === 1;
    $("add-via").disabled = !select.value;
    $("optimize").hidden = state.via.length < 2;
    $("optimize").disabled = !route;
  }
  function renderPlaces() {
    const section = $("places-section"), query = $("place-query").value.trim().toLowerCase();
    $("jump-places").hidden = section.hidden = !net.places.length;
    const list = $("place-list");
    list.replaceChildren();
    for (const place of net.places) {
      if (![place.name, place.station, place.kind].some(v => v.toLowerCase().includes(query))) continue;
      const card = create("article", "place-card"), meta = create("div", "place-meta");
      for (const id of net.stations[place.station].lines) meta.append(badge(net.byLine[id]));
      meta.append(create("span", "", place.station + "站 · " + place.kind));
      const source = create("a", "", "到访指引");
      source.href = place.url;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.setAttribute("aria-label", place.name + "的到访指引");
      const controls = create("div", "place-actions");
      const label = viaLabel(place.station);
      function choosePlace(via) {
        if (via) addVia(place.station);
        else setEndpoint("to", place.station);
        $("place-feedback").hidden = false;
        $("place-change").textContent = place.name + (via ? "已加入经停。" : "已设为终点。");
        $("place-feedback").querySelector("a").focus({preventScroll: true});
      }
      const add = action(label, () => choosePlace(true));
      add.disabled = label !== "加入经停";
      const dest = action(place.station === state.to ? "已是终点" : "设为终点", () => choosePlace(false), "text-button");
      dest.disabled = place.station === state.to;
      controls.append(add, dest, source);
      card.append(meta, create("h3", "", place.name), create("p", "", place.access), controls);
      list.append(card);
    }
    $("place-empty").hidden = Boolean(list.children.length) || !net.places.length;
    $("place-empty").textContent = "没有找到这个地点。试试地铁站名，或清空搜索框查看全部。";
  }
  function appendLegs(list, steps) {
    for (const [i, leg] of Transit.groupLegs(net, steps).entries()) {
      if (i) list.append(create("li", "leg-change", "在" + leg.from + "换乘"));
      const item = create("li", "leg"), detail = create("div"), header = create("div", "leg-title"), line = net.byLine[leg.line];
      header.append(badge(line), line.name, create("span", "leg-direction", "往" + leg.direction + "方向"));
      detail.append(header, create("div", "leg-path", leg.from + " 至 " + leg.to));
      item.append(detail, create("span", "leg-time", leg.hops + " 站"));
      list.append(item);
    }
  }
  const stopString = part => [part.from, ...part.steps.map(s => s.to)].join("　›　");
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
    $("save-trip").disabled = $("export-ticket").disabled = !hasSteps;
    hint.textContent = net.hints[state.to] || net.byStationPlaces[state.to]?.[0].access || "";
    hint.hidden = !hasSteps || !hint.textContent;
    if (!hasSteps) {
      const same = Boolean(route) && state.from === state.to;
      summary.append(create("strong", "trip-empty", same ? "已在终点" : "本线网内暂无可达路线"));
      $("trip-message").textContent = same ? "起终点相同，无需乘车。" : "试试取消绕行设置，或调整起终点和经停站。";
      return;
    }
    const hops = create("div", "duration");
    hops.id = "hops";
    hops.append(create("strong", "", route.hops), "站");
    const facts = create("div", "trip-facts");
    facts.append(create("b", "", route.transfers || state.via.length ? "换乘 " + route.transfers + " 次" : "直达 · 0 次换乘"), create("span", "", state.via.length ? "经停 " + state.via.length + " 处 · 分 " + route.segments.length + " 段乘车" : "站数不含出发站"));
    summary.append(hops, facts);
    if (state.via.length) {
      list.append(create("li", "segment-note", "经停处出站游览，再进站乘坐下一段。换乘次数按各段相加。"));
      for (const [i, part] of route.segments.entries()) {
        const item = create("li"), details = create("details", "segment"), title = create("summary");
        title.append(create("span", "", part.from + " → " + part.to), create("small", "", part.hops + " 站"));
        const inner = create("ol", "segment-legs");
        appendLegs(inner, part.steps);
        details.append(title, inner, create("p", "segment-stops", stopString(part)));
        const visit = net.byStationPlaces[part.to]?.[0];
        if (i < state.via.length && visit) details.append(create("p", "visit-note", visit.name + " · " + visit.access));
        details.open = i === 0;
        item.append(details);
        list.append(item);
      }
      return;
    }
    appendLegs(list, route.steps);
    const last = create("li"),
      detail = create("details", "leg-stops");
    detail.id = "stop-list";
    detail.append(create("summary", "", "查看途经站点"), create("p", "", stopString(route.segments[0])));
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
  function update(note = "点击图上车站可设为起点、经停站或终点") {
    stop();
    route = Transit.itinerary(net, state);
    $("place-feedback").hidden = true;
    $("opt-result").hidden = true;
    $("opt-result").replaceChildren();
    phases = [];
    let time = 0;
    for (const [i, part] of (route?.segments || []).entries()) {
      if (i) {
        phases.push({start: time, end: time + 1200, station: part.from, visit: i});
        time += 1200;
      }
      let lastLine = null;
      for (const step of part.steps) {
        if (lastLine && lastLine !== step.edge.line) {
          phases.push({start: time, end: time + 1200, station: step.from, line: step.edge.line});
          time += 1200;
        }
        phases.push({start: time, end: time + 1000, step});
        time += 1000;
        lastLine = step.edge.line;
      }
    }
    $("from").value = state.from;
    $("to").value = state.to;
    $("mode-fast").setAttribute("aria-pressed", String(state.mode === "stops"));
    $("mode-few").setAttribute("aria-pressed", String(state.mode === "few"));
    [...$("trips").children].forEach((btn, i) => {
      const t = net.trips[i];
      btn.setAttribute("aria-pressed", String(t.from === state.from && t.to === state.to && t.via.join("/") === state.via.join("/")));
    });
    renderVias();
    renderPlaces();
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
      if (i !== announced) status(p.visit ? "第 " + p.visit + " 处经停，在" + p.station + "下车游览。" : "在" + p.station + "换乘" + net.byLine[p.line].name + "。");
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
  $("place-query").addEventListener("input", renderPlaces);
  $("via-choice").addEventListener("change", () => { $("add-via").disabled = !$("via-choice").value; });
  $("add-via").addEventListener("click", () => { addVia($("via-choice").value); $("via-choice").focus(); });
  $("optimize").addEventListener("click", () => {
    const before = route, best = Transit.itinerary(net, state, true);
    if (!before || !best) return;
    const prev = [...state.via];
    state.via = best.via;
    const same = prev.every((id, i) => id === state.via[i]);
    update(same ? "当前经停顺序已经最优。" : "已按所选策略调整经停顺序。");
    const box = $("opt-result");
    box.hidden = false;
    const metric = before.hops + " 站 → " + best.hops + " 站";
    const delta = before.hops - best.hops;
    const difference = delta === 0 ? "" : "，" + (delta > 0 ? "少坐 " : "多坐 ") + Math.abs(delta) + " 站";
    box.append(create("strong", "", same ? "当前顺序已经最优" : metric + difference));
    box.append(create("span", "", same ? best.hops + " 站 · 换乘 " + best.transfers + " 次" : "换乘 " + before.transfers + " 次 → " + best.transfers + " 次"));
    if (!same) box.append(action("恢复原顺序", () => { state.via = prev; update("已恢复优化前的经停顺序。"); $("optimize").focus(); }, "text-button"));
  });
  for (const field of ["from", "to"]) {
    $(field).addEventListener("change", () => {
      setEndpoint(field, $(field).value);
    });
    $("set-" + field).addEventListener("click", () => {
      $("station-dialog").close();
      setEndpoint(field, selectedStation);
    });
  }
  $("swap").addEventListener("click", () => {
    [state.from, state.to] = [state.to, state.from];
    state.via.reverse();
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
    $("station-places").replaceChildren();
    for (const place of net.byStationPlaces[id] || []) {
      $("station-places").append(create("strong", "", place.name), create("p", "", place.access));
    }
    $("set-via").textContent = viaLabel(id);
    $("set-via").disabled = viaLabel(id) !== "加入经停";
    $("station-dialog").showModal();
  }
  $("set-via").addEventListener("click", () => {
    $("station-dialog").close();
    addVia(selectedStation);
  });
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
  function install(data, compiled, message, restored = null) {
    raw = data;
    net = compiled;
    state = restored || initial();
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
    TripBook.download(JSON.stringify(raw, null, 2), net.title + ".json", "application/json;charset=utf-8");
  });
  if (location.protocol === "file:") {
    for (const link of document.querySelectorAll('a[download="汉口站迎新线网.json"]')) {
      link.addEventListener("click", event => {
        event.preventDefault();
        const sample = JSON.parse($("file-sample").textContent);
        TripBook.download(JSON.stringify(sample, null, 2), link.download, "application/json;charset=utf-8");
      });
    }
  }
  $("export-ticket").addEventListener("click", () => {
    if (route?.steps.length) TripBook.download("\uFEFF" + TripBook.ticket(net, state, route), state.from + "至" + state.to + "-乘车单.txt", "text/plain;charset=utf-8");
  });
  TripBook.attach(() => ({
    state: snapshot(), hops: route.hops, transfers: route.transfers, networkTitle: net.title
  }), record => {
    const data = record.state.network || WUHAN_DATA, compiled = Transit.build(data);
    const restored = readState(record.state, compiled);
    if (!restored) throw new Error("无效存档");
    importVersion++;
    install(data, compiled, "已打开保存的行程「" + record.name + "」。", restored);
  });
  zoom(false);
  buildControls();
  update();
})();
