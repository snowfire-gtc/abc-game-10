// ============================================================
// БУКВОГРАД
// Модуль 23: транспортное средство
// Файл: js/transport/Vehicle.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid from "../world/MapGrid.js";
import { EntityManager } from "../entities/EntityManager.js";

/**
 * Типы транспорта.
 *
 * По дизайн-документу:
 * - автобус: 2×1, жёлтый;
 * - автомобиль: 1×1;
 * - речной трамвай: 2×1;
 * - скорая помощь: специальный автомобиль.
 */
export const VEHICLE_TYPE = Object.freeze({
  BUS: "bus",
  CAR: "car",
  RIVER_TRAM: "riverTram",
  AMBULANCE: "ambulance"
});

/**
 * Состояния транспорта.
 */
export const VEHICLE_STATE = Object.freeze({
  IDLE: "idle",
  MOVING: "moving",
  WAITING: "waiting",
  BOARDING: "boarding",
  TURNING: "turning",
  STOPPED: "stopped",
  ACCIDENT: "accident"
});

/**
 * Базовые параметры типов транспорта.
 */
const VEHICLE_DEFS = {
  [VEHICLE_TYPE.BUS]: {
    label: "Автобус",
    category: "ground",
    size: [2, 1],
    capacity: 12,
    baseSpeed: 2.0,
    color: "#ffd34d"
  },

  [VEHICLE_TYPE.CAR]: {
    label: "Автомобиль",
    category: "ground",
    size: [1, 1],
    capacity: 1,
    baseSpeed: 3.0,
    color: "#ffffff"
  },

  [VEHICLE_TYPE.RIVER_TRAM]: {
    label: "Речной трамвай",
    category: "water",
    size: [2, 1],
    capacity: 12,
    baseSpeed: 1.8,
    color: "#8fd3ff"
  },

  [VEHICLE_TYPE.AMBULANCE]: {
    label: "Скорая помощь",
    category: "ground",
    size: [1, 1],
    capacity: 1,
    baseSpeed: 3.4,
    color: "#ffffff"
  }
};

/**
 * Базовая сущность транспорта.
 */
export class Vehicle {
  /**
   * Создать транспортное средство.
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
      `vehicle_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    /**
     * Тип сущности для EntityManager.
     *
     * @type {string}
     */
    this.type = options.vehicleType || VEHICLE_TYPE.BUS;

    /**
     * Категория для EntityManager.
     *
     * @type {string}
     */
    this.category = "vehicle";

    /**
     * Активен ли транспорт.
     *
     * @type {boolean}
     */
    this.active = options.active !== false;

    const def = VEHICLE_DEFS[this.type] || VEHICLE_DEFS[VEHICLE_TYPE.BUS];

    /**
     * Человекочитаемое название.
     *
     * @type {string}
     */
    this.label = options.label || def.label;

    /**
     * Среда движения:
     * - ground: дороги, мосты, парковки;
     * - water: река и причалы.
     *
     * @type {string}
     */
    this.mode = def.category;

    /**
     * Размер в клетках.
     *
     * @type {Array<number>}
     */
    this.size = [...def.size];

    /**
     * Вместимость пассажиров.
     *
     * @type {number}
     */
    this.capacity = Number.isFinite(options.capacity)
      ? options.capacity
      : def.capacity;

    /**
     * Базовая скорость в клетках в секунду.
     *
     * @type {number}
     */
    this.baseSpeed = Number.isFinite(options.baseSpeed)
      ? options.baseSpeed
      : def.baseSpeed;

    /**
     * Цвет для рендера.
     *
     * @type {string}
     */
    this.color = options.color || def.color;

    /**
     * Текущее состояние.
     *
     * @type {string}
     */
    this.state = options.state || VEHICLE_STATE.IDLE;

    /**
     * Id маршрута, если транспорт работает на маршруте.
     *
     * @type {string|null}
     */
    this.routeId = options.routeId || null;

    /**
     * Id следующей остановки.
     *
     * @type {string|null}
     */
    this.nextStopId = options.nextStopId || null;

    /**
     * Текущая тайловая позиция.
     *
     * @type {number}
     */
    this.tileX = Number.isInteger(options.tileX) ? options.tileX : 0;
    this.tileZ = Number.isInteger(options.tileZ) ? options.tileZ : 0;

    const worldPosition = MapGrid.tileToWorld(this.tileX, this.tileZ);

    /**
     * Мировая позиция.
     *
     * @type {number}
     */
    this.worldX = worldPosition.x;
    this.worldZ = worldPosition.z;

    /**
     * Направление движения.
     * Используется для разворота модели и расчёта хвоста.
     *
     * @type {{x:number, z:number}}
     */
    this.direction = options.direction || { x: 0, z: 1 };

    /**
     * Текущий путь.
     *
     * @type {Array<{x:number, z:number}>}
     */
    this.path = Array.isArray(options.path) ? [...options.path] : [];

    /**
     * Индекс текущей цели в пути.
     *
     * @type {number}
     */
    this.pathIndex = Number.isInteger(options.pathIndex)
      ? options.pathIndex
      : 0;

    /**
     * Пассажиры.
     * Хранит идентификаторы букв.
     *
     * @type {Array<string>}
     */
    this.passengers = Array.isArray(options.passengers)
      ? [...options.passengers]
      : [];

    /**
     * Текущая занятая клетка.
     *
     * @private
     * @type {{x:number, z:number}|null}
     */
    this._currentCell = {
      x: this.tileX,
      z: this.tileZ
    };

    /**
     * Зарезервированная следующая клетка.
     *
     * @private
     * @type {{x:number, z:number}|null}
     */
    this._reservedCell = null;

    /**
     * Флаг, что событие ожидания уже отправлено.
     *
     * @private
     * @type {boolean}
     */
    this._waitingEmitted = false;

    // Пытаемся занять стартовую клетку.
    this._tryReserveCell(this._currentCell, true);
  }

  /**
   * Обновление транспорта.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    if (!this.active) {
      return;
    }

    if (this.state === VEHICLE_STATE.ACCIDENT) {
      return;
    }

    if (this.state === VEHICLE_STATE.BOARDING) {
      return;
    }

    if (this.state === VEHICLE_STATE.MOVING) {
      this._updateMoving(deltaSeconds, context);
      return;
    }

    if (this.state === VEHICLE_STATE.WAITING) {
      this._updateWaiting(deltaSeconds, context);
    }
  }

  /**
   * Установить путь движения.
   *
   * @param {Array<{x:number, z:number}>} path
   * @param {{nextStopId?:string}} options
   */
  setPath(path, options = {}) {
    // Если был резерв старой клетки, освобождаем его.
    if (this._reservedCell) {
      this._releaseCell(this._reservedCell);
      this._reservedCell = null;
    }

    if (!Array.isArray(path) || path.length === 0) {
      this.path = [];
      this.pathIndex = 0;
      this.nextStopId = null;

      if (this.state === VEHICLE_STATE.MOVING) {
        this.setState(VEHICLE_STATE.IDLE);
      }

      return;
    }

    this.path = [...path];
    this.pathIndex = 0;

    if (options.nextStopId) {
      this.nextStopId = options.nextStopId;
    }

    this.setState(VEHICLE_STATE.MOVING);
  }

  /**
   * Остановить транспорт и очистить путь.
   */
  stop() {
    if (this._reservedCell) {
      this._releaseCell(this._reservedCell);
      this._reservedCell = null;
    }

    this.path = [];
    this.pathIndex = 0;
    this.nextStopId = null;

    this.setState(VEHICLE_STATE.STOPPED);
  }

  /**
   * Установить состояние транспорта.
   *
   * @param {string} newState
   */
  setState(newState) {
    if (this.state === newState) {
      return;
    }

    this.state = newState;

    if (newState !== VEHICLE_STATE.WAITING) {
      this._waitingEmitted = false;
    }
  }

  /**
   * Получить количество пассажиров.
   *
   * @returns {number}
   */
  getPassengerCount() {
    return this.passengers.length;
  }

  /**
   * Проверить, есть ли свободные места.
   *
   * @returns {boolean}
   */
  hasFreeCapacity() {
    return this.passengers.length < this.capacity;
  }

  /**
   * Посадить пассажира.
   *
   * @param {string} letterId
   * @returns {boolean}
   */
  boardPassenger(letterId) {
    if (!letterId) {
      return false;
    }

    if (!this.hasFreeCapacity()) {
      return false;
    }

    if (this.passengers.includes(letterId)) {
      return false;
    }

    this.passengers.push(letterId);

    EventBus.emit(EVENTS.TRANSPORT.PASSENGER_BOARDED, {
      vehicleId: this.id,
      letterId,
      passengers: this.passengers.length
    });

    return true;
  }

  /**
   * Высадить пассажира.
   *
   * @param {string} letterId
   * @returns {boolean}
   */
  exitPassenger(letterId) {
    const index = this.passengers.indexOf(letterId);

    if (index === -1) {
      return false;
    }

    this.passengers.splice(index, 1);

    EventBus.emit(EVENTS.TRANSPORT.PASSENGER_EXITED, {
      vehicleId: this.id,
      letterId,
      passengers: this.passengers.length
    });

    return true;
  }

  /**
   * Высадить всех пассажиров.
   *
   * @returns {Array<string>}
   */
  exitAllPassengers() {
    const exited = [...this.passengers];

    for (const letterId of exited) {
      this.exitPassenger(letterId);
    }

    return exited;
  }

  /**
   * Получить занимаемые клетки.
   *
   * Для размера 2×1 учитывается хвост позади транспорта.
   *
   * @returns {Array<{x:number, z:number}>}
   */
  getOccupiedCells() {
    const cells = [
      {
        x: this.tileX,
        z: this.tileZ
      }
    ];

    const length = this.size[0] || 1;

    if (length > 1) {
      cells.push({
        x: this.tileX - this.direction.x,
        z: this.tileZ - this.direction.z
      });
    }

    return cells;
  }

  /**
   * Сериализация транспорта.
   *
   * @returns {object}
   */
  serialize() {
    return {
      id: this.id,
      vehicleType: this.type,
      active: this.active,
      state: this.state,
      routeId: this.routeId,
      nextStopId: this.nextStopId,
      tileX: this.tileX,
      tileZ: this.tileZ,
      worldX: this.worldX,
      worldZ: this.worldZ,
      direction: this.direction,
      path: this.path,
      pathIndex: this.pathIndex,
      passengers: this.passengers,
      capacity: this.capacity,
      baseSpeed: this.baseSpeed,
      color: this.color
    };
  }

  /**
   * Восстановить транспорт из данных.
   *
   * @param {object} data
   * @returns {Vehicle}
   */
  static fromData(data) {
    return new Vehicle(data);
  }

  /**
   * Освобождение ресурсов.
   */
  dispose() {
    if (this._reservedCell) {
      this._releaseCell(this._reservedCell);
      this._reservedCell = null;
    }

    if (this._currentCell) {
      this._releaseCell(this._currentCell);
      this._currentCell = null;
    }
  }

  // ==========================================================
  // Движение
  // ==========================================================

  /**
   * Обновление движения.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   */
  _updateMoving(deltaSeconds, context) {
    if (!this.path || this.pathIndex >= this.path.length) {
      this._arrive();
      return;
    }

    const nextTile = this.path[this.pathIndex];

    // Если следующая точка уже является текущей, просто пропускаем её.
    if (nextTile.x === this.tileX && nextTile.z === this.tileZ) {
      this.pathIndex += 1;

      if (this.pathIndex >= this.path.length) {
        this._arrive();
      }

      return;
    }

    // Если следующая клетка ещё не зарезервирована, пробуем занять её.
    if (!this._reservedCell) {
      const reserved = this._tryReserveCell(nextTile, false);

      if (!reserved) {
        this.setState(VEHICLE_STATE.WAITING);

        if (!this._waitingEmitted) {
          this._waitingEmitted = true;

          EventBus.emit(EVENTS.TRANSPORT.VEHICLE_WAITING, {
            vehicleId: this.id,
            tileX: this.tileX,
            tileZ: this.tileZ,
            blockedTile: nextTile
          });
        }

        return;
      }

      this._reservedCell = {
        x: nextTile.x,
        z: nextTile.z
      };
    }

    const targetWorld = MapGrid.tileToWorld(nextTile.x, nextTile.z);

    const dx = targetWorld.x - this.worldX;
    const dz = targetWorld.z - this.worldZ;

    const distance = Math.hypot(dx, dz);
    const speed = this._getSpeed(context);
    const step = speed * Math.max(0, deltaSeconds);

    // Обновляем направление движения.
    if (Math.abs(dx) > 0.0001 || Math.abs(dz) > 0.0001) {
      const length = Math.hypot(dx, dz);

      this.direction = {
        x: dx / length,
        z: dz / length
      };
    }

    if (distance <= step || distance < 0.0001) {
      const oldCell = {
        x: this.tileX,
        z: this.tileZ
      };

      this.worldX = targetWorld.x;
      this.worldZ = targetWorld.z;

      this.tileX = nextTile.x;
      this.tileZ = nextTile.z;

      this._currentCell = {
        x: this.tileX,
        z: this.tileZ
      };

      this._reservedCell = null;

      // Освобождаем предыдущую клетку после входа в новую.
      this._releaseCell(oldCell);

      this.pathIndex += 1;

      this._updateSpatialPosition();

      EventBus.emit(EVENTS.TRANSPORT.VEHICLE_MOVED, {
        vehicleId: this.id,
        tileX: this.tileX,
        tileZ: this.tileZ,
        worldX: this.worldX,
        worldZ: this.worldZ
      });

      if (this.pathIndex >= this.path.length) {
        this._arrive();
      }

      return;
    }

    this.worldX += (dx / distance) * step;
    this.worldZ += (dz / distance) * step;

    this._updateSpatialPosition();
  }

  /**
   * Обновление ожидания.
   *
   * Транспорт ждёт, пока впереди идущий транспорт
   * не освободит клетку.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   */
  _updateWaiting(deltaSeconds, context) {
    if (!this.path || this.pathIndex >= this.path.length) {
      this.setState(VEHICLE_STATE.IDLE);
      return;
    }

    const nextTile = this.path[this.pathIndex];

    if (nextTile.x === this.tileX && nextTile.z === this.tileZ) {
      this.pathIndex += 1;
      this.setState(VEHICLE_STATE.MOVING);
      return;
    }

    const reserved = this._tryReserveCell(nextTile, false);

    if (!reserved) {
      return;
    }

    this._reservedCell = {
      x: nextTile.x,
      z: nextTile.z
    };

    this.setState(VEHICLE_STATE.MOVING);

    EventBus.emit(EVENTS.TRANSPORT.VEHICLE_UNBLOCKED, {
      vehicleId: this.id,
      tileX: this.tileX,
      tileZ: this.tileZ
    });
  }

  /**
   * Получить текущую скорость.
   *
   * @private
   * @param {object} context
   * @returns {number}
   */
  _getSpeed(context) {
    let speed = this.baseSpeed;

    // Дождь снижает скорость движения транспорта.
    if (context && context.weather && context.weather.isRaining) {
      speed *= CONFIG.WEATHER.rainSpeedMultiplier;
    }

    return speed;
  }

  /**
   * Прибытие к конечной точке пути.
   *
   * @private
   */
  _arrive() {
    this.path = [];
    this.pathIndex = 0;

    const stopId = this.nextStopId;

    this.setState(VEHICLE_STATE.STOPPED);

    EventBus.emit(EVENTS.TRANSPORT.VEHICLE_STOPPED, {
      vehicleId: this.id,
      tileX: this.tileX,
      tileZ: this.tileZ
    });

    if (stopId) {
      EventBus.emit(EVENTS.TRANSPORT.STOP_ARRIVED, {
        vehicleId: this.id,
        stopId,
        tileX: this.tileX,
        tileZ: this.tileZ
      });
    }

    this.nextStopId = null;
  }

  // ==========================================================
  // Занятость клеток
  // ==========================================================

  /**
   * Попытаться занять клетку.
   *
   * @private
   * @param {{x:number, z:number}} cell
   * @param {boolean} isInitial
   * @returns {boolean}
   */
  _tryReserveCell(cell, isInitial = false) {
    if (!cell) {
      return false;
    }

    if (!MapGrid.isInBounds(cell.x, cell.z)) {
      return false;
    }

    if (this.mode === "water") {
      return this._tryReserveWaterCell(cell, isInitial);
    }

    return this._tryReserveGroundCell(cell, isInitial);
  }

  /**
   * Занять наземную клетку.
   *
   * @private
   * @param {{x:number, z:number}} cell
   * @param {boolean} isInitial
   * @returns {boolean}
   */
  _tryReserveGroundCell(cell, isInitial = false) {
    // Для стартовой позиции допускаем мягкое занятие,
    // даже если клетка ещё не полностью готова.
    if (isInitial) {
      const tile = MapGrid.getTile(cell.x, cell.z);

      if (!tile) {
        return false;
      }

      if (!tile.vehicleId) {
        tile.vehicleId = this.id;
        return true;
      }

      return tile.vehicleId === this.id;
    }

    if (!MapGrid.canVehicleEnter(cell.x, cell.z)) {
      return false;
    }

    return MapGrid.reserveVehicleCell(cell.x, cell.z, this.id);
  }

  /**
   * Занять водную клетку.
   *
   * @private
   * @param {{x:number, z:number}} cell
   * @param {boolean} isInitial
   * @returns {boolean}
   */
  _tryReserveWaterCell(cell, isInitial = false) {
    const tile = MapGrid.getTile(cell.x, cell.z);

    if (!tile) {
      return false;
    }

    if (!MapGrid.isWaterNavigable(cell.x, cell.z)) {
      return false;
    }

    if (!tile.vehicleId) {
      tile.vehicleId = this.id;
      return true;
    }

    return tile.vehicleId === this.id;
  }

  /**
   * Освободить клетку.
   *
   * @private
   * @param {{x:number, z:number}} cell
   */
  _releaseCell(cell) {
    if (!cell) {
      return;
    }

    if (!MapGrid.isInBounds(cell.x, cell.z)) {
      return;
    }

    if (this.mode === "water") {
      const tile = MapGrid.getTile(cell.x, cell.z);

      if (tile && tile.vehicleId === this.id) {
        tile.vehicleId = null;
      }

      return;
    }

    MapGrid.releaseVehicleCell(cell.x, cell.z, this.id);
  }

  /**
   * Обновить позицию в пространственном индексе сущностей.
   *
   * @private
   */
  _updateSpatialPosition() {
    EntityManager.setTilePosition(this, this.tileX, this.tileZ);
  }
}

export default Vehicle;