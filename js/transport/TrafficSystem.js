// ============================================================
// БУКВОГРАД
// Модуль 25: дорожное движение
// Файл: js/transport/TrafficSystem.js
// ============================================================

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

import { VEHICLE_STATE, VEHICLE_TYPE } from "./Vehicle.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "../world/MapGrid.js";

/**
 * Виртуальные блокировщики клеток.
 *
 * Они не являются транспортом,
 * но запрещают транспорту занимать клетку.
 */
const VIRTUAL_BLOCKER = Object.freeze({
  TRAFFIC_LIGHT: "traffic:light",
  CROSSWALK: "traffic:crosswalk",
  INTERSECTION: "traffic:intersection"
});

/**
 * Длительность фазы светофора в секундах симуляции.
 *
 * @type {number}
 */
const TRAFFIC_LIGHT_PHASE_SECONDS = 6;

/**
 * Радиус ускорения от уличного фонаря.
 * По дизайн-документу: 3 клетки.
 *
 * @type {number}
 */
const STREET_LAMP_RADIUS = 3;

/**
 * Коэффициент ускорения от фонаря.
 * По дизайн-документу: 1.2.
 *
 * @type {number}
 */
const STREET_LAMP_SPEED_MULTIPLIER = 1.2;

/**
 * TrafficSystem управляет дорожными правилами.
 *
 * Основные задачи:
 * - светофоры;
 * - перекрёстки без светофоров;
 * - пешеходные переходы;
 * - ДТП;
 * - эффекты фонарей.
 */
class TrafficSystemClass {
  constructor() {
    /**
     * Ключи дорожных клеток.
     *
     * @type {Set<number>}
     */
    this.roadTiles = new Set();

    /**
     * Ключи клеток с пешеходным переходом.
     *
     * @type {Set<number>}
     */
    this.crosswalkTiles = new Set();

    /**
     * Ключи клеток со светофором.
     *
     * @type {Set<number>}
     */
    this.trafficLightTiles = new Set();

    /**
     * Ключи клеток с уличным фонарём.
     *
     * @type {Set<number>}
     */
    this.streetLampTiles = new Set();

    /**
     * Контроллеры светофоров.
     * Ключ - индекс клетки.
     *
     * @type {Map<number, object>}
     */
    this.lightControllers = new Map();

    /**
     * Группы перекрёстков.
     *
     * @type {Array<object>}
     */
    this.intersectionGroups = [];

    /**
     * Активные виртуальные блокировщики.
     *
     * @private
     * @type {Set<number>}
     */
    this._activeBlockers = new Set();

    /**
     * Флаг необходимости пересобрать перекрёстки.
     *
     * @private
     * @type {boolean}
     */
    this._rebuildScheduled = false;

    this._bindEvents();
    this._scanMap();
  }

  // ==========================================================
  // События
  // ==========================================================

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, () => {
      this._scanMap();
    });

    EventBus.on(EVENTS.MAP.TILE_CHANGED, (payload) => {
      this._onTileChanged(payload);
    });

    EventBus.on(EVENTS.MAP.ROAD_NETWORK_CHANGED, () => {
      this._scheduleRebuild();
    });

    EventBus.on(EVENTS.BUILD.OBJECT_PLACED, () => {
      this._scheduleRebuild();
    });

    EventBus.on(EVENTS.BUILD.OBJECT_DEMOLISHED, () => {
      this._scheduleRebuild();
    });
  }

  /**
   * Обработчик изменения клетки.
   *
   * @private
   * @param {object} payload
   */
  _onTileChanged(payload) {
    if (!payload) {
      return;
    }

    const x = payload.x;
    const z = payload.z;
    const tile = payload.tile || MapGrid.getTile(x, z);

    if (!tile) {
      return;
    }

    this._updateTileInSets(x, z, tile);
    this._scheduleRebuild();
  }

  /**
   * Отложить пересборку перекрёстков.
   *
   * @private
   */
  _scheduleRebuild() {
    this._rebuildScheduled = true;
  }

  // ==========================================================
  // Сканирование карты
  // ==========================================================

  /**
   * Полностью пересканировать карту.
   *
   * @private
   */
  _scanMap() {
    this.roadTiles.clear();
    this.crosswalkTiles.clear();
    this.trafficLightTiles.clear();
    this.streetLampTiles.clear();
    this.lightControllers.clear();

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        this._updateTileInSets(x, z, tile);
      }
    }

    this._rebuildIntersections();
  }

  /**
   * Обновить наборы клеток для одной клетки.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {object} tile
   */
  _updateTileInSets(x, z, tile) {
    const key = this._key(x, z);

    this.roadTiles.delete(key);
    this.crosswalkTiles.delete(key);
    this.trafficLightTiles.delete(key);
    this.streetLampTiles.delete(key);

    if (
      tile.base === TILE_BASE.ROAD ||
      tile.base === TILE_BASE.ROAD_BRIDGE
    ) {
      this.roadTiles.add(key);
    }

    if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
      this.crosswalkTiles.add(key);
    }

    if (tile.overlay === TILE_OVERLAY.TRAFFIC_LIGHT) {
      this.trafficLightTiles.add(key);

      if (!this.lightControllers.has(key)) {
        this.lightControllers.set(key, {
          x,
          z,
          phase: 0,
          timer: 0
        });
      }
    } else {
      this.lightControllers.delete(key);
    }

    if (tile.overlay === TILE_OVERLAY.STREET_LAMP) {
      this.streetLampTiles.add(key);
    }
  }

  /**
   * Пересобрать группы перекрёстков.
   *
   * @private
   */
  _rebuildIntersections() {
    this.intersectionGroups = [];

    const intersectionKeys = new Set();

    // Перекрёстком считаем дорожную клетку,
    // у которой есть минимум 3 соседние дорожные клетки.
    for (const key of this.roadTiles) {
      const { x, z } = this._fromKey(key);

      const neighbors = MapGrid.getNeighbors4(x, z);
      let roadNeighbors = 0;

      for (const neighbor of neighbors) {
        const neighborKey = this._key(neighbor.x, neighbor.z);

        if (this.roadTiles.has(neighborKey)) {
          roadNeighbors += 1;
        }
      }

      if (roadNeighbors >= 3) {
        intersectionKeys.add(key);
      }
    }

    // Flood-fill групп перекрёстков.
    const visited = new Set();

    for (const key of intersectionKeys) {
      if (visited.has(key)) {
        continue;
      }

      const groupKeys = new Set();
      const queue = [key];

      visited.add(key);

      while (queue.length > 0) {
        const currentKey = queue.shift();
        groupKeys.add(currentKey);

        const { x, z } = this._fromKey(currentKey);
        const neighbors = MapGrid.getNeighbors4(x, z);

        for (const neighbor of neighbors) {
          const neighborKey = this._key(neighbor.x, neighbor.z);

          if (
            intersectionKeys.has(neighborKey) &&
            !visited.has(neighborKey)
          ) {
            visited.add(neighborKey);
            queue.push(neighborKey);
          }
        }
      }

      const tiles = [...groupKeys].map((groupKey) => {
        return this._fromKey(groupKey);
      });

      const hasTrafficLight = this._groupHasTrafficLight(tiles);

      this.intersectionGroups.push({
        keys: groupKeys,
        tiles,
        hasTrafficLight
      });
    }

    this._rebuildScheduled = false;
  }

  /**
   * Есть ли светофор рядом с группой перекрёстка.
   *
   * @private
   * @param {Array<{x:number, z:number}>} tiles
   * @returns {boolean}
   */
  _groupHasTrafficLight(tiles) {
    for (const tile of tiles) {
      const key = this._key(tile.x, tile.z);

      if (this.trafficLightTiles.has(key)) {
        return true;
      }

      const neighbors = MapGrid.getNeighbors8(tile.x, tile.z);

      for (const neighbor of neighbors) {
        const neighborKey = this._key(neighbor.x, neighbor.z);

        if (this.trafficLightTiles.has(neighborKey)) {
          return true;
        }
      }
    }

    return false;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление дорожной системы.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    const speed = TimeManager.getEffectiveSpeed();

    if (speed <= 0) {
      return;
    }

    const simDelta = Math.max(0, deltaSeconds || 0) * speed;

    if (this._rebuildScheduled) {
      this._rebuildIntersections();
    }

    // Сначала снимаем старые виртуальные блокировки.
    this._clearVirtualBlockers();

    // Затем обновляем дорожные правила.
    this._updateTrafficLights(simDelta);
    this._protectCrosswalks();
    this._controlIntersections();
    this._updateVehiclesAfterAccidents(simDelta);
    this._detectAccidents();
  }

  // ==========================================================
  // Светофоры
  // ==========================================================

  /**
   * Обновить светофоры.
   *
   * Фаза 0: горизонтальное направление зелёное.
   * Фаза 1: вертикальное направление зелёное.
   *
   * @private
   * @param {number} simDelta
   */
  _updateTrafficLights(simDelta) {
    for (const controller of this.lightControllers.values()) {
      controller.timer += simDelta;

      if (controller.timer >= TRAFFIC_LIGHT_PHASE_SECONDS) {
        controller.timer = 0;
        controller.phase = controller.phase === 0 ? 1 : 0;

        EventBus.emit(EVENTS.TRANSPORT.TRAFFIC_LIGHT_CHANGED, {
          x: controller.x,
          z: controller.z,
          phase: controller.phase
        });
      }

      this._applyTrafficLightBlockers(controller);
    }
  }

  /**
   * Применить блокировки светофора.
   *
   * Если направление красное, блокируем подъездные клетки
   * этого направления рядом со светофором.
   *
   * @private
   * @param {object} controller
   */
  _applyTrafficLightBlockers(controller) {
    const horizontal = this._getRoadTilesAround(controller.x, controller.z, "horizontal");
    const vertical = this._getRoadTilesAround(controller.x, controller.z, "vertical");

    // Фаза 0: горизонталь зелёная, вертикаль красная.
    if (controller.phase === 0) {
      for (const cell of vertical) {
        this._setVirtualBlocker(
          cell.x,
          cell.z,
          VIRTUAL_BLOCKER.TRAFFIC_LIGHT
        );
      }

      return;
    }

    // Фаза 1: вертикаль зелёная, горизонталь красная.
    for (const cell of horizontal) {
      this._setVirtualBlocker(
        cell.x,
        cell.z,
        VIRTUAL_BLOCKER.TRAFFIC_LIGHT
      );
    }
  }

  /**
   * Получить дорожные клетки рядом со светофором по направлению.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {"horizontal"|"vertical"} direction
   * @returns {Array<{x:number, z:number}>}
   */
  _getRoadTilesAround(x, z, direction) {
    const result = [];

    if (direction === "horizontal") {
      const candidates = [
        { x: x - 1, z },
        { x: x + 1, z }
      ];

      for (const candidate of candidates) {
        const key = this._key(candidate.x, candidate.z);

        if (this.roadTiles.has(key)) {
          result.push(candidate);
        }
      }

      return result;
    }

    const candidates = [
      { x, z: z - 1 },
      { x, z: z + 1 }
    ];

    for (const candidate of candidates) {
      const key = this._key(candidate.x, candidate.z);

      if (this.roadTiles.has(key)) {
        result.push(candidate);
      }
    }

    return result;
  }

  /**
   * Получить состояние всех светофоров для рендера.
   *
   * @returns {Array<object>}
   */
  getTrafficLightStates() {
    const states = [];

    for (const controller of this.lightControllers.values()) {
      states.push({
        x: controller.x,
        z: controller.z,
        phase: controller.phase,
        timer: controller.timer,
        phaseSeconds: TRAFFIC_LIGHT_PHASE_SECONDS
      });
    }

    return states;
  }

  // ==========================================================
  // Пешеходные переходы
  // ==========================================================

  /**
   * Защитить пешеходные переходы.
   *
   * Если на переходе есть пешеход или кролик,
   * транспорт не должен заходить на эту клетку.
   *
   * @private
   */
  _protectCrosswalks() {
    for (const key of this.crosswalkTiles) {
      const { x, z } = this._fromKey(key);

      const pedestrians = EntityManager.getEntitiesAt(x, z, {
        category: ENTITY_CATEGORY.LETTER
      });

      const rabbits = EntityManager.getEntitiesAt(x, z, {
        category: ENTITY_CATEGORY.RABBIT
      });

      const hasPedestrian = pedestrians.length > 0 || rabbits.length > 0;

      if (hasPedestrian) {
        this._setVirtualBlocker(x, z, VIRTUAL_BLOCKER.CROSSWALK);
      }
    }
  }

  // ==========================================================
  // Перекрёстки без светофоров
  // ==========================================================

  /**
   * Регулирование перекрёстков без светофоров.
   *
   * По дизайн-документу:
   * при отсутствии светофора машины проезжают перекрёсток
   * по одной в случайном порядке.
   * Пока машина не проехала перекрёсток - остальные машины стоят.
   *
   * @private
   */
  _controlIntersections() {
    for (const group of this.intersectionGroups) {
      if (group.hasTrafficLight) {
        continue;
      }

      const occupied = this._isIntersectionOccupied(group);

      if (!occupied) {
        continue;
      }

      // Блокируем свободные клетки перекрёстка,
      // пока его не покинет текущий транспорт.
      for (const tile of group.tiles) {
        const mapTile = MapGrid.getTile(tile.x, tile.z);

        if (!mapTile) {
          continue;
        }

        // Не блокируем клетку, где уже стоит реальный транспорт.
        if (mapTile.vehicleId && !this._isVirtualBlocker(mapTile.vehicleId)) {
          continue;
        }

        this._setVirtualBlocker(
          tile.x,
          tile.z,
          VIRTUAL_BLOCKER.INTERSECTION
        );
      }
    }
  }

  /**
   * Проверить, занят ли перекрёсток транспортом.
   *
   * @private
   * @param {object} group
   * @returns {boolean}
   */
  _isIntersectionOccupied(group) {
    for (const tile of group.tiles) {
      const vehicles = EntityManager.getEntitiesAt(tile.x, tile.z, {
        category: ENTITY_CATEGORY.VEHICLE
      });

      if (vehicles.length > 0) {
        return true;
      }
    }

    return false;
  }

  // ==========================================================
  // ДТП
  // ==========================================================

  /**
   * Обнаружение ДТП.
   *
   * Если транспорт оказывается на дорожной клетке
   * вместе с пешеходом или кроликом вне безопасного перехода,
   * происходит ДТП.
   *
   * @private
   */
  _detectAccidents() {
    const vehicles = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.VEHICLE
    );

    for (const vehicle of vehicles) {
      if (!vehicle || !vehicle.active) {
        continue;
      }

      if (vehicle.type === VEHICLE_TYPE.AMBULANCE) {
        continue;
      }

      if ((vehicle._trafficAccidentCooldown || 0) > 0) {
        continue;
      }

      const tile = MapGrid.getTile(vehicle.tileX, vehicle.tileZ);

      if (!tile) {
        continue;
      }

      // ДТП происходит на дороге, но не на безопасном переходе.
      if (
        tile.base !== TILE_BASE.ROAD &&
        tile.base !== TILE_BASE.ROAD_BRIDGE
      ) {
        continue;
      }

      if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
        continue;
      }

      const letters = EntityManager.getEntitiesAt(
        vehicle.tileX,
        vehicle.tileZ,
        {
          category: ENTITY_CATEGORY.LETTER
        }
      );

      const rabbits = EntityManager.getEntitiesAt(
        vehicle.tileX,
        vehicle.tileZ,
        {
          category: ENTITY_CATEGORY.RABBIT
        }
      );

      const victims = [];

      for (const letter of letters) {
        if (!letter || letter.isStar) {
          continue;
        }

        if (letter.state === "patient") {
          continue;
        }

        victims.push(letter);
      }

      for (const rabbit of rabbits) {
        if (!rabbit) {
          continue;
        }

        if (rabbit.state === "patient") {
          continue;
        }

        victims.push(rabbit);
      }

      if (victims.length === 0) {
        continue;
      }

      this._registerAccident(vehicle, victims);
    }
  }

  /**
   * Зарегистрировать ДТП.
   *
   * @private
   * @param {object} vehicle
   * @param {Array<object>} victims
   */
  _registerAccident(vehicle, victims) {
    vehicle._trafficAccidentCooldown = 10;
    vehicle._trafficAccidentRecover = 2;

    if (typeof vehicle.setState === "function") {
      vehicle.setState(VEHICLE_STATE.ACCIDENT);
    }

    for (const victim of victims) {
      // Пострадавший становится пациентом на 7 суток.
      if (typeof victim.hospitalize === "function") {
        victim.hospitalize(7, {
          reason: "accident"
        });
      } else {
        victim.state = "patient";
        victim.patientDaysLeft = 7;
      }

      EventBus.emit(EVENTS.HEALTH.AMBULANCE_CALLED, {
        victimId: victim.id,
        victimType: victim.type || "unknown",
        reason: "accident",
        tileX: vehicle.tileX,
        tileZ: vehicle.tileZ
      });
    }

    EventBus.emit(EVENTS.TRANSPORT.ACCIDENT_OCCURRED, {
      vehicleId: vehicle.id,
      vehicleType: vehicle.type,
      tileX: vehicle.tileX,
      tileZ: vehicle.tileZ,
      victimsCount: victims.length
    });
  }

  /**
   * Восстановление транспорта после ДТП.
   *
   * @private
   * @param {number} simDelta
   */
  _updateVehiclesAfterAccidents(simDelta) {
    const vehicles = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.VEHICLE
    );

    for (const vehicle of vehicles) {
      if (!vehicle) {
        continue;
      }

      if (Number.isFinite(vehicle._trafficAccidentCooldown)) {
        vehicle._trafficAccidentCooldown -= simDelta;

        if (vehicle._trafficAccidentCooldown < 0) {
          vehicle._trafficAccidentCooldown = 0;
        }
      }

      if (Number.isFinite(vehicle._trafficAccidentRecover)) {
        vehicle._trafficAccidentRecover -= simDelta;

        if (
          vehicle._trafficAccidentRecover <= 0 &&
          vehicle.state === VEHICLE_STATE.ACCIDENT
        ) {
          vehicle._trafficAccidentRecover = 0;

          if (typeof vehicle.setState === "function") {
            vehicle.setState(VEHICLE_STATE.STOPPED);
          }

          EventBus.emit(EVENTS.TRANSPORT.ACCIDENT_RESOLVED, {
            vehicleId: vehicle.id
          });
        }
      }
    }
  }

  // ==========================================================
  // Фонари
  // ==========================================================

  /**
   * Получить множитель скорости для клетки.
   *
   * Уличный фонарь ускоряет движение в 1.2 раза
   * в радиусе 3 клеток.
   *
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  getSpeedModifierAt(x, z) {
    if (this.streetLampTiles.size === 0) {
      return 1;
    }

    for (const lampKey of this.streetLampTiles) {
      const lamp = this._fromKey(lampKey);

      const dx = Math.abs(lamp.x - x);
      const dz = Math.abs(lamp.z - z);

      if (dx <= STREET_LAMP_RADIUS && dz <= STREET_LAMP_RADIUS) {
        return STREET_LAMP_SPEED_MULTIPLIER;
      }
    }

    return 1;
  }

  // ==========================================================
  // Виртуальные блокировщики
  // ==========================================================

  /**
   * Очистить все виртуальные блокировщики.
   *
   * @private
   */
  _clearVirtualBlockers() {
    for (const key of this._activeBlockers) {
      const { x, z } = this._fromKey(key);
      const tile = MapGrid.getTile(x, z);

      if (!tile) {
        continue;
      }

      if (this._isVirtualBlocker(tile.vehicleId)) {
        tile.vehicleId = null;
      }
    }

    this._activeBlockers.clear();
  }

  /**
   * Установить виртуальный блокировщик.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {string} blockerId
   */
  _setVirtualBlocker(x, z, blockerId) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return;
    }

    // Не блокируем клетку, если там уже находится реальный транспорт.
    if (tile.vehicleId && !this._isVirtualBlocker(tile.vehicleId)) {
      return;
    }

    tile.vehicleId = blockerId;

    const key = this._key(x, z);
    this._activeBlockers.add(key);
  }

  /**
   * Проверить, является ли объект виртуальным блокировщиком.
   *
   * @private
   * @param {*} value
   * @returns {boolean}
   */
  _isVirtualBlocker(value) {
    if (!value) {
      return false;
    }

    return String(value).startsWith("traffic:");
  }

  // ==========================================================
  // Координаты
  // ==========================================================

  /**
   * Получить ключ клетки.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  _key(x, z) {
    return z * MapGrid.width + x;
  }

  /**
   * Получить координаты по ключу.
   *
   * @private
   * @param {number} key
   * @returns {{x:number, z:number}}
   */
  _fromKey(key) {
    return {
      x: key % MapGrid.width,
      z: Math.floor(key / MapGrid.width)
    };
  }
}

/**
 * Единый экземпляр дорожной системы.
 */
export const TrafficSystem = new TrafficSystemClass();

export default TrafficSystem;