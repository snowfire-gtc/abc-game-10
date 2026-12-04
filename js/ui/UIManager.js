// ============================================================
// БУКВОГРАД
// Модуль 32: базовая система интерфейса
// Файл: js/ui/UIManager.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

/**
 * Имена основных панелей интерфейса.
 */
export const UI_PANEL = Object.freeze({
  TOP: "top",
  BUILD: "build",
  INFO: "info",
  WORD: "word",
  NEWSPAPER: "newspaper",
  COMPASS: "compass"
});

/**
 * Соответствие панели и контейнера из index.html.
 */
const PANEL_CONTAINER = Object.freeze({
  [UI_PANEL.TOP]: "topPanel",
  [UI_PANEL.BUILD]: "buildPanel",
  [UI_PANEL.INFO]: "infoPanel",
  [UI_PANEL.WORD]: "wordPanel",
  [UI_PANEL.NEWSPAPER]: "newspaperPanel",
  [UI_PANEL.COMPASS]: "compassPanel"
});

/**
 * Типы уведомлений.
 */
export const NOTIFICATION_TYPE = Object.freeze({
  INFO: "info",
  WARNING: "warning",
  DANGER: "danger",
  SUCCESS: "success"
});

/**
 * Создать DOM-элемент.
 *
 * @param {string} tag
 * @param {{
 *   className?:string,
 *   text?:string|number,
 *   title?:string,
 *   attrs?:object,
 *   dataset?:object,
 *   style?:object,
 *   onClick?:Function
 * }} options
 * @param {Array<Node|string>} children
 * @returns {HTMLElement}
 */
export function createElement(tag, options = {}, children = []) {
  const node = document.createElement(tag);

  if (options.className) {
    node.className = options.className;
  }

  if (options.text !== undefined && options.text !== null) {
    node.textContent = String(options.text);
  }

  if (options.title) {
    node.title = options.title;
  }

  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (value === null || value === undefined) {
        continue;
      }

      node.setAttribute(key, String(value));
    }
  }

  if (options.dataset) {
    for (const [key, value] of Object.entries(options.dataset)) {
      if (value === null || value === undefined) {
        continue;
      }

      node.dataset[key] = String(value);
    }
  }

  if (options.style) {
    Object.assign(node.style, options.style);
  }

  if (typeof options.onClick === "function") {
    node.addEventListener("click", options.onClick);
  }

  const list = Array.isArray(children) ? children : [children];

  for (const child of list) {
    if (child === null || child === undefined) {
      continue;
    }

    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
      continue;
    }

    node.appendChild(child);
  }

  return node;
}

/**
 * Очистить элемент.
 *
 * @param {HTMLElement} element
 */
export function clearElement(element) {
  if (!element) {
    return;
  }

  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

/**
 * UIManager — базовая инфраструктура пользовательского интерфейса.
 */
class UIManagerClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Контейнеры интерфейса.
     *
     * @type {object}
     */
    this.containers = {};

    /**
     * Зарегистрированные панели.
     *
     * @type {Map<string, object>}
     */
    this.panels = new Map();

    /**
     * Текущий выбранный объект.
     *
     * @type {object|null}
     */
    this.selection = null;

    /**
     * Текущее модальное окно.
     *
     * @private
     * @type {object|null}
     */
    this._currentModal = null;

    /**
     * Элемент подсказки.
     *
     * @private
     * @type {HTMLElement|null}
     */
    this._tooltipElement = null;

    /**
     * Контейнер уведомлений.
     *
     * @private
     * @type {HTMLElement|null}
     */
    this._notificationsContainer = null;

    /**
     * Активные уведомления.
     *
     * @private
     * @type {Array<object>}
     */
    this._notifications = [];

    /**
     * Таймер обновления панелей.
     *
     * @private
     * @type {number}
     */
    this._renderTimer = 0;

    /**
     * Интервал обновления панелей в секундах.
     *
     * @private
     * @type {number}
     */
    this._renderInterval = 0.25;
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Инициализация интерфейса.
   * Вызывать после готовности DOM.
   *
   * @returns {boolean}
   */
  init() {
    if (this.initialized) {
      return true;
    }

    if (typeof document === "undefined") {
      console.warn("[UIManager] DOM недоступен.");
      return false;
    }

    for (const [key, id] of Object.entries(CONFIG.UI_IDS)) {
      this.containers[key] = document.getElementById(id);
    }

    this._bindEvents();

    this.initialized = true;

    return true;
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    // ESC закрывает модальное окно.
    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (this._currentModal) {
        this.closeModal();
      }
    });

    // Выбор объекта помечает информационную панель как требующую обновления.
    EventBus.on(EVENTS.UI.SELECTION_CHANGED, () => {
      this.markDirty(UI_PANEL.INFO);
    });

    EventBus.on(EVENTS.ECONOMY.TOKENS_CHANGED, () => {
      this.markDirty(UI_PANEL.TOP);
    });

    EventBus.on(EVENTS.ORDERS.GENERATED, () => {
      this.markDirty(UI_PANEL.WORD);
    });

    EventBus.on(EVENTS.BUILD.MODE_ENTERED, () => {
      this.markDirty(UI_PANEL.BUILD);
    });

    EventBus.on(EVENTS.BUILD.MODE_EXITED, () => {
      this.markDirty(UI_PANEL.BUILD);
    });
  }

  /**
   * Получить контейнер по ключу.
   *
   * @param {string} key
   * @returns {HTMLElement|null}
   */
  getContainer(key) {
    return this.containers[key] || null;
  }

  // ==========================================================
  // Экран загрузки и видимость интерфейса
  // ==========================================================

  /**
   * Установить текст загрузки.
   *
   * @param {string} text
   */
  setLoadingText(text) {
    const node = this.containers.loadingText;

    if (node) {
      node.textContent = String(text);
    }
  }

  /**
   * Установить прогресс загрузки.
   *
   * @param {number} progress - от 0 до 1
   */
  setLoadingProgress(progress) {
    const node = this.containers.loadingFill;

    if (!node) {
      return;
    }

    const safe = Math.max(0, Math.min(1, Number(progress) || 0));

    node.style.width = `${Math.round(safe * 100)}%`;

    EventBus.emit(EVENTS.APP.LOADING_PROGRESS, {
      progress: safe
    });
  }

  /**
   * Показать ошибку загрузки.
   *
   * @param {string} message
   */
  showLoadingError(message) {
    const node = this.containers.loadingError;

    if (!node) {
      return;
    }

    if (message) {
      node.textContent = String(message);
    }

    node.hidden = false;
  }

  /**
   * Скрыть экран загрузки и показать интерфейс.
   */
  showUI() {
    const loading = this.containers.loadingScreen;
    const uiRoot = this.containers.uiRoot;

    if (loading) {
      loading.hidden = true;
    }

    if (uiRoot) {
      uiRoot.hidden = false;
    }
  }

  /**
   * Показать экран загрузки и скрыть интерфейс.
   */
  showLoading() {
    const loading = this.containers.loadingScreen;
    const uiRoot = this.containers.uiRoot;

    if (loading) {
      loading.hidden = false;
    }

    if (uiRoot) {
      uiRoot.hidden = true;
    }
  }

  // ==========================================================
  // Кнопки и элементы
  // ==========================================================

  /**
   * Создать кнопку по дизайн-системе.
   *
   * @param {{
   *   label?:string,
   *   icon?:string,
   *   active?:boolean,
   *   small?:boolean,
   *   iconOnly?:boolean,
   *   danger?:boolean,
   *   disabled?:boolean,
   *   title?:string,
   *   className?:string,
   *   onClick?:Function
   * }} options
   * @returns {HTMLButtonElement}
   */
  createButton(options = {}) {
    const classes = ["btn"];

    if (options.small) {
      classes.push("small");
    }

    if (options.iconOnly) {
      classes.push("icon");
    }

    if (options.danger) {
      classes.push("danger");
    }

    if (options.active) {
      classes.push("active");
    }

    if (options.className) {
      classes.push(options.className);
    }

    let text = "";

    if (options.iconOnly) {
      text = options.icon || options.label || "";
    } else {
      text = [options.icon, options.label]
        .filter((part) => Boolean(part))
        .join(" ");
    }

    const button = createElement("button", {
      className: classes.join(" "),
      text,
      title: options.title,
      onClick: options.onClick
    });

    button.type = "button";
    button.disabled = Boolean(options.disabled);

    return button;
  }

  /**
   * Установить активное состояние элемента.
   *
   * Активный объект: жёлтый фон, чёрный текст.
   * Неактивный: тёмно-синий фон, белый текст.
   *
   * @param {HTMLElement} element
   * @param {boolean} active
   */
  setActive(element, active) {
    if (!element) {
      return;
    }

    element.classList.toggle("active", Boolean(active));
  }

  /**
   * Применить состояние кнопки звука.
   *
   * Включён: чёрная пиктограмма на жёлтом фоне.
   * Выключен: белая пиктограмма на тёмном фоне.
   *
   * @param {HTMLElement} button
   * @param {boolean} enabled
   */
  applySoundState(button, enabled) {
    if (!button) {
      return;
    }

    button.classList.remove("sound-on", "sound-off", "active");

    if (enabled) {
      button.classList.add("sound-on");
      button.textContent = "🔊";
      button.title = "Звук включён";
    } else {
      button.classList.add("sound-off");
      button.textContent = "🔇";
      button.title = "Звук выключен";
    }
  }

  /**
   * Создать строку данных "подпись — значение".
   *
   * @param {string} label
   * @param {string|number} value
   * @returns {HTMLElement}
   */
  createDataRow(label, value) {
    return createElement("div", { className: "data-row" }, [
      createElement("span", { className: "data-label", text: label }),
      createElement("span", { className: "data-value", text: value })
    ]);
  }

  /**
   * Создать блок строк данных.
   *
   * @param {Array<{label:string, value:string|number}>} rows
   * @returns {HTMLElement}
   */
  createDataBlock(rows) {
    const block = createElement("div", { className: "col" });

    for (const row of rows) {
      if (!row) {
        continue;
      }

      block.appendChild(this.createDataRow(row.label, row.value));
    }

    return block;
  }

  /**
   * Создать элемент списка.
   *
   * @param {{
   *   text?:string,
   *   active?:boolean,
   *   onClick?:Function,
   *   children?:Array<Node>
   * }} options
   * @returns {HTMLElement}
   */
  createListItem(options = {}) {
    const classes = ["list-item"];

    if (options.active) {
      classes.push("active");
    }

    return createElement(
      "div",
      {
        className: classes.join(" "),
        text: options.text,
        onClick: options.onClick
      },
      options.children || []
    );
  }

  /**
   * Создать бейдж.
   *
   * @param {string|number} text
   * @param {boolean} active
   * @returns {HTMLElement}
   */
  createBadge(text, active = false) {
    return createElement("span", {
      className: active ? "badge active" : "badge",
      text
    });
  }

  /**
   * Создать разделитель.
   *
   * @returns {HTMLElement}
   */
  createDivider() {
    return createElement("div", { className: "hr" });
  }

  /**
   * Создать заголовок раздела информационной панели.
   *
   * @param {string} title
   * @param {Array<Node>} children
   * @returns {HTMLElement}
   */
  createInfoSection(title, children = []) {
    return createElement("div", { className: "info-section" }, [
      createElement("div", { className: "info-section-title", text: title }),
      ...children
    ]);
  }

  // ==========================================================
  // Панели
  // ==========================================================

  /**
   * Зарегистрировать панель.
   *
   * Панель может реализовать:
   * - render(panel) — перерисовка содержимого;
   * - onOpen(panel);
   * - onClose(panel).
   *
   * @param {string} name
   * @param {{
   *   element?:HTMLElement,
   *   render?:Function,
   *   onOpen?:Function,
   *   onClose?:Function,
   *   open?:boolean
   * }} options
   * @returns {Function} функция отмены регистрации
   */
  registerPanel(name, options = {}) {
    const containerKey = PANEL_CONTAINER[name];

    const element =
      options.element ||
      (containerKey ? this.containers[containerKey] : null);

    if (!element) {
      console.warn(`[UIManager] Не найден контейнер панели "${name}".`);
      return () => {};
    }

    const panel = {
      name,
      element,
      render: options.render || null,
      onOpen: options.onOpen || null,
      onClose: options.onClose || null,
      open: options.open !== false,
      dirty: true,
      data: {}
    };

    this.panels.set(name, panel);

    element.hidden = !panel.open;

    if (panel.open && typeof panel.render === "function") {
      this._safeRender(panel);
    }

    return () => {
      this.unregisterPanel(name);
    };
  }

  /**
   * Удалить регистрацию панели.
   *
   * @param {string} name
   */
  unregisterPanel(name) {
    this.panels.delete(name);
  }

  /**
   * Получить панель.
   *
   * @param {string} name
   * @returns {object|null}
   */
  getPanel(name) {
    return this.panels.get(name) || null;
  }

  /**
   * Открыть панель.
   *
   * @param {string} name
   */
  openPanel(name) {
    const panel = this.getPanel(name);

    if (!panel || panel.open) {
      return;
    }

    panel.open = true;
    panel.element.hidden = false;
    panel.dirty = true;

    if (typeof panel.onOpen === "function") {
      try {
        panel.onOpen(panel);
      } catch (error) {
        console.error(`[UIManager] Ошибка onOpen панели "${name}":`, error);
      }
    }

    this._safeRender(panel);

    EventBus.emit(EVENTS.UI.PANEL_OPENED, { panel: name });
  }

  /**
   * Закрыть панель.
   *
   * @param {string} name
   */
  closePanel(name) {
    const panel = this.getPanel(name);

    if (!panel || !panel.open) {
      return;
    }

    panel.open = false;
    panel.element.hidden = true;

    if (typeof panel.onClose === "function") {
      try {
        panel.onClose(panel);
      } catch (error) {
        console.error(`[UIManager] Ошибка onClose панели "${name}":`, error);
      }
    }

    EventBus.emit(EVENTS.UI.PANEL_CLOSED, { panel: name });
  }

  /**
   * Переключить панель.
   *
   * @param {string} name
   */
  togglePanel(name) {
    const panel = this.getPanel(name);

    if (!panel) {
      return;
    }

    if (panel.open) {
      this.closePanel(name);
    } else {
      this.openPanel(name);
    }

    EventBus.emit(EVENTS.UI.PANEL_TOGGLED, {
      panel: name,
      open: panel.open
    });
  }

  /**
   * Открыта ли панель.
   *
   * @param {string} name
   * @returns {boolean}
   */
  isPanelOpen(name) {
    const panel = this.getPanel(name);
    return Boolean(panel && panel.open);
  }

  /**
   * Пометить панель как требующую обновления.
   *
   * @param {string} name
   */
  markDirty(name) {
    const panel = this.getPanel(name);

    if (panel) {
      panel.dirty = true;
    }
  }

  /**
   * Пометить все панели как требующие обновления.
   */
  markAllDirty() {
    for (const panel of this.panels.values()) {
      panel.dirty = true;
    }
  }

  /**
   * Обновление интерфейса.
   * Вызывается игровым циклом, в том числе на паузе.
   *
   * @param {number} deltaSeconds
   */
  update(deltaSeconds) {
    if (!this.initialized) {
      return;
    }

    this._renderTimer += Math.max(0, deltaSeconds || 0);

    if (this._renderTimer < this._renderInterval) {
      return;
    }

    this._renderTimer = 0;

    for (const panel of this.panels.values()) {
      if (!panel.open) {
        continue;
      }

      if (typeof panel.render !== "function") {
        continue;
      }

      this._safeRender(panel);
    }
  }

  /**
   * Безопасная перерисовка панели.
   *
   * @private
   * @param {object} panel
   */
  _safeRender(panel) {
    if (typeof panel.render !== "function") {
      return;
    }

    try {
      panel.render(panel);
      panel.dirty = false;
    } catch (error) {
      console.error(
        `[UIManager] Ошибка отрисовки панели "${panel.name}":`,
        error
      );

      EventBus.emit(EVENTS.DEBUG.ERROR, {
        module: "UIManager",
        panel: panel.name,
        error: String(error)
      });
    }
  }

  // ==========================================================
  // Выбор объекта
  // ==========================================================

  /**
   * Установить выбранный объект.
   *
   * @param {{type:string, id:string, data?:object}} selection
   */
  setSelection(selection) {
    this.selection = selection || null;

    EventBus.emit(EVENTS.UI.SELECTION_CHANGED, {
      selection: this.selection
    });

    if (this.selection) {
      EventBus.emit(EVENTS.UI.OBJECT_SELECTED, {
        type: this.selection.type,
        id: this.selection.id
      });
    }

    this.markDirty(UI_PANEL.INFO);
  }

  /**
   * Снять выбор.
   */
  clearSelection() {
    if (!this.selection) {
      return;
    }

    const previous = this.selection;

    this.selection = null;

    EventBus.emit(EVENTS.UI.OBJECT_DESELECTED, {
      type: previous.type,
      id: previous.id
    });

    EventBus.emit(EVENTS.UI.SELECTION_CHANGED, {
      selection: null
    });

    this.markDirty(UI_PANEL.INFO);
  }

  /**
   * Получить текущий выбор.
   *
   * @returns {object|null}
   */
  getSelection() {
    return this.selection;
  }

  // ==========================================================
  // Модальные окна
  // ==========================================================

  /**
   * Открыть модальное окно.
   *
   * @param {{
   *   title:string,
   *   body?:Node|string,
   *   actions?:Array<{label:string, active?:boolean, danger?:boolean, onClick:Function}>,
   *   closeOnBackdrop?:boolean,
   *   onClose?:Function
   * }} options
   * @returns {HTMLElement|null}
   */
  openModal(options = {}) {
    const root = this.containers.modalRoot;

    if (!root) {
      return null;
    }

    this.closeModal();

    const header = createElement("div", { className: "modal-header" }, [
      createElement("div", {
        className: "modal-title",
        text: options.title || ""
      }),
      this.createButton({
        icon: "✕",
        iconOnly: true,
        small: true,
        title: "Закрыть",
        onClick: () => this.closeModal()
      })
    ]);

    const body = createElement("div", { className: "modal-body" });

    if (typeof options.body === "string") {
      body.textContent = options.body;
    } else if (options.body) {
      body.appendChild(options.body);
    }

    const modal = createElement("div", { className: "modal" }, [
      header,
      body
    ]);

    if (Array.isArray(options.actions) && options.actions.length > 0) {
      const footer = createElement("div", { className: "modal-footer" });

      for (const action of options.actions) {
        if (!action) {
          continue;
        }

        footer.appendChild(
          this.createButton({
            label: action.label,
            active: action.active,
            danger: action.danger,
            onClick: () => {
              if (typeof action.onClick === "function") {
                action.onClick();
              }
            }
          })
        );
      }

      modal.appendChild(footer);
    }

    const backdropHandler = (event) => {
      if (
        event.target === root &&
        options.closeOnBackdrop !== false
      ) {
        this.closeModal();
      }
    };

    root.addEventListener("click", backdropHandler);

    clearElement(root);
    root.appendChild(modal);
    root.classList.add("open");

    this._currentModal = {
      element: modal,
      backdropHandler,
      onClose: options.onClose || null
    };

    EventBus.emit(EVENTS.UI.MODAL_OPENED, {
      title: options.title || ""
    });

    return modal;
  }

  /**
   * Закрыть модальное окно.
   */
  closeModal() {
    const root = this.containers.modalRoot;

    if (!root || !this._currentModal) {
      return;
    }

    const modal = this._currentModal;

    root.removeEventListener("click", modal.backdropHandler);
    root.classList.remove("open");
    clearElement(root);

    this._currentModal = null;

    if (typeof modal.onClose === "function") {
      try {
        modal.onClose();
      } catch (error) {
        console.error("[UIManager] Ошибка onClose модального окна:", error);
      }
    }

    EventBus.emit(EVENTS.UI.MODAL_CLOSED, {});
  }

  /**
   * Открыто ли модальное окно.
   *
   * @returns {boolean}
   */
  isModalOpen() {
    return Boolean(this._currentModal);
  }

  /**
   * Диалог подтверждения.
   *
   * @param {{
   *   title:string,
   *   message:string,
   *   confirmLabel?:string,
   *   cancelLabel?:string,
   *   danger?:boolean,
   *   onConfirm:Function
   * }} options
   */
  confirm(options = {}) {
    this.openModal({
      title: options.title || "Подтверждение",
      body: options.message || "",
      actions: [
        {
          label: options.cancelLabel || "Отмена",
          onClick: () => this.closeModal()
        },
        {
          label: options.confirmLabel || "Подтвердить",
          active: !options.danger,
          danger: Boolean(options.danger),
          onClick: () => {
            this.closeModal();

            if (typeof options.onConfirm === "function") {
              options.onConfirm();
            }
          }
        }
      ]
    });
  }

  // ==========================================================
  // Подсказки
  // ==========================================================

  /**
   * Показать подсказку.
   *
   * @param {string} text
   * @param {number} x
   * @param {number} y
   */
  showTooltip(text, x, y) {
    const root = this.containers.tooltipRoot;

    if (!root || !text) {
      return;
    }

    if (!this._tooltipElement) {
      this._tooltipElement = createElement("div", { className: "tooltip" });
      root.appendChild(this._tooltipElement);
    }

    this._tooltipElement.textContent = String(text);
    this._tooltipElement.hidden = false;

    const offset = 14;

    const width = this._tooltipElement.offsetWidth || 200;
    const height = this._tooltipElement.offsetHeight || 40;

    let left = x + offset;
    let top = y + offset;

    const viewportWidth = window.innerWidth || 1024;
    const viewportHeight = window.innerHeight || 768;

    if (left + width > viewportWidth - 8) {
      left = Math.max(8, x - width - offset);
    }

    if (top + height > viewportHeight - 8) {
      top = Math.max(8, y - height - offset);
    }

    this._tooltipElement.style.left = `${left}px`;
    this._tooltipElement.style.top = `${top}px`;

    EventBus.emit(EVENTS.UI.TOOLTIP_SHOWN, { text });
  }

  /**
   * Скрыть подсказку.
   */
  hideTooltip() {
    if (!this._tooltipElement) {
      return;
    }

    this._tooltipElement.hidden = true;

    EventBus.emit(EVENTS.UI.TOOLTIP_HIDDEN, {});
  }

  /**
   * Привязать подсказку к элементу.
   *
   * @param {HTMLElement} element
   * @param {string} text
   */
  attachTooltip(element, text) {
    if (!element || !text) {
      return;
    }

    element.addEventListener("mouseenter", (event) => {
      this.showTooltip(text, event.clientX, event.clientY);
    });

    element.addEventListener("mousemove", (event) => {
      this.showTooltip(text, event.clientX, event.clientY);
    });

    element.addEventListener("mouseleave", () => {
      this.hideTooltip();
    });
  }

  // ==========================================================
  // Уведомления
  // ==========================================================

  /**
   * Показать уведомление.
   *
   * @param {string} message
   * @param {string} type
   * @param {number} durationSeconds
   */
  notify(message, type = NOTIFICATION_TYPE.INFO, durationSeconds = 4) {
    const uiRoot = this.containers.uiRoot;

    if (!uiRoot || !message) {
      return;
    }

    this._ensureNotificationsContainer();

    const node = createElement("div", {
      className: "panel",
      text: message,
      style: {
        position: "relative",
        pointerEvents: "auto",
        maxWidth: "420px",
        textAlign: "center"
      }
    });

    if (type === NOTIFICATION_TYPE.WARNING) {
      node.style.borderColor = CONFIG.COLORS.warning;
    }

    if (type === NOTIFICATION_TYPE.DANGER) {
      node.style.borderColor = CONFIG.COLORS.danger;
    }

    if (type === NOTIFICATION_TYPE.SUCCESS) {
      node.style.borderColor = CONFIG.COLORS.success;
    }

    this._notificationsContainer.appendChild(node);

    const notification = {
      id: `notification_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      node,
      timer: window.setTimeout(() => {
        this._removeNotification(notification.id);
      }, Math.max(1, durationSeconds) * 1000)
    };

    this._notifications.push(notification);

    EventBus.emit(EVENTS.UI.NOTIFICATION_ADDED, {
      message,
      type
    });
  }

  /**
   * Создать контейнер уведомлений.
   *
   * @private
   */
  _ensureNotificationsContainer() {
    if (this._notificationsContainer) {
      return;
    }

    const uiRoot = this.containers.uiRoot;

    this._notificationsContainer = createElement("div", {
      className: "col",
      style: {
        position: "absolute",
        top: "76px",
        left: "50%",
        transform: "translateX(-50%)",
        alignItems: "center",
        gap: "6px",
        zIndex: "40",
        pointerEvents: "none"
      }
    });

    uiRoot.appendChild(this._notificationsContainer);
  }

  /**
   * Удалить уведомление.
   *
   * @private
   * @param {string} id
   */
  _removeNotification(id) {
    const index = this._notifications.findIndex((item) => item.id === id);

    if (index === -1) {
      return;
    }

    const notification = this._notifications[index];

    window.clearTimeout(notification.timer);

    if (
      notification.node &&
      notification.node.parentNode
    ) {
      notification.node.parentNode.removeChild(notification.node);
    }

    this._notifications.splice(index, 1);
  }

  // ==========================================================
  // Форматирование
  // ==========================================================

  /**
   * Отформатировать токены.
   *
   * @param {number} value
   * @returns {string}
   */
  formatTokens(value) {
    if (!Number.isFinite(value)) {
      return "∞";
    }

    return String(Math.floor(value));
  }

  /**
   * Отформатировать число с разделителями.
   *
   * @param {number} value
   * @returns {string}
   */
  formatNumber(value) {
    if (!Number.isFinite(value)) {
      return "∞";
    }

    return Math.floor(value).toLocaleString("ru-RU");
  }

  /**
   * Отформатировать секунды в минуты и секунды.
   *
   * @param {number} seconds
   * @returns {string}
   */
  formatDuration(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));

    const minutes = Math.floor(safe / 60);
    const rest = safe % 60;

    if (minutes <= 0) {
      return `${rest} с`;
    }

    return `${minutes} мин ${rest} с`;
  }
}

/**
 * Единый экземпляр менеджера интерфейса.
 */
export const UIManager = new UIManagerClass();

// ============================================================
// Гарантированный слой подсказок поверх всех панелей
// ============================================================
(function ensureTooltipLayer() {
  if (typeof document === "undefined") {
    return;
  }

  const setup = () => {
    let root =
      document.getElementById("tooltipRoot") ||
      document.querySelector(".tooltip-root");

    if (!root) {
      root = document.createElement("div");
      root.id = "tooltipRoot";
      root.className = "tooltip-root";
    }

    // Выносим слой из #uiRoot прямо в body: там на него
    // не влияют z-index и backdrop-filter панелей.
    if (root.parentNode !== document.body) {
      document.body.appendChild(root);
    }

    root.style.position = "fixed";
    root.style.inset = "0";
    root.style.zIndex = "100000";
    root.style.pointerEvents = "none";

    if (UIManager.containers) {
      UIManager.containers.tooltipRoot = root;
    }

    // Если элемент подсказки уже создан в старом контейнере,
    // переносим его в поднятый слой.
    const stray = document.querySelector(".tooltip");

    if (stray && stray.parentNode !== root) {
      root.appendChild(stray);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup);
  } else {
    setup();
  }

  EventBus.on(EVENTS.APP.READY, setup);
})();

export default UIManager;