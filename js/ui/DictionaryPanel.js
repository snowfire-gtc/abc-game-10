// ============================================================
// БУКВОГРАД
// Модуль 43: Словарь города
// Файл: js/ui/DictionaryPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

import UIManager, {
  createElement,
  clearElement
} from "./UIManager.js";

/**
 * Палитра диаграмм: восемь различимых оттенков живого алфавита.
 *
 * Оттенки совпадают с палитрой букв в мире,
 * поэтому инфографика читается как часть той же вселенной.
 */
const CHART_PALETTE = Object.freeze([
  "#ffd34d", // амбра — доминанта игры
  "#4fd6ff", // электрический голубой
  "#7dff9b", // кислотный зелёный
  "#ff7ad9", // горячая маджента
  "#c77dff", // фиолетовый
  "#ff5d5d", // красный
  "#ffa23a", // оранжевый
  "#6f8bff"  // синий
]);

/**
 * Варианты сортировки.
 */
const SORT_OPTIONS = Object.freeze([
  { id: "frequency", label: "По частоте" },
  { id: "alphabet", label: "По алфавиту" },
  { id: "length", label: "По длине" },
  { id: "reward", label: "По награде" },
  { id: "recent", label: "По свежести" }
]);

/**
 * Фильтры словаря.
 */
const FILTERS = Object.freeze([
  { id: "all", label: "Все" },
  { id: "wordOfDay", label: "Слова дня" },
  { id: "long", label: "Длинные (≥5)" }
]);

/**
 * Сколько дней показывать на графике роста.
 */
const GROWTH_DAYS = 14;

/**
 * DictionaryPanel — инфографика собранных слов.
 */
class DictionaryPanelClass {
  constructor() {
    this.initialized = false;

    /**
     * Записи словаря по слову.
     *
     * @type {Map<string, object>}
     */
    this.entries = new Map();

    /**
     * Статистика по дням.
     *
     * @type {Map<number, object>}
     */
    this.daily = new Map();

    this.query = "";
    this.sortId = "frequency";
    this.filterId = "all";

    this.expanded = new Set();

    this.elements = {};
    this.filterButtons = new Map();

    this._version = 0;
    this._signature = "";
    this._lastEntryWord = null;
    this._totalCollections = 0;
    this._totalReward = 0;
    this._wordOfDayCount = 0;
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const uiRoot = UIManager.getContainer(CONFIG.UI_IDS.uiRoot);

    if (!uiRoot) {
      console.warn("[DictionaryPanel] Корень интерфейса не найден.");
      return false;
    }

    const element = createElement("div", {
      className: "panel",
      style: {
        left: "50%",
        transform: "translateX(-50%)",
        top: "76px",
        width: "min(780px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 210px)",
        overflow: "auto",
        zIndex: "35",
        display: "flex",
        flexDirection: "column",
        gap: "12px"
      }
    });

    uiRoot.appendChild(element);
    this.element = element;

    this._build();
    this._bindEvents();
    this._registerSaveProvider();

    UIManager.registerPanel("dictionary", {
      element,
      open: false,
      render: () => this.render(),
      onOpen: () => {
        this._signature = "";
        EventBus.emit(EVENTS.DICTIONARY.PANEL_OPENED, {});
      },
      onClose: () => {
        EventBus.emit(EVENTS.DICTIONARY.PANEL_CLOSED, {});
      }
    });

    this.initialized = true;

    return true;
  }

  _registerSaveProvider() {
    SaveManager.registerProvider(
      "dictionary",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data),
        getSummary: () => ({ uniqueWords: this.entries.size })
      },
      { priority: 45 }
    );
  }

  _bindEvents() {
    EventBus.on(EVENTS.WORD.COMPLETED, (payload) => {
      if (!payload || !payload.word) {
        return;
      }

      this.record(payload.word, {
        isWordOfDay: Boolean(payload.isWordOfDay),
        moods: Array.isArray(payload.moods) ? payload.moods : []
      });
    });

    EventBus.on(EVENTS.WORD.REWARD_GRANTED, (payload) => {
      if (!payload || !payload.word) {
        return;
      }

      this._attachReward(payload.word, payload.reward || 0);
    });

    EventBus.on(EVENTS.ORDERS.AUTO_MODE_COMPLETED, (payload) => {
      if (!payload || !payload.word) {
        return;
      }

      this.record(payload.word, {
        auto: true,
        reward: CONFIG.ECONOMY.autoModeBaseIncome
      });
    });

    EventBus.on(EVENTS.DICTIONARY.PANEL_OPENED, () => {
      if (!UIManager.isPanelOpen("dictionary")) {
        UIManager.openPanel("dictionary");
      }
    });

    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this.clear();
    });

    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (UIManager.isPanelOpen("dictionary") && !UIManager.isModalOpen()) {
        UIManager.closePanel("dictionary");
      }
    });
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  _build() {
    clearElement(this.element);

    // --------------------------------------------------------
    // Заголовок
    // --------------------------------------------------------

    this.elements.uniqueBadge = UIManager.createBadge("0 слов", true);
    this.elements.collectionsBadge = UIManager.createBadge("0 сборок");

    const header = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("div", { className: "row" }, [
          createElement("span", {
            className: "info-title",
            text: "📖 Словарь города"
          }),
          this.elements.uniqueBadge,
          this.elements.collectionsBadge
        ]),
        UIManager.createButton({
          icon: "✕",
          iconOnly: true,
          small: true,
          title: "Закрыть словарь",
          onClick: () => UIManager.closePanel("dictionary")
        })
      ]
    );

    // --------------------------------------------------------
    // Панель инструментов
    // --------------------------------------------------------

    this.elements.search = createElement("input", {
      attrs: {
        type: "search",
        placeholder: "Поиск слова…",
        "aria-label": "Поиск по словарю"
      },
      style: { flex: "1", minWidth: "140px" }
    });

    this.elements.search.addEventListener("input", () => {
      this.query = this.elements.search.value.trim().toUpperCase();
      this._signature = "";
      this.render();
    });

    this.elements.sort = createElement("select", {
      title: "Сортировка словаря"
    });

    for (const option of SORT_OPTIONS) {
      const node = createElement("option", { text: option.label });
      node.value = option.id;
      this.elements.sort.appendChild(node);
    }

    this.elements.sort.value = this.sortId;

    this.elements.sort.addEventListener("change", () => {
      this.sortId = this.elements.sort.value;
      this._signature = "";
      this.render();
    });

    const toolbar = createElement(
      "div",
      {
        className: "row",
        style: { flexWrap: "wrap", gap: "8px", width: "100%" }
      },
      [this.elements.search, this.elements.sort]
    );

    // Фильтры.
    this.filterButtons.clear();

    const filterRow = createElement("div", {
      className: "row",
      style: { flexWrap: "wrap", gap: "6px" }
    });

    for (const filter of FILTERS) {
      const button = UIManager.createButton({
        label: filter.label,
        small: true,
        active: filter.id === this.filterId,
        onClick: () => this.setFilter(filter.id)
      });

      this.filterButtons.set(filter.id, button);
      filterRow.appendChild(button);
    }

    const exportRow = createElement("div", { className: "row" }, [
      UIManager.createButton({
        label: "CSV",
        small: true,
        title: "Скачать словарь в CSV",
        onClick: () => this.exportCSV()
      }),
      UIManager.createButton({
        label: "JSON",
        small: true,
        title: "Скачать словарь в JSON",
        onClick: () => this.exportJSON()
      })
    ]);

    const controlsRow = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", flexWrap: "wrap", gap: "8px", width: "100%" }
      },
      [filterRow, exportRow]
    );

    // --------------------------------------------------------
    // Сводка и диаграммы
    // --------------------------------------------------------

    this.elements.stats = createElement("div", {
      style: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
        gap: "8px",
        width: "100%"
      }
    });

    this.elements.charts = createElement("div", {
      className: "col",
      style: { gap: "14px", width: "100%" }
    });

    this.elements.list = createElement("div", {
      className: "col",
      style: { gap: "6px", width: "100%" }
    });

    this.elements.empty = createElement("div", {
      className: "muted small",
      text: ""
    });

    this.element.appendChild(header);
    this.element.appendChild(toolbar);
    this.element.appendChild(controlsRow);
    this.element.appendChild(this.elements.stats);
    this.element.appendChild(this.elements.charts);
    this.element.appendChild(UIManager.createDivider());
    this.element.appendChild(this.elements.empty);
    this.element.appendChild(this.elements.list);
  }

  // ==========================================================
  // Учёт слов
  // ==========================================================

  /**
   * Записать собранное слово.
   *
   * @param {string} word
   * @param {{isWordOfDay?:boolean, reward?:number, moods?:Array<number>, auto?:boolean}} options
   */
  record(word, options = {}) {
    const key = String(word).toUpperCase();
    const day = TimeManager.getState().day;

    let entry = this.entries.get(key);
    const isNew = !entry;

    if (!entry) {
      entry = {
        word: key,
        length: key.length,
        count: 0,
        wordOfDayCount: 0,
        autoCount: 0,
        totalReward: 0,
        moodSum: 0,
        moodSamples: 0,
        firstDay: day,
        lastDay: day,
        days: {}
      };

      this.entries.set(key, entry);
    }

    entry.count += 1;
    entry.lastDay = day;

    if (options.isWordOfDay) {
      entry.wordOfDayCount += 1;
      this._wordOfDayCount += 1;
    }

    if (options.auto) {
      entry.autoCount += 1;
    }

    if (Array.isArray(options.moods) && options.moods.length) {
      for (const mood of options.moods) {
        entry.moodSum += Number(mood) || 0;
        entry.moodSamples += 1;
      }
    }

    if (Number.isFinite(options.reward)) {
      entry.totalReward += options.reward;
      this._totalReward += options.reward;
    }

    entry.days[day] = (entry.days[day] || 0) + 1;

    let daily = this.daily.get(day);

    if (!daily) {
      daily = { day, count: 0, reward: 0, newWords: 0 };
      this.daily.set(day, daily);
    }

    daily.count += 1;
    daily.reward += Number.isFinite(options.reward) ? options.reward : 0;

    if (isNew) {
      daily.newWords += 1;
    }

    this._totalCollections += 1;
    this._lastEntryWord = key;
    this._version += 1;

    EventBus.emit(
      isNew ? EVENTS.DICTIONARY.WORD_ADDED : EVENTS.DICTIONARY.WORD_REPEATED,
      { word: key, count: entry.count, day }
    );

    EventBus.emit(EVENTS.WORD.ADDED_TO_CITY_DICTIONARY, {
      word: key,
      unique: this.entries.size
    });

    UIManager.markDirty("dictionary");
  }

  _attachReward(word, reward) {
    const key = String(word).toUpperCase();
    const entry = this.entries.get(key);

    if (!entry) {
      return;
    }

    // Награда начисляется экономикой сразу после события сборки.
    if (this._lastEntryWord === key && entry._rewardPending !== false) {
      entry.totalReward += reward;
      this._totalReward += reward;

      const day = entry.lastDay;
      const daily = this.daily.get(day);

      if (daily) {
        daily.reward += reward;
      }

      entry._rewardPending = false;
      this._version += 1;

      EventBus.emit(EVENTS.DICTIONARY.STATISTICS_UPDATED, {
        word: key,
        reward
      });

      UIManager.markDirty("dictionary");

      // Сбрасываем флаг для следующей сборки того же слова.
      window.setTimeout(() => {
        entry._rewardPending = true;
      }, 0);
    }
  }

  clear() {
    this.entries.clear();
    this.daily.clear();
    this.expanded.clear();

    this._totalCollections = 0;
    this._totalReward = 0;
    this._wordOfDayCount = 0;
    this._lastEntryWord = null;
    this._version += 1;
    this._signature = "";

    this.render();
  }

  // ==========================================================
  // Управление видом
  // ==========================================================

  setFilter(filterId) {
    this.filterId = filterId;

    for (const [id, button] of this.filterButtons.entries()) {
      UIManager.setActive(button, id === filterId);
    }

    this._signature = "";
    this.render();
  }

  _getVisibleEntries() {
    let list = [...this.entries.values()];

    if (this.query) {
      list = list.filter((entry) => entry.word.includes(this.query));
    }

    if (this.filterId === "wordOfDay") {
      list = list.filter((entry) => entry.wordOfDayCount > 0);
    }

    if (this.filterId === "long") {
      list = list.filter((entry) => entry.length >= 5);
    }

    const sorters = {
      frequency: (a, b) => b.count - a.count || a.word.localeCompare(b.word, "ru"),
      alphabet: (a, b) => a.word.localeCompare(b.word, "ru"),
      length: (a, b) => b.length - a.length || b.count - a.count,
      reward: (a, b) => b.totalReward - a.totalReward || b.count - a.count,
      recent: (a, b) => b.lastDay - a.lastDay || b.count - a.count
    };

    list.sort(sorters[this.sortId] || sorters.frequency);

    return list;
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  render() {
    if (!this.initialized) {
      return;
    }

    const visible = this._getVisibleEntries();

    const signature = [
      this._version,
      this.query,
      this.sortId,
      this.filterId,
      visible.length,
      [...this.expanded].join(",")
    ].join("|");

    if (signature === this._signature) {
      return;
    }

    this._signature = signature;

    this.elements.uniqueBadge.textContent = `${this.entries.size} слов`;
    this.elements.collectionsBadge.textContent =
      `${this._totalCollections} сборок`;

    this._renderStats();
    this._renderCharts();
    this._renderList(visible);
  }

  _renderStats() {
    clearElement(this.elements.stats);

    const entries = [...this.entries.values()];

    let longest = "—";
    let lengthSum = 0;

    for (const entry of entries) {
      lengthSum += entry.length;

      if (longest === "—" || entry.length > longest.length) {
        longest = entry.word;
      }
    }

    const averageLength = entries.length
      ? (lengthSum / entries.length).toFixed(1)
      : "0";

    const cards = [
      { label: "Уникальных слов", value: this.entries.size, hue: CHART_PALETTE[0] },
      { label: "Всего сборок", value: this._totalCollections, hue: CHART_PALETTE[1] },
      { label: "Слов дня", value: this._wordOfDayCount, hue: CHART_PALETTE[3] },
      { label: "Заработано", value: `${UIManager.formatNumber(this._totalReward)}₮`, hue: CHART_PALETTE[2] },
      { label: "Самое длинное", value: longest, hue: CHART_PALETTE[4] },
      { label: "Средняя длина", value: averageLength, hue: CHART_PALETTE[7] }
    ];

    for (const card of cards) {
      this.elements.stats.appendChild(
        createElement(
          "div",
          {
            style: {
              background: "rgba(255,255,255,0.04)",
              border: `1px solid ${card.hue}44`,
              borderLeft: `3px solid ${card.hue}`,
              borderRadius: "10px",
              padding: "8px 10px"
            }
          },
          [
            createElement("div", {
              className: "muted small",
              text: card.label
            }),
            createElement("div", {
              text: card.value,
              style: { fontWeight: "800", fontSize: "17px", color: card.hue }
            })
          ]
        )
      );
    }
  }

  _renderCharts() {
    clearElement(this.elements.charts);

    const entries = [...this.entries.values()];

    if (!entries.length) {
      return;
    }

    this.elements.charts.appendChild(this._buildTopChart(entries));
    this.elements.charts.appendChild(this._buildLengthChart(entries));
    this.elements.charts.appendChild(this._buildGrowthChart());
  }

  _chartFrame(title, subtitle, svg) {
    return createElement("div", { className: "col" }, [
      createElement("div", {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      }, [
        createElement("strong", { text: title }),
        createElement("span", { className: "muted small", text: subtitle })
      ]),
      svg
    ]);
  }

  _svg(width, height) {
    const ns = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", String(height));
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.style.display = "block";
    svg.style.overflow = "visible";

    return svg;
  }

  _svgNode(tag, attrs, text) {
    const ns = "http://www.w3.org/2000/svg";
    const node = document.createElementNS(ns, tag);

    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, String(value));
    }

    if (text !== undefined) {
      node.textContent = String(text);
    }

    return node;
  }

  _buildTopChart(entries) {
    const top = [...entries]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const width = 700;
    const rowHeight = 26;
    const height = top.length * rowHeight + 8;
    const labelWidth = 118;
    const barMax = width - labelWidth - 62;

    const maxCount = Math.max(...top.map((entry) => entry.count), 1);

    const svg = this._svg(width, height);

    top.forEach((entry, index) => {
      const y = index * rowHeight + 4;
      const hue = CHART_PALETTE[index % CHART_PALETTE.length];
      const barWidth = Math.max(3, (entry.count / maxCount) * barMax);

      svg.appendChild(this._svgNode("text", {
        x: labelWidth - 10,
        y: y + 15,
        fill: "#ffffff",
        "font-size": 15,
        "font-weight": 800,
        "text-anchor": "end",
        "letter-spacing": 1
      }, entry.word));

      svg.appendChild(this._svgNode("rect", {
        x: labelWidth,
        y: y + 3,
        width: barMax,
        height: 16,
        rx: 8,
        fill: "rgba(255,255,255,0.05)"
      }));

      svg.appendChild(this._svgNode("rect", {
        x: labelWidth,
        y: y + 3,
        width: barWidth,
        height: 16,
        rx: 8,
        fill: hue
      }));

      // Штриховка для слова дня — различимость не только цветом.
      if (entry.wordOfDayCount > 0) {
        svg.appendChild(this._svgNode("rect", {
          x: labelWidth,
          y: y + 3,
          width: barWidth,
          height: 16,
          rx: 8,
          fill: "none",
          stroke: "#000000",
          "stroke-width": 1.4,
          "stroke-dasharray": "4 3",
          opacity: 0.55
        }));
      }

      svg.appendChild(this._svgNode("text", {
        x: labelWidth + barMax + 8,
        y: y + 16,
        fill: hue,
        "font-size": 13,
        "font-weight": 700
      }, `${entry.count}×`));
    });

    return this._chartFrame(
      "Частота слов",
      "пунктир — слово дня",
      svg
    );
  }

  _buildLengthChart(entries) {
    const buckets = new Map();

    for (const entry of entries) {
      const bucket = buckets.get(entry.length) || { length: entry.length, words: 0, count: 0 };

      bucket.words += 1;
      bucket.count += entry.count;

      buckets.set(entry.length, bucket);
    }

    const list = [...buckets.values()].sort((a, b) => a.length - b.length);

    const width = 700;
    const height = 148;
    const baseline = height - 30;
    const columnWidth = Math.min(64, (width - 20) / Math.max(1, list.length));
    const gap = 10;
    const maxWords = Math.max(...list.map((item) => item.words), 1);

    const svg = this._svg(width, height);

    svg.appendChild(this._svgNode("line", {
      x1: 0,
      y1: baseline,
      x2: width,
      y2: baseline,
      stroke: "rgba(255,255,255,0.16)",
      "stroke-width": 1
    }));

    list.forEach((item, index) => {
      const hue = CHART_PALETTE[index % CHART_PALETTE.length];

      const barHeight = Math.max(4, (item.words / maxWords) * (baseline - 26));
      const x = 10 + index * (columnWidth + gap);
      const y = baseline - barHeight;

      svg.appendChild(this._svgNode("rect", {
        x,
        y,
        width: columnWidth,
        height: barHeight,
        rx: 6,
        fill: hue,
        opacity: 0.9
      }));

      svg.appendChild(this._svgNode("text", {
        x: x + columnWidth / 2,
        y: y - 6,
        fill: hue,
        "font-size": 13,
        "font-weight": 800,
        "text-anchor": "middle"
      }, item.words));

      svg.appendChild(this._svgNode("text", {
        x: x + columnWidth / 2,
        y: baseline + 16,
        fill: "#ffffff",
        "font-size": 12,
        "text-anchor": "middle"
      }, `${item.length} букв`));

      svg.appendChild(this._svgNode("text", {
        x: x + columnWidth / 2,
        y: baseline + 28,
        fill: "#aab4d8",
        "font-size": 10,
        "text-anchor": "middle"
      }, `${item.count}×`));
    });

    return this._chartFrame(
      "Длина слов",
      "столбец — уникальные слова, снизу — сборки",
      svg
    );
  }

  _buildGrowthChart() {
    const currentDay = TimeManager.getState().day;
    const startDay = Math.max(1, currentDay - GROWTH_DAYS + 1);

    const days = [];

    for (let day = startDay; day <= currentDay; day += 1) {
      const daily = this.daily.get(day);

      days.push({
        day,
        count: daily ? daily.count : 0,
        newWords: daily ? daily.newWords : 0
      });
    }

    // Накопленные уникальные слова к каждому дню.
    let cumulative = 0;

    for (let day = 1; day < startDay; day += 1) {
      const daily = this.daily.get(day);
      cumulative += daily ? daily.newWords : 0;
    }

    for (const item of days) {
      cumulative += item.newWords;
      item.cumulative = cumulative;
    }

    const width = 700;
    const height = 160;
    const baseline = height - 28;
    const step = (width - 24) / Math.max(1, days.length);
    const maxCount = Math.max(...days.map((item) => item.count), 1);
    const maxCumulative = Math.max(...days.map((item) => item.cumulative), 1);

    const svg = this._svg(width, height);

    svg.appendChild(this._svgNode("line", {
      x1: 0,
      y1: baseline,
      x2: width,
      y2: baseline,
      stroke: "rgba(255,255,255,0.16)",
      "stroke-width": 1
    }));

    // Сборки за день.
    days.forEach((item, index) => {
      const barHeight = Math.max(2, (item.count / maxCount) * (baseline - 40));
      const x = 12 + index * step + step * 0.22;
      const barWidth = Math.max(4, step * 0.56);

      svg.appendChild(this._svgNode("rect", {
        x,
        y: baseline - barHeight,
        width: barWidth,
        height: barHeight,
        rx: 4,
        fill: CHART_PALETTE[1],
        opacity: 0.85
      }));

      if (item.count > 0) {
        svg.appendChild(this._svgNode("text", {
          x: x + barWidth / 2,
          y: baseline - barHeight - 5,
          fill: CHART_PALETTE[1],
          "font-size": 11,
          "font-weight": 700,
          "text-anchor": "middle"
        }, item.count));
      }

      if (days.length <= 14) {
        svg.appendChild(this._svgNode("text", {
          x: x + barWidth / 2,
          y: baseline + 16,
          fill: "#aab4d8",
          "font-size": 10,
          "text-anchor": "middle"
        }, item.day));
      }
    });

    // Накопленные уникальные слова.
    const points = days.map((item, index) => {
      const x = 12 + index * step + step * 0.5;
      const y = baseline - (item.cumulative / maxCumulative) * (baseline - 44);

      return { x, y, item };
    });

    if (points.length > 1) {
      svg.appendChild(this._svgNode("polyline", {
        points: points.map((point) => `${point.x},${point.y}`).join(" "),
        fill: "none",
        stroke: CHART_PALETTE[0],
        "stroke-width": 2.6,
        "stroke-linejoin": "round",
        "stroke-linecap": "round"
      }));
    }

    for (const point of points) {
      svg.appendChild(this._svgNode("circle", {
        cx: point.x,
        cy: point.y,
        r: 3.4,
        fill: CHART_PALETTE[0],
        stroke: "#080c20",
        "stroke-width": 1.4
      }));
    }

    const last = points[points.length - 1];

    if (last) {
      svg.appendChild(this._svgNode("text", {
        x: Math.min(width - 4, last.x + 8),
        y: Math.max(12, last.y - 8),
        fill: CHART_PALETTE[0],
        "font-size": 12,
        "font-weight": 800,
        "text-anchor": "end"
      }, `${last.item.cumulative} слов`));
    }

    const legend = createElement("div", {
      className: "row small",
      style: { gap: "14px" }
    }, [
      createElement("span", {
        style: { color: CHART_PALETTE[1] },
        text: "▮ сборок за день"
      }),
      createElement("span", {
        style: { color: CHART_PALETTE[0] },
        text: "— накоплено уникальных слов"
      })
    ]);

    const frame = this._chartFrame(
      "Рост словаря по дням",
      `дни ${startDay}–${currentDay}`,
      svg
    );

    frame.appendChild(legend);

    return frame;
  }

  _renderList(visible) {
    clearElement(this.elements.list);

    if (!this.entries.size) {
      this.elements.empty.hidden = false;
      this.elements.empty.textContent =
        "Словарь пока пуст. Примите заказ на панели сборки слова: буквы встанут на печатные станки, и первое слово появится здесь.";

      return;
    }

    if (!visible.length) {
      this.elements.empty.hidden = false;
      this.elements.empty.textContent =
        "Ничего не найдено. Измените запрос или снимите фильтр.";

      return;
    }

    this.elements.empty.hidden = true;

    for (const entry of visible) {
      const hue = CHART_PALETTE[entry.word.charCodeAt(0) % CHART_PALETTE.length];

      const isOpen = this.expanded.has(entry.word);

      const head = createElement(
        "div",
        {
          className: "row",
          style: { justifyContent: "space-between", width: "100%", cursor: "pointer" },
          onClick: () => {
            if (isOpen) {
              this.expanded.delete(entry.word);
            } else {
              this.expanded.add(entry.word);
            }

            this._signature = "";
            this.render();
          }
        },
        [
          createElement("div", { className: "row" }, [
            createElement("span", {
              text: entry.word,
              style: {
                fontWeight: "900",
                letterSpacing: "2px",
                fontSize: "17px",
                color: hue
              }
            }),
            entry.wordOfDayCount > 0
              ? UIManager.createBadge(`★ ${entry.wordOfDayCount}`, true)
              : null,
            entry.autoCount > 0
              ? UIManager.createBadge(`авто ${entry.autoCount}`)
              : null
          ].filter(Boolean)),
          createElement("div", { className: "row small" }, [
            createElement("span", { text: `${entry.count}×` }),
            createElement("span", {
              className: "muted",
              text: `${UIManager.formatNumber(entry.totalReward)}₮`
            }),
            createElement("span", {
              className: "muted",
              text: isOpen ? "▾" : "▸"
            })
          ])
        ]
      );

      const row = createElement("div", { className: "list-item" }, [head]);

      if (isOpen) {
        const averageMood = entry.moodSamples
          ? (entry.moodSum / entry.moodSamples).toFixed(1)
          : "—";

        row.appendChild(
          UIManager.createDataBlock([
            { label: "Длина", value: `${entry.length} букв` },
            { label: "Собрано раз", value: entry.count },
            { label: "Из них словом дня", value: entry.wordOfDayCount },
            { label: "Через авто-режим", value: entry.autoCount },
            { label: "Заработано", value: `${UIManager.formatNumber(entry.totalReward)}₮` },
            { label: "Среднее настроение букв", value: averageMood },
            { label: "Впервые", value: `день ${entry.firstDay}` },
            { label: "Последний раз", value: `день ${entry.lastDay}` }
          ])
        );

        const dayKeys = Object.keys(entry.days)
          .map(Number)
          .sort((a, b) => a - b)
          .slice(-12);

        if (dayKeys.length) {
          const chips = createElement("div", {
            className: "row",
            style: { flexWrap: "wrap", gap: "4px", marginTop: "6px" }
          });

          for (const day of dayKeys) {
            chips.appendChild(
              UIManager.createBadge(`д${day}: ${entry.days[day]}×`)
            );
          }

          row.appendChild(chips);
        }
      }

      this.elements.list.appendChild(row);
    }
  }

  // ==========================================================
  // Экспорт
  // ==========================================================

  exportCSV() {
    const entries = this._getVisibleEntries();

    if (!entries.length) {
      UIManager.notify("Словарь пуст — нечего экспортировать", "warning", 3);
      return;
    }

    const header = [
      "слово",
      "длина",
      "сборок",
      "словом_дня",
      "авто",
      "награда",
      "первый_день",
      "последний_день"
    ].join(";");

    const rows = entries.map((entry) =>
      [
        entry.word,
        entry.length,
        entry.count,
        entry.wordOfDayCount,
        entry.autoCount,
        entry.totalReward,
        entry.firstDay,
        entry.lastDay
      ].join(";")
    );

    const csv = "\uFEFF" + [header, ...rows].join("\r\n");

    this._download(csv, "bukvograd-dictionary.csv", "text/csv;charset=utf-8");

    UIManager.notify(`Словарь выгружен: ${entries.length} слов`, "success", 3);
  }

  exportJSON() {
    const payload = {
      version: CONFIG.VERSION,
      exportedAt: new Date().toISOString(),
      uniqueWords: this.entries.size,
      totalCollections: this._totalCollections,
      totalReward: this._totalReward,
      wordOfDayCount: this._wordOfDayCount,
      words: [...this.entries.values()].map((entry) => ({
        word: entry.word,
        length: entry.length,
        count: entry.count,
        wordOfDayCount: entry.wordOfDayCount,
        autoCount: entry.autoCount,
        totalReward: entry.totalReward,
        firstDay: entry.firstDay,
        lastDay: entry.lastDay,
        days: entry.days
      })),
      daily: [...this.daily.values()]
    };

    this._download(
      JSON.stringify(payload, null, 2),
      "bukvograd-dictionary.json",
      "application/json;charset=utf-8"
    );

    UIManager.notify("Словарь выгружен в JSON", "success", 3);
  }

  _download(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  serialize() {
    return {
      entries: [...this.entries.values()].map((entry) => ({
        word: entry.word,
        length: entry.length,
        count: entry.count,
        wordOfDayCount: entry.wordOfDayCount,
        autoCount: entry.autoCount,
        totalReward: entry.totalReward,
        moodSum: entry.moodSum,
        moodSamples: entry.moodSamples,
        firstDay: entry.firstDay,
        lastDay: entry.lastDay,
        days: entry.days
      })),
      daily: [...this.daily.values()],
      totalCollections: this._totalCollections,
      totalReward: this._totalReward,
      wordOfDayCount: this._wordOfDayCount
    };
  }

  deserialize(data) {
    if (!data) {
      return;
    }

    this.entries.clear();
    this.daily.clear();
    this.expanded.clear();

    if (Array.isArray(data.entries)) {
      for (const item of data.entries) {
        if (!item || !item.word) {
          continue;
        }

        this.entries.set(item.word, {
          word: item.word,
          length: Number.isFinite(item.length) ? item.length : item.word.length,
          count: Number.isFinite(item.count) ? item.count : 0,
          wordOfDayCount: Number.isFinite(item.wordOfDayCount) ? item.wordOfDayCount : 0,
          autoCount: Number.isFinite(item.autoCount) ? item.autoCount : 0,
          totalReward: Number.isFinite(item.totalReward) ? item.totalReward : 0,
          moodSum: Number.isFinite(item.moodSum) ? item.moodSum : 0,
          moodSamples: Number.isFinite(item.moodSamples) ? item.moodSamples : 0,
          firstDay: Number.isFinite(item.firstDay) ? item.firstDay : 1,
          lastDay: Number.isFinite(item.lastDay) ? item.lastDay : 1,
          days: item.days && typeof item.days === "object" ? { ...item.days } : {},
          _rewardPending: true
        });
      }
    }

    if (Array.isArray(data.daily)) {
      for (const item of data.daily) {
        if (!item || !Number.isFinite(item.day)) {
          continue;
        }

        this.daily.set(item.day, {
          day: item.day,
          count: Number.isFinite(item.count) ? item.count : 0,
          reward: Number.isFinite(item.reward) ? item.reward : 0,
          newWords: Number.isFinite(item.newWords) ? item.newWords : 0
        });
      }
    }

    this._totalCollections = Number.isFinite(data.totalCollections)
      ? data.totalCollections
      : 0;

    this._totalReward = Number.isFinite(data.totalReward) ? data.totalReward : 0;

    this._wordOfDayCount = Number.isFinite(data.wordOfDayCount)
      ? data.wordOfDayCount
      : 0;

    this._version += 1;
    this._signature = "";

    this.render();
  }
}

/**
 * Единый экземпляр словаря города.
 */
export const DictionaryPanel = new DictionaryPanelClass();

export default DictionaryPanel;