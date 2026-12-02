// ============================================================
// БУКВОГРАД
// Модуль 4: шина событий
// Файл: js/core/EventBus.js
// ============================================================

import CONFIG from "../config.js";

/**
 * Универсальная шина событий для модульной архитектуры.
 *
 * Использование:
 *
 * import EventBus from "./core/EventBus.js";
 *
 * EventBus.on("city:tokensChanged", (payload) => {
 *   console.log("Новое количество токенов:", payload.tokens);
 * });
 *
 * EventBus.emit("city:tokensChanged", { tokens: 250 });
 */
class EventBusClass {
  constructor(options = {}) {
    /**
     * Хранилище подписчиков.
     * Ключ - имя события.
     * Значение - массив слушателей.
     *
     * @type {Map<string, Array<object>>}
     */
    this.listeners = new Map();

    /**
     * Включать ли подробный отладочный вывод.
     * По умолчанию берётся из CONFIG.DEBUG.
     *
     * @type {boolean}
     */
    this.debug = options.debug ?? Boolean(CONFIG.DEBUG);

    /**
     * Максимальный размер истории событий.
     * Полезно для отладки.
     *
     * @type {number}
     */
    this.maxHistory = options.maxHistory ?? 100;

    /**
     * История последних событий.
     *
     * @type {Array<{event:string, payload:any, time:number}>}
     */
    this.history = [];

    /**
     * Если включено хранение истории.
     *
     * @type {boolean}
     */
    this.collectHistory = options.collectHistory ?? true;
  }

  /**
   * Подписаться на событие.
   *
   * @param {string} event - имя события
   * @param {Function} handler - обработчик события
   * @param {{priority?:number, once?:boolean}} options - настройки
   * @returns {Function} функция отписки
   */
  on(event, handler, options = {}) {
    if (typeof event !== "string" || event.length === 0) {
      throw new Error("EventBus.on: имя события должно быть непустой строкой.");
    }

    if (typeof handler !== "function") {
      throw new Error("EventBus.on: обработчик должен быть функцией.");
    }

    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }

    const listener = {
      handler,
      originalHandler: handler,
      once: Boolean(options.once),
      priority: Number.isFinite(options.priority) ? options.priority : 0
    };

    const list = this.listeners.get(event);
    list.push(listener);

    // Более высокий приоритет вызывается раньше.
    list.sort((a, b) => b.priority - a.priority);

    if (this.debug) {
      console.log(`[EventBus] Подписка на событие "${event}"`);
    }

    // Возвращаем удобную функцию отписки.
    return () => {
      this.off(event, handler);
    };
  }

  /**
   * Подписаться на событие только один раз.
   *
   * @param {string} event - имя события
   * @param {Function} handler - обработчик события
   * @param {{priority?:number}} options - настройки
   * @returns {Function} функция отписки
   */
  once(event, handler, options = {}) {
    return this.on(event, handler, {
      ...options,
      once: true
    });
  }

  /**
   * Отписаться от события.
   *
   * Если передать только имя события, будут удалены все слушатели этого события.
   *
   * @param {string} event - имя события
   * @param {Function} [handler] - конкретный обработчик для удаления
   */
  off(event, handler) {
    if (typeof event !== "string" || event.length === 0) {
      throw new Error("EventBus.off: имя события должно быть непустой строкой.");
    }

    // Если обработчик не указан - очищаем всё событие.
    if (typeof handler !== "function") {
      this.listeners.delete(event);

      if (this.debug) {
        console.log(`[EventBus] Все подписчики события "${event}" удалены.`);
      }

      return;
    }

    const list = this.listeners.get(event);

    if (!list) {
      return;
    }

    const index = list.findIndex(
      (listener) =>
        listener.handler === handler ||
        listener.originalHandler === handler
    );

    if (index !== -1) {
      list.splice(index, 1);
    }

    if (list.length === 0) {
      this.listeners.delete(event);
    }

    if (this.debug) {
      console.log(`[EventBus] Отписка от событие "${event}"`);
    }
  }

  /**
   * Опубликовать событие.
   *
   * Все обработчики события будут вызваны синхронно.
   * Ошибка внутри одного обработчика не останавливает остальные.
   *
   * @param {string} event - имя события
   * @param {*} [payload] - данные события
   */
  emit(event, payload) {
    if (typeof event !== "string" || event.length === 0) {
      throw new Error("EventBus.emit: имя события должно быть непустой строкой.");
    }

    if (this.collectHistory) {
      this._recordHistory(event, payload);
    }

    if (this.debug) {
      console.log(`[EventBus] Событие "${event}"`, payload);
    }

    const exactListeners = this.listeners.get(event);

    if (!exactListeners || exactListeners.length === 0) {
      return;
    }

    // Создаём копию массива, чтобы отписка или добавление подписчиков
    // внутри обработчиков не ломали текущий цикл вызова.
    const snapshot = [...exactListeners];

    for (const listener of snapshot) {
      try {
        listener.handler(payload);
      } catch (error) {
        console.error(
          `[EventBus] Ошибка в обработчике события "${event}":`,
          error
        );
      }

      // Если это была одноразовая подписка - удаляем после вызова.
      if (listener.once) {
        this.off(event, listener.originalHandler);
      }
    }
  }

  /**
   * Очистить события.
   *
   * Если передано имя события - очищается только оно.
   * Если не передано - очищаются все события.
   *
   * @param {string} [event]
   */
  clear(event) {
    if (typeof event === "string" && event.length > 0) {
      this.listeners.delete(event);

      if (this.debug) {
        console.log(`[EventBus] Очищено событие "${event}"`);
      }

      return;
    }

    this.listeners.clear();

    if (this.debug) {
      console.log("[EventBus] Все события очищены.");
    }
  }

  /**
   * Получить количество активных слушателей события.
   *
   * @param {string} event
   * @returns {number}
   */
  listenersCount(event) {
    const list = this.listeners.get(event);
    return list ? list.length : 0;
  }

  /**
   * Получить список последних событий.
   * Полезно для отладки.
   *
   * @returns {Array<{event:string, payload:any, time:number}>}
   */
  getHistory() {
    return [...this.history];
  }

  /**
   * Очистить историю событий.
   */
  clearHistory() {
    this.history = [];
  }

  /**
   * Внутренний метод записи события в историю.
   *
   * @private
   * @param {string} event
   * @param {*} payload
   */
  _recordHistory(event, payload) {
    this.history.push({
      event,
      payload,
      time: Date.now()
    });

    while (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }
}

/**
 * Единый глобальный экземпляр шины событий.
 *
 * Модули игры используют один общий EventBus,
 * чтобы не создавать изолированные шины событий.
 */
export const EventBus = new EventBusClass();

export default EventBus;