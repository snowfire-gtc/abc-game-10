// ============================================================
// БУКВОГРАД
// Модуль 37: Вестник Буквограда
// Файл: js/ui/NewspaperPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL
} from "./UIManager.js";

/**
 * Категории новостей.
 */
export const NEWS_CATEGORY = Object.freeze({
  CITY: "city",
  FAMILY: "family",
  LETTER: "letter",
  TRANSPORT: "transport",
  HEALTH: "health",
  DISASTER: "disaster",
  ECONOMY: "economy",
  BUILD: "build",
  TUTORIAL: "tutorial",
  STORY: "story"
});

/**
 * Приоритет новости.
 */
export const NEWS_PRIORITY = Object.freeze({
  NORMAL: "normal",
  IMPORTANT: "important",
  DANGER: "danger"
});

/**
 * Описание категорий.
 */
const CATEGORY_META = Object.freeze({
  [NEWS_CATEGORY.CITY]: { label: "Город", icon: "🏙" },
  [NEWS_CATEGORY.FAMILY]: { label: "Семьи", icon: "♥" },
  [NEWS_CATEGORY.LETTER]: { label: "Буквы", icon: "🔤" },
  [NEWS_CATEGORY.TRANSPORT]: { label: "Транспорт", icon: "🚌" },
  [NEWS_CATEGORY.HEALTH]: { label: "Здоровье", icon: "🚑" },
  [NEWS_CATEGORY.DISASTER]: { label: "Катастрофы", icon: "☄" },
  [NEWS_CATEGORY.ECONOMY]: { label: "Экономика", icon: "₮" },
  [NEWS_CATEGORY.BUILD]: { label: "Стройка", icon: "🏗" },
  [NEWS_CATEGORY.TUTORIAL]: { label: "Обучение", icon: "📘" },
  [NEWS_CATEGORY.STORY]: { label: "Хроника", icon: "📜" }
});

/**
 * Максимальный размер истории ленты.
 *
 * @type {number}
 */
const MAX_NEWS = 200;

/**
 * Сколько записей показывать в панели.
 *
 * @type {number}
 */
const RENDER_LIMIT = 60;

/**
 * Минимальный интервал между «шумными» новостями одной категории.
 *
 * @type {number}
 */
const NOISY_COOLDOWN_MS = 2500;

/**
 * Стартовые обучающие сообщения.
 *
 * @type {Array<string>}
 */
const START_TUTORIALS = Object.freeze([
  "Стройте тротуары: буквы ходят пешком только по тротуарам, переходам и мостам.",
  "Дверь здания должна выходить на тротуар, а гараж — на дорогу.",
  "Заказы дня приносят токены. Слово дня даёт двойную награду.",
  "Печатный станок — жёлтый диск на тротуаре. Когда буква встала, диск зеленеет.",
  "Автобусы возят буквы между остановками. Порядок остановок задаёте вы.",
  "ЗАГС регистрирует только буквы, образующие слог, и только при свободной жилплощади.",
  "Если за день не собрано ни одного слова, город теряет 10% токенов."
]);

/**
 * NewspaperPanel — новостная лента города.
 */
class NewspaperPanelClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * История новостей.
     *
     * @type {Array<object>}
     */
    this.news = [];

    /**
     * Текущий фильтр категории.
     *
     * @type {string}
     */
    this.filter = "all";

    /**
     * Количество непрочитанных новостей.
     *
     * @type {number}
     */
    this.unread = 0;

    /**
     * Ссылки на элементы панели.
     *
     * @type {object}
     */
    this.elements = {};

    /**
     * Подпись последнего отрисованного состояния.
     *
     * @private
     * @type {string}
     */
    this._signature = "";

    /**
     * Таймеры защиты от спама.
     *
     * @private
     * @type {Map<string, number>}
     */
    this._noisyTimestamps = new Map();

    /**
     * Уже показанные сюжетные вставки.
     *
     * @private
     * @type {Set<string>}
     */
    this._storyFlags = new Set();

    /**
     * Показаны ли стартовые туториалы.
     *
     * @private
     * @type {boolean}
     */
    this._tutorialsShown = false;

    /**
     * Счётчик идентификаторов.
     *
     * @private
     * @type {number}
     */
    this._idCounter = 0;
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Инициализация панели.
   *
   * @returns {boolean}
   */
  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const container = UIManager.getContainer(CONFIG.UI_IDS.newspaperPanel);

    if (!container) {
      console.warn("[NewspaperPanel] Контейнер газеты не найден.");
      return false;
    }

    this._build(container);
    this._bindEvents();
    this._registerSaveProvider();

    UIManager.registerPanel(UI_PANEL.NEWSPAPER, {
      element: container,
      open: true,
      render: () => this.render(),
      onOpen: () => {
        this.unread = 0;
        this._signature = "";
      }
    });

    this.initialized = true;

    this.render();

    return true;
  }

  /**
   * Регистрация в сохранениях.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "newspaper",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 40 }
    );
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  /**
   * Построить структуру панели.
   *
   * @private
   * @param {HTMLElement} container
   */
  _build(container) {
    clearElement(container);

    this.elements.title = createElement("span", {
      text: CONFIG.NARRATOR.panelTitle
    });

    this.elements.badge = UIManager.createBadge("0", true);

    this.elements.filter = createElement("select", {
      title: "Фильтр новостей"
    });

    const allOption = createElement("option", { text: "Все новости" });
    allOption.value = "all";
    this.elements.filter.appendChild(allOption);

    for (const [id, meta] of Object.entries(CATEGORY_META)) {
      const option = createElement("option", {
        text: `${meta.icon} ${meta.label}`
      });

      option.value = id;
      this.elements.filter.appendChild(option);
    }

    this.elements.filter.addEventListener("change", () => {
      this.setFilter(this.elements.filter.value);
    });

    const clearButton = UIManager.createButton({
      icon: "✕",
      iconOnly: true,
      small: true,
      title: "Очистить ленту",
      onClick: () => this.clear()
    });

    const closeButton = UIManager.createButton({
      icon: "▾",
      iconOnly: true,
      small: true,
      title: "Свернуть газету",
      onClick: () => UIManager.closePanel(UI_PANEL.NEWSPAPER)
    });

    const header = createElement("div", { className: "newspaper-header" }, [
      createElement("div", { className: "row" }, [
        this.elements.title,
        this.elements.badge
      ]),
      createElement("div", { className: "row" }, [
        this.elements.filter,
        clearButton,
        closeButton
      ])
    ]);

    this.elements.list = createElement("div", { className: "newspaper-list" });

    container.appendChild(header);
    container.appendChild(this.elements.list);
  }

  // ==========================================================
  // Подписка на события города
  // ==========================================================

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    // Прямые сообщения нарратора от других модулей.
    EventBus.on(EVENTS.NARRATOR.NEWS_ADDED, (payload) => {
      if (payload && payload.text) {
        this.addNews(payload.text, payload);
      }
    });

    EventBus.on(EVENTS.NARRATOR.MESSAGE_ADDED, (payload) => {
      if (payload && payload.text) {
        this.addNews(payload.text, payload);
      }
    });

    EventBus.on(EVENTS.NARRATOR.TUTORIAL_SHOWN, (payload) => {
      if (payload && payload.text) {
        this.addTutorial(payload.text);
      }
    });

    EventBus.on(EVENTS.NARRATOR.STORY_INSERT_SHOWN, (payload) => {
      if (payload && payload.text) {
        this.addStory(payload.text);
      }
    });

    // --------------------------------------------------------
    // Основание города и обучение
    // --------------------------------------------------------

    EventBus.on(EVENTS.WORLD.GENERATED, () => {
      this._onWorldGenerated();
    });

    EventBus.on(EVENTS.GAME.RESET_COMPLETED, () => {
      this._storyFlags.clear();
      this._tutorialsShown = false;
    });

    // --------------------------------------------------------
    // Хроника суток
    // --------------------------------------------------------

    EventBus.on(EVENTS.TIME.MORNING_STARTED, () => {
      this._addPhaseStory("morning", "Город просыпается…");
    });

    EventBus.on(EVENTS.TIME.DAY_STARTED, () => {
      this._addPhaseStory("day", "Буквы спешат на работу: типографии начинают печать.");
    });

    EventBus.on(EVENTS.TIME.EVENING_STARTED, () => {
      this._addPhaseStory("evening", "Вечер: покупки, парки и прогулки по набережной.");
    });

    EventBus.on(EVENTS.TIME.NIGHT_STARTED, () => {
      this._addPhaseStory("night", "Город засыпает. Окна домов гаснут одно за другим.");
    });

    // --------------------------------------------------------
    // Семьи
    // --------------------------------------------------------

    EventBus.on(EVENTS.FAMILY.CREATED, (payload) => {
      this.addNews(
        `ЗАГС зарегистрировал семью-слог ${payload && payload.syllable ? payload.syllable : ""}`.trim(),
        {
          category: NEWS_CATEGORY.FAMILY,
          priority: NEWS_PRIORITY.IMPORTANT
        }
      );
    });

    EventBus.on(EVENTS.FAMILY.REJECTED, (payload) => {
      const reason = payload && payload.reason === "noHousing"
        ? "нет свободной жилплощади"
        : "условия не выполнены";

      this.addNews(`ЗАГС отказал в регистрации: ${reason}.`, {
        category: NEWS_CATEGORY.FAMILY
      });
    });

    EventBus.on(EVENTS.FAMILY.CHILD_BORN, (payload) => {
      this.addNews(
        `В семье родился ребёнок — буква ${payload && payload.char ? payload.char : "?"}. Подарок города: 3₮.`,
        {
          category: NEWS_CATEGORY.FAMILY,
          priority: NEWS_PRIORITY.IMPORTANT
        }
      );
    });

    EventBus.on(EVENTS.FAMILY.CHILD_LEFT_FAMILY, (payload) => {
      this.addNews(
        `Повзрослевшая буква вышла из семьи и получила ${payload ? payload.share : 0}₮.`,
        { category: NEWS_CATEGORY.FAMILY }
      );
    });

    EventBus.on(EVENTS.FAMILY.INHERITANCE_TRANSFERRED, () => {
      this.addNews("Имущество ушедшей буквы передано её семье.", {
        category: NEWS_CATEGORY.FAMILY
      });
    });

    // --------------------------------------------------------
    // Буквы
    // --------------------------------------------------------

    EventBus.on(EVENTS.LETTER.RABBIT_MET, (payload) => {
      this.addNews(
        `Буква ${payload && payload.char ? payload.char : "?"} встретила кролика: настроение +1.`,
        {
          category: NEWS_CATEGORY.LETTER,
          noisyKey: "rabbit"
        }
      );
    });

    EventBus.on(EVENTS.LETTER.SWAM, (payload) => {
      this.addNews(
        `Отчаянная буква ${payload && payload.char ? payload.char : "?"} переплыла реку!`,
        {
          category: NEWS_CATEGORY.LETTER,
          priority: NEWS_PRIORITY.IMPORTANT
        }
      );
    });

    EventBus.on(EVENTS.LETTER.JAYWALKED, () => {
      this.addNews("Буква перебежала дорогу вне перехода. Осторожнее!", {
        category: NEWS_CATEGORY.LETTER,
        noisyKey: "jaywalk"
      });
    });

    EventBus.on(EVENTS.LETTER.CAR_PURCHASED, () => {
      this.addNews("Буква купила автомобиль в автосалоне: настроение +1.", {
        category: NEWS_CATEGORY.LETTER,
        noisyKey: "car"
      });
    });

    EventBus.on(EVENTS.LETTER.TRANSFORMED_TO_STAR, (payload) => {
      this.addNews(
        `Буква ${payload && payload.char ? payload.char : "?"} превратилась в звёздочку и отправилась на небеса.`,
        {
          category: NEWS_CATEGORY.LETTER,
          priority: NEWS_PRIORITY.IMPORTANT
        }
      );
    });

    // --------------------------------------------------------
    // Транспорт и здоровье
    // --------------------------------------------------------

    EventBus.on(EVENTS.TRANSPORT.ACCIDENT_OCCURRED, (payload) => {
      this.addNews(
        `ДТП на клетке (${payload ? payload.tileX : "?"}, ${payload ? payload.tileZ : "?"}): пострадавших — ${payload ? payload.victimsCount : 0}.`,
        {
          category: NEWS_CATEGORY.TRANSPORT,
          priority: NEWS_PRIORITY.DANGER
        }
      );
    });

    EventBus.on(EVENTS.TRANSPORT.BUS_PURCHASED, () => {
      this.addNews("Город купил новый автобус. Назначьте ему остановки.", {
        category: NEWS_CATEGORY.TRANSPORT
      });
    });

    EventBus.on(EVENTS.TRANSPORT.RIVER_TRAM_PURCHASED, () => {
      this.addNews("Город купил речной трамвай. Назначьте ему причалы.", {
        category: NEWS_CATEGORY.TRANSPORT
      });
    });

    EventBus.on(EVENTS.HEALTH.SICK_LETTER_FOUND, (payload) => {
      this.addNews(
        `Буква ${payload && payload.char ? payload.char : "?"} заболела. Скорая везёт её в больницу на 2 суток.`,
        { category: NEWS_CATEGORY.HEALTH }
      );
    });

    EventBus.on(EVENTS.HEALTH.PATIENT_RELEASED, () => {
      this.addNews("Пациент выписан и возвращается к жизни города.", {
        category: NEWS_CATEGORY.HEALTH,
        noisyKey: "released"
      });
    });

    // --------------------------------------------------------
    // Катастрофы
    // --------------------------------------------------------

    EventBus.on(EVENTS.DISASTER.FIRE_STARTED, (payload) => {
      this.addNews(
        `Пожар! Пострадало здание ${payload && payload.buildingType ? payload.buildingType : ""}. Его можно починить или снести.`,
        {
          category: NEWS_CATEGORY.DISASTER,
          priority: NEWS_PRIORITY.DANGER
        }
      );
    });

    EventBus.on(EVENTS.DISASTER.EPIDEMIC_STARTED, (payload) => {
      this.addNews(
        `Эпидемия: заболело ${payload ? payload.sickCount : 0} букв. Содержание пациента — 1₮ в сутки.`,
        {
          category: NEWS_CATEGORY.DISASTER,
          priority: NEWS_PRIORITY.DANGER
        }
      );
    });

    EventBus.on(EVENTS.DISASTER.METEOR_WARNING, (payload) => {
      this.addNews(
        `Метеорит на подлёте! Точка падения (${payload ? payload.x : "?"}, ${payload ? payload.z : "?"}), радиус ${payload ? payload.radius : 6}.`,
        {
          category: NEWS_CATEGORY.DISASTER,
          priority: NEWS_PRIORITY.DANGER
        }
      );
    });

    EventBus.on(EVENTS.DISASTER.METEOR_IMPACT, (payload) => {
      this.addNews(
        `Метеорит упал: повреждено зданий — ${payload ? payload.buildingsDamaged : 0}, дорог — ${payload ? payload.roadsDamaged : 0}.`,
        {
          category: NEWS_CATEGORY.DISASTER,
          priority: NEWS_PRIORITY.DANGER
        }
      );
    });

    // --------------------------------------------------------
    // Экономика и печать
    // --------------------------------------------------------

    EventBus.on(EVENTS.WORD.COMPLETED, (payload) => {
      if (!payload || !payload.word) {
        return;
      }

      this.addNews(
        payload.isWordOfDay
          ? `Слово дня «${payload.word}» собрано! Награда ×2.`
          : `Собрано слово «${payload.word}».`,
        {
          category: NEWS_CATEGORY.ECONOMY,
          priority: payload.isWordOfDay
            ? NEWS_PRIORITY.IMPORTANT
            : NEWS_PRIORITY.NORMAL,
          noisyKey: "word"
        }
      );
    });

    EventBus.on(EVENTS.ECONOMY.NO_WORDS_PENALTY_APPLIED, (payload) => {
      this.addNews(
        `За день не собрано ни одного слова: город потерял ${payload ? payload.penalty : 0}₮.`,
        {
          category: NEWS_CATEGORY.ECONOMY,
          priority: NEWS_PRIORITY.DANGER
        }
      );
    });

    EventBus.on(EVENTS.ORDERS.GENERATED, () => {
      this.addNews("Новые заказы дня вывешены на панели сборки слова.", {
        category: NEWS_CATEGORY.ECONOMY,
        noisyKey: "orders"
      });
    });

    // --------------------------------------------------------
    // Стройка
    // --------------------------------------------------------

    EventBus.on(EVENTS.BUILD.ENTRANCE_WARNING, (payload) => {
      if (!payload || !Array.isArray(payload.warnings)) {
        return;
      }

      this.addNews(payload.warnings.join(". "), {
        category: NEWS_CATEGORY.BUILD,
        noisyKey: "entrance"
      });
    });

    EventBus.on(EVENTS.BUILDING.REPAIRED, (payload) => {
      this.addNews(
        payload && payload.isStop
          ? "Остановка восстановлена и вернулась во все свои маршруты."
          : "Здание восстановлено после происшествия.",
        { category: NEWS_CATEGORY.BUILD }
      );
    });

    // --------------------------------------------------------
    // Погода
    // --------------------------------------------------------

    EventBus.on(EVENTS.WORLD.RAIN_STARTED, () => {
      this.addNews("Пошёл дождь: буквы и транспорт замедлились, настроение падает.", {
        category: NEWS_CATEGORY.CITY
      });
    });

    EventBus.on(EVENTS.WORLD.RAIN_STOPPED, () => {
      this.addNews("Дождь закончился. Ясная погода даёт буквам +1 к настроению.", {
        category: NEWS_CATEGORY.CITY
      });
    });
  }

  // ==========================================================
  // Добавление новостей
  // ==========================================================

  /**
   * Добавить новость в ленту.
   *
   * @param {string} text
   * @param {{
   *   category?:string,
   *   priority?:string,
   *   icon?:string,
   *   noisyKey?:string
   * }} options
   * @returns {object|null}
   */
  addNews(text, options = {}) {
    if (!text) {
      return null;
    }

    const category = options.category || NEWS_CATEGORY.CITY;

    // Защита от спама одинаковых событий.
    if (options.noisyKey) {
      const now = Date.now();
      const last = this._noisyTimestamps.get(options.noisyKey) || 0;

      if (now - last < NOISY_COOLDOWN_MS) {
        return null;
      }

      this._noisyTimestamps.set(options.noisyKey, now);
    }

    const timeState = TimeManager.getState();

    this._idCounter += 1;

    const entry = {
      id: `news_${this._idCounter}`,
      text: String(text),
      category,
      priority: options.priority || NEWS_PRIORITY.NORMAL,
      icon: options.icon || (CATEGORY_META[category] || {}).icon || "•",
      day: timeState.day,
      time: timeState.timeLabel
    };

    this.news.unshift(entry);

    while (this.news.length > MAX_NEWS) {
      this.news.pop();
    }

    if (!UIManager.isPanelOpen(UI_PANEL.NEWSPAPER)) {
      this.unread += 1;
    }

    UIManager.markDirty(UI_PANEL.NEWSPAPER);

    return entry;
  }

  /**
   * Добавить обучающее сообщение.
   *
   * @param {string} text
   */
  addTutorial(text) {
    this.addNews(text, {
      category: NEWS_CATEGORY.TUTORIAL,
      priority: NEWS_PRIORITY.IMPORTANT
    });
  }

  /**
   * Добавить сюжетную вставку.
   *
   * @param {string} text
   */
  addStory(text) {
    this.addNews(text, {
      category: NEWS_CATEGORY.STORY
    });
  }

  /**
   * Сюжетная вставка фазы суток, не чаще раза в сутки.
   *
   * @private
   * @param {string} phase
   * @param {string} text
   */
  _addPhaseStory(phase, text) {
    const day = TimeManager.getState().day;
    const key = `${day}:${phase}`;

    if (this._storyFlags.has(key)) {
      return;
    }

    this._storyFlags.add(key);

    // Не даём множеству ключей расти бесконечно.
    if (this._storyFlags.size > 400) {
      this._storyFlags.clear();
      this._storyFlags.add(key);
    }

    this.addStory(text);
  }

  /**
   * Стартовые сообщения при основании города.
   *
   * @private
   */
  _onWorldGenerated() {
    this.addNews("Буквоград основан. Да здравствует живой алфавит!", {
      category: NEWS_CATEGORY.CITY,
      priority: NEWS_PRIORITY.IMPORTANT
    });

    if (this._tutorialsShown) {
      return;
    }

    this._tutorialsShown = true;

    for (const text of START_TUTORIALS) {
      this.addTutorial(text);
    }
  }

  // ==========================================================
  // Управление лентой
  // ==========================================================

  /**
   * Установить фильтр категории.
   *
   * @param {string} category
   */
  setFilter(category) {
    this.filter = category || "all";

    if (this.elements.filter) {
      this.elements.filter.value = this.filter;
    }

    this._signature = "";

    this.render();
  }

  /**
   * Очистить ленту.
   */
  clear() {
    this.news = [];
    this.unread = 0;
    this._signature = "";

    this.render();
  }

  /**
   * Получить новости.
   *
   * @param {string|null} category
   * @returns {Array<object>}
   */
  getNews(category = null) {
    const filter = category || (this.filter === "all" ? null : this.filter);

    if (!filter) {
      return [...this.news];
    }

    return this.news.filter((entry) => entry.category === filter);
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  /**
   * Обновить панель.
   */
  render() {
    if (!this.initialized) {
      return;
    }

    this.elements.badge.textContent = String(this.unread);
    this.elements.badge.hidden = this.unread === 0;

    const visible = this.getNews();

    const signature =
      `${this.filter}|${this.news.length}|${visible.length}|` +
      `${this.news.length ? this.news[0].id : "-"}`;

    if (signature === this._signature) {
      return;
    }

    this._signature = signature;

    this._renderList(visible);
  }

  /**
   * Отрисовать список новостей.
   *
   * @private
   * @param {Array<object>} entries
   */
  _renderList(entries) {
    clearElement(this.elements.list);

    if (!entries.length) {
      this.elements.list.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Пока тихо. Город живёт, события появятся здесь."
        })
      );

      return;
    }

    const limited = entries.slice(0, RENDER_LIMIT);

    for (const entry of limited) {
      const classes = ["news-item"];

      if (entry.priority === NEWS_PRIORITY.IMPORTANT) {
        classes.push("news-important");
      }

      if (entry.priority === NEWS_PRIORITY.DANGER) {
        classes.push("news-danger");
      }

      const meta = CATEGORY_META[entry.category];

      const node = createElement("div", { className: classes.join(" ") }, [
        createElement("div", {
          className: "news-time",
          text: `${entry.icon} День ${entry.day}, ${entry.time}`
        }),
        createElement("div", {
          className: "news-text",
          text: entry.text
        })
      ]);

      UIManager.attachTooltip(
        node,
        meta ? `${meta.label} · День ${entry.day}, ${entry.time}` : entry.text
      );

      this.elements.list.appendChild(node);
    }
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация ленты.
   *
   * @returns {object}
   */
  serialize() {
    return {
      news: this.news.slice(0, MAX_NEWS),
      filter: this.filter,
      tutorialsShown: this._tutorialsShown,
      idCounter: this._idCounter
    };
  }

  /**
   * Восстановление ленты.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.news = Array.isArray(data.news)
      ? data.news.slice(0, MAX_NEWS).map((entry) => ({
          id: entry.id || `news_${Math.random()}`,
          text: entry.text || "",
          category: entry.category || NEWS_CATEGORY.CITY,
          priority: entry.priority || NEWS_PRIORITY.NORMAL,
          icon: entry.icon || "•",
          day: Number.isFinite(entry.day) ? entry.day : 1,
          time: entry.time || "00:00"
        }))
      : [];

    this.filter = data.filter || "all";
    this._tutorialsShown = Boolean(data.tutorialsShown);

    this._idCounter = Number.isFinite(data.idCounter)
      ? data.idCounter
      : this.news.length;

    this.unread = 0;
    this._signature = "";

    if (this.elements.filter) {
      this.elements.filter.value = this.filter;
    }

    this.render();
  }
}

/**
 * Единый экземпляр газеты.
 */
export const NewspaperPanel = new NewspaperPanelClass();

export default NewspaperPanel;