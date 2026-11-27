"use strict";

const Transit = (() => {
  const width = 1000,
    height = 448;
  const own = (o, k) => Object.hasOwn(o, k);
  const maxVia = 4;
  const fail = message => {
    throw new Error(message);
  };
  function cleanText(value, max = 80) {
    if (typeof value !== "string" || !value.trim() || value.length > max) fail("文字字段为空或过长。");
    return value.trim();
  }
  function point(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > width || y > height) fail("站点或折点坐标超出 1000 × 448 的图面。");
    return [x, y];
  }
  function httpsUrl(value) {
    const url = new URL(value);
    if (url.protocol !== "https:") fail("资料链接须使用 HTTPS。");
    return url.href;
  }
  function build(data) {
    if (!data || data.version !== 1 || !data.stations || Array.isArray(data.stations) || typeof data.stations !== "object") fail("需要版本为 1、带 stations 和 lines 的线网 JSON。");
    const title = cleanText(data.title);
    const entries = Object.entries(data.stations);
    if (entries.length < 2 || entries.length > 600 || !Array.isArray(data.lines) || !data.lines.length || data.lines.length > 60) fail("线网需含 2 至 600 座车站及 1 至 60 条线路。");
    const stations = Object.create(null),
      adjacent = Object.create(null),
      byLine = Object.create(null);
    for (const [id, coords] of entries) {
      if (cleanText(id, 26) !== id || id.includes("/") || !Array.isArray(coords)) fail("车站名称或坐标无效。");
      const [x, y, dx = 0, dy = -20, align = "center"] = coords;
      point(x, y);
      if (![dx, dy].every(n => Number.isFinite(n) && Math.abs(n) <= 150) || !["left", "center", "right"].includes(align)) fail("站名标注位置无效。");
      stations[id] = {
        id,
        name: id,
        x,
        y,
        dx,
        dy,
        align,
        lines: []
      };
      adjacent[id] = [];
    }
    const lines = [],
      edges = [],
      byEdge = Object.create(null);
    for (const raw of data.lines) {
      if (!raw || typeof raw.id !== "string" || !/^[a-zA-Z0-9_-]{1,12}$/.test(raw.id) || own(byLine, raw.id)) fail("线路编号无效或重复。");
      if (!/^#[0-9a-f]{6}$/i.test(raw.color) || !Array.isArray(raw.stops) || raw.stops.length < 2 || raw.stops.length > 600) fail("线路颜色或站序无效。");
      const stops = raw.stops;
      if (new Set(stops).size !== stops.length || !stops.every(s => typeof s === "string" && own(stations, s))) fail("线路含未知或重复车站。");
      const directions = raw.directions || [stops[0], stops.at(-1)];
      if (!Array.isArray(directions) || directions.length !== 2) fail("线路方向需有两个端点。");
      const line = {
        id: raw.id,
        name: cleanText(raw.name, 24),
        color: raw.color,
        stops: [...stops],
        directions: directions.map(d => cleanText(d, 40))
      };
      lines.push(line);
      byLine[line.id] = line;
      stops.forEach(id => stations[id].lines.push(line.id));
      stops.slice(1).forEach((b, index) => {
        const a = stops[index],
          id = [line.id, a, b].join("/");
        const bends = data.bends?.[id] || [];
        if (!Array.isArray(bends) || bends.length > 40 || !bends.every(Array.isArray)) fail("线路折点格式无效。");
        const edge = {
          id,
          a,
          b,
          line: line.id,
          points: [[stations[a].x, stations[a].y], ...bends.map(v => point(v[0], v[1])), [stations[b].x, stations[b].y]]
        };
        edges.push(edge);
        byEdge[id] = edge;
        adjacent[a].push(edge);
        adjacent[b].push(edge);
      });
    }
    if (Object.values(stations).some(s => !s.lines.length)) fail("有车站尚未列入任何线路。");
    const tripRows = data.trips || [{
      label: "示例行程",
      from: entries[0][0],
      to: entries.at(-1)[0]
    }];
    if (!Array.isArray(tripRows) || !tripRows.length || tripRows.length > 12) fail("行程示例需有 1 至 12 条。");
    const trips = tripRows.map(t => {
      if (!t || !own(stations, t.from) || !own(stations, t.to)) fail("示例行程引用了未知车站。");
      const via = t.via ?? [];
      if (!Array.isArray(via) || via.length > maxVia || new Set(via).size !== via.length ||
          via.some(id => typeof id !== "string" || !own(stations, id) || id === t.from || id === t.to)) fail("示例行程的经停站无效。");
      return {
        label: cleanText(t.label, 24),
        from: t.from,
        to: t.to,
        via: [...via]
      };
    });
    const hints = Object.create(null);
    for (const [id, hint] of Object.entries(data.hints || {})) {
      if (!own(stations, id)) fail("出站提示引用了未知车站。");
      hints[id] = cleanText(hint, 160);
    }
    if (data.sources && (!Array.isArray(data.sources) || data.sources.length > 20)) fail("资料来源格式无效。");
    const sources = (data.sources || []).map(s => ({label: cleanText(s.label), url: httpsUrl(s.url)}));
    const places = data.places ?? [];
    if (!Array.isArray(places) || places.length > 100) fail("沿线地点格式无效。");
    const byStationPlaces = Object.create(null);
    const placesList = places.map(p => {
      if (!p || typeof p.station !== "string" || !own(stations, p.station)) fail("沿线地点引用了未知车站。");
      const place = {
        name: cleanText(p.name, 45), station: p.station, kind: cleanText(p.kind, 12),
        access: cleanText(p.access, 160), url: httpsUrl(p.url)
      };
      (byStationPlaces[p.station] ??= []).push(place);
      return place;
    });
    const demoEdgeId = data.sampleEdge || edges[0].id;
    if (!own(byEdge, demoEdgeId)) fail("示例区间不存在。");
    return {
      title,
      stations,
      adjacent,
      lines,
      edges,
      byLine,
      byEdge,
      trips,
      places: placesList,
      byStationPlaces,
      hints,
      sources,
      demoEdgeId
    };
  }
  function compareCost(a, b, mode) {
    return mode === "few" ? a.transfers - b.transfers || a.hops - b.hops : a.hops - b.hops || a.transfers - b.transfers;
  }
  // 每个状态包含车站和抵达线路。代价按所选策略进行字典序比较。
  function plan(net, from, to, mode = "stops", avoided = new Set()) {
    if (!own(net.stations, from) || !own(net.stations, to)) return null;
    const compare = (a, b) => compareCost(a, b, mode);
    const first = {
      at: from,
      line: "",
      transfers: 0,
      hops: 0,
      previous: null
    };
    const best = new Map([[from + "/", first]]),
      queue = [first];
    while (queue.length) {
      queue.sort(compare);
      const cur = queue.shift();
      if (best.get(cur.at + "/" + cur.line) !== cur) continue;
      if (cur.at === to) {
        const steps = [];
        for (let n = cur; n.previous; n = n.previous) steps.push({
          from: n.previous.at,
          to: n.at,
          edge: n.edge
        });
        return {
          hops: cur.hops,
          transfers: cur.transfers,
          steps: steps.reverse()
        };
      }
      for (const edge of net.adjacent[cur.at]) {
        if (avoided.has(edge.id)) continue;
        const at = cur.at === edge.a ? edge.b : edge.a;
        const next = {
          at,
          line: edge.line,
          hops: cur.hops + 1,
          transfers: cur.transfers + Number(Boolean(cur.line && cur.line !== edge.line)),
          edge,
          previous: cur
        };
        const key = at + "/" + next.line;
        if (best.has(key) && compare(best.get(key), next) <= 0) continue;
        best.set(key, next);
        queue.push(next);
      }
    }
    return null;
  }
  function groupLegs(net, steps) {
    const legs = [];
    for (const s of steps) {
      let leg = legs.at(-1);
      if (!leg || leg.line !== s.edge.line) {
        const line = net.byLine[s.edge.line];
        leg = {
          line: line.id,
          from: s.from,
          to: s.from,
          hops: 0,
          stops: [s.from],
          direction: line.directions[Number(s.edge.a === s.from)]
        };
        legs.push(leg);
      }
      leg.to = s.to;
      leg.hops++;
      leg.stops.push(s.to);
    }
    return legs;
  }
  // 经停表示出站游览，下一段从该站重新上车。两段之间独立计算换乘。
  function itinerary(net, state, optimize = false) {
    const {from, to, via, mode, closed} = state;
    if (via.length > maxVia) fail("一趟行程最多可安排 4 个经停站。");
    const cache = new Map();
    function assemble(order) {
      const stops = [from, ...order, to], segments = [];
      let hops = 0, transfers = 0;
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i-1], b = stops[i], key = a + "/" + b;
        if (!cache.has(key)) cache.set(key, plan(net, a, b, mode, closed));
        const part = cache.get(key);
        if (!part) return null;
        hops += part.hops;
        transfers += part.transfers;
        segments.push({from: a, to: b, ...part});
      }
      return {hops, transfers, segments, via: [...order], steps: segments.flatMap(s => s.steps)};
    }
    let best = assemble(via);
    if (!optimize || via.length < 2 || !best) return best;
    function permute(order, remaining) {
      if (remaining.length === 0) {
        const candidate = assemble(order);
        if (candidate && compareCost(candidate, best, mode) < 0) best = candidate;
        return;
      }
      for (const id of remaining) permute([...order, id], remaining.filter(s => s !== id));
    }
    permute([], via);
    return best;
  }
  return {
    width,
    height,
    build,
    plan,
    itinerary,
    maxVia,
    groupLegs
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Transit;
