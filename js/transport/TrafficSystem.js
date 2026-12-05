// ============================================================
// БУКВОГРАД
// Дорожное движение: светофоры, перекрёстки, переходы, проезды
// Файл: js/transport/TrafficSystem.js
// ============================================================

import CONFIG from "../config.js";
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
 * Это не транспорт, но транспорту запрещено занимать клетку,
 * пока действует правило.
 */
const VIRTUAL_BLOCKER = Object.freeze({
  TRAFFIC_LIGHT: "traffic:light",
  CROSSWALK: "traffic:crosswalk",
  DRIVEWAY: "traffic:driveway",
  INTERSECTION: "traffic:intersection"
});

/**
 * Длительность фазы светофора в секундах симуляции.
 */
const TRAFFIC_LIGHT_PHASE_SECONDS = 6;

/**
 * Радиус действия уличного фонаря.
 */
const STREET_LAMP_RADIUS = 3;

/**
 * Ускорение движения под фонарём.
 */
const STREET_LAMP_SPEED_MULTIPLIER = 1.2;

/**
 * Сколько секунд транспорт может стоять, прежде чем
 * сторож разрешит ему проехать следующую клетку.
 */
const STUCK_LIMIT_SECONDS = 4;

/**
 * На сколько секунд выдаётся разрешение на проезд.
 */
const FORCE_PASS_SECONDS = 2.5;

/**
 * Пауза транспорта после ДТП.
 */
const ACCIDENT_HOLD_SECONDS = 2;

/**
 * Публикация события с защитой от отсутствующих имён.
 */
function emitSafe(name, payload) {
  if (typeof name !== "string" || name.length === 0) {
    return false;
  }

  EventBus.emit(name, payload);

  return true;
}

/**
 * TrafficSystem управляет дорожными правилами города.
 *
 * Проезд 1×1 — клетка гаражного выезда:
 * по нему автомобили и автобусы выезжают из гаражей и заезжают обратно,
 * но обязаны пропускать пешеходов. Буквы ходят по проезду как по тротуару.
 */
class TrafficSystemClass {
  constructor() {
    this.roadTiles = new Set();
    this.crosswalkTiles = new Set();
    this.drivewayTiles = new Set();
    this.trafficLightTiles = new Set();
    this.streetLampTiles = new Set();

    this.lightControllers = new Map();
    this.intersectionGroups = [];

    this._activeBlockers = new Set();
    this._yieldingVehicles = new Set();
    this._forcedTiles = new Set();
    this._stuckState = new Map();
    this._occupancy = new Map();

    this._rebuildScheduled = false;

    this._bindEvents();
    this._scanMap();
  }

  // ==========================================================
  // События карты
  // ==========================================================

  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, () => {
      this._scanMap();
    });

    EventBus.on(EVENTS.MAP.TILE_CHANGED, (payload) => {
      this._onTileChanged(payload);
    });

    EventBus.on(EVENTS.MAP.TERRAIN_CHANGED, () => {
      this._scheduleRebuild();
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

    if (EVENTS.SAVE && EVENTS.SAVE.LOAD_COMPLETED) {
      EventBus.on(EVENTS.SAVE.LOAD_COMPLETED, () => {
        this._scanMap();
      });
    }
  }

  _onTileChanged(payload) {
    if (!payload) {
      return;
    }

    const tile = payload.tile || MapGrid.getTile(payload.x, payload.z);

    if (!tile) {
      return;
    }

    this._updateTileInSets(tile.x, tile.z, tile);
    this._scheduleRebuild();
  }

  _scheduleRebuild() {
    this._rebuildScheduled = true;
  }

  // ==========================================================
  // Сканирование карты
  // ==========================================================

  _scanMap() {
    this.roadTiles.clear();
    this.crosswalkTiles.clear();
    this.drivewayTiles.clear();
    this.trafficLightTiles.clear();
    this.streetLampTiles.clear();
    this.lightControllers.clear();

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (tile) {
          this._updateTileInSets(x, z, tile);
        }
      }
    }

    this._rebuildIntersections();
  }

  _updateTileInSets(x, z, tile) {
    const key = this._key(x, z);

    this.roadTiles.delete(key);
    this.crosswalkTiles.delete(key);
    this.drivewayTiles.delete(key);
    this.trafficLightTiles.delete(key);
    this.streetLampTiles.delete(key);

    if (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) {
      this.roadTiles.add(key);
    }

    if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
      this.crosswalkTiles.add(key);
    }

    if (tile.overlay === TILE_OVERLAY.DRIVEWAY) {
      this.drivewayTiles.add(key);
    }

    if (tile.overlay === TILE_OVERLAY.TRAFFIC_LIGHT) {
      this.trafficLightTiles.add(key);

      if (!this.lightControllers.has(key)) {
        this.lightControllers.set(key, { x, z, phase: 0, timer: 0 });
      }
    } else {
      this.lightControllers.delete(key);
    }

    if (tile.overlay === TILE_OVERLAY.STREET_LAMP) {
      this.streetLampTiles.add(key);
    }
  }

  /**
   * Перекрёсток — связная группа клеток дороги,
   * у каждой из которых не меньше трёх дорожных соседей.
   */
  _rebuildIntersections() {
    this.intersectionGroups = [];

    const intersectionKeys = new Set();

    for (const key of this.roadTiles) {
      const { x, z } = this._fromKey(key);

      let roadNeighbors = 0;

      for (const neighbor of MapGrid.getNeighbors4(x, z)) {
        if (this.roadTiles.has(this._key(neighbor.x, neighbor.z))) {
          roadNeighbors += 1;
        }
      }

      if (roadNeighbors >= 3) {
        intersectionKeys.add(key);
      }
    }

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

        for (const neighbor of MapGrid.getNeighbors4(x, z)) {
          const neighborKey = this._key(neighbor.x, neighbor.z);

          if (intersectionKeys.has(neighborKey) && !visited.has(neighborKey)) {
            visited.add(neighborKey);
            queue.push(neighborKey);
          }
        }
      }

      const tiles = [...groupKeys].map((groupKey) => this._fromKey(groupKey));

      this.intersectionGroups.push({
        keys: groupKeys,
        tiles,
        hasTrafficLight: this._groupHasTrafficLight(tiles)
      });
    }

    this._rebuildScheduled = false;
  }

  _groupHasTrafficLight(tiles) {
    for (const tile of tiles) {
      if (this.trafficLightTiles.has(this._key(tile.x, tile.z))) {
        return true;
      }

      for (const neighbor of MapGrid.getNeighbors8(tile.x, tile.z)) {
        if (this.trafficLightTiles.has(this._key(neighbor.x, neighbor.z))) {
          return true;
        }
      }
    }

    return false;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  update(deltaSeconds, context) {
    const speed = TimeManager.getEffectiveSpeed();

    if (speed <= 0) {
      return;
    }

    const simDelta = Math.max(0, deltaSeconds || 0) * speed;

    if (this._rebuildScheduled) {
      this._scanMap();
    }

    this._buildOccupancy();

    this._clearVirtualBlockers();

    // Сторож идёт первым: он выдаёт разрешения на проезд,
    // которые последующие правила обязаны уважать.
    this._updateStuckWatchdog(simDelta);

    this._updateTrafficLights(simDelta);
    this._protectCrosswalks();
    this._protectDriveways();
    this._controlIntersections();
    this._updateVehiclesAfterAccidents(simDelta);
    this._detectAccidents();
  }

  /**
   *_own индекс занятости клеток: транспорт, буквы, кролики.
   */
  _buildOccupancy() {
    this._occupancy = new Map();

    const put = (x, z, kind, entity) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        return;
      }

      const key = this._key(x, z);

      let bucket = this._occupancy.get(key);

      if (!bucket) {
        bucket = { vehicles: [], pedestrians: [] };
        this._occupancy.set(key, bucket);
      }

      if (kind === "vehicle") {
        bucket.vehicles.push(entity);
      } else {
        bucket.pedestrians.push(entity);
      }
    };

    for (const vehicle of EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.VEHICLE)) {
      if (!vehicle || vehicle.active === false) {
        continue;
      }

      put(vehicle.tileX, vehicle.tileZ, "vehicle", vehicle);
    }

    for (const letter of EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER)) {
      if (!letter || letter.active === false || letter.isStar) {
        continue;
      }

      put(letter.tileX, letter.tileZ, "pedestrian", letter);
    }

    for (const rabbit of EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.RABBIT)) {
      if (!rabbit || rabbit.active === false) {
        continue;
      }

      put(rabbit.tileX, rabbit.tileZ, "pedestrian", rabbit);
    }
  }

  _bucketAt(x, z) {
    return this._occupancy.get(this._key(x, z)) || null;
  }

  _vehiclesAt(x, z) {
    const bucket = this._bucketAt(x, z);
    return bucket ? bucket.vehicles : [];
  }

  _hasPedestrian(x, z) {
    const bucket = this._bucketAt(x, z);
    return Boolean(bucket && bucket.pedestrians.length > 0);
  }

  _getVehicleNextTile(vehicle) {
    if (
      !vehicle ||
      !Array.isArray(vehicle.path) ||
      !Number.isInteger(vehicle.pathIndex) ||
      vehicle.pathIndex >= vehicle.path.length
    ) {
      return null;
    }

    const next = vehicle.path[vehicle.pathIndex];

    if (!next || !MapGrid.isInBounds(next.x, next.z)) {
      return null;
    }

    return next;
  }

  // ==========================================================
  // Сторож застрявшего транспорта
  // ==========================================================

  /**
   * Если транспорт стоит на одной клетке слишком долго,
   * он получает право проехать следующую клетку маршрута.
   * Это исключает вечные заторы на перекрёстках и проездах.
   */
  _updateStuckWatchdog(simDelta) {
    this._forcedTiles = new Set();

    const alive = new Set();

    for (const bucket of this._occupancy.values()) {
      for (const vehicle of bucket.vehicles) {
        alive.add(vehicle.id);

        let state = this._stuckState.get(vehicle.id);

        if (!state) {
          state = { key: null, timer: 0, force: 0 };
          this._stuckState.set(vehicle.id, state);
        }

        const key = `${vehicle.tileX},${vehicle.tileZ}`;

        if (state.key !== key) {
          state.key = key;
          state.timer = 0;
        }

        const next = this._getVehicleNextTile(vehicle);

        if (next) {
          state.timer += simDelta;
        } else {
          state.timer = 0;
        }

        if (state.force > 0) {
          state.force = Math.max(0, state.force - simDelta);
        }

        if (state.timer > STUCK_LIMIT_SECONDS) {
          state.force = FORCE_PASS_SECONDS;
          state.timer = 0;

          emitSafe(EVENTS.TRANSPORT.VEHICLE_UNBLOCKED, {
            vehicleId: vehicle.id,
            reason: "stuckWatchdog"
          });
        }

        if (state.force > 0 && next) {
          this._forcedTiles.add(this._key(next.x, next.z));
        }
      }
    }

    for (const id of [...this._stuckState.keys()]) {
      if (!alive.has(id)) {
        this._stuckState.delete(id);
      }
    }
  }

  // ==========================================================
  // Светофоры
  // ==========================================================

  _updateTrafficLights(simDelta) {
    for (const controller of this.lightControllers.values()) {
      controller.timer += simDelta;

      if (controller.timer >= TRAFFIC_LIGHT_PHASE_SECONDS) {
        controller.timer = 0;
        controller.phase = controller.phase === 0 ? 1 : 0;

        emitSafe(EVENTS.TRANSPORT.TRAFFIC_LIGHT_CHANGED, {
          x: controller.x,
          z: controller.z,
          phase: controller.phase
        });
      }

      this._applyTrafficLightBlockers(controller);
    }
  }

  _applyTrafficLightBlockers(controller) {
    const horizontal = this._getRoadTilesAround(controller.x, controller.z, "horizontal");
    const vertical = this._getRoadTilesAround(controller.x, controller.z, "vertical");

    if (controller.phase === 0) {
      for (const cell of vertical) {
        this._setVirtualBlocker(cell.x, cell.z, VIRTUAL_BLOCKER.TRAFFIC_LIGHT);
      }

      return;
    }

    for (const cell of horizontal) {
      this._setVirtualBlocker(cell.x, cell.z, VIRTUAL_BLOCKER.TRAFFIC_LIGHT);
    }
  }

  _getRoadTilesAround(x, z, direction) {
    const candidates =
      direction === "horizontal"
        ? [{ x: x - 1, z }, { x: x + 1, z }]
        : [{ x, z: z - 1 }, { x, z: z + 1 }];

    const result = [];

    for (const candidate of candidates) {
      if (this.roadTiles.has(this._key(candidate.x, candidate.z))) {
        result.push(candidate);
      }
    }

    return result;
  }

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

  _protectCrosswalks() {
    for (const key of this.crosswalkTiles) {
      const { x, z } = this._fromKey(key);

      if (this._hasPedestrian(x, z) || this._pedestrianApproaching(x, z)) {
        this._setVirtualBlocker(x, z, VIRTUAL_BLOCKER.CROSSWALK);
      }
    }
  }

  /**
   * Пешеход на соседней клетке, чей путь ведёт на эту клетку.
   */
  _pedestrianApproaching(x, z) {
    for (const neighbor of MapGrid.getNeighbors4(x, z)) {
      const bucket = this._bucketAt(neighbor.x, neighbor.z);

      if (!bucket) {
        continue;
      }

      for (const pedestrian of bucket.pedestrians) {
        if (!Array.isArray(pedestrian.path)) {
          continue;
        }

        const next = pedestrian.path[pedestrian.pathIndex];

        if (next && next.x === x && next.z === z) {
          return true;
        }
      }
    }

    return false;
  }

  // ==========================================================
  // Проезды: пешеход всегда главнее
  // ==========================================================

  /**
   * Проезд — клетка гаражного выезда 1×1.
   *
   * Транспорт не заходит на занятую пешеходом клетку,
   * а если уже стоит на проезде — не трогается,
   * пока буква не сойдёт.
   */
  _protectDriveways() {
    const stillYielding = new Set();

    for (const key of this.drivewayTiles) {
      const { x, z } = this._fromKey(key);

      if (!this._hasPedestrian(x, z)) {
        continue;
      }

      this._setVirtualBlocker(x, z, VIRTUAL_BLOCKER.DRIVEWAY);

      for (const vehicle of this._vehiclesAt(x, z)) {
        const next = this._getVehicleNextTile(vehicle);

        if (next) {
          this._setVirtualBlocker(next.x, next.z, VIRTUAL_BLOCKER.DRIVEWAY);
        }

        stillYielding.add(vehicle.id);

        if (!this._yieldingVehicles.has(vehicle.id)) {
          emitSafe(EVENTS.TRANSPORT.VEHICLE_WAITING, {
            vehicleId: vehicle.id,
            tileX: vehicle.tileX,
            tileZ: vehicle.tileZ,
            reason: "pedestrianOnDriveway"
          });
        }
      }
    }

    for (const vehicleId of this._yieldingVehicles) {
      if (!stillYielding.has(vehicleId)) {
        emitSafe(EVENTS.TRANSPORT.VEHICLE_UNBLOCKED, {
          vehicleId,
          reason: "drivewayClear"
        });
      }
    }

    this._yieldingVehicles = stillYielding;
  }

  // ==========================================================
  // Перекрёстки без светофоров
  // ==========================================================

  /**
   * Занятый перекрёсток закрывается для въезда,
   * но выезд уже находящегося внутри транспорта не блокируется.
   * Иначе двухполосный перекрёсток запирает сам себя.
   */
  _controlIntersections() {
    for (const group of this.intersectionGroups) {
      if (group.hasTrafficLight) {
        continue;
      }

      const inside = [];
      let anyMoving = false;

      for (const tile of group.tiles) {
        for (const vehicle of this._vehiclesAt(tile.x, tile.z)) {
          inside.push(vehicle);

          if (this._getVehicleNextTile(vehicle)) {
            anyMoving = true;
          }
        }
      }

      if (inside.length === 0) {
        continue;
      }

      // Припаркованный транспорт не запирает перекрёсток.
      if (!anyMoving) {
        continue;
      }

      const exitTiles = new Set();

      for (const vehicle of inside) {
        const next = this._getVehicleNextTile(vehicle);

        if (!next) {
          continue;
        }

        const nextKey = this._key(next.x, next.z);

        if (group.keys.has(nextKey)) {
          exitTiles.add(nextKey);
        }
      }

      for (const tile of group.tiles) {
        const tileKey = this._key(tile.x, tile.z);

        if (exitTiles.has(tileKey)) {
          continue;
        }

        const mapTile = MapGrid.getTile(tile.x, tile.z);

        if (!mapTile) {
          continue;
        }

        if (mapTile.vehicleId && !this._isVirtualBlocker(mapTile.vehicleId)) {
          continue;
        }

        this._setVirtualBlocker(tile.x, tile.z, VIRTUAL_BLOCKER.INTERSECTION);
      }
    }
  }

  // ==========================================================
  // ДТП
  // ==========================================================

  _detectAccidents() {
    for (const bucket of this._occupancy.values()) {
      if (!bucket.vehicles.length || !bucket.pedestrians.length) {
        continue;
      }

      for (const vehicle of bucket.vehicles) {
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

        if (
          tile.base !== TILE_BASE.ROAD &&
          tile.base !== TILE_BASE.ROAD_BRIDGE
        ) {
          continue;
        }

        // На переходе и на проезде пешеход всегда прав.
        if (
          tile.overlay === TILE_OVERLAY.CROSSWALK ||
          tile.overlay === TILE_OVERLAY.DRIVEWAY
        ) {
          continue;
        }

        const victims = [];

        for (const pedestrian of bucket.pedestrians) {
          if (pedestrian.isStar || pedestrian.state === "patient") {
            continue;
          }

          victims.push(pedestrian);
        }

        if (victims.length === 0) {
          continue;
        }

        this._registerAccident(vehicle, victims);
      }
    }
  }

  _registerAccident(vehicle, victims) {
    vehicle._trafficAccidentCooldown = 10;

    // Лечение пострадавших: 3 суток игрового времени.
    // Восстановление транспорта: 3 часа игрового времени.
    vehicle._accidentStartHours = this._currentGameHours();
    vehicle._trafficAccidentRecover = this._recoverSimSeconds();

    if (typeof vehicle.setState === "function") {
      vehicle.setState(VEHICLE_STATE.ACCIDENT);
    }

    for (const victim of victims) {
      if (typeof victim.hospitalize === "function") {
        victim.hospitalize(3, { reason: "accident" });
      } else {
        victim.state = "patient";
        victim.patientDaysLeft = 3;
      }

      emitSafe(EVENTS.HEALTH.AMBULANCE_CALLED, {
        victimId: victim.id,
        victimType: victim.type || "unknown",
        reason: "accident",
        tileX: vehicle.tileX,
        tileZ: vehicle.tileZ
      });
    }

    emitSafe(EVENTS.TRANSPORT.ACCIDENT_OCCURRED, {
      vehicleId: vehicle.id,
      vehicleType: vehicle.type,
      tileX: vehicle.tileX,
      tileZ: vehicle.tileZ,
      victimsCount: victims.length
    });
  }

  _updateVehiclesAfterAccidents(simDelta) {
    for (const bucket of this._occupancy.values()) {
      for (const vehicle of bucket.vehicles) {
        if (Number.isFinite(vehicle._trafficAccidentCooldown)) {
          vehicle._trafficAccidentCooldown = Math.max(
            0,
            vehicle._trafficAccidentCooldown - simDelta
          );
        }

        if (vehicle.state !== VEHICLE_STATE.ACCIDENT) {
          continue;
        }

        let recovered = false;

        const start = vehicle._accidentStartHours;
        const now = this._currentGameHours();

        if (start !== null && start !== undefined && now !== null) {
          recovered = now - start >= ACCIDENT_RECOVER_GAME_HOURS;
        } else {
          vehicle._trafficAccidentRecover =
            (vehicle._trafficAccidentRecover || 0) - simDelta;

          recovered = vehicle._trafficAccidentRecover <= 0;
        }

        if (!recovered) {
          continue;
        }

        vehicle._accidentStartHours = null;
        vehicle._trafficAccidentRecover = 0;

        if (typeof vehicle.setState === "function") {
          vehicle.setState(VEHICLE_STATE.STOPPED);
        }

        emitSafe(EVENTS.TRANSPORT.ACCIDENT_RESOLVED, {
          vehicleId: vehicle.id
        });
      }
    }
  }

  // ==========================================================
  // Фонари
  // ==========================================================
  
  const ACCIDENT_RECOVER_GAME_HOURS = 3;

  getSpeedModifierAt(x, z) {
    if (this.streetLampTiles.size === 0) {
      return 1;
    }

    for (const lampKey of this.streetLampTiles) {
      const lamp = this._fromKey(lampKey);

      if (
        Math.abs(lamp.x - x) <= STREET_LAMP_RADIUS &&
        Math.abs(lamp.z - z) <= STREET_LAMP_RADIUS
      ) {
        return STREET_LAMP_SPEED_MULTIPLIER;
      }
    }

    return 1;
  }

  // ==========================================================
  // Виртуальные блокировщики
  // ==========================================================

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

  _setVirtualBlocker(x, z, blockerId) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return;
    }

    const key = this._key(x, z);

    // Сторож разрешил этой клетке проезд.
    if (this._forcedTiles.has(key)) {
      return;
    }

    if (tile.vehicleId && !this._isVirtualBlocker(tile.vehicleId)) {
      return;
    }

    tile.vehicleId = blockerId;
    this._activeBlockers.add(key);
  }

  _isVirtualBlocker(value) {
    if (!value) {
      return false;
    }

    return String(value).startsWith("traffic:");
  }

  // ==========================================================
  // Сводка для интерфейса
  // ==========================================================

  getStats() {
    return {
      roadTiles: this.roadTiles.size,
      crosswalks: this.crosswalkTiles.size,
      driveways: this.drivewayTiles.size,
      trafficLights: this.trafficLightTiles.size,
      streetLamps: this.streetLampTiles.size,
      intersections: this.intersectionGroups.length,
      blockedTiles: this._activeBlockers.size,
      yieldingVehicles: this._yieldingVehicles.size
    };
  }

  // ==========================================================
  // Координаты
  // ==========================================================

  _key(x, z) {
    return z * MapGrid.width + x;
  }

  _fromKey(key) {
    return {
      x: key % MapGrid.width,
      z: Math.floor(key / MapGrid.width)
    };
  }
}

export const TrafficSystem = new TrafficSystemClass();

export default TrafficSystem;