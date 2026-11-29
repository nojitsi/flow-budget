// Minimal IndexedDB wrapper for persistent, same-origin storage
const DB_NAME = "flow-finance-db";
const DB_VERSION = 1;
const STORE_NAME = "flow-state";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function dbDelete(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Utility: format number as USD-like string
function formatCurrency(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "$0";
  return (
    "$" +
    n
      .toLocaleString("en-US", {
        maximumFractionDigits: 2,
        minimumFractionDigits: 0,
      })
  );
}

// Utility: restrict to digits and decimal point
function attachNumericFilter(input) {
  input.addEventListener("input", () => {
    const cleaned = input.value.replace(/[^0-9.]/g, "");
    // Prevent more than one decimal separator
    const parts = cleaned.split(".");
    input.value =
      parts.length <= 1 ? cleaned : parts[0] + "." + parts.slice(1).join("");
  });
}

// Main app state shape
const defaultState = {
  income: null, // number | null
  debts: [], // { id, name, amount }
  balances: [], // { id, name, amount }
  investments: [], // { id, name, currentValue, totalInvested }
};

let state = { ...defaultState };

async function loadState() {
  try {
    const existing = await dbGet("flow-state");
    if (existing && typeof existing === "object") {
      state = {
        ...defaultState,
        ...existing,
      };
    }
  } catch {
    state = { ...defaultState };
  }
}

async function persistState() {
  // Single key state object stored under same origin IndexedDB
  await dbSet("flow-state", state);
}

// Summary: 1 circle = $100; max 10 per row; income/balance/investment round down, debt rounds up
function roundDown100(n) {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n / 100) * 100;
}
function roundUp100(n) {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.ceil(n / 100) * 100;
}

function getIncomeTotal() {
  return state.income != null && Number.isFinite(state.income) ? state.income : 0;
}
function getDebtTotal() {
  return state.debts.reduce((s, e) => s + (Number(e.amount) || 0), 0);
}
function getBalanceTotal() {
  return state.balances.reduce((s, e) => s + (Number(e.amount) || 0), 0);
}
function getInvestmentTotal() {
  return state.investments.reduce((s, e) => s + (Number(e.currentValue) || 0), 0);
}
function getInvestmentInvestedTotal() {
  return state.investments.reduce((s, e) => s + (Number(e.totalInvested) || 0), 0);
}

const CIRCLES_PER_ROW = 10;
const CIRCLE_VALUE = 100;

function addCirclesToContainer(containerEl, count, colorClass) {
  for (let i = 0; i < count; i += CIRCLES_PER_ROW) {
    const row = document.createElement("div");
    row.className = "summary-circle-row";
    for (let j = 0; j < CIRCLES_PER_ROW && i + j < count; j++) {
      const circle = document.createElement("span");
      circle.className = "summary-circle " + colorClass;
      circle.setAttribute("aria-hidden", "true");
      row.appendChild(circle);
    }
    containerEl.appendChild(row);
  }
}

function renderSummary(containerEl, total, isDebt, colorClass) {
  const rounded = isDebt ? roundUp100(total) : roundDown100(total);
  const count = Math.round(rounded / CIRCLE_VALUE);
  containerEl.innerHTML = "";
  addCirclesToContainer(containerEl, count, colorClass);
}

function renderInvestmentSummary(containerEl) {
  const totalCurrent = getInvestmentTotal();
  const totalInvested = getInvestmentInvestedTotal();
  const currentRounded = roundDown100(totalCurrent);
  const investedRounded = roundDown100(totalInvested);
  const investedCircles = Math.round(investedRounded / CIRCLE_VALUE);
  const currentCircles = Math.round(currentRounded / CIRCLE_VALUE);
  const gainCircles = Math.max(0, currentCircles - investedCircles);

  // Build single list: invested circles first, then gain, so gain continues on same row
  const classes = [];
  for (let i = 0; i < investedCircles; i++) classes.push("investment");
  for (let i = 0; i < gainCircles; i++) classes.push("investment-gain");

  containerEl.innerHTML = "";
  for (let i = 0; i < classes.length; i += CIRCLES_PER_ROW) {
    const row = document.createElement("div");
    row.className = "summary-circle-row";
    for (let j = 0; j < CIRCLES_PER_ROW && i + j < classes.length; j++) {
      const circle = document.createElement("span");
      circle.className = "summary-circle " + classes[i + j];
      circle.setAttribute("aria-hidden", "true");
      row.appendChild(circle);
    }
    containerEl.appendChild(row);
  }
}

function updateAllSummaries() {
  const incomeEl = document.getElementById("income-summary");
  const debtEl = document.getElementById("debt-summary");
  const balanceEl = document.getElementById("balance-summary");
  const investmentEl = document.getElementById("investment-summary");
  if (incomeEl) renderSummary(incomeEl, getIncomeTotal(), false, "income");
  if (debtEl) renderSummary(debtEl, getDebtTotal(), true, "debt");
  if (balanceEl) renderSummary(balanceEl, getBalanceTotal(), false, "balance");
  if (investmentEl) renderInvestmentSummary(investmentEl);

  // After summaries re-render, reset the shape engine to a clean linear state.
  if (window.resetSummaryShapesLinear) {
    window.resetSummaryShapesLinear();
  }
}

// DOM bindings
function setupIncomeSection() {
  const input = document.getElementById("income-input");
  const saveBtn = document.getElementById("income-save");
  const clearBtn = document.getElementById("income-clear");
  const display = document.getElementById("income-display");

  attachNumericFilter(input);

  if (state.income != null) {
    input.value = String(state.income);
    display.textContent = formatCurrency(state.income);
  } else {
    display.textContent = "$0";
  }

  saveBtn.addEventListener("click", async () => {
    const raw = input.value.trim();
    const value = raw === "" ? null : Number(raw);
    if (value == null || !Number.isFinite(value)) {
      return;
    }
    state.income = value;
    display.textContent = formatCurrency(value);
    await persistState();
    updateAllSummaries();
  });

  clearBtn.addEventListener("click", async () => {
    input.value = "";
    state.income = null;
    display.textContent = "$0";
    await persistState();
    updateAllSummaries();
  });
}

function createSimpleEntryElement(entry, onChange, onDelete) {
  const container = document.createElement("div");
  container.className = "entry";
  container.dataset.id = entry.id;

  const header = document.createElement("div");
  header.className = "entry-header";
  const label = document.createElement("div");
  label.textContent = entry.name || "Entry";
  const currentSpan = document.createElement("div");
  currentSpan.className = "entry-value";
  currentSpan.textContent = formatCurrency(entry.amount);
  header.appendChild(label);
  header.appendChild(currentSpan);

  const controls = document.createElement("div");
  controls.className = "entry-controls";

  const nameInput = document.createElement("input");
  nameInput.className = "text-input";
  nameInput.value = entry.name || "";
  nameInput.autocomplete = "off";
  nameInput.spellcheck = false;

  const valueInput = document.createElement("input");
  valueInput.className = "numeric-input";
  valueInput.value = String(entry.amount);
  valueInput.inputMode = "decimal";
  valueInput.autocomplete = "off";
  valueInput.spellcheck = false;
  attachNumericFilter(valueInput);

  const saveBtn = document.createElement("button");
  saveBtn.className = "icon-button confirm";
  saveBtn.textContent = "✓";
  saveBtn.title = "Confirm";

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "icon-button delete";
  deleteBtn.textContent = "✕";
  deleteBtn.title = "Delete entry";

  controls.appendChild(nameInput);
  controls.appendChild(valueInput);
  controls.appendChild(saveBtn);
  controls.appendChild(deleteBtn);

  container.appendChild(header);
  container.appendChild(controls);

  saveBtn.addEventListener("click", () => {
    const name = nameInput.value.trim();
    if (!name) {
      return;
    }
    const raw = valueInput.value.trim();
    const value = raw === "" ? null : Number(raw);
    if (value == null || !Number.isFinite(value)) {
      return;
    }
    label.textContent = name;
    currentSpan.textContent = formatCurrency(value);
    onChange({ ...entry, name, amount: value });
  });

  deleteBtn.addEventListener("click", () => {
    onDelete(entry);
  });

  return container;
}

function setupSimpleList(sectionKey, inputId, addBtnId, containerId) {
  const nameInput = document.getElementById(
    sectionKey === "debts" ? "debt-new-name" : "balance-new-name"
  );
  const input = document.getElementById(inputId);
  const addBtn = document.getElementById(addBtnId);
  const container = document.getElementById(containerId);

  attachNumericFilter(input);

  function render() {
    container.innerHTML = "";
    state[sectionKey].forEach((entry) => {
      const normalized = {
        ...entry,
        name: typeof entry.name === "string" ? entry.name : "",
      };
      const el = createSimpleEntryElement(
        normalized,
        async (updated) => {
          state[sectionKey] = state[sectionKey].map((e) =>
            e.id === updated.id ? updated : e
          );
          await persistState();
          updateAllSummaries();
        },
        async (toDelete) => {
          state[sectionKey] = state[sectionKey].filter(
            (e) => e.id !== toDelete.id
          );
          await persistState();
          render();
          updateAllSummaries();
        }
      );
      container.appendChild(el);
    });
  }

  render();

  addBtn.addEventListener("click", async () => {
    const name = nameInput.value.trim();
    if (!name) {
      return;
    }
    const raw = input.value.trim();
    const value = raw === "" ? null : Number(raw);
    if (value == null || !Number.isFinite(value)) {
      return;
    }
    const entry = {
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + "-" + Math.random().toString(16).slice(2),
      name,
      amount: value,
    };
    state[sectionKey] = [...state[sectionKey], entry];
    nameInput.value = "";
    input.value = "";
    await persistState();
    render();
    updateAllSummaries();
  });
}

function createInvestmentEntryElement(entry, onChange, onDelete) {
  const container = document.createElement("div");
  container.className = "entry";
  container.dataset.id = entry.id;

  const header = document.createElement("div");
  header.className = "entry-header";
  const label = document.createElement("div");
  label.textContent = entry.name || "Entry";
  const summary = document.createElement("div");
  summary.className = "entry-value";
  summary.textContent =
    formatCurrency(entry.currentValue) +
    " / " +
    formatCurrency(entry.totalInvested);
  header.appendChild(label);
  header.appendChild(summary);

  const dual = document.createElement("div");
  dual.className = "dual-inputs";

  const rowName = document.createElement("div");
  rowName.className = "dual-input-row";
  const labelName = document.createElement("span");
  labelName.textContent = "Name";
  const inputName = document.createElement("input");
  inputName.className = "text-input";
  inputName.value = entry.name || "";
  inputName.autocomplete = "off";
  inputName.spellcheck = false;
  rowName.appendChild(labelName);
  rowName.appendChild(inputName);

  const rowCurrent = document.createElement("div");
  rowCurrent.className = "dual-input-row";
  const labelCurrent = document.createElement("span");
  labelCurrent.textContent = "Current";
  const inputCurrent = document.createElement("input");
  inputCurrent.className = "numeric-input";
  inputCurrent.value = String(entry.currentValue);
  inputCurrent.inputMode = "decimal";
  inputCurrent.autocomplete = "off";
  inputCurrent.spellcheck = false;
  attachNumericFilter(inputCurrent);
  rowCurrent.appendChild(labelCurrent);
  rowCurrent.appendChild(inputCurrent);

  const rowTotal = document.createElement("div");
  rowTotal.className = "dual-input-row";
  const labelTotal = document.createElement("span");
  labelTotal.textContent = "Invested";
  const inputTotal = document.createElement("input");
  inputTotal.className = "numeric-input";
  inputTotal.value = String(entry.totalInvested);
  inputTotal.inputMode = "decimal";
  inputTotal.autocomplete = "off";
  inputTotal.spellcheck = false;
  attachNumericFilter(inputTotal);
  rowTotal.appendChild(labelTotal);
  rowTotal.appendChild(inputTotal);

  dual.appendChild(rowName);
  dual.appendChild(rowCurrent);
  dual.appendChild(rowTotal);

  const controls = document.createElement("div");
  controls.className = "entry-controls";

  const saveBtn = document.createElement("button");
  saveBtn.className = "icon-button confirm";
  saveBtn.textContent = "✓";
  saveBtn.title = "Confirm";

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "icon-button delete";
  deleteBtn.textContent = "✕";
  deleteBtn.title = "Delete entry";

  controls.appendChild(saveBtn);
  controls.appendChild(deleteBtn);

  container.appendChild(header);
  container.appendChild(dual);
  container.appendChild(controls);

  saveBtn.addEventListener("click", () => {
    const name = inputName.value.trim();
    if (!name) {
      return;
    }
    const rawCurrent = inputCurrent.value.trim();
    const rawTotal = inputTotal.value.trim();
    const current =
      rawCurrent === "" ? null : Number(rawCurrent);
    const total =
      rawTotal === "" ? null : Number(rawTotal);
    if (
      current == null ||
      total == null ||
      !Number.isFinite(current) ||
      !Number.isFinite(total)
    ) {
      return;
    }
    label.textContent = name;
    summary.textContent =
      formatCurrency(current) + " / " + formatCurrency(total);
    onChange({
      ...entry,
      name,
      currentValue: current,
      totalInvested: total,
    });
  });

  deleteBtn.addEventListener("click", () => {
    onDelete(entry);
  });

  return container;
}

function setupInvestmentList() {
  const newName = document.getElementById("investment-new-name");
  const newCurrent = document.getElementById("investment-new-current");
  const newTotal = document.getElementById("investment-new-total");
  const addBtn = document.getElementById("investment-add");
  const container = document.getElementById("investment-entries");

  attachNumericFilter(newCurrent);
  attachNumericFilter(newTotal);

  function render() {
    container.innerHTML = "";
    state.investments.forEach((entry) => {
      const normalized = {
        ...entry,
        name: typeof entry.name === "string" ? entry.name : "",
      };
      const el = createInvestmentEntryElement(
        normalized,
        async (updated) => {
          state.investments = state.investments.map((e) =>
            e.id === updated.id ? updated : e
          );
          await persistState();
          updateAllSummaries();
        },
        async (toDelete) => {
          state.investments = state.investments.filter(
            (e) => e.id !== toDelete.id
          );
          await persistState();
          render();
          updateAllSummaries();
        }
      );
      container.appendChild(el);
    });
  }

  render();

  addBtn.addEventListener("click", async () => {
    const name = newName.value.trim();
    if (!name) {
      return;
    }
    const rawCurrent = newCurrent.value.trim();
    const rawTotal = newTotal.value.trim();
    const current =
      rawCurrent === "" ? null : Number(rawCurrent);
    const total =
      rawTotal === "" ? null : Number(rawTotal);
    if (
      current == null ||
      total == null ||
      !Number.isFinite(current) ||
      !Number.isFinite(total)
    ) {
      return;
    }
    const entry = {
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + "-" + Math.random().toString(16).slice(2),
      name,
      currentValue: current,
      totalInvested: total,
    };
    state.investments = [...state.investments, entry];
    newName.value = "";
    newCurrent.value = "";
    newTotal.value = "";
    await persistState();
    render();
    updateAllSummaries();
  });
}

async function init() {
  await loadState();
  setupIncomeSection();
  setupSimpleList("debts", "debt-new-input", "debt-add", "debt-entries");
  setupSimpleList(
    "balances",
    "balance-new-input",
    "balance-add",
    "balance-entries"
  );
  setupInvestmentList();
  updateAllSummaries();
}

// Same-origin IndexedDB plus no dynamic script/HTML insertion protects
// against cross-domain access; app uses only numeric text inputs.
window.addEventListener("DOMContentLoaded", () => {
  init().catch((err) => {
    console.error("Failed to initialize Flow:", err);
  });
});

// ----- SUMMARY SHAPES ENGINE -----

(function () {
  const DOT_SIZE = 10;
  const DOT_SPACING = 14;
  const MIN_SUMMARY_HEIGHT = 90;
  const SUMMARY_PAD_Y = 8;

  // Global mode: "linear" or "shape" – clicking any pane toggles all.
  let globalMode = "linear";

  const SUMMARY_CONFIGS = {
    "income-summary": {
      type: "triangle",
      selector: ".summary-circle.income",
    },
    "debt-summary": {
      type: "circle",
      selector: ".summary-circle.debt",
    },
    "balance-summary": {
      type: "dvd",
      selector: ".summary-circle.balance",
    },
    "investment-summary": {
      type: "trapezium",
      selector: ".summary-circle.investment, .summary-circle.investment-gain",
    },
  };

  const stateMap = new WeakMap();

  function getDots(container, selector) {
    return Array.from(container.querySelectorAll(selector));
  }

  function getState(container) {
    let s = stateMap.get(container);
    if (!s) {
      s = {
        mode: "linear",
        linearPositions: [],
        dvdPositions: [],
        dvdVelocities: [],
        animationFrameId: null,
        circleWrapper: null,
        trapeziumWrapper: null,
      };
      stateMap.set(container, s);
    }
    return s;
  }

  function linearHeightForCount(count) {
    if (count <= 0) return MIN_SUMMARY_HEIGHT;
    const cols = Math.min(count, CIRCLES_PER_ROW);
    const rows = Math.ceil(count / cols);
    const content = DOT_SIZE + Math.max(0, rows - 1) * DOT_SPACING;
    return Math.max(MIN_SUMMARY_HEIGHT, content + SUMMARY_PAD_Y * 2);
  }

  function sizeAllSummaryContainers() {
    let maxH = MIN_SUMMARY_HEIGHT;
    Object.keys(SUMMARY_CONFIGS).forEach((id) => {
      const container = document.getElementById(id);
      if (!container) return;
      const cfg = SUMMARY_CONFIGS[id];
      const count = getDots(container, cfg.selector).length;
      maxH = Math.max(maxH, linearHeightForCount(count));
    });
    Object.keys(SUMMARY_CONFIGS).forEach((id) => {
      const container = document.getElementById(id);
      if (!container) return;
      container.style.height = maxH + "px";
    });
  }

  function initSummaryShapes() {
    sizeAllSummaryContainers();
    Object.keys(SUMMARY_CONFIGS).forEach((id) => {
      const container = document.getElementById(id);
      if (!container || container.dataset.shapesInited === "true") return;
      const cfg = SUMMARY_CONFIGS[id];
      const state = getState(container);

      layoutLinear(container, cfg, state);

      container.addEventListener("click", () => {
        toggleGlobal();
      });

      container.dataset.shapesInited = "true";
    });
  }

  function toggleGlobal() {
    globalMode = globalMode === "linear" ? "shape" : "linear";

    Object.keys(SUMMARY_CONFIGS).forEach((id) => {
      const container = document.getElementById(id);
      if (!container) return;
      const cfg = SUMMARY_CONFIGS[id];
      const state = getState(container);
      state.mode = globalMode;
      if (globalMode === "shape") {
        goToShape(container, cfg, state);
      } else {
        backToLinear(container, cfg, state);
      }
    });
  }

  // ----- Linear layout (baseline grid) -----

  function layoutLinear(container, cfg, state) {
    const dots = getDots(container, cfg.selector);
    const rect = container.getBoundingClientRect();
    const count = dots.length;
    if (!count) return;

    const cols = Math.min(count, CIRCLES_PER_ROW);
    const rows = Math.ceil(count / cols);
    const totalWidth = (cols - 1) * DOT_SPACING;
    const totalHeight = (rows - 1) * DOT_SPACING;

    const startX = rect.width / 2 - totalWidth / 2;
    const startY = rect.height / 2 - totalHeight / 2;

    state.linearPositions = [];

    dots.forEach((dot, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const x = startX + col * DOT_SPACING;
      const y = startY + row * DOT_SPACING;

      state.linearPositions.push({ x, y });
      dot.style.left = x + "px";
      dot.style.top = y + "px";
      dot.style.transform = "translate(-50%, -50%)";
    });

    stopDVD(state);
  }

  function backToLinear(container, cfg, state) {
    // unwrap from circle wrapper if present
    if (state.circleWrapper) {
      const wrapper = state.circleWrapper;
      const dots = Array.from(wrapper.querySelectorAll(cfg.selector));
      dots.forEach((dot) => {
        const rect = dot.getBoundingClientRect();
        const crect = container.getBoundingClientRect();
        const x = rect.left - crect.left + DOT_SIZE / 2;
        const y = rect.top - crect.top + DOT_SIZE / 2;
        dot.style.left = x + "px";
        dot.style.top = y + "px";
        dot.style.transform = "translate(-50%, -50%)";
        container.appendChild(dot);
      });
      wrapper.remove();
      state.circleWrapper = null;
      container.dataset.spin = "off";
    }

    // unwrap from trapezium wrapper if present
    if (state.trapeziumWrapper) {
      const wrapper = state.trapeziumWrapper;
      const dots = Array.from(wrapper.querySelectorAll(cfg.selector));
      dots.forEach((dot) => {
        const rect = dot.getBoundingClientRect();
        const crect = container.getBoundingClientRect();
        const x = rect.left - crect.left + DOT_SIZE / 2;
        const y = rect.top - crect.top + DOT_SIZE / 2;
        dot.style.left = x + "px";
        dot.style.top = y + "px";
        dot.style.transform = "translate(-50%, -50%)";
        container.appendChild(dot);
      });
      wrapper.remove();
      state.trapeziumWrapper = null;
      container.dataset.float = "off";
    }

    stopDVD(state);

    requestAnimationFrame(() => {
      layoutLinear(container, cfg, state);
    });
  }

  function goToShape(container, cfg, state) {
    if (cfg.type === "triangle") {
      layoutTriangle(container, cfg, state);
    } else if (cfg.type === "circle") {
      layoutCircle(container, cfg, state);
    } else if (cfg.type === "dvd") {
      startDVD(container, cfg, state);
    } else if (cfg.type === "trapezium") {
      layoutTrapezium(container, cfg, state);
    }
  }

  // ----- Income: right-pointing triangle -----

  function layoutTriangle(container, cfg, state) {
    const dots = getDots(container, cfg.selector);
    const rect = container.getBoundingClientRect();
    const n = dots.length;
    if (!n) return;

    // Build an upright isosceles right triangle (tip pointing up),
    // then rotate the whole formation 90 degrees to the right
    // so it becomes a "spaceship" pointing right.

    // Determine number of rows using triangular numbers: 1 + 2 + ... + rows >= n.
    let rows = 0;
    let used = 0;
    while (used < n) {
      rows += 1;
      used += rows;
    }

    const margin = DOT_SIZE * 2;
    const availableWidth = Math.max(rect.width - margin * 2, DOT_SPACING);
    const availableHeight = Math.max(rect.height - margin * 2, DOT_SPACING);

    const rawGap = DOT_SPACING;
    const hGap =
      rows > 1 ? Math.min(rawGap, availableWidth / (rows - 1)) : 0;
    const vGap =
      rows > 1 ? Math.min(rawGap, availableHeight / (rows - 1)) : 0;

    const totalHeight = (rows - 1) * vGap;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const topY = centerY - totalHeight / 2;

    // Step 1: upright triangle (tip at top-center).
    const positions = [];
    used = 0;
    for (let r = 0; r < rows && used < n; r++) {
      const rowCount = Math.min(r + 1, n - used);
      const rowWidth = (rowCount - 1) * hGap;
      const startX = centerX - rowWidth / 2;
      const y = topY + r * vGap;

      for (let i = 0; i < rowCount; i++) {
        positions.push({ x: startX + i * hGap, y });
        used++;
        if (used === n) break;
      }
    }

    // Step 2: rotate positions 90 degrees to the right around their center.
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    positions.forEach((p) => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const rotated = positions.map((p) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      // 90deg right rotation: (x', y') = (cx + dy, cy - dx)
      return {
        x: cx + dy,
        y: cy - dx,
      };
    });

    // Step 3: recenter rotated shape inside container.
    let rMinX = Infinity,
      rMaxX = -Infinity,
      rMinY = Infinity,
      rMaxY = -Infinity;
    rotated.forEach((p) => {
      if (p.x < rMinX) rMinX = p.x;
      if (p.x > rMaxX) rMaxX = p.x;
      if (p.y < rMinY) rMinY = p.y;
      if (p.y > rMaxY) rMaxY = p.y;
    });
    const rCx = (rMinX + rMaxX) / 2;
    const rCy = (rMinY + rMaxY) / 2;
    const shiftX = centerX - rCx;
    const shiftY = centerY - rCy;

    rotated.forEach((p, i) => {
      const dot = dots[i];
      if (!dot) return;
      const x = p.x + shiftX;
      const y = p.y + shiftY;
      dot.style.left = x + "px";
      dot.style.top = y + "px";
      dot.style.transform = "translate(-50%, -50%)";
    });
  }

  // ----- Debt: spinning circle -----

  function layoutCircle(container, cfg, state) {
    const dots = getDots(container, cfg.selector);
    const rect = container.getBoundingClientRect();
    const n = dots.length;
    if (!n) return;

    const baseRadius = 26;
    const extraPerDot = 0.6;
    const radius = baseRadius + n * extraPerDot;
    const step = (Math.PI * 2) / n;

    const wrapper = document.createElement("div");
    wrapper.className = "summary-circle-wrapper";
    container.appendChild(wrapper);
    state.circleWrapper = wrapper;
    container.dataset.spin = "on";

    dots.forEach((dot, i) => {
      const angle = i * step;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      dot.style.left = "0px";
      dot.style.top = "0px";
      dot.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      wrapper.appendChild(dot);
    });
  }

  // ----- Balance: DVD chaotic bouncing -----

  function startDVD(container, cfg, state) {
    stopDVD(state);
    const dots = getDots(container, cfg.selector);
    const rect = container.getBoundingClientRect();
    const count = dots.length;
    if (!count) return;

    const positions = [];
    const velocities = [];

    dots.forEach((dot, i) => {
      const base =
        state.linearPositions[i] || {
          x: rect.width / 2,
          y: rect.height / 2,
        };

      const jitterX = (Math.random() - 0.5) * 40;
      const jitterY = (Math.random() - 0.5) * 40;

      let x = clamp(base.x + jitterX, DOT_SIZE, rect.width - DOT_SIZE);
      let y = clamp(base.y + jitterY, DOT_SIZE, rect.height - DOT_SIZE);

      const speed = 40 + Math.random() * 80;
      const angle = Math.random() * Math.PI * 2;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;

      positions[i] = { x, y };
      velocities[i] = { vx, vy };

      dot.style.left = x + "px";
      dot.style.top = y + "px";
      dot.style.transform = "translate(-50%, -50%)";
    });

    state.dvdPositions = positions;
    state.dvdVelocities = velocities;

    let last = performance.now();

    function step(now) {
      const dt = (now - last) / 1000;
      last = now;

      const w = rect.width;
      const h = rect.height;

      const dotsNow = getDots(container, cfg.selector);

      positions.forEach((pos, i) => {
        let { x, y } = pos;
        let { vx, vy } = velocities[i];

        x += vx * dt;
        y += vy * dt;

        if (x < DOT_SIZE || x > w - DOT_SIZE) {
          vx = -vx;
          x = clamp(x, DOT_SIZE, w - DOT_SIZE);
        }
        if (y < DOT_SIZE || y > h - DOT_SIZE) {
          vy = -vy;
          y = clamp(y, DOT_SIZE, h - DOT_SIZE);
        }

        positions[i] = { x, y };
        velocities[i] = { vx, vy };

        const dot = dotsNow[i];
        if (dot) {
          dot.style.left = x + "px";
          dot.style.top = y + "px";
        }
      });

      state.animationFrameId = requestAnimationFrame(step);
    }

    state.animationFrameId = requestAnimationFrame(step);
  }

  function stopDVD(state) {
    if (state.animationFrameId != null) {
      cancelAnimationFrame(state.animationFrameId);
      state.animationFrameId = null;
    }
  }

  // ----- Investment: floating trapezium -----

  function layoutTrapezium(container, cfg, state) {
    const dots = getDots(container, cfg.selector);
    const rect = container.getBoundingClientRect();
    const n = dots.length;
    if (!n) return;

    const rows = Math.max(4, Math.round(Math.sqrt(n)));
    const vGap = 14;
    const totalHeight = (rows - 1) * vGap;
    const topY = rect.height / 2 - totalHeight / 2;

    const topWidth = rect.width * 0.35;
    const bottomWidth = rect.width * 0.8;

    const wrapper = document.createElement("div");
    wrapper.className = "summary-trapezium-wrapper";
    container.appendChild(wrapper);
    state.trapeziumWrapper = wrapper;
    container.dataset.float = "on";

    let idx = 0;

    for (let r = 0; r < rows && idx < n; r++) {
      const t = rows === 1 ? 0 : r / (rows - 1);
      const rowWidth = topWidth + (bottomWidth - topWidth) * t;
      const y = topY + r * vGap;

      const remaining = n - idx;
      const rowDots = Math.min(
        remaining,
        Math.max(3, Math.round(rowWidth / DOT_SPACING))
      );
      const realWidth = (rowDots - 1) * DOT_SPACING;
      const startX = -realWidth / 2;

      for (let i = 0; i < rowDots && idx < n; i++) {
        const x = startX + i * DOT_SPACING;
        const dot = dots[idx++];

        dot.style.left = "0px";
        dot.style.top = "0px";
        dot.style.transform = `translate(${x}px, ${
          y - rect.height / 2
        }px) translate(-50%, -50%)`;
        wrapper.appendChild(dot);
      }
    }
  }

  // ----- helpers -----

  function applyPositions(container, dots, positions) {
    const rect = container.getBoundingClientRect();
    if (!positions.length) return;

    const ys = positions.map((p) => p.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const shapeH = maxY - minY || 1;
    const offsetY = rect.height / 2 - (minY + shapeH / 2);

    positions.forEach((p, i) => {
      const dot = dots[i];
      if (!dot) return;
      const x = p.x;
      const y = p.y + offsetY;
      dot.style.left = x + "px";
      dot.style.top = y + "px";
      dot.style.transform = "translate(-50%, -50%)";
    });
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  // Expose a helper so summary rendering can force fresh linear layout.
  window.resetSummaryShapesLinear = function () {
    globalMode = "linear";
    sizeAllSummaryContainers();
    Object.keys(SUMMARY_CONFIGS).forEach((id) => {
      const container = document.getElementById(id);
      if (!container) return;
      const cfg = SUMMARY_CONFIGS[id];
      const state = getState(container);
      state.mode = "linear";
      backToLinear(container, cfg, state);
    });
  };

  window.addEventListener("DOMContentLoaded", initSummaryShapes);
})();

