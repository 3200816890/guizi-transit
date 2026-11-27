const TransitMap = (() => {
  const {
    width,
    height
  } = Transit;
  const mapFont = '"Microsoft YaHei", "PingFang SC", sans-serif';
  const mono = 'Consolas, monospace';
  function pointAt(points, fraction) {
    const distances = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
    let remaining = Math.max(0, Math.min(1, fraction)) * distances.reduce((a, b) => a + b, 0);
    for (let i = 0; i < distances.length; i++) {
      if (remaining <= distances[i] || i === distances.length - 1) {
        const ratio = distances[i] ? remaining / distances[i] : 0;
        return [points[i][0] + (points[i + 1][0] - points[i][0]) * ratio, points[i][1] + (points[i + 1][1] - points[i][1]) * ratio];
      }
      remaining -= distances[i];
    }
    return points[0];
  }
  function path(ctx, points, color, weight, dash = []) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function dot(ctx, x, y, radius, fill, stroke, weight = 1) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = weight;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  function box(ctx, x, y, w, h, radius, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  function paintBase(ctx) {
    ctx.fillStyle = "#182e2b";
    ctx.fillRect(0, 0, width, height);
    ctx.lineCap = "butt";
    // 抽象网格只作阅读参照，画面不使用地理比例。
    for (const [cx, cy, tilt, w, h] of [[158, 153, -.30, 282, 230], [695, 217, .32, 288, 247], [361, 344, -.24, 242, 136]]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      for (let x = -w / 2; x < w / 2; x += 34) {
        for (let y = -h / 2; y < h / 2; y += 26) {
          ctx.fillStyle = "#203731";
          ctx.fillRect(x, y, 29, 21);
        }
      }
      ctx.restore();
    }
    for (let x = 0; x < width; x += 24) path(ctx, [[x, 0], [x, height]], x % 96 ? "#e0f1ce08" : "#e0f1ce0e", .75);
    for (let y = 0; y < height; y += 24) path(ctx, [[0, y], [width, y]], y % 96 ? "#e0f1ce08" : "#e0f1ce0e", .75);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "bold 17px " + mono;
    ctx.fillStyle = "#a5bca4";
    ctx.fillText("WUHAN", 25, 29);
    ctx.font = "13px " + mapFont;
    ctx.fillStyle = "#91aa9a";
    ctx.fillText("非等比例示意", 25, 49);
    ctx.lineCap = ctx.lineJoin = "round";
  }
  function endpointLabel(ctx, station, text) {
    ctx.font = 'bold 14px ' + mapFont;
    const nameWidth = ctx.measureText(station.name).width;
    const tagWidth = text === "起终" ? 36 : 23;
    const fullWidth = nameWidth + tagWidth + 13;
    const center = Math.max(fullWidth / 2 + 3, Math.min(width - fullWidth / 2 - 3, station.x + (station.align === "right" ? -fullWidth / 2 : station.align === "left" ? fullWidth / 2 : 0)));
    const y = station.y + (station.dy < 0 ? -28 : 29);
    const x = center - fullWidth / 2;
    box(ctx, x, y - 12.5, fullWidth, 25, 6, "#172a26", "#d7f291");
    box(ctx, x + 2, y - 10.5, tagWidth - 1, 21, 4, "#dcfa82");
    ctx.fillStyle = "#192d24";
    ctx.textAlign = "center";
    ctx.fillText(text, x + tagWidth / 2 + 1, y + .5);
    ctx.fillStyle = "#eff8e4";
    ctx.textAlign = "left";
    ctx.fillText(station.name, x + tagWidth + 6, y + .5);
  }
  function drawScene(ctx, state) {
    const {
      stations,
      edges,
      byLine
    } = state.net;
    paintBase(ctx);
    const usedEdges = new Set(state.route?.steps.map(s => s.edge.id) || []);
    const usedStations = new Set([state.from, ...(state.route?.steps.map(s => s.to) || [])]);
    for (const edge of edges) {
      const color = byLine[edge.line].color;
      path(ctx, edge.points, "#102521", 8);
      if (state.closed.has(edge.id)) path(ctx, edge.points, "#b3a39a", 4, [5, 6]);else path(ctx, edge.points, color + "ba", 4.5);
    }
    for (const edge of edges.filter(e => usedEdges.has(e.id))) {
      path(ctx, edge.points, "#eaffa63b", 13);
      path(ctx, edge.points, byLine[edge.line].color, 7.2);
      path(ctx, edge.points, "#fff9d6", 1.25, [2, 8]);
    }
    for (const station of Object.values(stations)) {
      const {
        id,
        x,
        y,
        lines: routes
      } = station;
      const endpoint = id === state.from || id === state.to;
      if (endpoint) dot(ctx, x, y, 13, "#dff98b25", "#dff98ba0", 1);
      if (routes.length > 1) {
        dot(ctx, x, y, 7.4, "#152b26", "#f1f5e4", 2.4);
        dot(ctx, x, y, 3.1, endpoint ? "#ddfb83" : "#e8efdf");
      } else {
        dot(ctx, x, y, endpoint ? 6.8 : 5, usedStations.has(id) ? "#f2f6df" : "#19302b", endpoint ? "#ddfb83" : byLine[routes[0]].color, 2.2);
      }
    }
    ctx.textBaseline = "middle";
    for (const station of Object.values(stations)) {
      if (station.id === state.from || station.id === state.to) continue;
      const active = usedStations.has(station.id);
      ctx.textAlign = station.align;
      ctx.font = (active ? "bold " : "") + "15px " + mapFont;
      ctx.strokeStyle = "#172d28";
      ctx.lineWidth = 4;
      ctx.strokeText(station.name, station.x + station.dx, station.y + station.dy);
      ctx.fillStyle = active ? "#f4f8e7" : "#d2dfd1";
      ctx.fillText(station.name, station.x + station.dx, station.y + station.dy);
    }
    for (const [index, id] of (state.via || []).entries()) {
      const {x, y} = stations[id];
      dot(ctx, x, y, 10.5, "#ffce89", "#162b27", 2);
      ctx.textAlign = "center";
      ctx.font = "bold 15px " + mono;
      ctx.fillStyle = "#302a20";
      ctx.fillText(String(index + 1), x, y + 0.5);
    }
    if (state.from === state.to) endpointLabel(ctx, stations[state.from], "起终");else {
      endpointLabel(ctx, stations[state.from], "起");
      endpointLabel(ctx, stations[state.to], "终");
    }
    for (const edgeId of state.closed) {
      const edge = state.net.byEdge[edgeId];
      const [x, y] = pointAt(edge.points, .5);
      box(ctx, x - 9, y - 9, 18, 18, 4, "#ffcc85", "#23372b");
      path(ctx, [[x - 3.5, y - 3.5], [x + 3.5, y + 3.5]], "#352a1d", 2.2);
      path(ctx, [[x + 3.5, y - 3.5], [x - 3.5, y + 3.5]], "#352a1d", 2.2);
    }
  }
  function attach(canvas, stage, buttons, onStation) {
    const cache = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    let current = null;
    let marker = null;
    function setStations(stations) {
      buttons.replaceChildren();
      for (const station of Object.values(stations)) {
        const hit = document.createElement("button");
        hit.type = "button";
        hit.className = "map-hit";
        hit.style.left = 100 * station.x / width + "%";
        hit.style.top = 100 * station.y / height + "%";
        hit.setAttribute("aria-label", station.name + "站");
        hit.title = station.name;
        hit.addEventListener("click", () => onStation(station.id));
        buttons.append(hit);
      }
    }
    function paintTrain() {
      if (!current) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cache, 0, 0);
      if (!marker) return;
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      const [x, y] = marker;
      dot(ctx, x, y, 14, "#e9ffac60", "#e5fea1", 1.2);
      dot(ctx, x, y, 8.1, "#e8ffa0", "#182d26", 2.2);
      dot(ctx, x, y, 2.5, "#182d26");
    }
    function redraw() {
      if (!current) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * ratio));
      const h = Math.max(1, Math.round(rect.height * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      cache.width = w;
      cache.height = h;
      const base = cache.getContext("2d");
      base.setTransform(w / width, 0, 0, h / height, 0, 0);
      drawScene(base, current);
      paintTrain();
    }
    new ResizeObserver(redraw).observe(stage);
    return {
      update(state) {
        if (current?.net !== state.net) setStations(state.net.stations);
        current = state;
        marker = null;
        redraw();
      },
      move(position) {
        marker = position;
        paintTrain();
      }
    };
  }
  return {
    attach,
    pointAt
  };
})();
