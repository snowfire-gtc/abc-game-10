// ============================================================
// БУКВОГРАД
// Модуль 35: панель сборки слова
// Файл: js/ui/WordPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL
} from "./UIManager.js";

import PrintingSystem, {
  ORDER_STATE,
  PRINT_JOB_STATE
} from "../printing/PrintingSystem.js";

import EconomySystem from "../economy/EconomySystem.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

/**
 * Подписи состояний заказа.
 */
const ORDER_STATUS_LABEL = Object.freeze({
  [ORDER_STATE.AVAILABLE]: "Доступен",
  [ORDER_STATE.ASSIGNED]: "Принят",
  [ORDER_STATE.PRINTING]: "Печатается",
  [ORDER_STATE.COMPLETED]: "Собран",
  [ORDER_STATE.FAILED]: "Сорван"
});

/**
 * WordPanel — панель сборки слова.
 *
 * Показывает заказы дня и процесс печати,
 * управляет авто-режимом и сменой заказов.
 */
class WordPanelClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Ссылки на элементы панели.
     *
     * @type {object}
     */
    this.elements = {};

    /**
     * Карточки заказов.
     *
     * @type {Map<string, object>}
     */
    this.orderCards = new Map();

    /**
     * Подпись текущего набора заказов.
     * Используется, чтобы не пересоздавать DOM без необходимости.
     *
     * @private
     * @type {string}
     */
    this._ordersSignature = "";

    /**
     * Подпись текущего задания печати.
     *
     * @private
     * @type {string}
     */
    this._jobSignature = "";

    /**
     * Буквы активного задания.
     *
     * @private
     * @type {Array<HTMLElement>}
     */
    this._jobLetterNodes = [];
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

    const container = UIManager.getContainer(CONFIG.UI_IDS.wordPanel);

    if (!container) {
      console.warn("[WordPanel] Контейнер панели сборки слова не найден.");
      return false;
    }

    this._build(container);
    this._bindEvents();

    UIManager.registerPanel(UI_PANEL.WORD, {
      element: container,
      open: true,
      render: () => this.render()
    });

    this.initialized = true;

    this.render();

    return true;
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    const markDirty = () => UIManager.markDirty(UI_PANEL.WORD);

    EventBus.on(EVENTS.ORDERS.GENERATED, markDirty);
    EventBus.on(EVENTS.ORDERS.ACCEPTED, markDirty);
    EventBus.on(EVENTS.ORDERS.COMPLETED, markDirty);
    EventBus.on(EVENTS.ORDERS.FAILED, (payload) => {
      markDirty();

      UIManager.notify(
        `Заказ сорван: ${payload && payload.word ? payload.word : "слово"}`,
        "danger",
        4
      );
    });

    EventBus.on(EVENTS.ORDERS.REROLLED, markDirty);
    EventBus.on(EVENTS.ORDERS.AUTO_MODE_TOGGLED, markDirty);

    EventBus.on(EVENTS.TYPOGRAPHY.PRINT_STARTED, markDirty);
    EventBus.on(EVENTS.TYPOGRAPHY.PRINT_PROGRESS, markDirty);
    EventBus.on(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, markDirty);
    EventBus.on(EVENTS.TYPOGRAPHY.STATION_FREED, markDirty);

    EventBus.on(EVENTS.TYPOGRAPHY.PRINT_COMPLETED, (payload) => {
      markDirty();

      if (payload && payload.word) {
        UIManager.notify(
          payload.isWordOfDay
            ? `Слово дня собрано: ${payload.word} · ×2`
            : `Слово собрано: ${payload.word}`,
          "success",
          4
        );
      }
    });

    EventBus.on(EVENTS.ECONOMY.TOKENS_CHANGED, markDirty);
    EventBus.on(EVENTS.LETTER.SPAWNED, markDirty);
    EventBus.on(EVENTS.LETTER.DIED, markDirty);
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

    // --------------------------------------------------------
    // Заголовок и управление
    // --------------------------------------------------------

    this.elements.title = createElement("span", {
      className: "word-title",
      text: "Сборка слова"
    });

    this.elements.levelBadge = UIManager.createBadge("Ур. 1", true);

    this.elements.autoHint = createElement("span", {
      className: "small muted",
      text: CONFIG.PRINTING.keyboardLayoutModeLabel
    });

    UIManager.attachTooltip(
      this.elements.autoHint,
      "Авто-режим принимает заказы сам и даёт базовый доход " +
        `${CONFIG.ECONOMY.autoModeBaseIncome}₮`
    );

    this.elements.autoButton = UIManager.createButton({
      label: "Авто",
      small: true,
      title: "Автоматическое принятие заказов",
      onClick: () => this._toggleAuto()
    });

    this.elements.rerollButton = UIManager.createButton({
      icon: "⟲",
      iconOnly: true,
      small: true,
      title: "Новые случайные слова",
      onClick: () => this._reroll()
    });

    const controls = createElement("div", { className: "word-controls" }, [
      this.elements.autoHint,
      this.elements.autoButton,
      this.elements.rerollButton
    ]);

    const header = createElement("div", { className: "word-header" }, [
      createElement("div", { className: "row" }, [
        this.elements.title,
        this.elements.levelBadge
      ]),
      controls
    ]);

    // --------------------------------------------------------
    // Заказы дня
    // --------------------------------------------------------

    this.elements.orders = createElement("div", { className: "word-orders" });

    // --------------------------------------------------------
    // Активное задание печати
    // --------------------------------------------------------

    this.elements.jobLetters = createElement("div", {
      className: "row",
      style: { gap: "4px", flexWrap: "wrap" }
    });

    this.elements.jobStatus = createElement("span", {
      className: "small",
      text: "Типография простаивает"
    });

    this.elements.glowChip = createElement("span", {
      className: "small muted",
      text: ""
    });

    this.elements.progressFill = createElement("div", {
      className: "word-progress-fill"
    });

    const progress = createElement("div", { className: "word-progress" }, [
      this.elements.progressFill
    ]);

    const jobHeader = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [this.elements.jobStatus, this.elements.glowChip]
    );

    this.elements.jobBlock = createElement("div", { className: "col" }, [
      jobHeader,
      this.elements.jobLetters,
      progress
    ]);

    container.appendChild(header);
    container.appendChild(this.elements.orders);
    container.appendChild(this.elements.jobBlock);
  }

  /**
   * Пересоздать карточки заказов.
   *
   * @private
   * @param {Array<object>} orders
   */
  _rebuildOrders(orders) {
    clearElement(this.elements.orders);
    this.orderCards.clear();

    if (!orders.length) {
      this.elements.orders.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Заказов нет. Постройте типографию, чтобы получать заказы дня."
        })
      );

      return;
    }

    for (const order of orders) {
      const wordNode = createElement("div", {
        className: "word-text",
        text: order.word
      });

      const metaNode = createElement("div", {
        className: "word-meta",
        text: ""
      });

      const statusNode = createElement("div", {
        className: "word-meta",
        text: ""
      });

      const children = [wordNode, metaNode, statusNode];

      if (order.isWordOfDay) {
        children.splice(
          1,
          0,
          createElement("div", { className: "row" }, [
            UIManager.createBadge("СЛОВО ДНЯ ×2", true)
          ])
        );
      }

      const card = createElement(
        "div",
        {
          className: order.isWordOfDay
            ? "word-order word-day"
            : "word-order",
          onClick: () => this._onOrderClick(order.id)
        },
        children
      );

      this.orderCards.set(order.id, {
        order,
        card,
        wordNode,
        metaNode,
        statusNode
      });

      this.elements.orders.appendChild(card);
    }
  }

  /**
   * Пересоздать буквы активного задания.
   *
   * @private
   * @param {object|null} job
   */
  _rebuildJobLetters(job) {
    clearElement(this.elements.jobLetters);
    this._jobLetterNodes = [];

    if (!job) {
      return;
    }

    for (let i = 0; i < job.word.length; i += 1) {
      const chip = createElement("span", {
        className: "badge",
        text: job.word[i],
        style: {
          minWidth: "26px",
          height: "26px",
          fontWeight: "800"
        }
      });

      this._jobLetterNodes.push(chip);
      this.elements.jobLetters.appendChild(chip);
    }
  }

  // ==========================================================
  // Обработчики
  // ==========================================================

  /**
   * Щелчок по заказу.
   *
   * @private
   * @param {string} orderId
   */
  _onOrderClick(orderId) {
    const order = PrintingSystem.getOrder(orderId);

    if (!order) {
      return;
    }

    if (order.status === ORDER_STATE.COMPLETED) {
      UIManager.notify("Это слово уже собрано", "info", 2);
      return;
    }

    if (order.status !== ORDER_STATE.AVAILABLE) {
      UIManager.notify("Заказ уже в работе", "info", 2);
      return;
    }

    const state = PrintingSystem.getPanelState();

    if (state.activeJob) {
      UIManager.notify(
        "Типография занята: дождитесь конца печати",
        "warning",
        3
      );

      return;
    }

    const availableChars = this._getAvailableChars();

    if (!this._canSpell(order.word, availableChars)) {
      UIManager.notify(
        `Нет свободных букв для слова ${order.word}`,
        "warning",
        4
      );

      return;
    }

    const accepted = PrintingSystem.acceptOrder(orderId);

    if (!accepted) {
      UIManager.notify(
        "Не удалось принять заказ: не хватает станков или букв",
        "danger",
        4
      );

      return;
    }

    UIManager.notify(`Заказ принят: ${order.word}`, "success", 2);

    this.render();
  }

  /**
   * Переключить авто-режим.
   *
   * @private
   */
  _toggleAuto() {
    PrintingSystem.setAutoMode(!PrintingSystem.isAutoMode());

    this.render();
  }

  /**
   * Выдать новые случайные слова за токены.
   *
   * @private
   */
  _reroll() {
    const level = PrintingSystem.getTypographyLevel();
    const price = EconomySystem.getRerollPrice(level);

    if (!EconomySystem.canPlayerAfford(price)) {
      UIManager.notify(
        `Недостаточно токенов: нужно ${UIManager.formatTokens(price)}₮`,
        "warning",
        3
      );

      return;
    }

    const state = PrintingSystem.getPanelState();

    if (state.activeJob) {
      UIManager.notify(
        "Нельзя сменить заказы во время печати",
        "warning",
        3
      );

      return;
    }

    const paid = EconomySystem.payRerollOrders(level);

    if (!paid) {
      return;
    }

    PrintingSystem.generateDailyOrders();

    EventBus.emit(EVENTS.ORDERS.REROLLED, {
      level,
      price,
      orders: PrintingSystem.getOrders()
    });

    UIManager.notify(
      `Новые заказы за ${UIManager.formatTokens(price)}₮`,
      "info",
      3
    );

    this.render();
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновить панель.
   */
  render() {
    if (!this.initialized) {
      return;
    }

    const state = PrintingSystem.getPanelState();
    const orders = state.orders || [];

    // Пересоздаём карточки только при изменении набора или статусов.
    const signature = orders
      .map((order) => `${order.id}:${order.status}:${order.isWordOfDay ? 1 : 0}`)
      .join("|");

    if (signature !== this._ordersSignature) {
      this._ordersSignature = signature;
      this._rebuildOrders(orders);
    }

    const availableChars = this._getAvailableChars();
    const averageMood = this._getAverageWorkerMood();

    for (const entry of this.orderCards.values()) {
      const order = entry.order;

      const spellable = this._canSpell(order.word, availableChars);

      const reward = Math.round(
        averageMood * order.word.length * (order.isWordOfDay ? 2 : 1)
      );

      entry.metaNode.textContent =
        `${order.word.length} букв · ≈ ${UIManager.formatTokens(reward)}₮`;

      let statusText = ORDER_STATUS_LABEL[order.status] || order.status;

      if (order.status === ORDER_STATE.AVAILABLE && !spellable) {
        statusText = "Нет нужных букв";
      }

      entry.statusNode.textContent = statusText;

      const isActive =
        state.activeJob && state.activeJob.orderId === order.id;

      UIManager.setActive(entry.card, Boolean(isActive));

      const dimmed =
        order.status === ORDER_STATE.COMPLETED ||
        order.status === ORDER_STATE.FAILED ||
        (order.status === ORDER_STATE.AVAILABLE && !spellable);

      entry.card.style.opacity = dimmed && !isActive ? "0.5" : "1";

      entry.wordNode.style.color =
        order.isWordOfDay && !isActive ? CONFIG.COLORS.warning : "";

      entry.card.title = isActive
        ? "Слово печатается"
        : order.status === ORDER_STATE.AVAILABLE
          ? spellable
            ? "Нажмите, чтобы принять заказ"
            : "Не хватает свободных рабочих букв"
          : statusText;
    }

    // Заголовок.
    this.elements.levelBadge.textContent = `Ур. ${state.typographyLevel}`;

    // Авто-режим.
    const autoMode = Boolean(state.autoMode);

    UIManager.setActive(this.elements.autoButton, autoMode);

    this.elements.autoButton.textContent = autoMode
      ? CONFIG.PRINTING.autoModeCheckboxLabel
      : "Авто";

    this.elements.autoHint.hidden = !autoMode;

    // Кнопка смены заказов.
    const rerollPrice = EconomySystem.getRerollPrice(state.typographyLevel);
    const canReroll =
      EconomySystem.canPlayerAfford(rerollPrice) && !state.activeJob;

    this.elements.rerollButton.disabled = !canReroll;

    this.elements.rerollButton.title =
      `Новые случайные слова · ${UIManager.formatTokens(rerollPrice)}₮`;

    this._renderJob(state);
  }

  /**
   * Обновить полосу активного задания.
   *
   * @private
   * @param {object} state
   */
  _renderJob(state) {
    const job = state.activeJob;

    const jobSignature = job ? `${job.id}:${job.word}` : "";

    if (jobSignature !== this._jobSignature) {
      this._jobSignature = jobSignature;
      this._rebuildJobLetters(job);
    }

    if (!job) {
      this.elements.jobStatus.textContent = "Типография простаивает";
      this.elements.jobStatus.style.color = CONFIG.COLORS.muted;

      this.elements.glowChip.textContent = "Окна не светятся";
      this.elements.progressFill.style.width = "0%";

      return;
    }

    // Станки этого задания, упорядоченные по позиции в слове.
    const jobStations = (state.stations || [])
      .filter((station) => station.jobId === job.id)
      .sort((a, b) => (a.slotIndex || 0) - (b.slotIndex || 0));

    for (let i = 0; i < this._jobLetterNodes.length; i += 1) {
      const chip = this._jobLetterNodes[i];
      const station = jobStations[i];

      const occupied = Boolean(station && station.state === "occupied");

      chip.style.background = occupied
        ? CONFIG.COLORS.printStationOccupied
        : CONFIG.COLORS.printStationFree;

      chip.style.color = "#000000";

      chip.style.borderColor = occupied
        ? "rgba(0,0,0,0.35)"
        : "rgba(0,0,0,0.25)";

      chip.title = occupied
        ? `Буква на станке: ${job.word[i]}`
        : `Станок ждёт букву: ${job.word[i]}`;
    }

    const isPrinting = job.status === PRINT_JOB_STATE.PRINTING;

    this.elements.jobStatus.textContent = isPrinting
      ? `Печать: ${job.word}${job.isWordOfDay ? " · слово дня ×2" : ""}`
      : `Буквы идут к станкам: ${job.word}`;

    this.elements.jobStatus.style.color = isPrinting
      ? CONFIG.COLORS.success
      : CONFIG.COLORS.warning;

    this.elements.glowChip.textContent = isPrinting
      ? "Окна типографии светятся"
      : "Окна не светятся";

    const progress = job.duration > 0
      ? Math.max(0, Math.min(1, job.progress / job.duration))
      : 0;

    this.elements.progressFill.style.width =
      `${Math.round(progress * 100)}%`;
  }

  // ==========================================================
  // Расчёты
  // ==========================================================

  /**
   * Получить количество доступных рабочих букв по символам.
   *
   * @private
   * @returns {Map<string, number>}
   */
  _getAvailableChars() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    const counts = new Map();

    for (const letter of letters) {
      if (!letter || letter.isStar || !letter.active) {
        continue;
      }

      if (letter.printJobId) {
        continue;
      }

      if (typeof letter.canWork === "function" && !letter.canWork()) {
        continue;
      }

      if (!letter.char) {
        continue;
      }

      counts.set(letter.char, (counts.get(letter.char) || 0) + 1);
    }

    return counts;
  }

  /**
   * Проверить, можно ли собрать слово из доступных букв.
   *
   * @private
   * @param {string} word
   * @param {Map<string, number>} availableChars
   * @returns {boolean}
   */
  _canSpell(word, availableChars) {
    const local = new Map(availableChars);

    for (const char of word) {
      const count = local.get(char) || 0;

      if (count <= 0) {
        return false;
      }

      local.set(char, count - 1);
    }

    return true;
  }

  /**
   * Средняя оценка настроения рабочих букв.
   *
   * @private
   * @returns {number}
   */
  _getAverageWorkerMood() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    let sum = 0;
    let count = 0;

    for (const letter of letters) {
      if (!letter || letter.isStar || !letter.active) {
        continue;
      }

      if (typeof letter.canWork === "function" && !letter.canWork()) {
        continue;
      }

      if (typeof letter.getMood !== "function") {
        continue;
      }

      sum += letter.getMood();
      count += 1;
    }

    if (count === 0) {
      return 5;
    }

    return sum / count;
  }
}

/**
 * Единый экземпляр панели сборки слова.
 */
export const WordPanel = new WordPanelClass();

export default WordPanel;