// ============================================================
// БУКВОГРАД
// Модуль 8: менеджер сохранений
// Файл: js/core/SaveManager.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "./EventBus.js";
import { EVENTS } from "./EventNames.js";

const STORAGE_KEY = CONFIG.SAVE_KEY;
const META_KEY = `${CONFIG.SAVE_KEY}:meta`;

/**
 * Создаёт безопасное хранилище.
 *
 * Если localStorage доступен - используем его.
 * Если нет - используем временное хранилище в памяти.
 *
 * Это важно для:
 * - GitHub Pages;
 * - приватного режима браузера;
 * - запуска в окружении без window/localStorage.
 */
function createStorage() {
  const memoryStorage = new Map();

  const hasLocalStorage =
    typeof window !== "undefined" &&
    window.localStorage !== undefined;

  return {
    isPersistent: hasLocalStorage,

    get(key) {
      if (hasLocalStorage) {
        try {
          return window.localStorage.getItem(key);
        } catch (error) {
          console.warn("[SaveManager] localStorage.get error:", error);
        }
      }

      return memoryStorage.has(key) ? memoryStorage.get(key) : null;
    },

    set(key, value) {
      if (hasLocalStorage) {
        try {
          window.localStorage.setItem(key, value);
          return;
        } catch (error) {
          console.warn("[SaveManager] localStorage.set error:", error);
        }
      }

      memoryStorage.set(key, value);
    },

    remove(key) {
      if (hasLocalStorage) {
        try {
          window.localStorage.removeItem(key);
        } catch (error) {
          console.warn("[SaveManager] localStorage.remove error:", error);
        }
      }

      memoryStorage.delete(key);
    }
  };
}

/**
 * SaveManager хранит состояние города между сессиями.
 *
 * Он не знает подробностей о буквах, зданиях и транспорте.
 * Вместо этого он собирает данные из зарегистрированных провайдеров.
 *
 * Пример использования:
 *
 * SaveManager.registerProvider("economy", {
 *   serialize() {
 *     return { playerTokens: 200 };
 *   },
 *   deserialize(data) {
 *     console.log("Загружены токены:", data.playerTokens);
 *   },
 *   getSummary() {
 *     return { tokens: 200 };
 *   }
 * });
 *
 * SaveManager.save();
 * SaveManager.load();
 */
class SaveManagerClass {
  constructor() {
    /**
     * Хранилище сохранений.
     *
     * @type {object}
     */
    this.storage = createStorage();

    /**
     * Зарегистрированные провайдеры сохранений.
     *
     * @type {Map<string, object>}
     */
    this.providers = new Map();

    /**
     * Включено ли автосохранение.
     *
     * @type {boolean}
     */
    this.autosaveEnabled = true;

    /**
     * Была ли уже выполнена загрузка сохранения.
     *
     * @type {boolean}
     */
    this.loaded = false;

    /**
     * Последние загруженные данные.
     * Нужны, чтобы применять их к провайдерам,
     * которые зарегистрируются позже.
     *
     * @private
     * @type {object|null}
     */
    this._lastLoadedPayload = null;

    this._setupEvents();
  }

  /**
   * Подписка на служебные события.
   *
   * @private
   */
  _setupEvents() {
    // Внешний запрос сохранения.
    EventBus.on(EVENTS.SAVE.REQUESTED, (options) => {
      this.save(options);
    });

    // Внешний запрос загрузки.
    EventBus.on(EVENTS.SAVE.LOAD_REQUESTED, () => {
      this.load();
    });

    // Автосохранение при смене игрового дня.
    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this._onDayChanged();
    });
  }

  /**
   * Зарегистрировать провайдер сохранения.
   *
   * Провайдер должен реализовать:
   * - serialize(): object
   * - deserialize(data): void
   *
   * Опционально:
   * - getSummary(): object
   *
   * @param {string} name - уникальное имя провайдера
   * @param {object} provider - объект провайдера
   * @param {{priority?:number}} options - настройки
   * @returns {Function} функция отмены регистрации
   */
  registerProvider(name, provider, options = {}) {
    if (typeof name !== "string" || name.length === 0) {
      throw new Error(
        "SaveManager.registerProvider: имя провайдера обязательно."
      );
    }

    if (!provider || typeof provider !== "object") {
      throw new Error(
        "SaveManager.registerProvider: провайдер должен быть объектом."
      );
    }

    if (this.providers.has(name)) {
      console.warn(
        `[SaveManager] Провайдер "${name}" уже зарегистрирован и будет заменён.`
      );
    }

    const entry = {
      name,
      provider,
      priority: Number.isFinite(options.priority) ? options.priority : 0
    };

    this.providers.set(name, entry);

    // Если сохранение уже было загружено до регистрации провайдера,
    // применяем данные сразу.
    if (
      this.loaded &&
      this._lastLoadedPayload &&
      this._lastLoadedPayload.data &&
      Object.prototype.hasOwnProperty.call(
        this._lastLoadedPayload.data,
        name
      )
    ) {
      this._applyProviderData(entry, this._lastLoadedPayload.data[name]);
    }

    return () => {
      this.unregisterProvider(name);
    };
  }

  /**
   * Удалить провайдер сохранения.
   *
   * @param {string} name
   */
  unregisterProvider(name) {
    this.providers.delete(name);
  }

  /**
   * Есть ли сохранение.
   *
   * @returns {boolean}
   */
  hasSave() {
    return Boolean(
      this.storage.get(META_KEY) || this.storage.get(STORAGE_KEY)
    );
  }

  /**
   * Получить краткую информацию о сохранении.
   * Используется стартовым меню.
   *
   * @returns {object|null}
   */
  getSaveInfo() {
    const rawMeta = this.storage.get(META_KEY);

    if (rawMeta) {
      try {
        return JSON.parse(rawMeta);
      } catch (error) {
        console.warn("[SaveManager] Повреждённая мета-информация:", error);
      }
    }

    // Если отдельной меты нет, пробуем взять её из полного сохранения.
    const rawFull = this.storage.get(STORAGE_KEY);

    if (!rawFull) {
      return null;
    }

    try {
      const payload = JSON.parse(rawFull);
      return payload.meta || null;
    } catch (error) {
      console.warn("[SaveManager] Не удалось прочитать сохранение:", error);
      return null;
    }
  }

  /**
   * Сохранить игру.
   *
   * @param {{autosave?:boolean, manual?:boolean}} options
   * @returns {boolean}
   */
  save(options = {}) {
    EventBus.emit(EVENTS.SAVE.STARTED, {
      autosave: Boolean(options.autosave),
      manual: Boolean(options.manual)
    });

    try {
      const data = {};
      const summary = {};

      const providers = this._getSortedProviders();

      for (const entry of providers) {
        try {
          if (typeof entry.provider.serialize === "function") {
            data[entry.name] = entry.provider.serialize();
          }

          if (typeof entry.provider.getSummary === "function") {
            const providerSummary = entry.provider.getSummary();

            if (
              providerSummary &&
              typeof providerSummary === "object"
            ) {
              Object.assign(summary, providerSummary);
            }
          }
        } catch (error) {
          console.error(
            `[SaveManager] Ошибка сериализации провайдера "${entry.name}":`,
            error
          );
        }
      }

      const payload = {
        meta: {
          version: CONFIG.VERSION,
          savedAt: new Date().toISOString(),
          summary
        },
        data
      };

      const serialized = JSON.stringify(payload);

      this.storage.set(STORAGE_KEY, serialized);
      this.storage.set(META_KEY, JSON.stringify(payload.meta));

      if (options.autosave) {
        EventBus.emit(EVENTS.SAVE.AUTOSAVE_COMPLETED, payload.meta);
      } else {
        EventBus.emit(EVENTS.SAVE.COMPLETED, payload.meta);
      }

      return true;
    } catch (error) {
      console.error("[SaveManager] Не удалось сохранить игру:", error);

      EventBus.emit(EVENTS.SAVE.FAILED, {
        error: String(error)
      });

      return false;
    }
  }

  /**
   * Загрузить игру.
   *
   * @returns {boolean}
   */
  load() {
    EventBus.emit(EVENTS.SAVE.LOAD_STARTED);

    const raw = this.storage.get(STORAGE_KEY);

    if (!raw) {
      EventBus.emit(EVENTS.SAVE.LOAD_FAILED, {
        error: "Сохранение не найдено."
      });

      return false;
    }

    try {
      let payload = JSON.parse(raw);

      payload = this._migrate(payload);

      this._lastLoadedPayload = payload;

      const providers = this._getSortedProviders();

      for (const entry of providers) {
        if (
          payload.data &&
          Object.prototype.hasOwnProperty.call(payload.data, entry.name)
        ) {
          this._applyProviderData(entry, payload.data[entry.name]);
        }
      }

      this.loaded = true;

      EventBus.emit(EVENTS.SAVE.LOAD_COMPLETED, payload.meta || {});

      return true;
    } catch (error) {
      console.error("[SaveManager] Не удалось загрузить игру:", error);

      EventBus.emit(EVENTS.SAVE.LOAD_FAILED, {
        error: String(error)
      });

      return false;
    }
  }

  /**
   * Удалить сохранение.
   */
  clearSave() {
    this.storage.remove(STORAGE_KEY);
    this.storage.remove(META_KEY);

    this.loaded = false;
    this._lastLoadedPayload = null;
  }

  /**
   * Экспортировать сохранение в строку.
   * Полезно для резервного копирования.
   *
   * @returns {string|null}
   */
  exportSave() {
    if (!this.hasSave()) {
      this.save({ manual: true });
    }

    return this.storage.get(STORAGE_KEY);
  }

  /**
   * Импортировать сохранение из строки.
   *
   * @param {string} jsonString
   * @returns {boolean}
   */
  importSave(jsonString) {
    try {
      const payload = JSON.parse(jsonString);

      if (!payload || typeof payload !== "object") {
        throw new Error("Некорректный формат сохранения.");
      }

      const migrated = this._migrate(payload);

      this.storage.set(STORAGE_KEY, JSON.stringify(migrated));
      this.storage.set(META_KEY, JSON.stringify(migrated.meta || {}));

      return this.load();
    } catch (error) {
      console.error("[SaveManager] Не удалось импортировать сохранение:", error);

      EventBus.emit(EVENTS.SAVE.LOAD_FAILED, {
        error: String(error)
      });

      return false;
    }
  }

  /**
   * Включить или выключить автосохранение.
   *
   * @param {boolean} enabled
   */
  setAutosaveEnabled(enabled) {
    this.autosaveEnabled = Boolean(enabled);
  }

  /**
   * Обработчик смены дня.
   *
   * @private
   */
  _onDayChanged() {
    if (!this.autosaveEnabled) {
      return;
    }

    this.save({ autosave: true });
  }

  /**
   * Применить данные к провайдеру.
   *
   * @private
   * @param {object} entry
   * @param {*} data
   */
  _applyProviderData(entry, data) {
    if (typeof entry.provider.deserialize !== "function") {
      return;
    }

    try {
      entry.provider.deserialize(data);
    } catch (error) {
      console.error(
        `[SaveManager] Ошибка десериализации провайдера "${entry.name}":`,
        error
      );
    }
  }

  /**
   * Миграция старых сохранений.
   *
   * Сейчас реализована простая миграция:
   * если версия ниже или отличается, сохраняем текущую версию.
   *
   * В будущем здесь можно добавить цепочку миграций.
   *
   * @private
   * @param {object} payload
   * @returns {object}
   */
  _migrate(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Повреждённое сохранение.");
    }

    if (!payload.meta) {
      payload.meta = {};
    }

    if (!payload.data) {
      payload.data = {};
    }

    if (!payload.meta.version) {
      payload.meta.version = CONFIG.VERSION;
    }

    if (payload.meta.version !== CONFIG.VERSION) {
      console.warn(
        `[SaveManager] Версия сохранения "${payload.meta.version}" ` +
        `отличается от версии игры "${CONFIG.VERSION}". ` +
        "Выполняется автоматическая миграция."
      );

      // Здесь позже можно добавить реальные миграции:
      // 9.0 -> 9.1 -> 10.0 и так далее.

      payload.meta.version = CONFIG.VERSION;
      payload.meta.migratedAt = new Date().toISOString();
    }

    return payload;
  }

  /**
   * Получить отсортированный список провайдеров.
   *
   * @private
   * @returns {Array<object>}
   */
  _getSortedProviders() {
    return [...this.providers.values()].sort(
      (a, b) => b.priority - a.priority
    );
  }
}

/**
 * Единый экземпляр менеджера сохранений.
 */
export const SaveManager = new SaveManagerClass();

export default SaveManager;