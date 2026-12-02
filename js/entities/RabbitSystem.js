// ============================================================
// БУКВОГРАД
// Модуль 28: кролики
// Файл: js/entities/RabbitSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid, { TILE_BASE } from "../world/MapGrid.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

/**
 * Состояния кролика.
 */
export const RABBIT_STATE = Object.freeze({
  IDLE: "idle",
  MOVING: "moving",
  PATIENT: "patient"
});

/**
 * Проверить, может ли кролик находиться на клетке.
 *
 * По дизайн-документу:
 * - кролики не заходят на клетки воды;
 * - кролики не заходят на клетки зданий;
 * - кролики могут бегать по дорогам и мостам.
 *
 * @param {number} x
 * @param {number} z
 * @returns {boolean}
 */
export function isRabbitPassable(x, z) {
  if (!MapGrid.isInBounds(x, z)) {
    return false;
  }

  const tile = MapGrid.getTile(x, z);

  if (!tile) {
    return false;
  }

  // Вода запрещена.
  if (tile.base === TILE_BASE.WATER) {
    return false;
  }

  // Здания запрещены.
  if (tile.base === TILE_BASE.BUILDING) {
    return false;
  }

  // Заблокированные объекты, например ели, не желательны.
  if (tile.blocked) {
    return false;
  }

  return true;
}

/**
 * Найти безопасную клетку для кролика.
 *
 * @param {number} nearX
 * @param {number} nearZ
 * @param {number} radius
 * @returns {{x:number, z:number}|null}
 */
export function findSafeRabbitTile(nearX, nearZ, radius = 12) {
  const attempts = 80;

  for (let i = 0; i < attempts; i += 1) {
    const dx = Math.floor((Math.random() * 2 - 1) * radius);
    const dz = Math.floor((Math.random() * 2 - 1) * radius);

    const x = nearX + dx;
    const z = nearZ + dz;

    if (!MapGrid.isInBounds(x, z)) {
      continue;
    }

    if (isRabbitPassable(x, z)) {
      return { x, z };
    }
  }

  // Запасной вариант: центр карты.
  const centerX = Math.floor(MapGrid.width / 2);
  const centerZ = Math.floor(MapGrid.height / 2);

  if (isRabbitPassable(centerX, centerZ)) {
    return { x: centerX, z: centerZ };
  }

  // Если центр занят, ищем рядом.
  for (let dz = -3; dz <= 3; dz += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const x = centerX + dx;
      const z = centerZ + dz;

      if (isRabbitPassable(x, z)) {
        return { x, z };
      }
    }
  }

  return null;
}

/**
 * Простой поиск пути для кролика.
 *
 * Кролику не нужен сложный маршрут,
 * поэтому используется короткий BFS.
 *
 * @param {{x:number, z:number}} start
 * @param {{x:number, z:number}} goal
 * @param {number} maxNodes
 * @returns {Array<{x:number, z:number}>}
 */
function findRabbitPath(start, goal, maxNodes = 400) {
  if (!start || !goal) {
    return [];
  }

  if (!isRabbitPassable(goal.x, goal.z)) {
    return [];
  }

  const startKey = goal.z === start.z && goal.x === start.x
    ? null
    : start.z * MapGrid.width + start.x;

  if (startKey === null) {
    return [];
  }

  const goalKey = goal.z * MapGrid.width + goal.x;

  const queue = [start];
  const cameFrom = new Map();
  const visited = new Set([startKey]);

  let iterations = 0;

  while (queue.length > 0 && iterations < maxNodes) {
    iterations += 1;

    const current = queue.shift();
    const currentKey = current.z * MapGrid.width + current.x;

    if (currentKey === goalKey) {
      const path = [];
      let key = goalKey;

      while (key !== startKey) {
        const x = key % MapGrid.width;
        const z = Math.floor(key / MapGrid.width);

        path.push({ x, z });

        key = cameFrom.get(key);

        if (key === undefined) {
          break;
        }
      }

      path.reverse();

      return path;
    }

    const neighbors = MapGrid.getNeighbors4(current.x, current.z);

    for (const neighbor of neighbors) {
      if (!isRabbitPassable(neighbor.x, neighbor.z)) {
        continue;
      }

      const neighborKey = neighbor.z * MapGrid.width + neighbor.x;

      if (visited.has(neighborKey)) {
        continue;
      }

      visited.add(neighborKey);
      cameFrom.set(neighborKey, currentKey);
      queue.push(neighbor);
    }
  }

  return [];
}

/**
 * Кролик.
 */
export class Rabbit {
  /**
   * Создать кролика.
   *
   * @param {object} options
   */
  constructor(options = {}) {
    /**
     * Уникальный идентификатор.
     *
     * @type {string}
     */
    this.id =
      options.id ||
      `rabbit_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    /**
     * Тип сущности.
     *
     * @type {string}
     */
    this.type = "rabbit";

    /**
     * Категория сущности.
     *
     * @type {string}
     */
    this.category = ENTITY_CATEGORY.RABBIT;

    /**
     * Активен ли кролик.
     *
     * @type {boolean}
     */
    this.active = options.active !== false;

    /**
     * Текущее состояние.
     *
     * @type {string}
     */
    this.state = options.state || RABBIT_STATE.IDLE;

    /**
     * Тайловая позиция.
     *
     * @type {number}
     */
    this.tileX = Number.isInteger(options.tileX) ? options.tileX : 0;
    this.tileZ = Number.isInteger(options.tileZ) ? options.tileZ : 0;

    const world = MapGrid.tileToWorld(this.tileX, this.tileZ);

    /**
     * Мировая позиция.
     *
     * @type {number}
     */
    this.worldX = world.x;
    this.worldZ = world.z;

    /**
     * Скорость движения.
     *
     * @type {number}
     */
    this.speed = Number.isFinite(options.speed) ? options.speed : 1.6;

    /**
     * Текущий путь.
     *
     * @type {Array<{x:number, z:number}>}
     */
    this.path = Array.isArray(options.path) ? [...options.path] : [];

    /**
     * Индекс текущей точки пути.
     *
     * @type {number}
     */
    this.pathIndex = Number.isInteger(options.pathIndex)
      ? options.pathIndex
      : 0;

    /**
     * Таймер размышлений.
     *
     * @type {number}
     */
    this.thinkCooldown = Number.isFinite(options.thinkCooldown)
      ? options.thinkCooldown
      : Math.random() * 2;

    /**
     * Осталось дней лечения.
     *
     * @type {number}
     */
    this.patientDaysLeft = Number.isFinite(options.patientDaysLeft)
      ? options.patientDaysLeft
      : 0;

    /**
     * Последний тайл для обновления позиции.
     *
     * @private
     * @type {string}
     */
    this._lastTileKey = `${this.tileX},${this.tileZ}`;
  }

  /**
   * Обновление кролика.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    if (!this.active) {
      return;
    }

    if (this.state === RABBIT_STATE.PATIENT) {
      return;
    }

    this.thinkCooldown -= Math.max(0, deltaSeconds || 0);

    if (this.state === RABBIT_STATE.MOVING) {
      this._move(deltaSeconds);
      return;
    }

    if (this.thinkCooldown <= 0) {
      this._chooseNewGoal();
      this.thinkCooldown = 1 + Math.random() * 3;
    }
  }

  /**
   * Выбрать новую цель прогулки.
   *
   * @private
   */
  _chooseNewGoal() {
    const radius = 6;

    for (let i = 0; i < 12; i += 1) {
      const dx = Math.floor((Math.random() * 2 - 1) * radius);
      const dz = Math.floor((Math.random() * 2 - 1) * radius);

      const x = this.tileX + dx;
      const z = this.tileZ + dz;

      if (!isRabbitPassable(x, z)) {
        continue;
      }

      const path = findRabbitPath(
        { x: this.tileX, z: this.tileZ },
        { x, z }
      );

      if (path.length > 0) {
        this.setPath(path);
        return;
      }
    }

    // Если не нашли дальнюю цель, пробуем сделать короткий шаг.
    const neighbors = MapGrid.getNeighbors4(this.tileX, this.tileZ);
    const passableNeighbors = neighbors.filter((neighbor) => {
      return isRabbitPassable(neighbor.x, neighbor.z);
    });

    if (passableNeighbors.length > 0) {
      const next =
        passableNeighbors[
          Math.floor(Math.random() * passableNeighbors.length)
        ];

      this.setPath([next]);
    } else {
      this.setState(RABBIT_STATE.IDLE);
    }
  }

  /**
   * Установить путь.
   *
   * @param {Array<{x:number, z:number}>} path
   */
  setPath(path) {
    if (!Array.isArray(path) || path.length === 0) {
      this.path = [];
      this.pathIndex = 0;
      this.setState(RABBIT_STATE.IDLE);
      return;
    }

    this.path = [...path];
    this.pathIndex = 0;
    this.setState(RABBIT_STATE.MOVING);
  }

  /**
   * Установить состояние.
   *
   * @param {string} newState
   */
  setState(newState) {
    if (this.state === newState) {
      return;
    }

    this.state = newState;
  }

  /**
   * Движение по пути.
   *
   * @private
   * @param {number} deltaSeconds
   */
  _move(deltaSeconds) {
    if (!this.path || this.pathIndex >= this.path.length) {
      this.path = [];
      this.pathIndex = 0;
      this.setState(RABBIT_STATE.IDLE);
      return;
    }

    const nextTile = this.path[this.pathIndex];

    // Если следующая клетка вдруг стала непроходимой,
    // останавливаемся и ищем новую цель.
    if (!isRabbitPassable(nextTile.x, nextTile.z)) {
      this.path = [];
      this.pathIndex = 0;
      this.setState(RABBIT_STATE.IDLE);
      return;
    }

    const targetWorld = MapGrid.tileToWorld(nextTile.x, nextTile.z);

    const dx = targetWorld.x - this.worldX;
    const dz = targetWorld.z - this.worldZ;

    const distance = Math.hypot(dx, dz);
    const step = this.speed * Math.max(0, deltaSeconds || 0);

    if (distance <= step || distance < 0.0001) {
      this.worldX = targetWorld.x;
      this.worldZ = targetWorld.z;

      this.pathIndex += 1;

      this._updateTilePosition();

      if (this.pathIndex >= this.path.length) {
        this.path = [];
        this.pathIndex = 0;
        this.setState(RABBIT_STATE.IDLE);
      }

      return;
    }

    this.worldX += (dx / distance) * step;
    this.worldZ += (dz / distance) * step;

    this._updateTilePosition();
  }

  /**
   * Обновить тайловую позицию.
   *
   * @private
   */
  _updateTilePosition() {
    const tile = MapGrid.worldToTile(this.worldX, this.worldZ);

    if (!MapGrid.isInBounds(tile.x, tile.z)) {
      return;
    }

    const tileKey = `${tile.x},${tile.z}`;

    if (tileKey === this._lastTileKey) {
      return;
    }

    const oldX = this.tileX;
    const oldZ = this.tileZ;

    this.tileX = tile.x;
    this.tileZ = tile.z;
    this._lastTileKey = tileKey;

    MapGrid.removeRabbitAt(oldX, oldZ);
    MapGrid.addRabbitAt(this.tileX, this.tileZ);

    EntityManager.setTilePosition(this, this.tileX, this.tileZ);
  }

  /**
   * Отправить кролика в больницу.
   *
   * @param {number} days
   * @param {{reason?:string}} options
   */
  hospitalize(days, options = {}) {
    if (this.state === RABBIT_STATE.PATIENT) {
      return;
    }

    this.state = RABBIT_STATE.PATIENT;
    this.active = false;
    this.patientDaysLeft = Math.max(1, Math.floor(days));
    this.path = [];
    this.pathIndex = 0;

    // Убираем кролика из активного пространства,
    // чтобы он не участвовал в симуляции и не давал бонусы.
    MapGrid.removeRabbitAt(this.tileX, this.tileZ);
    EntityManager.setTilePosition(this, -1, -1);

    EventBus.emit(EVENTS.HEALTH.PATIENT_ADMITTED, {
      entityId: this.id,
      entityType: "rabbit",
      days: this.patientDaysLeft,
      reason: options.reason || "unknown"
    });
  }

  /**
   * Вылечить кролика.
   */
  recover() {
    if (this.state !== RABBIT_STATE.PATIENT) {
      return;
    }

    const safeTile = findSafeRabbitTile(
      Math.floor(MapGrid.width / 2),
      Math.floor(MapGrid.height / 2),
      16
    );

    const spawnTile = safeTile || {
      x: Math.floor(MapGrid.width / 2),
      z: Math.floor(MapGrid.height / 2)
    };

    const world = MapGrid.tileToWorld(spawnTile.x, spawnTile.z);

    this.tileX = spawnTile.x;
    this.tileZ = spawnTile.z;
    this.worldX = world.x;
    this.worldZ = world.z;

    this._lastTileKey = `${this.tileX},${this.tileZ}`;

    this.state = RABBIT_STATE.IDLE;
    this.active = true;
    this.patientDaysLeft = 0;

    MapGrid.addRabbitAt(this.tileX, this.tileZ);
    EntityManager.setTilePosition(this, this.tileX, this.tileZ);

    EventBus.emit(EVENTS.HEALTH.PATIENT_RELEASED, {
      entityId: this.id,
      entityType: "rabbit"
    });
  }

  /**
   * Сериализация кролика.
   *
   * @returns {object}
   */
  serialize() {
    return {
      id: this.id,
      active: this.active,
      state: this.state,
      tileX: this.tileX,
      tileZ: this.tileZ,
      worldX: this.worldX,
      worldZ: this.worldZ,
      speed: this.speed,
      path: this.path,
      pathIndex: this.pathIndex,
      thinkCooldown: this.thinkCooldown,
      patientDaysLeft: this.patientDaysLeft
    };
  }

  /**
   * Восстановить кролика из данных.
   *
   * @param {object} data
   * @returns {Rabbit}
   */
  static fromData(data) {
    return new Rabbit(data);
  }
}

/**
 * RabbitSystem управляет популяцией кроликов.
 */
class RabbitSystemClass {
  constructor() {
    this._registerFactory();
    this._bindEvents();
  }

  /**
   * Регистрация фабрики кроликов.
   *
   * @private
   */
  _registerFactory() {
    EntityManager.registerFactory("rabbit", (data) => {
      return Rabbit.fromData(data);
    });
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, (summary) => {
      this.onWorldGenerated(summary);
    });

    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this.onDayChanged();
    });
  }

  /**
   * Обработчик генерации мира.
   *
   * @param {object} summary
   */
  onWorldGenerated(summary) {
    this.clearAllRabbits();

    const requiredCount =
      CONFIG.WORLD.rabbitsCount || 5;

    const spawns =
      summary && Array.isArray(summary.rabbitSpawns)
        ? summary.rabbitSpawns
        : [];

    for (let i = 0; i < requiredCount; i += 1) {
      let spawn = spawns[i];

      if (!spawn || !isRabbitPassable(spawn.x, spawn.z)) {
        spawn = findSafeRabbitTile(
          Math.floor(MapGrid.width / 2),
          Math.floor(MapGrid.height / 2),
          24
        );
      }

      if (spawn) {
        this.spawnRabbit(spawn.x, spawn.z);
      }
    }

    EventBus.emit(EVENTS.WORLD.RABBIT_SPAWNED, {
      count: requiredCount
    });
  }

  /**
   * Обработчик смены дня.
   * Лечит кроликов-пациентов.
   */
  onDayChanged() {
    const rabbits = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.RABBIT
    );

    for (const rabbit of rabbits) {
      if (!rabbit) {
        continue;
      }

      if (rabbit.state !== RABBIT_STATE.PATIENT) {
        continue;
      }

      rabbit.patientDaysLeft -= 1;

      if (rabbit.patientDaysLeft <= 0) {
        rabbit.recover();
      }
    }
  }

  /**
   * Создать кролика.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @returns {object|null}
   */
  spawnRabbit(tileX, tileZ) {
    if (!isRabbitPassable(tileX, tileZ)) {
      return null;
    }

    const rabbit = new Rabbit({
      tileX,
      tileZ
    });

    EntityManager.addEntity(rabbit);
    EntityManager.setTilePosition(rabbit, tileX, tileZ);

    MapGrid.addRabbitAt(tileX, tileZ);

    return rabbit;
  }

  /**
   * Удалить всех кроликов.
   */
  clearAllRabbits() {
    const rabbits = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.RABBIT
    );

    for (const rabbit of rabbits) {
      if (!rabbit) {
        continue;
      }

      MapGrid.removeRabbitAt(rabbit.tileX, rabbit.tileZ);
      EntityManager.removeEntity(rabbit.id);
    }
  }

  /**
   * Получить всех активных кроликов.
   *
   * @returns {Array<object>}
   */
  getActiveRabbits() {
    return EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.RABBIT
    ).filter((rabbit) => rabbit && rabbit.active);
  }
}

/**
 * Единый экземпляр системы кроликов.
 */
export const RabbitSystem = new RabbitSystemClass();

export default RabbitSystem;