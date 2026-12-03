// ============================================================
// БУКВОГРАД
// Модуль 24: транспортная система
// Файл: js/transport/TransportSystem.js
// ============================================================

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

import Vehicle, {
  VEHICLE_TYPE,
  VEHICLE_STATE
} from "./Vehicle.js";

import BuildingRegistry from "../buildings/BuildingRegistry.js";
import MapGrid from "../world/MapGrid.js";
import Pathfinding from "../world/Pathfinding.js";
import EconomySystem from "../economy/EconomySystem.js";

/**
 * Время стоянки транспорта на остановке.
 * Измеряется в секундах симуляции с учётом скорости игры.
 *
 * @type {number}
 */
const DEFAULT_DWELL_SECONDS = 2;

/**
 * TransportSystem управляет маршрутами и общественным транспортом.
 *
 * Транспорт курсирует по оптимальному зацикленному маршруту
 * между остановками, перевозя буквы по городу.
 * Игрок выбирает порядок остановок для каждого транспорта.
 */
class TransportSystemClass {
  constructor() {
    /**
     * Все маршруты.
     *
     * @type {Map<string, object>}
     */
    this.routes = new Map();

    /**
     * Буквы, ожидающие транспорт на остановках.
     * Ключ - stopId, значение - массив ожидающих.
     *
     * @type {Map<string, Array<object>>}
     */
    this.waitingByStop = new Map();

    /**
     * Информация о пассажирах в транспорте.
     * Ключ - letterId.
     *
     * @type {Map<string, object>}
     */
    this.passengerInfo = new Map();

    /**
     * Счётчик для генерации идентификаторов.
     *
     * @private
     * @type {number}
     */
    this._idCounter = 0;

    this._registerFactories();
    this._bindEvents();
    this._registerSaveProvider();
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Регистрация фабрики транспорта для сохранений.
   *
   * @private
   */
  _registerFactories() {
    EntityManager.registerFactory("vehicle", (data) => {
      return Vehicle.fromData(data);
    });
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, (summary) => {
      this._onWorldGenerated(summary);
    });

    EventBus.on(EVENTS.TRANSPORT.STOP_ARRIVED, (payload) => {
      this._onStopArrived(payload);
    });

    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this._onDayChanged();
    });
  }

  /**
   * Регистрация в системе сохранений.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "transport",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 80 }
    );
  }

  /**
   * Обработчик генерации мира.
   * Создаёт стартовый автобус и стартовый маршрут.
   *
   * @private
   * @param {object} summary
   */
 _onWorldGenerated(summary) {
    this.routes.clear();
    this.waitingByStop.clear();
    this.passengerInfo.clear();

    if (!summary || !Array.isArray(summary.busStops)) {
      return;
    }

    const stopIds = summary.busStops
      .map((stop) => stop.id)
      .filter((id) => Boolean(BuildingRegistry.getBuilding(id)));

    if (stopIds.length < 2) {
      return;
    }

    // Автобус выезжает из автобусного депо.
    const depots = BuildingRegistry.getBuildingsByType("busDepot");
    const depot = depots.length > 0 ? depots[0] : null;

    let spawn = depot ? this._findDepotSpawn(depot.id, "ground") : null;

    if (!spawn) {
      spawn = this._findStopVehicleSpawn(stopIds[0], "ground");
    }

    if (!spawn || !MapGrid.isDriveable(spawn.x, spawn.z)) {
      const fallback = this._findAnyDriveableNear(spawn || { x: 0, z: 0 });

      if (!fallback) {
        return;
      }

      spawn = fallback;
    }

    const bus = this._spawnVehicle(VEHICLE_TYPE.BUS, spawn.x, spawn.z);

    if (!bus) {
      return;
    }

    const route = this.createRoute(
      bus.id,
      stopIds,
      depot ? depot.id : null
    );

    route.currentStopIndex = 0;
    route.nextStopIndex = 0;
    route.dwellTimer = 0;

    bus.setState(VEHICLE_STATE.IDLE);
  }

  _findAnyDriveableNear(origin) {
    for (let radius = 1; radius <= 12; radius += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const x = origin.x + dx;
          const z = origin.z + dz;

          if (MapGrid.isDriveable(x, z)) {
            return { x, z };
          }
        }
      }
    }

    return null;
  }

  /**
   * Обработчик смены дня.
   * Сбрасывает дневную статистику пассажиров.
   *
   * @private
   */
  _onDayChanged() {
    for (const route of this.routes.values()) {
      route.passengersToday = 0;
    }
  }

  // ==========================================================
  // Покупка и продажа транспорта
  // ==========================================================

  /**
   * Купить автобус в автомобильном депо.
   *
   * @param {string} depotId
   * @returns {{vehicleId:string, routeId:string}|null}
   */
  buyBus(depotId) {
    const paid = EconomySystem.buyBus();

    if (!paid) {
      return null;
    }

    const spawn = this._findDepotSpawn(depotId, "ground");

    if (!spawn) {
      return null;
    }

    const vehicle = this._spawnVehicle(
      VEHICLE_TYPE.BUS,
      spawn.x,
      spawn.z
    );

    if (!vehicle) {
      return null;
    }

    const route = this.createRoute(vehicle.id, [], depotId);

    EventBus.emit(EVENTS.TRANSPORT.BUS_PURCHASED, {
      vehicleId: vehicle.id,
      routeId: route.id,
      depotId
    });

    return {
      vehicleId: vehicle.id,
      routeId: route.id
    };
  }

  /**
   * Купить речной трамвай в морском депо.
   *
   * @param {string} depotId
   * @returns {{vehicleId:string, routeId:string}|null}
   */
  buyRiverTram(depotId) {
    const paid = EconomySystem.buyRiverTram();

    if (!paid) {
      return null;
    }

    const spawn = this._findDepotSpawn(depotId, "water");

    if (!spawn) {
      return null;
    }

    const vehicle = this._spawnVehicle(
      VEHICLE_TYPE.RIVER_TRAM,
      spawn.x,
      spawn.z
    );

    if (!vehicle) {
      return null;
    }

    const route = this.createRoute(vehicle.id, [], depotId);

    EventBus.emit(EVENTS.TRANSPORT.RIVER_TRAM_PURCHASED, {
      vehicleId: vehicle.id,
      routeId: route.id,
      depotId
    });

    return {
      vehicleId: vehicle.id,
      routeId: route.id
    };
  }

  /**
   * Продать транспорт.
   *
   * @param {string} vehicleId
   * @returns {boolean}
   */
  sellVehicle(vehicleId) {
    const vehicle = EntityManager.getEntity(vehicleId);

    if (!vehicle) {
      return false;
    }

    const route = this.getRouteByVehicle(vehicleId);

    if (route) {
      this.routes.delete(route.id);

      EventBus.emit(EVENTS.ROUTE.REMOVED, {
        routeId: route.id,
        vehicleId
      });
    }

    // Удаляем информацию о пассажирах этого транспорта.
    for (const [letterId, info] of [...this.passengerInfo.entries()]) {
      if (info.vehicleId === vehicleId) {
        this.passengerInfo.delete(letterId);
      }
    }

    EntityManager.removeEntity(vehicleId);

    // Упрощённая компенсация при продаже.
    let refund = 0;

    if (vehicle.type === VEHICLE_TYPE.BUS) {
      refund = 20;
    }

    if (vehicle.type === VEHICLE_TYPE.RIVER_TRAM) {
      refund = 50;
    }

    if (refund > 0) {
      EconomySystem.addPlayerTokens(refund, {
        type: "transportSell",
        vehicleId
      });
    }

    EventBus.emit(EVENTS.ECONOMY.TRANSPORT_SOLD, {
      vehicleId,
      vehicleType: vehicle.type,
      refund
    });

    return true;
  }

  // ==========================================================
  // Создание и управление маршрутами
  // ==========================================================

  /**
   * Создать маршрут.
   *
   * @param {string} vehicleId
   * @param {Array<string>} stopIds
   * @param {string|null} depotId
   * @returns {object}
   */
  createRoute(vehicleId, stopIds = [], depotId = null) {
    const id = this._createId("route");

    const route = {
      id,
      vehicleId,
      depotId,
      stopIds: [...stopIds],
      currentStopIndex: 0,
      nextStopIndex: 0,
      dwellTimer: 0,
      passengersToday: 0,
      avgWaitSeconds: 0,
      waitSamples: 0,
      active: true
    };

    this.routes.set(id, route);

    const vehicle = EntityManager.getEntity(vehicleId);

    if (vehicle) {
      vehicle.routeId = id;
    }

    EventBus.emit(EVENTS.ROUTE.CREATED, {
      routeId: id,
      vehicleId,
      depotId,
      stopIds: [...stopIds]
    });

    return route;
  }

  /**
   * Получить маршрут по идентификатору.
   *
   * @param {string} routeId
   * @returns {object|null}
   */
  getRoute(routeId) {
    return this.routes.get(routeId) || null;
  }

  /**
   * Получить все маршруты.
   *
   * @returns {Array<object>}
   */
  getAllRoutes() {
    return [...this.routes.values()].map((route) => ({
      ...route,
      stopIds: [...route.stopIds]
    }));
  }

  /**
   * Получить маршрут транспорта.
   *
   * @param {string} vehicleId
   * @returns {object|null}
   */
  getRouteByVehicle(vehicleId) {
    for (const route of this.routes.values()) {
      if (route.vehicleId === vehicleId) {
        return route;
      }
    }

    return null;
  }

  /**
   * Получить маршруты депо.
   *
   * @param {string} depotId
   * @returns {Array<object>}
   */
  getRoutesByDepot(depotId) {
    return this.getAllRoutes().filter((route) => route.depotId === depotId);
  }

  /**
   * Добавить остановку в маршрут.
   *
   * @param {string} routeId
   * @param {string} stopId
   * @returns {boolean}
   */
  addStopToRoute(routeId, stopId) {
    const route = this.getRoute(routeId);

    if (!route) {
      return false;
    }

    const stop = BuildingRegistry.getBuilding(stopId);

    if (!stop || !stop.isStop) {
      return false;
    }

    if (route.stopIds.includes(stopId)) {
      return false;
    }

    route.stopIds.push(stopId);

    EventBus.emit(EVENTS.ROUTE.STOP_ADDED, {
      routeId,
      stopId,
      stopIds: [...route.stopIds]
    });

    EventBus.emit(EVENTS.ROUTE.UPDATED, {
      routeId,
      stopIds: [...route.stopIds]
    });

    return true;
  }

  /**
   * Удалить остановку из маршрута.
   *
   * @param {string} routeId
   * @param {string} stopId
   * @returns {boolean}
   */
  removeStopFromRoute(routeId, stopId) {
    const route = this.getRoute(routeId);

    if (!route) {
      return false;
    }

    const index = route.stopIds.indexOf(stopId);

    if (index === -1) {
      return false;
    }

    route.stopIds.splice(index, 1);

    // Корректируем индексы.
    if (route.stopIds.length === 0) {
      route.currentStopIndex = 0;
      route.nextStopIndex = 0;
    } else {
      route.currentStopIndex =
        route.currentStopIndex % route.stopIds.length;

      route.nextStopIndex =
        route.nextStopIndex % route.stopIds.length;
    }

    EventBus.emit(EVENTS.ROUTE.STOP_REMOVED, {
      routeId,
      stopId,
      stopIds: [...route.stopIds]
    });

    EventBus.emit(EVENTS.ROUTE.UPDATED, {
      routeId,
      stopIds: [...route.stopIds]
    });

    return true;
  }

  /**
   * Установить порядок остановок маршрута.
   *
   * @param {string} routeId
   * @param {Array<string>} orderedStopIds
   * @returns {boolean}
   */
  setStopOrder(routeId, orderedStopIds) {
    const route = this.getRoute(routeId);

    if (!route) {
      return false;
    }

    if (!Array.isArray(orderedStopIds)) {
      return false;
    }

    route.stopIds = orderedStopIds.filter((stopId) => {
      const stop = BuildingRegistry.getBuilding(stopId);
      return Boolean(stop && stop.isStop);
    });

    if (route.stopIds.length === 0) {
      route.currentStopIndex = 0;
      route.nextStopIndex = 0;
    } else {
      route.currentStopIndex =
        route.currentStopIndex % route.stopIds.length;

      route.nextStopIndex =
        route.nextStopIndex % route.stopIds.length;
    }

    EventBus.emit(EVENTS.ROUTE.STOP_ORDER_CHANGED, {
      routeId,
      stopIds: [...route.stopIds]
    });

    EventBus.emit(EVENTS.ROUTE.UPDATED, {
      routeId,
      stopIds: [...route.stopIds]
    });

    return true;
  }

  // ==========================================================
  // Ожидание пассажиров
  // ==========================================================

  /**
   * Добавить букву в очередь ожидания на остановке.
   *
   * @param {string} letterId
   * @param {string} stopId
   * @param {string|null} destinationStopId
   * @returns {boolean}
   */
  addWaitingLetter(letterId, stopId, destinationStopId = null) {
    if (!letterId || !stopId) {
      return false;
    }

    const stop = BuildingRegistry.getBuilding(stopId);

    if (!stop || !stop.isStop) {
      return false;
    }

    // Удаляем букву из других очередей, если она уже где-то ждёт.
    this.removeWaitingLetter(letterId);

    if (!this.waitingByStop.has(stopId)) {
      this.waitingByStop.set(stopId, []);
    }

    this.waitingByStop.get(stopId).push({
      letterId,
      destinationStopId,
      requestedAt: Date.now()
    });

    return true;
  }

  /**
   * Удалить букву из всех очередей ожидания.
   *
   * @param {string} letterId
   */
  removeWaitingLetter(letterId) {
    for (const [stopId, list] of this.waitingByStop.entries()) {
      const filtered = list.filter((entry) => entry.letterId !== letterId);

      this.waitingByStop.set(stopId, filtered);
    }
  }

  // ==========================================================
  // Обновление маршрутов
  // ==========================================================

  /**
   * Обновление транспортной системы.
   * Вызывается игровым циклом.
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

    for (const route of this.routes.values()) {
      if (!route.active) {
        continue;
      }

      const vehicle = EntityManager.getEntity(route.vehicleId);

      if (!vehicle) {
        continue;
      }

      // Стоянка на остановке.
      if (route.dwellTimer > 0) {
        route.dwellTimer -= simDelta;

        if (
          route.dwellTimer <= 0 &&
          vehicle.state === VEHICLE_STATE.BOARDING
        ) {
          vehicle.setState(VEHICLE_STATE.STOPPED);
        }

        continue;
      }

      // Если транспорт завершил посадку, но состояние осталось BOARDING.
      if (vehicle.state === VEHICLE_STATE.BOARDING) {
        vehicle.setState(VEHICLE_STATE.STOPPED);
      }

      // Отправка к следующей остановке.
      if (
        route.stopIds.length > 0 &&
        (vehicle.state === VEHICLE_STATE.STOPPED ||
          vehicle.state === VEHICLE_STATE.IDLE) &&
        (!vehicle.path || vehicle.path.length === 0)
      ) {
        this._dispatchToNextStop(route, vehicle);
      }
    }
  }

  /**
   * Отправить транспорт к следующей остановке маршрута.
   *
   * @private
   * @param {object} route
   * @param {object} vehicle
   */
  _dispatchToNextStop(route, vehicle) {
    if (!route.stopIds.length) {
      return;
    }

    const stopIndex = route.nextStopIndex % route.stopIds.length;
    const stopId = route.stopIds[stopIndex];

    const stop = BuildingRegistry.getBuilding(stopId);

    if (!stop) {
      route.nextStopIndex = (stopIndex + 1) % route.stopIds.length;
      return;
    }

    const arrivalTile = this._getStopArrivalTile(stop, vehicle.mode);

    if (!arrivalTile) {
      route.nextStopIndex = (stopIndex + 1) % route.stopIds.length;
      return;
    }

    let path = null;

    if (vehicle.mode === "water") {
      path = Pathfinding.findWaterPath(
        { x: vehicle.tileX, z: vehicle.tileZ },
        arrivalTile,
        {
          goalSearchRadius: 3
        }
      );
    } else {
      path = Pathfinding.findVehiclePath(
        { x: vehicle.tileX, z: vehicle.tileZ },
        arrivalTile,
        {
          vehicleId: vehicle.id,
          avoidVehicles: true,
          goalSearchRadius: 3
        }
      );
    }

    if (path && path.length > 0) {
      vehicle.setPath(path, {
        nextStopId: stopId
      });
    } else {
      // Если путь не найден, пробуем пропустить остановку.
      route.nextStopIndex = (stopIndex + 1) % route.stopIds.length;
    }
  }

  // ==========================================================
  // Прибытие на остановку, посадка и высадка
  // ==========================================================

  /**
   * Обработчик прибытия транспорта на остановку.
   *
   * @private
   * @param {object} payload
   */
  _onStopArrived(payload) {
    if (!payload || !payload.vehicleId) {
      return;
    }

    const route = this.getRouteByVehicle(payload.vehicleId);

    if (!route) {
      return;
    }

    const vehicle = EntityManager.getEntity(payload.vehicleId);

    if (!vehicle) {
      return;
    }

    const stopId = payload.stopId;
    const stopIndex = route.stopIds.indexOf(stopId);

    if (stopIndex !== -1) {
      route.currentStopIndex = stopIndex;
      route.nextStopIndex = (stopIndex + 1) % route.stopIds.length;
    }

    route.dwellTimer = DEFAULT_DWELL_SECONDS;

    vehicle.setState(VEHICLE_STATE.BOARDING);

    const stop = BuildingRegistry.getBuilding(stopId);

    const exitTile =
      this._getStopExitTile(stop, vehicle.mode) ||
      {
        x: vehicle.tileX,
        z: vehicle.tileZ
      };

    this._exitPassengersAtStop(vehicle, route, stopId, exitTile);
    this._boardWaitingLetters(vehicle, route, stopId);

    EventBus.emit(EVENTS.TRANSPORT.BOARDING_STARTED, {
      vehicleId: vehicle.id,
      stopId,
      routeId: route.id
    });
  }

  /**
   * Высадить пассажиров, чья цель - текущая остановка.
   *
   * @private
   * @param {object} vehicle
   * @param {object} route
   * @param {string} stopId
   * @param {{x:number, z:number}} exitTile
   */
  _exitPassengersAtStop(vehicle, route, stopId, exitTile) {
    const entries = [...this.passengerInfo.entries()];

    for (const [letterId, info] of entries) {
      if (info.vehicleId !== vehicle.id) {
        continue;
      }

      if (info.destinationStopId !== stopId) {
        continue;
      }

      vehicle.exitPassenger(letterId);
      this.passengerInfo.delete(letterId);

      const letter = EntityManager.getEntity(letterId);

      if (letter) {
        this._placeLetterAtTile(letter, exitTile);
      }
    }
  }

  /**
   * Посадить ожидающих пассажиров.
   *
   * @private
   * @param {object} vehicle
   * @param {object} route
   * @param {string} stopId
   */
  _boardWaitingLetters(vehicle, route, stopId) {
    const waiting = this.waitingByStop.get(stopId);

    if (!waiting || waiting.length === 0) {
      return;
    }

    const remaining = [];
    const currentTime = Date.now();

    for (const entry of waiting) {
      if (!vehicle.hasFreeCapacity()) {
        remaining.push(entry);
        continue;
      }

      const letter = EntityManager.getEntity(entry.letterId);

      if (!letter || letter.isStar || letter.state === "patient") {
        continue;
      }

      let destination = entry.destinationStopId;

      // Если цель не указана или не относится к маршруту,
      // выбираем следующую остановку.
      if (!destination || !route.stopIds.includes(destination)) {
        destination = route.stopIds[route.nextStopIndex] || null;
      }

      // Нельзя ехать на ту же остановку, где буква уже стоит.
      if (destination === stopId) {
        const nextIndex = (route.nextStopIndex + 1) % route.stopIds.length;
        destination = route.stopIds[nextIndex] || null;
      }

      if (!destination) {
        continue;
      }

      const boarded = vehicle.boardPassenger(entry.letterId);

      if (!boarded) {
        remaining.push(entry);
        continue;
      }

      this.passengerInfo.set(entry.letterId, {
        vehicleId: vehicle.id,
        routeId: route.id,
        destinationStopId: destination
      });

      route.passengersToday += 1;

      // Статистика ожидания.
      const waitSeconds = (currentTime - entry.requestedAt) / 1000;

      route.waitSamples += 1;

      route.avgWaitSeconds =
        route.avgWaitSeconds +
        (waitSeconds - route.avgWaitSeconds) / route.waitSamples;
    }

    this.waitingByStop.set(stopId, remaining);
  }

  /**
   * Поставить букву на клетку после высадки.
   *
   * @private
   * @param {object} letter
   * @param {{x:number, z:number}} tile
   */
  _placeLetterAtTile(letter, tile) {
    if (!letter || !tile) {
      return;
    }

    const world = MapGrid.tileToWorld(tile.x, tile.z);

    letter.tileX = tile.x;
    letter.tileZ = tile.z;
    letter.worldX = world.x;
    letter.worldZ = world.z;

    if (Array.isArray(letter.path)) {
      letter.path = [];
      letter.pathIndex = 0;
    }

    if (typeof letter.setState === "function") {
      letter.setState("idle");
    }

    EntityManager.setTilePosition(letter, tile.x, tile.z);
  }

  // ==========================================================
  // Статистика и данные для интерфейса
  // ==========================================================

  /**
   * Получить статистику маршрута.
   *
   * @param {string} routeId
   * @returns {object|null}
   */
  getRouteStats(routeId) {
    const route = this.getRoute(routeId);

    if (!route) {
      return null;
    }

    const vehicle = EntityManager.getEntity(route.vehicleId);

    return {
      routeId,
      vehicleId: route.vehicleId,
      passengersNow: vehicle ? vehicle.getPassengerCount() : 0,
      passengersToday: route.passengersToday,
      avgWaitSeconds: route.avgWaitSeconds,
      stopIds: [...route.stopIds],
      currentStopIndex: route.currentStopIndex,
      nextStopIndex: route.nextStopIndex
    };
  }

  /**
   * Получить панель депо.
   *
   * @param {string} depotId
   * @returns {object}
   */
  getDepotPanelState(depotId) {
    const routes = this.getRoutesByDepot(depotId);

    return {
      depotId,
      routes: routes.map((route) => {
        return this.getRouteStats(route.id);
      })
    };
  }

  // ==========================================================
  // Поиск точек появления и остановок
  // ==========================================================

  /**
   * Создать транспорт и добавить его в мир.
   *
   * @private
   * @param {string} vehicleType
   * @param {number} tileX
   * @param {number} tileZ
   * @returns {object|null}
   */
  _spawnVehicle(vehicleType, tileX, tileZ) {
    const vehicle = new Vehicle({
      vehicleType,
      tileX,
      tileZ
    });

    EntityManager.addEntity(vehicle);
    EntityManager.setTilePosition(vehicle, tileX, tileZ);

    return vehicle;
  }

  /**
   * Найти точку появления транспорта у депо.
   *
   * @private
   * @param {string} depotId
   * @param {string} mode - ground|water
   * @returns {{x:number, z:number}|null}
   */
  _findDepotSpawn(depotId, mode) {
    const depot = BuildingRegistry.getBuilding(depotId);

    if (!depot) {
      return null;
    }

    if (mode === "water") {
      return (
        this._findWaterTileNearBuilding(depot) ||
        this._findAdjacentTileByType(depot, "water") ||
        { x: depot.x, z: depot.z }
      );
    }

    return (
      this._findAdjacentDriveableAroundBuilding(depot) ||
      { x: depot.x, z: depot.z }
    );
  }

  /**
   * Найти точку появления транспорта у остановки.
   *
   * @private
   * @param {string} stopId
   * @param {string} mode
   * @returns {{x:number, z:number}|null}
   */
  _findStopVehicleSpawn(stopId, mode) {
    const stop = BuildingRegistry.getBuilding(stopId);

    if (!stop) {
      return null;
    }

    if (mode === "water") {
      return (
        this._findWaterTileNearBuilding(stop) ||
        { x: stop.x, z: stop.z }
      );
    }

    return (
      this._findAdjacentDriveableAroundBuilding(stop) ||
      { x: stop.x, z: stop.z }
    );
  }

  /**
   * Получить клетку, к которой транспорт должен подъехать у остановки.
   *
   * @private
   * @param {object} stop
   * @param {string} mode
   * @returns {{x:number, z:number}|null}
   */
  _getStopArrivalTile(stop, mode) {
    if (!stop) {
      return null;
    }

    if (mode === "water") {
      return this._findWaterTileNearBuilding(stop);
    }

    return this._findAdjacentDriveableAroundBuilding(stop);
  }

  /**
   * Получить клетку, на которую выходит пассажир.
   *
   * @private
   * @param {object} stop
   * @param {string} mode
   * @returns {{x:number, z:number}|null}
   */
  _getStopExitTile(stop, mode) {
    if (!stop) {
      return null;
    }

    if (mode === "water") {
      return (
        this._findAdjacentSidewalkAroundBuilding(stop) ||
        { x: stop.x, z: stop.z }
      );
    }

    return {
      x: stop.x,
      z: stop.z
    };
  }

  /**
   * Найти соседнюю проезжую клетку вокруг здания.
   *
   * @private
   * @param {object} building
   * @returns {{x:number, z:number}|null}
   */
  _findAdjacentDriveableAroundBuilding(building) {
    if (!building) {
      return null;
    }

    const candidates = [];

    for (let dz = -1; dz <= building.depth; dz += 1) {
      for (let dx = -1; dx <= building.width; dx += 1) {
        candidates.push({
          x: building.x + dx,
          z: building.z + dz
        });
      }
    }

    for (const candidate of candidates) {
      if (MapGrid.isDriveable(candidate.x, candidate.z)) {
        return candidate;
      }
    }

    return null;
  }

  /**
   * Найти соседний тротуар вокруг здания.
   *
   * @private
   * @param {object} building
   * @returns {{x:number, z:number}|null}
   */
  _findAdjacentSidewalkAroundBuilding(building) {
    if (!building) {
      return null;
    }

    if (MapGrid.isWalkable(building.x, building.z)) {
      return {
        x: building.x,
        z: building.z
      };
    }

    const candidates = [];

    for (let dz = -1; dz <= building.depth; dz += 1) {
      for (let dx = -1; dx <= building.width; dx += 1) {
        candidates.push({
          x: building.x + dx,
          z: building.z + dz
        });
      }
    }

    for (const candidate of candidates) {
      if (MapGrid.isWalkable(candidate.x, candidate.z)) {
        return candidate;
      }
    }

    return null;
  }

  /**
   * Найти водную клетку рядом со зданием или внутри его области.
   *
   * @private
   * @param {object} building
   * @returns {{x:number, z:number}|null}
   */
  _findWaterTileNearBuilding(building) {
    if (!building) {
      return null;
    }

    // Сначала проверяем клетки самого здания.
    for (let dz = 0; dz < building.depth; dz += 1) {
      for (let dx = 0; dx < building.width; dx += 1) {
        const x = building.x + dx;
        const z = building.z + dz;

        if (MapGrid.isWaterNavigable(x, z)) {
          return { x, z };
        }
      }
    }

    // Затем проверяем соседние клетки.
    for (let dz = -1; dz <= building.depth; dz += 1) {
      for (let dx = -1; dx <= building.width; dx += 1) {
        const x = building.x + dx;
        const z = building.z + dz;

        if (MapGrid.isWaterNavigable(x, z)) {
          return { x, z };
        }
      }
    }

    return null;
  }

  /**
   * Найти соседнюю клетку нужного типа вокруг здания.
   *
   * @private
   * @param {object} building
   * @param {"water"|"road"|"sidewalk"} type
   * @returns {{x:number, z:number}|null}
   */
  _findAdjacentTileByType(building, type) {
    if (!building) {
      return null;
    }

    for (let dz = -1; dz <= building.depth; dz += 1) {
      for (let dx = -1; dx <= building.width; dx += 1) {
        const x = building.x + dx;
        const z = building.z + dz;

        if (!MapGrid.isInBounds(x, z)) {
          continue;
        }

        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        if (type === "water" && tile.base === "water") {
          return { x, z };
        }

        if (type === "road" && tile.base === "road") {
          return { x, z };
        }

        if (type === "sidewalk" && tile.base === "sidewalk") {
          return { x, z };
        }
      }
    }

    return null;
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация транспортной системы.
   *
   * @returns {object}
   */
  serialize() {
    const routes = [];

    for (const route of this.routes.values()) {
      routes.push({
        ...route,
        stopIds: [...route.stopIds]
      });
    }

    return {
      routes
    };
  }

  /**
   * Восстановление транспортной системы.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data || !Array.isArray(data.routes)) {
      return;
    }

    this.routes.clear();
    this.waitingByStop.clear();
    this.passengerInfo.clear();

    for (const route of data.routes) {
      if (!route || !route.id) {
        continue;
      }

      this.routes.set(route.id, {
        id: route.id,
        vehicleId: route.vehicleId || null,
        depotId: route.depotId || null,
        stopIds: Array.isArray(route.stopIds)
          ? [...route.stopIds]
          : [],
        currentStopIndex: Number.isFinite(route.currentStopIndex)
          ? route.currentStopIndex
          : 0,
        nextStopIndex: Number.isFinite(route.nextStopIndex)
          ? route.nextStopIndex
          : 0,
        dwellTimer: Number.isFinite(route.dwellTimer)
          ? route.dwellTimer
          : 0,
        passengersToday: Number.isFinite(route.passengersToday)
          ? route.passengersToday
          : 0,
        avgWaitSeconds: Number.isFinite(route.avgWaitSeconds)
          ? route.avgWaitSeconds
          : 0,
        waitSamples: Number.isFinite(route.waitSamples)
          ? route.waitSamples
          : 0,
        active: route.active !== false
      });
    }
  }

  // ==========================================================
  // Вспомогательные методы
  // ==========================================================

  /**
   * Создать уникальный идентификатор.
   *
   * @private
   * @param {string} prefix
   * @returns {string}
   */
  _createId(prefix = "id") {
    this._idCounter += 1;

    return `${prefix}_${Date.now().toString(36)}_${this._idCounter}`;
  }
}

/**
 * Единый экземпляр транспортной системы.
 */
export const TransportSystem = new TransportSystemClass();

export default TransportSystem;