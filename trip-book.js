"use strict";

const TripBook = (() => {
  const storageKey = "guizi-saved-outings-v1";
  const $ = id => document.getElementById(id);

  function download(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], {type}));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function ticket(net, state, route) {
    const chain = [state.from, ...state.via, state.to];
    const text = ["桂子出行 · 乘车单", net.title, chain.join(" → "),
      (state.mode === "few" ? "换乘最少" : "站数最少") + " · 全程 " + route.hops + " 站 · 换乘 " + route.transfers + " 次"];
    if (state.via.length) text.push("经停处出站游览，再进站乘坐下一段。");
    for (const [i, part] of route.segments.entries()) {
      text.push("", "第 " + (i+1) + " 段　" + part.from + " → " + part.to + "（" + part.hops + " 站）");
      for (const leg of Transit.groupLegs(net, part.steps)) {
        text.push(net.byLine[leg.line].name + " · 往" + leg.direction + "方向　" + leg.from + " 上车，" + leg.to + " 下车（" + leg.hops + " 站）");
      }
      text.push("逐站　" + [part.from, ...part.steps.map(s => s.to)].join(" → "));
      for (const place of net.byStationPlaces[part.to] || []) text.push(place.name + "　" + place.access);
      if (!net.byStationPlaces[part.to]?.length && net.hints[part.to]) text.push(net.hints[part.to]);
    }
    if (state.closed.size) {
      text.push("", "本次避开区间");
      for (const id of state.closed) {
        const {line, a, b} = net.byEdge[id];
        text.push(net.byLine[line].name + "　" + a + " — " + b);
      }
    }
    text.push("", "站数按乘车区间累计，未计步行和候车。");
    return text.join("\r\n");
  }

  function read() {
    const records = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(records)) throw new Error("无法读取行程记录。");
    return records.filter(r => r && typeof r.name === "string" && typeof r.id === "string" && r.state && Array.isArray(r.state.via));
  }

  function attach(capture, restore) {
    const dialog = $("book-dialog"), feedback = $("book-feedback");
    function render() {
      const list = $("book-list");
      list.replaceChildren();
      let records;
      try { records = read(); }
      catch {
        $("book-count").textContent = "—";
        feedback.textContent = "浏览器无法读取已保存的行程。可使用「导出乘车单」下载当前路线。";
        return;
      }
      $("book-count").textContent = records.length;
      if (!records.length) {
        const empty = document.createElement("li");
        empty.className = "book-empty";
        empty.textContent = "这里还没有行程。规划好路线后，点「保存行程」就能下次接着用。";
        list.append(empty);
      }
      for (const record of records) {
        const row = document.createElement("li"), title = document.createElement("strong"), path = document.createElement("p");
        title.textContent = record.name;
        path.textContent = [record.state.from, ...record.state.via, record.state.to].join(" → ");
        const meta = document.createElement("small");
        meta.textContent = record.networkTitle + " · " + record.hops + " 站 · 换乘 " + record.transfers + " 次";
        const actions = document.createElement("div");
        actions.className = "book-actions";
        for (const [label, action] of [["打开", "open"], ["删除", "remove"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "small-button";
          button.textContent = label;
          button.setAttribute("aria-label", label + "「" + record.name + "」");
          button.addEventListener("click", () => {
            try {
              if (action === "open") {
                restore(record);
                dialog.close();
              } else {
                localStorage.setItem(storageKey, JSON.stringify(read().filter(r => r.id !== record.id)));
                feedback.textContent = "已删除「" + record.name + "」。";
                render();
                dialog.querySelector(".close-dialog").focus();
              }
            } catch {
              feedback.textContent = action === "open" ? "未能打开这份存档，请检查浏览器中的行程数据。" : "未能删除行程，请检查浏览器的存储权限。";
            }
          });
          actions.append(button);
        }
        row.append(title, path, meta, actions);
        list.append(row);
      }
    }
    function open(writing) {
      feedback.textContent = "";
      $("save-form").hidden = !writing;
      render();
      dialog.showModal();
      if (writing) {
        const {state} = capture();
        $("trip-name").value = (state.from + "至" + state.to).slice(0,45);
        $("trip-name").focus();
        $("trip-name").select();
      }
    }
    $("open-book").addEventListener("click", () => open(false));
    $("save-trip").addEventListener("click", () => open(true));
    $("save-form").addEventListener("submit", e => {
      e.preventDefault();
      const name = $("trip-name").value.trim();
      if (!name) { feedback.textContent = "请输入行程名称。"; $("trip-name").focus(); return; }
      try {
        const records = read();
        const id = crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random();
        records.unshift({id, name, ...capture()});
        localStorage.setItem(storageKey, JSON.stringify(records));
      } catch {
        feedback.textContent = "未能保存。请检查浏览器存储空间，或导出乘车单。";
        return;
      }
      $("save-form").hidden = true;
      render();
      feedback.textContent = "已保存「" + name + "」。";
      dialog.querySelector(".close-dialog").focus();
    });
    window.addEventListener("storage", e => { if (e.key === storageKey || e.key === null) render(); });
    render();
  }
  return {attach, download, ticket};
})();
