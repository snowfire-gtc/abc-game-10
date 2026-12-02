// ============================================================
// БУКВОГРАД
// Модуль 30: здоровье и скорая помощь
// Файл: js/city/HealthSystem.js
// ============================================================

import CONFIG from "../config.js";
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
} from "../transport/Vehicle.js";

import BuildingRegistry from "../buildings/BuildingRegistry.js";
import MapGrid from "../world/MapGrid.js";
import Pathfinding from "../world/Pathfinding.js";

import { LETTER_STATE } from "../letters/Letter.js";

/**
 * Базовая вероятность случайной болезни одной буквы за игровой день.
 *
 * @type {number}
 */
const RANDOM_SICKNESS_CHANCE_PER_DAY = 0.02;

/**
 * Длительность лечения при обычной болезни.
 * По дизайн-документу: 2 суток.
 *
 * @type {number}
 */
const SICK_DAYS = 2;

/**
 * Длительность лечения после ДТП.
 * По дизайн-документу: 7 суток.
 *
 * @type {number}
 */
const ACCIDENT_DAYS = 7;

/**
 * Время погрузки пациента в скорую помощь.
 *
 * @type {number}
 */
const PICKUP_SECONDS = 1.2;

/**
 * Максимальное время миссии скорой помощи.
 *
 * @type {number}
 */
const AMBULANCE_MISSION_TIMEOUT = 90;

/**
 * HealthSystem управляет болезнями, скорой помощью и больницей.
 */
class HealthSystemClass {
  constructor() {
    /**
     * Активные миссии скорой помощи.
     * Ключ - victimId.
     *
     * @type {Map<string, object>}
     */
    this.missions = new Map();

    /**
     * Статистика здоровья.
     *
     * @type {object}
     */
    this.stats = {
      sickCount: 0,
      accidentCount: 0,
      epidemicCount: 0,
      missionsCompleted: 0
    };

    /**
     * Таймер для случайных болезней.
     *
     * @private
     * @type {number}
     */
    this._sicknessTimer = 5;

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
    EventBus.on(EVENTS.HEALTH.AMBULANCE_CALLED, (payload) => {
      this._onAmbulanceCalled(payload);
    });

    EventBus.on(EVENTS.LETTER.RECOVERED, (payload) => {
      this._onLetterRecovered(payload);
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
      "health",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 65 }
    );
  }

  /**
   * Сброс системы здоровья.
   *
   * @private
   */
  _reset() {
    // Удаляем все активные миссии скорой помощи.
    for (const mission of [...this.missions.values()]) {
      this._despawnAmbulance(mission);
    }

    this.missions.clear();

    this.stats = {
      sickCount: 0,
      accidentCount: 0,
      epidemicCount: 0,
      missionsCompleted: 0
    };

    this._sicknessTimer = 5;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление системы здоровья.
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

    this._updateRandomSickness(simDelta);
    this._updateAmbulanceMissions(simDelta);
  }

  /**
   * Случайные болезни.
   *
   * Если буква заболела, её забирает машина скорой помощи
   * в больницу на 2 суток.
   *
   * @private
   * @param {number} simDelta
   */
  _updateRandomSickness(simDelta) {
    this._sicknessTimer -= simDelta;

    if (this._sicknessTimer > 0) {
      return;
    }

    this._sicknessTimer = 1;

    const hospital = this._findHospital();

    // Если больницы нет, случайные болезни не запускаем,
    // чтобы не наказывать игрока до постройки больницы.
    if (!hospital) {
      return;
    }

    const daySeconds = CONFIG.TIME.realSecondsPerGameDay || 600;

    const chancePerSecond =
      RANDOM_SICKNESS_CHANCE_PER_DAY / daySeconds;

    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    for (const letter of letters) {
      if (!letter) {
        continue;
      }

      if (!letter.active) {
        continue;
      }

      if (letter.isStar) {
        continue;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        continue;
      }

      const roll = Math.random();

      if (roll < chancePerSecond * simDelta) {
        this.makeSick(letter.id);
        return;
      }
    }
  }

  // ==========================================================
  // Болезни
  // ==========================================================

  /**
   * Сделать букву больной.
   *
   * @param {string} letterId
   * @returns {boolean}
   */
  makeSick(letterId) {
    const letter = EntityManager.getEntity(letterId);

    if (!letter) {
      return false;
    }

    if (letter.isStar) {
      return false;
    }

    if (letter.state === LETTER_STATE.PATIENT) {
      return false;
    }

    if (typeof letter.hospitalize !== "function") {
      return false;
    }

    letter.hospitalize(SICK_DAYS, {
      reason: "sick"
    });

    this.stats.sickCount += 1;

    EventBus.emit(EVENTS.HEALTH.SICK_LETTER_FOUND, {
      letterId,
      char: letter.char || null,
      tileX: letter.tileX,
      tileZ: letter.tileZ
    });

    EventBus.emit(EVENTS.HEALTH.AMBULANCE_CALLED, {
      victimId: letterId,
      victimType: "letter",
      reason: "sick",
      tileX: letter.tileX,
      tileZ: letter.tileZ
    });

    return true;
  }

  /**
   * Запустить эпидемию.
   * Может вызываться системой катастроф.
   *
   * @param {number} maxVictims
   * @returns {number} количество заболевших
   */
  triggerEpidemic(maxVictims = 5) {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    const healthyLetters = letters.filter((letter) => {
      return (
        letter &&
        letter.active &&
        !letter.isStar &&
        letter.state !== LETTER_STATE.PATIENT
      );
    });

    let sickCount = 0;

    const limit = Math.max(
      0,
      Math.min(maxVictims, healthyLetters.length)
    );

    for (let i = 0; i < limit; i += 1) {
      const index = Math.floor(Math.random() * healthyLetters.length);
      const letter = healthyLetters.splice(index, 1)[0];

      if (!letter) {
        continue;
      }

      const sick = this.makeSick(letter.id);

      if (sick) {
        sickCount += 1;
      }
    }

    if (sickCount > 0) {
      this.stats.epidemicCount += 1;
    }

    return sickCount;
  }

  // ==========================================================
  // Скорая помощь
  // ==========================================================

  /**
   * Обработчик вызова скорой помощи.
   *
   * @private
   * @param {object} payload
   */
  _onAmbulanceCalled(payload) {
    if (!payload || !payload.victimId) {
      return;
    }

    if (this.missions.has(payload.victimId)) {
      return;
    }

    if (payload.reason === "accident") {
      this.stats.accidentCount += 1;
    }

    const hospital = this._findHospital();

    if (!hospital) {
      // Если больницы нет, пациент всё равно становится пациентом,
      // но полноценная миссия скорой помощи не создаётся.
      EventBus.emit(EVENTS.HEALTH.PATIENT_ADMITTED, {
        entityId: payload.victimId,
        entityType: payload.victimType || "unknown",
        reason: payload.reason || "unknown",
        noHospital: true
      });

      return;
    }

    const victim = EntityManager.getEntity(payload.victimId);

    const victimTile = {
      x: Number.isFinite(payload.tileX)
        ? payload.tileX
        : victim && Number.isFinite(victim.tileX)
          ? victim.tileX
          : Math.floor(MapGrid.width / 2),
      z: Number.isFinite(payload.tileZ)
        ? payload.tileZ
        : victim && Number.isFinite(victim.tileZ)
          ? victim.tileZ
          : Math.floor(MapGrid.height / 2)
    };

    const hospitalSpawn = this._findDriveableNearBuilding(hospital);

    if (!hospitalSpawn) {
      EventBus.emit(EVENTS.HEALTH.PATIENT_ADMITTED, {
        entityId: payload.victimId,
        entityType: payload.victimType || "unknown",
        reason: payload.reason || "unknown",
        noHospitalRoad: true
      });

      return;
    }

    const ambulance = this._spawnAmbulance(hospitalSpawn);

    if (!ambulance) {
      return;
    }

    const victimTarget = this._findDriveableNearTile(
      victimTile.x,
      victimTile.z
    );

    const hospitalTarget = hospitalSpawn;

    const mission = {
      victimId: payload.victimId,
      victimType: payload.victimType || "unknown",
      reason: payload.reason || "unknown",
      vehicleId: ambulance.id,
      hospitalId: hospital.id,
      victimTile,
      victimTarget,
      hospitalTarget,
      phase: victimTarget ? "toVictim" : "instant",
      timer: 0,
      timeout: AMBULANCE_MISSION_TIMEOUT
    };

    this.missions.set(payload.victimId, mission);

    if (mission.phase === "toVictim") {
      const path = Pathfinding.findVehiclePath(
        {
          x: ambulance.tileX,
          z: ambulance.tileZ
        },
        mission.victimTarget,
        {
          vehicleId: ambulance.id,
          avoidVehicles: true,
          goalSearchRadius: 3
        }
      );

      if (path && path.length > 0) {
        ambulance.setPath(path, {
          nextStopId: mission.victimId
        });
      } else {
        mission.phase = "instant";
      }
    }
  }

  /**
   * Обновление миссий скорой помощи.
   *
   * @private
   * @param {number} simDelta
   */
  _updateAmbulanceMissions(simDelta) {
    for (const mission of [...this.missions.values()]) {
      mission.timer += simDelta;

      const vehicle = EntityManager.getEntity(mission.vehicleId);
      const victim = EntityManager.getEntity(mission.victimId);

      // Если жертва исчезла или уже не пациент, завершаем миссию.
      if (!victim || victim.isStar) {
        this._despawnAmbulance(mission);
        continue;
      }

      if (
        victim.state !== LETTER_STATE.PATIENT &&
        victim.state !== "patient"
      ) {
        this._despawnAmbulance(mission);
        continue;
      }

      if (!vehicle) {
        this.missions.delete(mission.victimId);
        continue;
      }

      if (mission.timer > mission.timeout) {
        this._despawnAmbulance(mission);
        continue;
      }

      if (mission.phase === "instant") {
        this._completeMission(mission);
        continue;
      }

      if (mission.phase === "toVictim") {
        if (
          this._isVehicleNearTile(vehicle, mission.victimTarget, 2) ||
          (vehicle.state === VEHICLE_STATE.STOPPED &&
            (!vehicle.path || vehicle.path.length === 0))
        ) {
          mission.phase = "pickup";
          mission.timer = 0;

          EventBus.emit(EVENTS.HEALTH.AMBULANCE_ARRIVED, {
            victimId: mission.victimId,
            vehicleId: vehicle.id,
            tileX: vehicle.tileX,
            tileZ: vehicle.tileZ
          });
        }

        continue;
      }

      if (mission.phase === "pickup") {
        if (mission.timer >= PICKUP_SECONDS) {
          mission.phase = "toHospital";
          mission.timer = 0;

          const path = Pathfinding.findVehiclePath(
            {
              x: vehicle.tileX,
              z: vehicle.tileZ
            },
            mission.hospitalTarget,
            {
              vehicleId: vehicle.id,
              avoidVehicles: true,
              goalSearchRadius: 3
            }
          );

          if (path && path.length > 0) {
            vehicle.setPath(path, {
              nextStopId: mission.hospitalId
            });
          } else {
            this._completeMission(mission);
          }
        }

        continue;
      }

      if (mission.phase === "toHospital") {
        if (
          this._isVehicleNearTile(vehicle, mission.hospitalTarget, 2) ||
          (vehicle.state === VEHICLE_STATE.STOPPED &&
            (!vehicle.path || vehicle.path.length === 0))
        ) {
          this._completeMission(mission);
        }
      }
    }
  }

  /**
   * Завершить миссию скорой помощи.
   *
   * @private
   * @param {object} mission
   */
  _completeMission(mission) {
    const victim = EntityManager.getEntity(mission.victimId);

    if (victim && !victim.isStar) {
      const hospital = BuildingRegistry.getBuilding(mission.hospitalId);

      if (hospital) {
        const walkableTile =
          this._findWalkableNearBuilding(hospital) ||
          mission.hospitalTarget;

        if (walkableTile && victim.tileX !== -1) {
          this._placeEntityAtTile(victim, walkableTile);
        }
      }

      EventBus.emit(EVENTS.HEALTH.PATIENT_DELIVERED, {
        entityId: mission.victimId,
        entityType: mission.victimType,
        hospitalId: mission.hospitalId,
        reason: mission.reason
      });

      EventBus.emit(EVENTS.HEALTH.PATIENT_ADMITTED, {
        entityId: mission.victimId,
        entityType: mission.victimType,
        hospitalId: mission.hospitalId,
        reason: mission.reason
      });
    }

    this.stats.missionsCompleted += 1;

    this._despawnAmbulance(mission);
  }

  /**
   * Создать машину скорой помощи.
   *
   * @private
   * @param {{x:number, z:number}} spawnTile
   * @returns {object|null}
   */
  _spawnAmbulance(spawnTile) {
    if (!spawnTile) {
      return null;
    }

    const ambulance = new Vehicle({
      vehicleType: VEHICLE_TYPE.AMBULANCE,
      tileX: spawnTile.x,
      tileZ: spawnTile.z
    });

    EntityManager.addEntity(ambulance);
    EntityManager.setTilePosition(ambulance, spawnTile.x, spawnTile.z);

    EventBus.emit(EVENTS.TRANSPORT.AMBULANCE_SPAWNED, {
      vehicleId: ambulance.id,
      tileX: spawnTile.x,
      tileZ: spawnTile.z
    });

    return ambulance;
  }

  /**
   * Удалить машину скорой помощи.
   *
   * @private
   * @param {object} mission
   */
  _despawnAmbulance(mission) {
    if (!mission) {
      return;
    }

    if (mission.vehicleId) {
      EntityManager.removeEntity(mission.vehicleId);
    }

    this.missions.delete(mission.victimId);
  }

  // ==========================================================
  // Больница и поиск клеток
  // ==========================================================

  /**
   * Найти больницу.
   *
   * @private
   * @returns {object|null}
   */
  _findHospital() {
    const hospitals = BuildingRegistry.getBuildingsByType("hospital");

    for (const hospital of hospitals) {
      if (hospital.state === "normal") {
        return hospital;
      }
    }

    return null;
  }

  /**
   * Найти проезжую клетку рядом со зданием.
   *
   * @private
   * @param {object} building
   * @returns {{x:number, z:number}|null}
   */
  _findDriveableNearBuilding(building) {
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
   * Найти пешеходную клетку рядом со зданием.
   *
   * @private
   * @param {object} building
   * @returns {{x:number, z:number}|null}
   */
  _findWalkableNearBuilding(building) {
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
   * Найти проезжую клетку рядом с тайлом.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {{x:number, z:number}|null}
   */
  _findDriveableNearTile(x, z) {
    if (MapGrid.isDriveable(x, z)) {
      return { x, z };
    }

    const neighbors = MapGrid.getNeighbors8(x, z);

    for (const neighbor of neighbors) {
      if (MapGrid.isDriveable(neighbor.x, neighbor.z)) {
        return neighbor;
      }
    }

    // Небольшой расширенный поиск.
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const nx = x + dx;
        const nz = z + dz;

        if (!MapGrid.isInBounds(nx, nz)) {
          continue;
        }

        if (MapGrid.isDriveable(nx, nz)) {
          return { x: nx, z: nz };
        }
      }
    }

    return null;
  }

  /**
   * Проверить, находится ли транспорт рядом с тайлом.
   *
   * @private
   * @param {object} vehicle
   * @param {{x:number, z:number}} tile
   * @param {number} radius
   * @returns {boolean}
   */
  _isVehicleNearTile(vehicle, tile, radius = 2) {
    if (!vehicle || !tile) {
      return false;
    }

    const dx = Math.abs(vehicle.tileX - tile.x);
    const dz = Math.abs(vehicle.tileZ - tile.z);

    return dx <= radius && dz <= radius;
  }

  /**
   * Поставить сущность на тайл.
   *
   * @private
   * @param {object} entity
   * @param {{x:number, z:number}} tile
   */
  _placeEntityAtTile(entity, tile) {
    if (!entity || !tile) {
      return;
    }

    if (!MapGrid.isInBounds(tile.x, tile.z)) {
      return;
    }

    const world = MapGrid.tileToWorld(tile.x, tile.z);

    entity.tileX = tile.x;
    entity.tileZ = tile.z;

    if ("worldX" in entity) {
      entity.worldX = world.x;
    }

    if ("worldZ" in entity) {
      entity.worldZ = world.z;
    }

    EntityManager.setTilePosition(entity, tile.x, tile.z);
  }

  // ==========================================================
  // События выздоровления
  // ==========================================================

  /**
   * Обработчик выздоровления буквы.
   *
   * @private
   * @param {object} payload
   */
  _onLetterRecovered(payload) {
    if (!payload || !payload.id) {
      return;
    }

    EventBus.emit(EVENTS.HEALTH.PATIENT_RELEASED, {
      entityId: payload.id,
      entityType: "letter"
    });
  }

  // ==========================================================
  // Запросы и статистика
  // ==========================================================

  /**
   * Получить количество текущих пациентов.
   *
   * @returns {number}
   */
  getPatientsCount() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    let count = 0;

    for (const letter of letters) {
      if (!letter) {
        continue;
      }

      if (letter.isStar) {
        continue;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        count += 1;
      }
    }

    return count;
  }

  /**
   * Получить статистику здоровья.
   *
   * @returns {object}
   */
  getStats() {
    return {
      ...this.stats,
      patientsNow: this.getPatientsCount(),
      missionsActive: this.missions.size
    };
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация системы здоровья.
   *
   * @returns {object}
   */
  serialize() {
    return {
      stats: { ...this.stats }
    };
  }

  /**
   * Восстановление системы здоровья.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    if (data.stats) {
      this.stats = {
        sickCount: Number.isFinite(data.stats.sickCount)
          ? data.stats.sickCount
          : 0,
        accidentCount: Number.isFinite(data.stats.accidentCount)
          ? data.stats.accidentCount
          : 0,
        epidemicCount: Number.isFinite(data.stats.epidemicCount)
          ? data.stats.epidemicCount
          : 0,
        missionsCompleted: Number.isFinite(data.stats.missionsCompleted)
          ? data.stats.missionsCompleted
          : 0
      };
    }

    this.missions.clear();
  }
}

/**
 * Единый экземпляр системы здоровья.
 */
export const HealthSystem = new HealthSystemClass();

export default HealthSystem;