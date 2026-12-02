// ============================================================
// БУКВОГРАД
// Модуль 15: реестр игровых сущностей
// Файл: js/entities/EntityManager.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

/**
 * Категории сущностей.
 */
export const ENTITY_CATEGORY = Object.freeze({
  LETTER: "letter",
  VEHICLE: "vehicle",
  RABBIT: "rabbit",
  AMBULANCE: "ambulance",
  EFFECT: "effect",
  UNKNOWN: "unknown"
});

/**
 * События менеджера сущностей.
 * Позже их можно перенести в EventNames,
 * но для разработки удобнее держать их рядом с модулем.
 */
export const ENTITY_EVENTS = Object.freeze({
  ADDED: "entity:added",
  REMOVED: "entity:removed",
  POSITION_UPDATED: "entity:positionUpdated",
  CATEGORY_CHANGED: "entity:categoryChanged"
});

/**
 * Счётчик для генерации уникальных идентификаторов.
 *
 * @type {number}
 */
let idCounter = 0;

/**
 * Сгенерировать уникальный id сущности.
 *
 * @param {string} prefix
 * @returns {string}
 */
function generateEntityId(prefix = "entity") {
  idCounter += 1;

  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

/**
 * EntityManager хранит все активные игровые объекты.
 *
 * Каждая сущность может иметь методы:
 * - update(deltaSeconds, context) — логическое обновление;
 * - frame(deltaSeconds, context) — кадровое/аниимационное обновление;
 * - serialize() — сохранение;
 * - dispose() — освобождение ресурсов при удалении.
 */
class EntityManagerClass {
  constructor() {
    /**
     * Все сущности по id.
     *
     * @type {Map<string, object>}
     */
    this.entities = new Map();

    /**
     * Сущности по категориям.
     *
     * @type {Map<string, Set<object>>}
     */
    this.byCategory = new Map();

    /**
     * Пространственный индекс по клеткам карты.
     * Ключ - индекс клетки, значение - набор сущностей.
     *
     * @type {Map<number, Set<object>>}
     */
    this.spatial = new Map();

    /**
     * Фабрики для восстановления сущностей из сохранения.
     *
     * @type {Map<string, Function>}
     */
    this.factories = new Map();

    /**
     * Счётчики ошибок для сущностей.
     *
     * @type {Map<string, number>}
     */
    this._errorCounts = new Map();

    /**
     * Сколько ошибок подряд допускается до отключения сущности.
     *
     * @type {number}
     */
    this.maxErrorsBeforeDisable = 30;
  }

  /**
   * Добавить сущность в менеджер.
   *
   * @param {object} entity
   * @returns {object}
   */
  addEntity(entity) {
    if (!entity || typeof entity !== "object") {
      throw new Error("EntityManager.addEntity: сущность должна быть объектом.");
    }

    if (!entity.id) {
      entity.id = generateEntityId(entity.type || "entity");
    }

    if (this.entities.has(entity.id)) {
      console.warn(
        `[EntityManager] Сущность "${entity.id}" уже существует и будет заменена.`
      );

      this.removeEntity(entity.id);
    }

    if (!entity.category) {
      entity.category = ENTITY_CATEGORY.UNKNOWN;
    }

    if (entity.active === undefined) {
      entity.active = true;
    }

    this.entities.set(entity.id, entity);

    this._addToCategory(entity);

    // Если у сущности уже есть тайловая позиция,
    // добавляем её в пространственный индекс.
    if (Number.isInteger(entity.tileX) && Number.isInteger(entity.tileZ)) {
      this._addToSpatial(entity, entity.tileX, entity.tileZ);
    }

    EventBus.emit(ENTITY_EVENTS.ADDED, {
      id: entity.id,
      type: entity.type,
      category: entity.category
    });

    return entity;
  }

  /**
   * Удалить сущность.
   *
   * @param {string} id
   * @returns {boolean}
   */
  removeEntity(id) {
    const entity = this.entities.get(id);

    if (!entity) {
      return false;
    }

    // Освобождение ресурсов, если сущность умеет это делать.
    if (typeof entity.dispose === "function") {
      try {
        entity.dispose();
      } catch (error) {
        console.error(
          `[EntityManager] Ошибка при удалении сущности "${id}":`,
          error
        );
      }
    }

    this.entities.delete(id);
    this._removeFromCategory(entity);
    this._removeFromSpatial(entity);
    this._errorCounts.delete(id);

    EventBus.emit(ENTITY_EVENTS.REMOVED, {
      id: entity.id,
      type: entity.type,
      category: entity.category
    });

    return true;
  }

  /**
   * Получить сущность по id.
   *
   * @param {string} id
   * @returns {object|null}
   */
  getEntity(id) {
    return this.entities.get(id) || null;
  }

  /**
   * Получить все сущности.
   *
   * @returns {Array<object>}
   */
  getAllEntities() {
    return [...this.entities.values()];
  }

  /**
   * Получить сущности по категории.
   *
   * @param {string} category
   * @returns {Array<object>}
   */
  getEntitiesByCategory(category) {
    const set = this.byCategory.get(category);
    return set ? [...set] : [];
  }

  /**
   * Получить сущности по типу.
   *
   * @param {string} type
   * @returns {Array<object>}
   */
  getEntitiesByType(type) {
    const result = [];

    for (const entity of this.entities.values()) {
      if (entity.type === type) {
        result.push(entity);
      }
    }

    return result;
  }

  /**
   * Получить количество сущностей категории.
   *
   * @param {string} category
   * @returns {number}
   */
  countByCategory(category) {
    const set = this.byCategory.get(category);
    return set ? set.size : 0;
  }

  /**
   * Получить население города.
   *
   * @returns {number}
   */
  getPopulation() {
    return this.countByCategory(ENTITY_CATEGORY.LETTER);
  }

  /**
   * Обновить тайловую позицию сущности.
   *
   * @param {object} entity
   * @param {number} tileX
   * @param {number} tileZ
   */
  setTilePosition(entity, tileX, tileZ) {
    if (!entity || !entity.id) {
      return;
    }

    const oldX = entity.tileX;
    const oldZ = entity.tileZ;

    entity.tileX = tileX;
    entity.tileZ = tileZ;

    this._removeFromSpatial(entity);
    this._addToSpatial(entity, tileX, tileZ);

    EventBus.emit(ENTITY_EVENTS.POSITION_UPDATED, {
      id: entity.id,
      type: entity.type,
      category: entity.category,
      oldX,
      oldZ,
      tileX,
      tileZ
    });
  }

  /**
   * Логическое обновление всех сущностей.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    const entities = [...this.entities.values()];

    for (const entity of entities) {
      if (!entity.active) {
        continue;
      }

      if (typeof entity.update !== "function") {
        continue;
      }

      try {
        entity.update(deltaSeconds, context);

        if (this._errorCounts.get(entity.id)) {
          this._errorCounts.set(entity.id, 0);
        }
      } catch (error) {
        this._handleEntityError(entity, "update", error);
      }
    }
  }

  /**
   * Кадровое обновление всех сущностей.
   * Используется для анимаций и плавных эффектов.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  frame(deltaSeconds, context) {
    const entities = [...this.entities.values()];

    for (const entity of entities) {
      if (!entity.active) {
        continue;
      }

      if (typeof entity.frame !== "function") {
        continue;
      }

      try {
        entity.frame(deltaSeconds, context);
      } catch (error) {
        this._handleEntityError(entity, "frame", error);
      }
    }
  }

  /**
   * Получить сущности на конкретной клетке.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @param {Function|object} [filter]
   * @returns {Array<object>}
   */
  getEntitiesAt(tileX, tileZ, filter) {
    const key = this._spatialKey(tileX, tileZ);
    const set = this.spatial.get(key);

    if (!set) {
      return [];
    }

    const result = [];

    for (const entity of set) {
      if (this._matchesFilter(entity, filter)) {
        result.push(entity);
      }
    }

    return result;
  }

  /**
   * Получить сущности в радиусе клетки.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @param {number} radius
   * @param {Function|object} [filter]
   * @returns {Array<object>}
   */
  getEntitiesInRadius(tileX, tileZ, radius, filter) {
    const safeRadius = Math.max(0, Math.floor(radius || 0));
    const result = [];

    for (let dz = -safeRadius; dz <= safeRadius; dz += 1) {
      for (let dx = -safeRadius; dx <= safeRadius; dx += 1) {
        const x = tileX + dx;
        const z = tileZ + dz;

        if (
          x < 0 ||
          z < 0 ||
          x >= CONFIG.MAP.width ||
          z >= CONFIG.MAP.height
        ) {
          continue;
        }

        const entities = this.getEntitiesAt(x, z, filter);

        for (const entity of entities) {
          result.push(entity);
        }
      }
    }

    return result;
  }

  /**
   * Получить буквы рядом с клеткой.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @param {number} radius
   * @returns {Array<object>}
   */
  getLettersNear(tileX, tileZ, radius) {
    return this.getEntitiesInRadius(tileX, tileZ, radius, {
      category: ENTITY_CATEGORY.LETTER
    });
  }

  /**
   * Получить транспорт рядом с клеткой.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @param {number} radius
   * @returns {Array<object>}
   */
  getVehiclesNear(tileX, tileZ, radius) {
    return this.getEntitiesInRadius(tileX, tileZ, radius, {
      category: ENTITY_CATEGORY.VEHICLE
    });
  }

  /**
   * Получить кроликов рядом с клеткой.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @param {number} radius
   * @returns {Array<object>}
   */
  getRabbitsNear(tileX, tileZ, radius) {
    return this.getEntitiesInRadius(tileX, tileZ, radius, {
      category: ENTITY_CATEGORY.RABBIT
    });
  }

  /**
   * Зарегистрировать фабрику для восстановления сущностей.
   *
   * @param {string} type
   * @param {Function} factory
   */
  registerFactory(type, factory) {
    if (typeof factory !== "function") {
      throw new Error(
        "EntityManager.registerFactory: фабрика должна быть функцией."
      );
    }

    this.factories.set(type, factory);
  }

  /**
   * Сериализация всех сущностей.
   *
   * @returns {object}
   */
  serialize() {
    const entities = [];

    for (const entity of this.entities.values()) {
      let data = {};

      if (typeof entity.serialize === "function") {
        try {
          data = entity.serialize();
        } catch (error) {
          console.error(
            `[EntityManager] Ошибка сериализации сущности "${entity.id}":`,
            error
          );

          continue;
        }
      } else if (entity.data) {
        data = entity.data;
      }

      entities.push({
        id: entity.id,
        type: entity.type,
        category: entity.category,
        tileX: entity.tileX ?? null,
        tileZ: entity.tileZ ?? null,
        active: entity.active !== false,
        data
      });
    }

    return {
      entities
    };
  }

  /**
   * Восстановление сущностей из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data || !Array.isArray(data.entities)) {
      return;
    }

    this.clear();

    for (const item of data.entities) {
      if (!item || !item.type) {
        continue;
      }

      const factory = this.factories.get(item.type);

      let entity = null;

      if (typeof factory === "function") {
        try {
          entity = factory(item.data, item);
        } catch (error) {
          console.error(
            `[EntityManager] Ошибка восстановления сущности "${item.id}":`,
            error
          );

          continue;
        }
      } else {
        // Если фабрика не зарегистрирована,
        // восстанавливаем как простой объект.
        entity = {
          ...item.data,
          id: item.id,
          type: item.type,
          category: item.category,
          tileX: item.tileX,
          tileZ: item.tileZ,
          active: item.active !== false
        };
      }

      if (entity) {
        this.addEntity(entity);
      }
    }
  }

  /**
   * Полностью очистить менеджер.
   */
  clear() {
    const entities = [...this.entities.values()];

    for (const entity of entities) {
      this.removeEntity(entity.id);
    }

    this.entities.clear();
    this.byCategory.clear();
    this.spatial.clear();
    this._errorCounts.clear();
  }

  /**
   * Обработка ошибки внутри сущности.
   *
   * @private
   * @param {object} entity
   * @param {string} method
   * @param {Error} error
   */
  _handleEntityError(entity, method, error) {
    const count = (this._errorCounts.get(entity.id) || 0) + 1;

    this._errorCounts.set(entity.id, count);

    console.error(
      `[EntityManager] Ошибка сущности "${entity.id}" в методе "${method}":`,
      error
    );

    EventBus.emit(EVENTS.DEBUG.ERROR, {
      module: "EntityManager",
      entityId: entity.id,
      entityType: entity.type,
      method,
      error: String(error),
      count
    });

    if (count >= this.maxErrorsBeforeDisable) {
      entity.active = false;

      console.error(
        `[EntityManager] Сущность "${entity.id}" отключена после ${count} ошибок.`
      );
    }
  }

  /**
   * Проверить, подходит ли сущность под фильтр.
   *
   * Фильтр может быть:
   * - функцией (entity) => boolean;
   * - объектом { category?, type? }.
   *
   * @private
   * @param {object} entity
   * @param {Function|object} [filter]
   * @returns {boolean}
   */
  _matchesFilter(entity, filter) {
    if (!filter) {
      return true;
    }

    if (typeof filter === "function") {
      return filter(entity);
    }

    if (typeof filter === "object") {
      if (filter.category && entity.category !== filter.category) {
        return false;
      }

      if (filter.type && entity.type !== filter.type) {
        return false;
      }

      return true;
    }

    return true;
  }

  /**
   * Добавить сущность в категорию.
   *
   * @private
   * @param {object} entity
   */
  _addToCategory(entity) {
    if (!this.byCategory.has(entity.category)) {
      this.byCategory.set(entity.category, new Set());
    }

    this.byCategory.get(entity.category).add(entity);
  }

  /**
   * Удалить сущность из категории.
   *
   * @private
   * @param {object} entity
   */
  _removeFromCategory(entity) {
    const set = this.byCategory.get(entity.category);

    if (!set) {
      return;
    }

    set.delete(entity);

    if (set.size === 0) {
      this.byCategory.delete(entity.category);
    }
  }

  /**
   * Добавить сущность в пространственный индекс.
   *
   * @private
   * @param {object} entity
   * @param {number} tileX
   * @param {number} tileZ
   */
  _addToSpatial(entity, tileX, tileZ) {
    if (
      !Number.isInteger(tileX) ||
      !Number.isInteger(tileZ) ||
      tileX < 0 ||
      tileZ < 0 ||
      tileX >= CONFIG.MAP.width ||
      tileZ >= CONFIG.MAP.height
    ) {
      return;
    }

    const key = this._spatialKey(tileX, tileZ);

    if (!this.spatial.has(key)) {
      this.spatial.set(key, new Set());
    }

    this.spatial.get(key).add(entity);

    entity._spatialKey = key;
  }

  /**
   * Удалить сущность из пространственного индекса.
   *
   * @private
   * @param {object} entity
   */
  _removeFromSpatial(entity) {
    if (entity._spatialKey === undefined) {
      return;
    }

    const set = this.spatial.get(entity._spatialKey);

    if (set) {
      set.delete(entity);

      if (set.size === 0) {
        this.spatial.delete(entity._spatialKey);
      }
    }

    delete entity._spatialKey;
  }

  /**
   * Ключ клетки для пространственного индекса.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  _spatialKey(x, z) {
    return z * CONFIG.MAP.width + x;
  }
}

/**
 * Единый экземпляр менеджера сущностей.
 */
export const EntityManager = new EntityManagerClass();

export default EntityManager;