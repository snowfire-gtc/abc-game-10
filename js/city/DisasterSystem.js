// ============================================================
// БУКВОГРАД
// Модуль 31: катастрофы
// Файл: js/city/DisasterSystem.js
// ============================================================

import CONFIG, { getDifficulty } from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import MapGrid, { TILE_BASE } from "../world/MapGrid.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import HealthSystem from "./HealthSystem.js";

/**
 * Типы катастроф.
 */
export const DISASTER_TYPE = Object.freeze({
  FIRE: "fire",
  EPIDEMIC: "epidemic",
  METEOR: "meteor"
});

/**
 * Длительность отображения активной катастрофы.
 *
 * @type {number}
 */
const ACTIVE_DISASTER_DISPLAY_SECONDS = 10;

/**
 * Задержка перед падением метеорита после предупреждения.
 *
 * @type {number}
 */
const METEOR_WARNING_SECONDS = 3;

/**
 * DisasterSystem управляет катастрофами города.
 */
class DisasterSystemClass {
  constructor() {
    /**
     * Текущая сложность.
     *
     * @type {string}
     */
    this.difficultyId = "normal";

    /**
     * Активные катастрофы для интерфейса.
     *
     * @type {Array<object>}
     */
    this.activeDisasters = [];

    /**
     * Ожидающий метеорит.
     *
     * @type {object|null}
     */
    this.pendingMeteor = null;

    /**
     * Статистика катастроф.
     *
     * @type {object}
     */
    this.stats = {
      fires: 0,
      epidemics: 0,
      meteors: 0,
      buildingsDamaged: 0,
      roadsDamaged: 0,
      stopsDamaged: 0
    };

    /**
     * Счётчик идентификаторов.
     *
     * @private
     * @type {number}
     */
    this._idCounter = 0;

    this._bindEvents();
    this._registerSaveProvider();
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this._onDayChanged();
    });

    EventBus.on(EVENTS.GAME.DIFFICULTY_SELECTED, (payload) => {
      this.setDifficulty(payload && payload.difficulty);
    });

    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this._reset();
    });
  }

  /**
   * Регистрация в сохранениях.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "disasters",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 60 }
    );
  }

  /**
   * Сброс системы катастроф.
   *
   * @private
   */
  _reset() {
    this.activeDisasters = [];
    this.pendingMeteor = null;

    this.stats = {
      fires: 0,
      epidemics: 0,
      meteors: 0,
      buildingsDamaged: 0,
      roadsDamaged: 0,
      stopsDamaged: 0
    };
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление системы катастроф.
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

    this._updatePendingMeteor(simDelta);
    this._updateActiveDisasters(simDelta);
  }

  /**
   * Обновление ожидающего метеорита.
   *
   * @private
   * @param {number} simDelta
   */
  _updatePendingMeteor(simDelta) {
    if (!this.pendingMeteor) {
      return;
    }

    this.pendingMeteor.timer -= simDelta;

    if (this.pendingMeteor.timer <= 0) {
      const meteor = this.pendingMeteor;
      this.pendingMeteor = null;

      this._impactMeteor(meteor);
    }
  }

  /**
   * Обновление списка активных катастроф.
   *
   * @private
   * @param {number} simDelta
   */
  _updateActiveDisasters(simDelta) {
    if (!this.activeDisasters.length) {
      return;
    }

    for (const disaster of [...this.activeDisasters]) {
      disaster.timer -= simDelta;

      if (disaster.timer <= 0) {
        this.activeDisasters = this.activeDisasters.filter(
          (item) => item.id !== disaster.id
        );

        EventBus.emit(EVENTS.DISASTER.ENDED, {
          disasterId: disaster.id,
          type: disaster.type
        });
      }
    }
  }

  // ==========================================================
  // Случайный выбор катастрофы
  // ==========================================================

  /**
   * Обработчик смены дня.
   * Раз в сутки может произойти катастрофа.
   *
   * @private
   */
  _onDayChanged() {
    const difficulty = getDifficulty(this.difficultyId);

    const baseChance =
      CONFIG.DISASTERS.baseChancePerDay || 0.005;

    const multiplier =
      difficulty && Number.isFinite(difficulty.disasterRateMultiplier)
        ? difficulty.disasterRateMultiplier
        : 1;

    const chance = baseChance * multiplier;

    if (Math.random() < chance) {
      this.triggerRandomDisaster();
    }
  }

  /**
   * Запустить случайную катастрофу.
   *
   * @returns {string|null} тип катастрофы
   */
  triggerRandomDisaster() {
    const roll = Math.random();

    // Веса:
    // пожар - 50%,
    // эпидемия - 30%,
    // метеорит - 20%.
    if (roll < 0.5) {
      this.triggerFire();
      return DISASTER_TYPE.FIRE;
    }

    if (roll < 0.8) {
      this.triggerEpidemic();
      return DISASTER_TYPE.EPIDEMIC;
    }

    this.triggerMeteor();
    return DISASTER_TYPE.METEOR;
  }

  /**
   * Установить сложность.
   *
   * @param {string} difficultyId
   */
  setDifficulty(difficultyId) {
    if (!difficultyId) {
      this.difficultyId = "normal";
      return;
    }

    this.difficultyId = difficultyId;
  }

  // ==========================================================
  // Пожар
  // ==========================================================

  /**
   * Пожар сжигает здание.
   * Пострадавшее здание рисуется чёрным,
   * его можно снести или починить.
   *
   * @returns {boolean}
   */
  triggerFire() {
    const buildings = BuildingRegistry.getAllBuildings();

    const candidates = buildings.filter((building) => {
      return building.state === "normal";
    });

    if (!candidates.length) {
      return false;
    }

    const building =
      candidates[Math.floor(Math.random() * candidates.length)];

    BuildingRegistry.damageBuilding(building.id, {
      reason: "fire"
    });

    this.stats.fires += 1;
    this.stats.buildingsDamaged += 1;

    if (building.isStop) {
      this.stats.stopsDamaged += 1;

      EventBus.emit(EVENTS.DISASTER.STOP_DAMAGED, {
        stopId: building.id,
        type: building.type,
        routeIds: [...building.routeIds]
      });
    }

    const disaster = this._addActiveDisaster(
      DISASTER_TYPE.FIRE,
      `Пожар: ${building.label || building.type}`
    );

    EventBus.emit(EVENTS.DISASTER.FIRE_STARTED, {
      disasterId: disaster.id,
      buildingId: building.id,
      buildingType: building.type,
      x: building.x,
      z: building.z
    });

    EventBus.emit(EVENTS.DISASTER.BUILDING_DAMAGED, {
      buildingId: building.id,
      reason: "fire"
    });

    return true;
  }

  // ==========================================================
  // Эпидемия
  // ==========================================================

  /**
   * Эпидемия: много больных.
   *
   * @returns {number} количество заболевших
   */
  triggerEpidemic() {
    const victims = 4 + Math.floor(Math.random() * 5);

    const sickCount = HealthSystem.triggerEpidemic(victims);

    if (sickCount <= 0) {
      return 0;
    }

    this.stats.epidemics += 1;

    const disaster = this._addActiveDisaster(
      DISASTER_TYPE.EPIDEMIC,
      `Эпидемия: заболело ${sickCount}`
    );

    EventBus.emit(EVENTS.DISASTER.EPIDEMIC_STARTED, {
      disasterId: disaster.id,
      sickCount
    });

    return sickCount;
  }

  // ==========================================================
  // Метеорит
  // ==========================================================

  /**
   * Запустить падение метеорита.
   *
   * @returns {boolean}
   */
  triggerMeteor() {
    const impact = this._chooseMeteorImpactPoint();

    const radius =
      CONFIG.DISASTERS.types &&
      CONFIG.DISASTERS.types.meteor &&
      Number.isFinite(CONFIG.DISASTERS.types.meteor.radius)
        ? CONFIG.DISASTERS.types.meteor.radius
        : 6;

    this.pendingMeteor = {
      x: impact.x,
      z: impact.z,
      radius,
      timer: METEOR_WARNING_SECONDS
    };

    EventBus.emit(EVENTS.DISASTER.METEOR_WARNING, {
      x: impact.x,
      z: impact.z,
      radius,
      delay: METEOR_WARNING_SECONDS
    });

    return true;
  }

  /**
   * Выбрать точку падения метеорита.
   *
   * @private
   * @returns {{x:number, z:number}}
   */
  _chooseMeteorImpactPoint() {
    const centerX = Math.floor(MapGrid.width / 2);
    const centerZ = Math.floor(MapGrid.height / 2);

    // Метеорит может упасть недалеко от центра города,
    // но не обязательно в самую середину.
    const radius = 26;

    const dx = Math.floor((Math.random() * 2 - 1) * radius);
    const dz = Math.floor((Math.random() * 2 - 1) * radius);

    let x = centerX + dx;
    let z = centerZ + dz;

    x = Math.max(2, Math.min(MapGrid.width - 3, x));
    z = Math.max(2, Math.min(MapGrid.height - 3, z));

    return { x, z };
  }

  /**
   * Удар метеорита.
   * Уничтожает область в радиусе 6 клеток.
   *
   * @private
   * @param {object} meteor
   */
  _impactMeteor(meteor) {
    if (!meteor) {
      return;
    }

    const radius = meteor.radius || 6;

    let buildingsDamaged = 0;
    let roadsDamaged = 0;
    let stopsDamaged = 0;

    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const distance = Math.hypot(dx, dz);

        if (distance > radius) {
          continue;
        }

        const x = meteor.x + dx;
        const z = meteor.z + dz;

        if (!MapGrid.isInBounds(x, z)) {
          continue;
        }

        const result = this._destroyTileByMeteor(x, z);

        if (result.buildingDamaged) {
          buildingsDamaged += 1;
        }

        if (result.roadDamaged) {
          roadsDamaged += 1;
        }

        if (result.stopDamaged) {
          stopsDamaged += 1;
        }
      }
    }

    this.stats.meteors += 1;
    this.stats.buildingsDamaged += buildingsDamaged;
    this.stats.roadsDamaged += roadsDamaged;
    this.stats.stopsDamaged += stopsDamaged;

    const disaster = this._addActiveDisaster(
      DISASTER_TYPE.METEOR,
      `Метеорит уничтожил область (${meteor.x}, ${meteor.z})`
    );

    EventBus.emit(EVENTS.DISASTER.METEOR_IMPACT, {
      disasterId: disaster.id,
      x: meteor.x,
      z: meteor.z,
      radius,
      buildingsDamaged,
      roadsDamaged,
      stopsDamaged
    });

    EventBus.emit(EVENTS.DISASTER.AREA_DESTROYED, {
      disasterId: disaster.id,
      x: meteor.x,
      z: meteor.z,
      radius
    });
  }

  /**
   * Разрушить одну клетку метеоритом.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {{
   *   buildingDamaged:boolean,
   *   roadDamaged:boolean,
   *   stopDamaged:boolean
   * }}
   */
  _destroyTileByMeteor(x, z) {
    const result = {
      buildingDamaged: false,
      roadDamaged: false,
      stopDamaged: false
    };

    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return result;
    }

    // Если на клетке зарегистрированное здание или остановка,
    // переводим его в повреждённое состояние.
    if (tile.objectId) {
      const building = BuildingRegistry.getBuilding(tile.objectId);

      if (building) {
        BuildingRegistry.damageBuilding(building.id, {
          reason: "meteor"
        });

        result.buildingDamaged = true;

        if (building.isStop) {
          result.stopDamaged = true;

          EventBus.emit(EVENTS.DISASTER.STOP_DAMAGED, {
            stopId: building.id,
            type: building.type,
            routeIds: [...building.routeIds]
          });
        }

        return result;
      }

      // Если объект не зарегистрирован как здание,
      // например ель или служебный оверлей, очищаем клетку.
      MapGrid.removeObject(tile.objectId);
    }

    // Удаляем верхние объекты: переходы, светофоры, фонари и т.д.
    if (tile.overlay !== "none") {
      MapGrid.setOverlay(x, z, "none", {
        objectId: null,
        silent: true
      });
    }

    // Разрушаем дорожную инфраструктуру.
    if (
      tile.base === TILE_BASE.ROAD ||
      tile.base === TILE_BASE.ROAD_BRIDGE ||
      tile.base === TILE_BASE.SIDEWALK ||
      tile.base === TILE_BASE.PEDESTRIAN_BRIDGE ||
      tile.base === TILE_BASE.PARKING
    ) {
      MapGrid.setBase(x, z, TILE_BASE.GRASS, {
        silent: true
      });

      result.roadDamaged = true;

      EventBus.emit(EVENTS.DISASTER.ROAD_DAMAGED, {
        x,
        z,
        reason: "meteor"
      });
    }

    // Парк и декоративные покрытия также могут быть уничтожены.
    if (tile.base === TILE_BASE.PARK) {
      MapGrid.setBase(x, z, TILE_BASE.GRASS, {
        silent: true
      });
    }

    return result;
  }

  // ==========================================================
  // Активные катастрофы
  // ==========================================================

  /**
   * Добавить активную катастрофу.
   *
   * @private
   * @param {string} type
   * @param {string} message
   * @returns {object}
   */
  _addActiveDisaster(type, message) {
    this._idCounter += 1;

    const disaster = {
      id: `disaster_${this._idCounter}`,
      type,
      message,
      startedAt: Date.now(),
      timer: ACTIVE_DISASTER_DISPLAY_SECONDS
    };

    this.activeDisasters.push(disaster);

    EventBus.emit(EVENTS.DISASTER.STARTED, {
      disasterId: disaster.id,
      type,
      message
    });

    return disaster;
  }

  /**
   * Получить активные катастрофы.
   *
   * @returns {Array<object>}
   */
  getActiveDisasters() {
    return this.activeDisasters.map((disaster) => ({
      ...disaster
    }));
  }

  /**
   * Получить статистику катастроф.
   *
   * @returns {object}
   */
  getStats() {
    return {
      ...this.stats,
      activeCount: this.activeDisasters.length,
      meteorPending: Boolean(this.pendingMeteor)
    };
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация системы катастроф.
   *
   * @returns {object}
   */
  serialize() {
    return {
      difficultyId: this.difficultyId,
      stats: { ...this.stats }
    };
  }

  /**
   * Восстановление системы катастроф.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    if (typeof data.difficultyId === "string") {
      this.difficultyId = data.difficultyId;
    }

    if (data.stats) {
      this.stats = {
        fires: Number.isFinite(data.stats.fires)
          ? data.stats.fires
          : 0,
        epidemics: Number.isFinite(data.stats.epidemics)
          ? data.stats.epidemics
          : 0,
        meteors: Number.isFinite(data.stats.meteors)
          ? data.stats.meteors
          : 0,
        buildingsDamaged: Number.isFinite(data.stats.buildingsDamaged)
          ? data.stats.buildingsDamaged
          : 0,
        roadsDamaged: Number.isFinite(data.stats.roadsDamaged)
          ? data.stats.roadsDamaged
          : 0,
        stopsDamaged: Number.isFinite(data.stats.stopsDamaged)
          ? data.stats.stopsDamaged
          : 0
      };
    }

    this.activeDisasters = [];
    this.pendingMeteor = null;
  }
}

/**
 * Единый экземпляр системы катастроф.
 */
export const DisasterSystem = new DisasterSystemClass();

export default DisasterSystem;