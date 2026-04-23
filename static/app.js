const $ = (id) => document.getElementById(id);

let currentPage = 1;

async function api(path) {
  const res = await fetch(path);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(text || res.statusText);
  }
  if (!res.ok) {
    const err = new Error(data?.detail?.message || data?.detail || res.statusText);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const chartInstances = {
  entityAbsa: null,
  entityXgb: null,
  entitySubs: null,
  topXgb: null,
  topPos: null,
  topNeg: null,
};

function destroyChart(key) {
  const c = chartInstances[key];
  if (c && typeof c.destroy === "function") {
    c.destroy();
  }
  chartInstances[key] = null;
}

function destroyEntityCharts() {
  destroyChart("entityAbsa");
  destroyChart("entityXgb");
  destroyChart("entitySubs");
}

function chartPalette() {
  const root = document.documentElement;
  const g = (v) => getComputedStyle(root).getPropertyValue(v).trim();
  return {
    text: g("--text") || "#e8edf4",
    muted: g("--muted") || "#8b96a8",
    positive: g("--positive") || "#3ecf8e",
    negative: g("--negative") || "#f07178",
    neutral: g("--neutral") || "#c7a85a",
    accent: g("--accent") || "#5b8cff",
    border: g("--border") || "#1e2633",
  };
}

function doughnutChartOptions() {
  const c = chartPalette();
  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "58%",
    plugins: {
      legend: {
        position: "bottom",
        labels: {
          color: c.muted,
          padding: 14,
          usePointStyle: true,
          pointStyle: "circle",
          font: { family: "'DM Sans', system-ui, sans-serif", size: 11 },
        },
      },
      tooltip: {
        backgroundColor: "rgba(18, 24, 33, 0.95)",
        titleColor: c.text,
        bodyColor: c.muted,
        borderColor: c.border,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
      },
    },
  };
}

function horizontalBarPercentOptions(xTitle) {
  const c = chartPalette();
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: "y",
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "rgba(18, 24, 33, 0.95)",
        titleColor: c.text,
        bodyColor: c.muted,
        borderColor: c.border,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
        callbacks: {
          label: (ctx) => {
            const v = ctx.parsed?.x;
            return `${ctx.dataset.label ?? ""}: ${v == null ? "—" : `${v}%`}`;
          },
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        suggestedMax: 100,
        ticks: {
          color: c.muted,
          font: { family: "'JetBrains Mono', monospace", size: 10 },
          callback: (v) => `${v}%`,
        },
        grid: { color: "rgba(255,255,255,0.06)" },
        border: { color: c.border },
        title: {
          display: Boolean(xTitle),
          text: xTitle,
          color: c.muted,
          font: { family: "'DM Sans', system-ui, sans-serif", size: 11 },
        },
      },
      y: {
        ticks: {
          color: c.muted,
          font: { family: "'DM Sans', system-ui, sans-serif", size: 10 },
          maxRotation: 0,
          autoSkip: false,
        },
        grid: { display: false },
        border: { color: c.border },
      },
    },
  };
}

function horizontalBarCountOptions(xTitle) {
  const c = chartPalette();
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: "y",
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "rgba(18, 24, 33, 0.95)",
        titleColor: c.text,
        bodyColor: c.muted,
        borderColor: c.border,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        ticks: {
          color: c.muted,
          font: { family: "'JetBrains Mono', monospace", size: 10 },
          precision: 0,
        },
        grid: { color: "rgba(255,255,255,0.06)" },
        border: { color: c.border },
        title: {
          display: Boolean(xTitle),
          text: xTitle,
          color: c.muted,
          font: { family: "'DM Sans', system-ui, sans-serif", size: 11 },
        },
      },
      y: {
        ticks: {
          color: c.muted,
          font: { family: "'DM Sans', system-ui, sans-serif", size: 10 },
          maxRotation: 0,
          autoSkip: false,
        },
        grid: { display: false },
        border: { color: c.border },
      },
    },
  };
}

function renderEntityCharts(s) {
  if (typeof Chart === "undefined") return;
  const col = chartPalette();
  const mentions = Number(s.mentions) || 0;

  destroyChart("entityAbsa");
  const absaCanvas = $("chartEntityAbsa");
  if (absaCanvas && mentions > 0) {
    chartInstances.entityAbsa = new Chart(absaCanvas, {
      type: "doughnut",
      data: {
        labels: ["Позитивный", "Негативный", "Нейтральный"],
        datasets: [
          {
            data: [s.absa_positive, s.absa_negative, s.absa_neutral],
            backgroundColor: [col.positive, col.negative, col.neutral],
            borderColor: col.border,
            borderWidth: 2,
            hoverOffset: 8,
          },
        ],
      },
      options: doughnutChartOptions(),
    });
  }

  destroyChart("entityXgb");
  const xgbCanvas = $("chartEntityXgb");
  if (xgbCanvas && mentions > 0) {
    const tox = Number(s.xgb_predicted_toxic_count) || 0;
    const rest = Math.max(0, mentions - tox);
    chartInstances.entityXgb = new Chart(xgbCanvas, {
      type: "doughnut",
      data: {
        labels: ["Токсичные (bin=1)", "Остальные"],
        datasets: [
          {
            data: [tox, rest],
            backgroundColor: ["rgba(240, 113, 120, 0.88)", "rgba(91, 140, 255, 0.38)"],
            borderColor: col.border,
            borderWidth: 2,
            hoverOffset: 8,
          },
        ],
      },
      options: doughnutChartOptions(),
    });
  }

  destroyChart("entitySubs");
  const subsCanvas = $("chartEntitySubs");
  const subs = Array.isArray(s.top_subreddits) ? s.top_subreddits : [];
  if (subsCanvas && subs.length) {
    const rows = subs.slice(0, 8);
    chartInstances.entitySubs = new Chart(subsCanvas, {
      type: "bar",
      data: {
        labels: rows.map((r) => truncate(r.subreddit, 24)),
        datasets: [
          {
            label: "Упоминаний",
            data: rows.map((r) => r.count),
            backgroundColor: "rgba(91, 140, 255, 0.5)",
            borderColor: col.accent,
            borderWidth: 1,
            borderRadius: 6,
          },
        ],
      },
      options: horizontalBarCountOptions("Количество"),
    });
  }
}

function syncTopXgbChart(items) {
  if (typeof Chart === "undefined") return;
  const el = $("chartTopXgb");
  if (!el) return;
  const limit = getTopLimit();
  const slice = items.slice(0, limit);
  if (!slice.length) return;
  chartInstances.topXgb = new Chart(el, {
    type: "bar",
    data: {
      labels: slice.map((r) => truncate(r.entity, 28)),
      datasets: [
        {
          label: "Доля токсичных",
          data: slice.map((r) => +(Number(r.share_xgb_toxic) * 100).toFixed(1)),
          backgroundColor: slice.map((_, i) => {
            const n = slice.length;
            const t = n > 1 ? i / (n - 1) : 0;
            const a = 0.42 + t * 0.48;
            return `rgba(240, 113, 120, ${a})`;
          }),
          borderColor: "rgba(255, 180, 184, 0.45)",
          borderWidth: 1,
          borderRadius: 6,
        },
      ],
    },
    options: horizontalBarPercentOptions("Доля токсичных предсказаний, %"),
  });
}

function syncTopAbsaChart(items, kind) {
  if (typeof Chart === "undefined") return;
  const key = kind === "positive" ? "topPos" : "topNeg";
  const canvasId = kind === "positive" ? "chartTopPos" : "chartTopNeg";
  const el = $(canvasId);
  if (!el) return;
  const limit = getTopLimit();
  const slice = items.slice(0, limit);
  if (!slice.length) return;
  chartInstances[key] = new Chart(el, {
    type: "bar",
    data: {
      labels: slice.map((r) => truncate(r.entity, 28)),
      datasets: [
        {
          label: kind === "positive" ? "Доля позитивных" : "Доля негативных",
          data: slice.map((r) => +(Number(r.share) * 100).toFixed(1)),
          backgroundColor: slice.map((_, i) => {
            const n = slice.length;
            const t = n > 1 ? i / (n - 1) : 0;
            const a = 0.35 + t * 0.55;
            return kind === "positive"
              ? `rgba(62, 207, 142, ${a})`
              : `rgba(240, 113, 120, ${a})`;
          }),
          borderColor: kind === "positive" ? "rgba(62, 207, 142, 0.65)" : "rgba(255, 180, 184, 0.45)",
          borderWidth: 1,
          borderRadius: 6,
        },
      ],
    },
    options: horizontalBarPercentOptions(
      kind === "positive" ? "Доля позитивного отношения, %" : "Доля негативного отношения, %",
    ),
  });
}

function absaBadge(label) {
  const l = String(label || "").toLowerCase();
  let cls = "badge-neu";
  if (l === "positive") cls = "badge-pos";
  if (l === "negative") cls = "badge-neg";
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function truncate(s, n) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  return t.slice(0, n) + "…";
}

async function loadHealth() {
  const el = $("healthBadge");
  try {
    const h = await api("/api/health");
    el.textContent = `${h.rows.toLocaleString("ru-RU")} строк загружено`;
    el.classList.add("ok");
  } catch {
    el.textContent = "ошибка API";
  }
}

function buildQuery() {
  const params = new URLSearchParams();
  params.set("page", String(currentPage));
  params.set("page_size", $("f_ps").value);
  params.set("sort_by", $("f_sort").value);
  params.set("sort_desc", $("f_desc").checked ? "true" : "false");
  const q = $("f_q").value.trim();
  if (q) params.set("q", q);
  const ner = $("f_ner").value.trim();
  if (ner) params.set("ner_entity", ner);
  const sub = $("f_sub").value.trim();
  if (sub) params.set("subreddit", sub);
  const rt = $("f_type").value;
  if (rt !== "all") params.set("record_type", rt);
  const tf = $("f_toxic").value;
  if (tf !== "all") params.set("toxic_filter", tf);
  const absa = $("f_absa").value;
  if (absa !== "all") params.set("absa_label", absa);
  const minx = $("f_minx").value;
  const maxx = $("f_maxx").value;
  if (minx !== "") params.set("min_xgb", minx);
  if (maxx !== "") params.set("max_xgb", maxx);
  return params.toString();
}

function openContextModal(text) {
  const dlg = $("contextModal");
  const body = $("contextModalBody");
  body.textContent = text ?? "";
  if (typeof dlg.showModal === "function") {
    dlg.showModal();
  }
}

async function loadTable() {
  const tbody = $("tbody");
  const colSpan = 8;
  tbody.innerHTML = `<tr><td colspan="${colSpan}" class="cell-muted">Загрузка…</td></tr>`;
  try {
    const data = await api("/api/records?" + buildQuery());
    tbody.innerHTML = "";
    for (const row of data.items) {
      const tr = document.createElement("tr");
      const xgb = row.xgb_toxic_prob != null ? row.xgb_toxic_prob.toFixed(4) : "—";
      const xbin = row.xgb_pred_binary != null ? String(row.xgb_pred_binary) : "—";
      const ctx = row.context_text ?? "";
      tr.innerHTML = `
        <td>${esc(row.subreddit_prefixed)}</td>
        <td>${esc(row.type)}</td>
        <td>${esc(row.ner_primary_entity) || "—"}</td>
        <td>${absaBadge(row.absa_pred_label)}</td>
        <td class="cell-muted">${esc(xgb)}</td>
        <td>${row.xgb_pred_binary === 1 ? '<span class="badge badge-tox">1</span>' : esc(xbin)}</td>
        <td title="${esc(ctx)}">${esc(truncate(ctx, 140))}</td>
        <td><button type="button" class="btn btn-sm btn-context">Полный текст</button></td>
      `;
      const btn = tr.querySelector(".btn-context");
      btn.addEventListener("click", () => openContextModal(ctx));
      tbody.appendChild(tr);
    }
    if (!data.items.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="cell-muted">Нет строк по текущим фильтрам.</td></tr>`;
    }
    renderPager(data);
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="${colSpan}" class="cell-muted">Ошибка: ${esc(e.message)}</td></tr>`;
  }
}

/** @returns {(number | "ellipsis")[]} */
function buildPageList(page, totalPages) {
  if (totalPages <= 1) return [1];
  const delta = 5;
  const range = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= page - delta && i <= page + delta)) {
      range.push(i);
    }
  }
  const out = [];
  let prev = 0;
  for (const i of range) {
    if (prev && i - prev > 1) {
      if (i - prev === 2) {
        out.push(prev + 1);
      } else {
        out.push("ellipsis");
      }
    }
    out.push(i);
    prev = i;
  }
  return out;
}

function renderPager(data) {
  const p = $("pager");
  const { page, total_pages, total, page_size } = data;
  p.innerHTML = "";
  const info = document.createElement("span");
  info.className = "pager-info";
  info.textContent = `Страница ${page} из ${total_pages} · всего ${total} · по ${page_size}`;
  p.appendChild(info);

  const nav = document.createElement("div");
  nav.className = "pager-nav";
  nav.setAttribute("role", "navigation");
  nav.setAttribute("aria-label", "Страницы таблицы");

  const prev = document.createElement("button");
  prev.type = "button";
  prev.textContent = "Назад";
  prev.disabled = page <= 1;
  prev.addEventListener("click", () => {
    currentPage = Math.max(1, page - 1);
    loadTable();
  });

  const pagesWrap = document.createElement("div");
  pagesWrap.className = "pager-pages";
  for (const item of buildPageList(page, total_pages)) {
    if (item === "ellipsis") {
      const span = document.createElement("span");
      span.className = "pager-ellipsis";
      span.setAttribute("aria-hidden", "true");
      span.textContent = "…";
      pagesWrap.appendChild(span);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pager-num";
    btn.textContent = String(item);
    btn.setAttribute("aria-label", `Страница ${item}`);
    if (item === page) {
      btn.classList.add("pager-num--current");
      btn.disabled = true;
      btn.setAttribute("aria-current", "page");
    } else {
      const target = item;
      btn.addEventListener("click", () => {
        currentPage = target;
        loadTable();
      });
    }
    pagesWrap.appendChild(btn);
  }

  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Вперёд";
  next.disabled = page >= total_pages;
  next.addEventListener("click", () => {
    currentPage = Math.min(total_pages, page + 1);
    loadTable();
  });

  nav.appendChild(prev);
  nav.appendChild(pagesWrap);
  nav.appendChild(next);
  p.appendChild(nav);
}

function getTopLimit() {
  const v = parseInt($("topLimit").value, 10);
  if (Number.isFinite(v) && v >= 1) return Math.min(100, v);
  return 5;
}

function getMinMentions() {
  const v = parseInt($("minMentions").value, 10);
  if (Number.isFinite(v) && v >= 1) return Math.min(500, v);
  return 5;
}

function topRankingQuery() {
  const lim = getTopLimit();
  const minM = getMinMentions();
  return `limit=${encodeURIComponent(String(lim))}&min_mentions=${encodeURIComponent(String(minM))}`;
}

async function loadEntity(name) {
  const result = $("entityResult");
  const empty = $("entityEmpty");
  result.classList.add("hidden");
  empty.classList.add("hidden");
  if (!name.trim()) return;
  try {
    destroyEntityCharts();
    const s = await api("/api/entity-stats?name=" + encodeURIComponent(name.trim()));
    const neuShare =
      typeof s.share_neutral === "number"
        ? s.share_neutral
        : s.mentions
          ? s.absa_neutral / s.mentions
          : 0;
    result.classList.remove("hidden");
    result.innerHTML = `
      <p class="hint entity-priority-hint">Токсичность по XGB (доля и средняя вероятность).</p>
      <div class="stats-grid stats-grid--primary">
        <div class="stat-card stat-card--hero">
          <div class="label">Токсичность</div>
          <div class="value hero-tox">${(s.share_xgb_toxic * 100).toFixed(1)}%</div>
        </div>
        <div class="stat-card"><div class="label">Упоминаний</div><div class="value">${s.mentions}</div></div>
        <div class="stat-card"><div class="label">Средн. xgb_toxic_prob</div><div class="value">${s.xgb_toxic_prob_mean}</div></div>
        <div class="stat-card"><div class="label">XGB токсичных (bin=1)</div><div class="value">${s.xgb_predicted_toxic_count}</div></div>
      </div>
      <div class="label" style="font-size:0.75rem;text-transform:uppercase;color:var(--muted);margin:0.75rem 0 0.4rem">Статистика ABSA.</div>
      <div class="stats-grid stats-grid--secondary">
        <div class="stat-card"><div class="label">Positive</div><div class="value" style="color:var(--positive)">${s.absa_positive}</div></div>
        <div class="stat-card"><div class="label">Negative</div><div class="value" style="color:var(--negative)">${s.absa_negative}</div></div>
        <div class="stat-card"><div class="label">Neutral</div><div class="value" style="color:var(--neutral)">${s.absa_neutral}</div></div>
      </div>
      <p class="hint" style="margin:0.35rem 0 0.5rem">Доли ABSA: позитив <strong>${(s.share_positive * 100).toFixed(1)}%</strong> · негатив <strong>${(s.share_negative * 100).toFixed(1)}%</strong> · нейтраль <strong>${(neuShare * 100).toFixed(1)}%</strong></p>
      <div class="entity-charts">
        <div class="chart-card">
          <h4>Распределение ABSA</h4>
          <div class="chart-canvas-h"><canvas id="chartEntityAbsa" aria-label="Круговая диаграмма тональностей ABSA"></canvas></div>
        </div>
        <div class="chart-card">
          <h4>Токсичность XGB</h4>
          <div class="chart-canvas-h"><canvas id="chartEntityXgb" aria-label="Круговая диаграмма токсичных и прочих предсказаний"></canvas></div>
        </div>
        <div class="chart-card chart-card--wide">
          <h4>Топ subreddit</h4>
          <div class="chart-canvas-h"><canvas id="chartEntitySubs" aria-label="Горизонтальная диаграмма упоминаний по subreddit"></canvas></div>
        </div>
      </div>
      <p class="hint" style="margin:0 0 0.35rem">Совпавшая строка NER: <code>${esc(s.matched_entity_display)}</code></p>
      <div>
        <div class="label" style="font-size:0.75rem;text-transform:uppercase;color:var(--muted);margin-bottom:0.35rem">Топ subreddit для этой сущности</div>
        <ul class="sub-list">
          ${s.top_subreddits.map((x) => `<li><span>${esc(x.subreddit)}</span><span class="cell-muted">${x.count}</span></li>`).join("")}
        </ul>
      </div>
    `;
    requestAnimationFrame(() => renderEntityCharts(s));
  } catch (e) {
    destroyEntityCharts();
    empty.classList.remove("hidden");
    const msg = e.payload?.detail?.message || e.message || "Не найдено";
    empty.innerHTML = `<strong>Сущность не найдена.</strong> ${esc(msg)}`;
  }
}

function renderTopList(container, items, kind) {
  const chartKey = kind === "positive" ? "topPos" : "topNeg";
  destroyChart(chartKey);
  container.innerHTML = "";
  if (!items.length) {
    container.innerHTML = '<div class="cell-muted">Нет данных при заданном пороге.</div>';
    return;
  }
  const limit = getTopLimit();
  const slice = items.slice(0, limit);
  for (const row of slice) {
    const div = document.createElement("div");
    div.className = "tops-row";
    const main = kind === "positive" ? row.positive_count : row.negative_count;
    div.innerHTML = `
      <span class="tops-ent" title="${esc(row.entity)}">${esc(row.entity)}</span>
      <span class="tops-meta">${main} / ${row.total_mentions}</span>
      <span class="tops-meta">${(row.share * 100).toFixed(0)}%</span>
    `;
    container.appendChild(div);
  }
  syncTopAbsaChart(items, kind);
}

function renderXgbTopList(container, items) {
  destroyChart("topXgb");
  container.innerHTML = "";
  if (!items.length) {
    container.innerHTML = '<div class="cell-muted">Нет данных при заданном пороге.</div>';
    return;
  }
  const limit = getTopLimit();
  const slice = items.slice(0, limit);
  for (const row of slice) {
    const div = document.createElement("div");
    div.className = "tops-row tops-row--xgb";
    const mean = row.xgb_toxic_prob_mean != null ? Number(row.xgb_toxic_prob_mean).toFixed(3) : "—";
    div.innerHTML = `
      <span class="tops-ent" title="${esc(row.entity)}">${esc(row.entity)}</span>
      <span class="tops-meta">${(row.share_xgb_toxic * 100).toFixed(0)}%</span>
      <span class="tops-meta">${row.xgb_toxic_count}/${row.total_mentions}</span>
      <span class="tops-meta">${mean}</span>
    `;
    container.appendChild(div);
  }
  syncTopXgbChart(items);
}

async function loadTopXgb() {
  const el = $("topXgb");
  destroyChart("topXgb");
  el.innerHTML = '<div class="cell-muted">Загрузка…</div>';
  try {
    const xg = await api(`/api/top-entities-xgb-toxicity?${topRankingQuery()}`);
    renderXgbTopList(el, xg.items);
  } catch (e) {
    destroyChart("topXgb");
    el.innerHTML = `<div class="cell-muted">${esc(e.message)}</div>`;
  }
}

async function loadBothAbsaTops() {
  const pos = $("topPos");
  const neg = $("topNeg");
  destroyChart("topPos");
  destroyChart("topNeg");
  pos.innerHTML = '<div class="cell-muted">Загрузка…</div>';
  neg.innerHTML = '<div class="cell-muted">Загрузка…</div>';
  try {
    const q = topRankingQuery();
    const [p, n] = await Promise.all([
      api(`/api/top-entities?sentiment=positive&${q}`),
      api(`/api/top-entities?sentiment=negative&${q}`),
    ]);
    renderTopList(pos, p.items, "positive");
    renderTopList(neg, n.items, "negative");
  } catch (e) {
    destroyChart("topPos");
    destroyChart("topNeg");
    pos.innerHTML = neg.innerHTML = `<div class="cell-muted">${esc(e.message)}</div>`;
  }
}

async function loadAllRankings() {
  const xgb = $("topXgb");
  const pos = $("topPos");
  const neg = $("topNeg");
  destroyChart("topXgb");
  destroyChart("topPos");
  destroyChart("topNeg");
  xgb.innerHTML = pos.innerHTML = neg.innerHTML = '<div class="cell-muted">Загрузка…</div>';
  try {
    const q = topRankingQuery();
    const [xg, p, n] = await Promise.all([
      api(`/api/top-entities-xgb-toxicity?${q}`),
      api(`/api/top-entities?sentiment=positive&${q}`),
      api(`/api/top-entities?sentiment=negative&${q}`),
    ]);
    renderXgbTopList(xgb, xg.items);
    renderTopList(pos, p.items, "positive");
    renderTopList(neg, n.items, "negative");
  } catch (e) {
    destroyChart("topXgb");
    destroyChart("topPos");
    destroyChart("topNeg");
    const msg = `<div class="cell-muted">${esc(e.message)}</div>`;
    xgb.innerHTML = pos.innerHTML = neg.innerHTML = msg;
  }
}

$("filterForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  currentPage = 1;
  loadTable();
});

$("entityForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  loadEntity($("entityInput").value);
});

$("loadTopXgb").addEventListener("click", () => loadTopXgb());

$("loadTopAbsaBoth").addEventListener("click", () => loadBothAbsaTops());

$("loadTopPos").addEventListener("click", async () => {
  destroyChart("topPos");
  $("topPos").innerHTML = '<div class="cell-muted">Загрузка…</div>';
  try {
    const p = await api(`/api/top-entities?sentiment=positive&${topRankingQuery()}`);
    renderTopList($("topPos"), p.items, "positive");
  } catch (e) {
    destroyChart("topPos");
    $("topPos").innerHTML = `<div class="cell-muted">${esc(e.message)}</div>`;
  }
});

$("loadTopNeg").addEventListener("click", async () => {
  destroyChart("topNeg");
  $("topNeg").innerHTML = '<div class="cell-muted">Загрузка…</div>';
  try {
    const n = await api(`/api/top-entities?sentiment=negative&${topRankingQuery()}`);
    renderTopList($("topNeg"), n.items, "negative");
  } catch (e) {
    destroyChart("topNeg");
    $("topNeg").innerHTML = `<div class="cell-muted">${esc(e.message)}</div>`;
  }
});

$("contextModalClose").addEventListener("click", () => {
  const dlg = $("contextModal");
  if (typeof dlg.close === "function") dlg.close();
});

loadHealth();
loadTable();
loadAllRankings();
