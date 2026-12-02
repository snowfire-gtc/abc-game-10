// ============================================================
// БУКВОГРАД
// Модуль 19: реестр зданий
// Файл: js/buildings/BuildingRegistry.js
// ============================================================

import CONFIG, { getTypographySize } from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid from "../world/MapGrid.js";

/**
 * Категории зданий.
 */
export const BUILDING_CATEGORY = Object.freeze({
  RESIDENTIAL: "residential",
  PRODUCTION: "production",
  CIVIC: "civic",
  TRANSPORT: "transport",
  DECORATION: "decoration",
  UNKNOWN: "unknown"
});

/**
 * Состояния зданий.
 *
 * По дизайн-документу пострадавшие здания рисуются чёрным,
 * их можно снести или починить.
 */
export const BUILDING_STATE = Object.freeze({
  NORMAL: "normal",
  DAMAGED: "damaged",
  DESTROYED: "destroyed"
});

/**
 * Определения типов зданий.
 *
 * Размеры и цены берутся из конфигурации,
 * чтобы баланс можно было менять в одном месте.
 */
const BUILDING_DEFS = {
  house: {
    label: "Жилой дом",
    category: BUILDING_CATEGORY.RESIDENTIAL,
    price: CONFIG.BUILDINGS.house.price,
    width: CONFIG.BUILDINGS.house.size[0],
    depth: CONFIG.BUILDINGS.house.size[1],
    floors: CONFIG.BUILDINGS.house.floors,
    residential: true,
    hasDoor: true,
    hasGarage: true
  },

  apartment: {
    label: "Многоэтажка",
    category: BUILDING_CATEGORY.RESIDENTIAL,
    price: CONFIG.BUILDINGS.apartment.price,
    width: CONFIG.BUILDINGS.apartment.size[0],
    depth: CONFIG.BUILDINGS.apartment.size[1],
    floors: CONFIG.BUILDINGS.apartment.floors,
    residential: true,
    hasDoor: true,
    hasGarage: true
  },

  typography: {
    label: "Типография",
    category: BUILDING_CATEGORY.PRODUCTION,
    price: CONFIG.BUILDINGS.typography.basePrice,
    dynamicSize: true,
    residential: false,
    hasDoor: true,
    hasGarage: false
  },

  mall: {
    label: "Торговый центр",
    category: BUILDING_CATEGORY.CIVIC,
    price: CONFIG.BUILDINGS.mall.price,
    width: CONFIG.BUILDINGS.mall.size[0],
    depth: CONFIG.BUILDINGS.mall.size[1],
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: false
  },

  zags: {
    label: "ЗАГС",
    category: BUILDING_CATEGORY.CIVIC,
    price: CONFIG.BUILDINGS.zags.price,
    width: 3,
    depth: 3,
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: false
  },

  hospital: {
    label: "Больница",
    category: BUILDING_CATEGORY.CIVIC,
    price: CONFIG.BUILDINGS.hospital.price,
    width: 4,
    depth: 4,
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: true
  },

  kindergarten: {
    label: "Детский сад",
    category: BUILDING_CATEGORY.CIVIC,
    price: CONFIG.BUILDINGS.kindergarten.price,
    width: 3,
    depth: 3,
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: false
  },

  school: {
    label: "Школа",
    category: BUILDING_CATEGORY.CIVIC,
    price: CONFIG.BUILDINGS.school.price,
    width: 4,
    depth: 3,
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: false
  },

  carDealer: {
    label: "Автосалон",
    category: BUILDING_CATEGORY.TRANSPORT,
    price: CONFIG.BUILDINGS.carDealer.price,
    width: CONFIG.BUILDINGS.carDealer.size[0],
    depth: CONFIG.BUILDINGS.carDealer.size[1],
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: true
  },

  busDepot: {
    label: "Автомобильное депо",
    category: BUILDING_CATEGORY.TRANSPORT,
    price: CONFIG.BUILDINGS.busDepot.price,
    width: CONFIG.BUILDINGS.busDepot.size[0],
    depth: CONFIG.BUILDINGS.busDepot.size[1],
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: true
  },

  seaDepot: {
    label: "Морское депо",
    category: BUILDING_CATEGORY.TRANSPORT,
    price: CONFIG.BUILDINGS.seaDepot.price,
    width: CONFIG.BUILDINGS.seaDepot.size[0],
    depth: CONFIG.BUILDINGS.seaDepot.size[1],
    floors: 1,
    residential: false,
    hasDoor: true,
    hasGarage: true
  },

  busStop: {
    label: "Автобусная остановка",
    category: BUILDING_CATEGORY.TRANSPORT,
    price: CONFIG.BUILDINGS.busStop.price,
    width: 1,
    depth: 1,
    floors: 0,
    residential: false,
    hasDoor: false,
    hasGarage: false,
    isStop: true
  },

  dock: {
    label: "Причал",
    category: BUILDING_CATEGORY.TRANSPORT,
    price: CONFIG.BUILDINGS.dock.price,
    width: CONFIG.BUILDINGS.dock.size[0],
    depth: CONFIG.BUILDINGS.dock.size[1],
    floors: 0,
    residential: false,
    hasDoor: false,
    hasGarage: false,
    isStop: true,
    allowWater: true
  },

  park: {
    label: "Парк",
    category: BUILDING_CATEGORY.DECORATION,
    price: CONFIG.BUILDINGS.park.price,
    width: CONFIG.BUILDINGS.park.size[0],
    depth: CONFIG.BUILDINGS.park.size[1],
    floors: 0,
    residential: false,
    hasDoor: false,
    hasGarage: false,
    walkableArea: true
  },

  fountain: {
    label: "Фонтан",
    category: BUILDING_CATEGORY.DECORATION,
    price: CONFIG.BUILDINGS.fountain.price,
    width: CONFIG.BUILDINGS.fountain.size[0],
    depth: CONFIG.BUILDINGS.fountain.size[1],
    floors: 0,
    residential: false,
    hasDoor: false,
    hasGarage: false
  },

  mayorStatue: {
    label: "Статуя мэра",
    category: BUILDING_CATEGORY.DECORATION,
    price: CONFIG.BUILDINGS.mayorStatue.price,
    width: CONFIG.BUILDINGS.mayorStatue.size[0],
    depth: CONFIG.BUILDINGS.mayorStatue.size[1],
    floors: 0,
    residential: false,
    hasDoor: false,
    hasGarage: false
  }
};

/**
 * Счётчик для генерации уникальных идентификаторов зданий.
 *
 * @type {number}
 */
let buildingIdCounter = 0;

/**
 * Сгенерировать уникальный идентификатор здания.
 *
 * @param {string} type
 * @returns {string}
 */
function generateBuildingId(type = "building") {
  buildingIdCounter += 1;
  return `${type}_${buildingIdCounter}`;
}

/**
 * BuildingRegistry хранит все здания города и их данные.
 */
class BuildingRegistryClass {
  constructor() {
    /**
     * Все здания по идентификатору.
     *
     * @type {Map<string, object>}
     */
    this.buildings = new Map();

    /**
     * Жилые слоты по идентификатору здания.
     *
     * @type {Map<string, Array<object>>}
     */
    this.slotsByBuilding = new Map();

    /**
     * Все жилые слоты города по идентификатору слота.
     *
     * @type {Map<string, object>}
     */
    this.slotsById = new Map();

    this._bindEvents();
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
  }

  /**
   * Очистить реестр.
   */
  clear() {
    this.buildings.clear();
    this.slotsByBuilding.clear();
    this.slotsById.clear();
  }

  /**
   * Обработчик генерации мира.
   * Регистрирует стартовые здания из сводки WorldGenerator.
   *
   * @param {object} summary
   */
  onWorldGenerated(summary) {
    this.clear();

    if (!summary || !summary.buildings) {
      return;
    }

    // Типография.
    if (summary.buildings.typography) {
      this.registerBuilding(summary.buildings.typography, {
        skipMapGrid: true
      });
    }

    // Жилые дома.
    if (Array.isArray(summary.buildings.houses)) {
      for (const house of summary.buildings.houses) {
        this.registerBuilding(house, {
          skipMapGrid: true
        });
      }
    }

    // Парк.
    if (summary.buildings.park) {
      this.registerBuilding(
        {
          ...summary.buildings.park,
          type: "park"
        },
        {
          skipMapGrid: true
        }
      );
    }

    // Автобусные остановки.
    if (Array.isArray(summary.busStops)) {
      for (const stop of summary.busStops) {
        this.registerBuilding(
          {
            id: stop.id,
            type: "busStop",
            x: stop.x,
            z: stop.z,
            width: 1,
            depth: 1,
            rotation: 0
          },
          {
            skipMapGrid: true
          }
        );
      }
    }
  }

  /**
   * Зарегистрировать здание.
   *
   * @param {object} record
   * @param {{skipMapGrid?:boolean}} options
   * @returns {object|null}
   */
  registerBuilding(record, options = {}) {
    if (!record || !record.type) {
      return null;
    }

    const def = BUILDING_DEFS[record.type];

    const building = {
      id: record.id || generateBuildingId(record.type),
      type: record.type,
      label: record.label || (def ? def.label : record.type),
      category: record.category || (def ? def.category : BUILDING_CATEGORY.UNKNOWN),

      x: record.x,
      z: record.z,
      width: record.width || (def ? def.width : 1),
      depth: record.depth || (def ? def.depth : 1),
      rotation: record.rotation || 0,

      level: Number.isFinite(record.level) ? record.level : 1,

      state: record.state || BUILDING_STATE.NORMAL,

      door: record.door || null,
      garage: record.garage || null,

      residential: Boolean(
        record.residential ?? (def ? def.residential : false)
      ),

      floors: Number.isFinite(record.floors)
        ? record.floors
        : def && def.floors
          ? def.floors
          : 0,

      isStop: Boolean(record.isStop ?? (def ? def.isStop : false)),

      routeIds: Array.isArray(record.routeIds)
        ? [...record.routeIds]
        : [],

      createdAt: Date.now()
    };

    // Если дверь и гараж не заданы, пытаемся вычислить их.
    if (!building.door || !building.garage) {
      this._computeEntrances(building);
    }

    this.buildings.set(building.id, building);

    // Создаём жилые слоты.
    if (building.residential && building.floors > 0) {
      this._createHousingSlots(building);
    }

    if (!options.skipMapGrid) {
      // Если здание размещается вручную, а не пришло из генератора мира,
      // можно дополнительно занять клетки на карте.
      // Для стартовых объектов это уже сделал WorldGenerator.
    }

    EventBus.emit(EVENTS.BUILDING.PLACED, {
      id: building.id,
      type: building.type,
      category: building.category,
      x: building.x,
      z: building.z
    });

    return building;
  }

  /**
   * Разместить новое здание вручную.
   *
   * @param {string} type
   * @param {number} x
   * @param {number} z
   * @param {{rotation?:number, level?:number}} options
   * @returns {object|null}
   */
  placeBuilding(type, x, z, options = {}) {
    const def = BUILDING_DEFS[type];

    if (!def) {
      console.warn(`[BuildingRegistry] Неизвестный тип здания: ${type}`);
      return null;
    }

    let width = def.width;
    let depth = def.depth;

    // Типография меняет длину от уровня.
    if (type === "typography") {
      const level = Number.isFinite(options.level) ? options.level : 1;
      const size = getTypographySize(level);

      width = size.width;
      depth = size.length;
    }

    const rotation = options.rotation || 0;

    let footprintWidth = width;
    let footprintDepth = depth;

    if (rotation === 90 || rotation === 270) {
      footprintWidth = depth;
      footprintDepth = width;
    }

    const canPlace = MapGrid.canPlaceFootprint(x, z, footprintWidth, footprintDepth, {
      allowWater: Boolean(def.allowWater)
    });

    if (!canPlace) {
      EventBus.emit(EVENTS.BUILD.OBJECT_FAILED, {
        type,
        x,
        z,
        reason: "invalidPlacement"
      });

      return null;
    }

    const id = generateBuildingId(type);

    const placed = MapGrid.placeObject({
      id,
      type,
      x,
      z,
      width,
      depth,
      rotation,
      allowWater: Boolean(def.allowWater)
    });

    if (!placed) {
      EventBus.emit(EVENTS.BUILD.OBJECT_FAILED, {
        type,
        x,
        z,
        reason: "mapGridRejected"
      });

      return null;
    }

    const building = this.registerBuilding(
      {
        id,
        type,
        x,
        z,
        width,
        depth,
        rotation,
        level: Number.isFinite(options.level) ? options.level : 1
      },
      {
        skipMapGrid: true
      }
    );

    EventBus.emit(EVENTS.BUILD.OBJECT_PLACED, {
      id,
      type,
      x,
      z
    });

    return building;
  }

  /**
   * Снести здание.
   *
   * @param {string} buildingId
   * @returns {boolean}
   */
  demolishBuilding(buildingId) {
    const building = this.getBuilding(buildingId);

    if (!building) {
      return false;
    }

    // Освобождаем жилые слоты.
    this._removeHousingSlots(buildingId);

    // Удаляем объект с карты.
    MapGrid.removeObject(buildingId);

    this.buildings.delete(buildingId);

    EventBus.emit(EVENTS.BUILDING.DEMOLISHED, {
      id: buildingId,
      type: building.type
    });

    return true;
  }

  /**
   * Повредить здание.
   *
   * @param {string} buildingId
   * @param {{reason?:string}} options
   * @returns {boolean}
   */
  damageBuilding(buildingId, options = {}) {
    const building = this.getBuilding(buildingId);

    if (!building) {
      return false;
    }

    building.state = BUILDING_STATE.DAMAGED;

    EventBus.emit(EVENTS.BUILDING.DAMAGED, {
      id: buildingId,
      type: building.type,
      reason: options.reason || "unknown"
    });

    return true;
  }

  /**
   * Починить здание.
   *
   * По дизайн-документу при восстановлении остановки
   * она возвращается во все маршруты, в которых была до происшествия.
   *
   * @param {string} buildingId
   * @returns {boolean}
   */
  repairBuilding(buildingId) {
    const building = this.getBuilding(buildingId);

    if (!building) {
      return false;
    }

    building.state = BUILDING_STATE.NORMAL;

    EventBus.emit(EVENTS.BUILDING.REPAIRED, {
      id: buildingId,
      type: building.type,
      isStop: building.isStop,
      routeIds: [...building.routeIds]
    });

    if (building.isStop) {
      EventBus.emit(EVENTS.ROUTE.STOP_REPAIRED, {
        stopId: buildingId,
        routeIds: [...building.routeIds]
      });

      EventBus.emit(EVENTS.ROUTE.STOP_RETURNED_TO_ROUTES, {
        stopId: buildingId,
        routeIds: [...building.routeIds]
      });
    }

    return true;
  }

  /**
   * Получить здание по идентификатору.
   *
   * @param {string} buildingId
   * @returns {object|null}
   */
  getBuilding(buildingId) {
    return this.buildings.get(buildingId) || null;
  }

  /**
   * Получить здание по клетке карты.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @returns {object|null}
   */
  getBuildingAt(tileX, tileZ) {
    const tile = MapGrid.getTile(tileX, tileZ);

    if (!tile || !tile.objectId) {
      return null;
    }

    return this.getBuilding(tile.objectId);
  }

  /**
   * Получить все здания.
   *
   * @returns {Array<object>}
   */
  getAllBuildings() {
    return [...this.buildings.values()];
  }

  /**
   * Получить здания по типу.
   *
   * @param {string} type
   * @returns {Array<object>}
   */
  getBuildingsByType(type) {
    const result = [];

    for (const building of this.buildings.values()) {
      if (building.type === type) {
        result.push(building);
      }
    }

    return result;
  }

  /**
   * Получить здания по категории.
   *
   * @param {string} category
   * @returns {Array<object>}
   */
  getBuildingsByCategory(category) {
    const result = [];

    for (const building of this.buildings.values()) {
      if (building.category === category) {
        result.push(building);
      }
    }

    return result;
  }

  /**
   * Получить все остановки.
   *
   * @returns {Array<object>}
   */
  getStops() {
    return this.getAllBuildings().filter((building) => building.isStop);
  }

  /**
   * Получить цель у двери здания.
   *
   * @param {string} buildingId
   * @returns {{x:number, z:number}|null}
   */
  getDoorTarget(buildingId) {
    const building = this.getBuilding(buildingId);

    if (!building || !building.door) {
      return null;
    }

    return {
      x: building.door.x,
      z: building.door.z
    };
  }

  /**
   * Получить цель у гаража здания.
   *
   * @param {string} buildingId
   * @returns {{x:number, z:number}|null}
   */
  getGarageTarget(buildingId) {
    const building = this.getBuilding(buildingId);

    if (!building || !building.garage) {
      return null;
    }

    return {
      x: building.garage.x,
      z: building.garage.z
    };
  }

  // ==========================================================
  // Жилые слоты
  // ==========================================================

  /**
   * Создать жилые слоты для здания.
   *
   * 1 клетка дома на каждом этаже = 1 жилой слот.
   *
   * @private
   * @param {object} building
   */
  _createHousingSlots(building) {
    const slots = [];

    const totalSlots =
      building.width * building.depth * building.floors;

    for (let i = 0; i < totalSlots; i += 1) {
      const slot = {
        id: `${building.id}_slot_${i + 1}`,
        buildingId: building.id,
        index: i + 1,
        occupiedBy: null,
        reservedBy: null
      };

      slots.push(slot);
      this.slotsById.set(slot.id, slot);
    }

    this.slotsByBuilding.set(building.id, slots);
  }

  /**
   * Удалить жилые слоты здания.
   *
   * @private
   * @param {string} buildingId
   */
  _removeHousingSlots(buildingId) {
    const slots = this.slotsByBuilding.get(buildingId);

    if (!slots) {
      return;
    }

    for (const slot of slots) {
      this.slotsById.delete(slot.id);
    }

    this.slotsByBuilding.delete(buildingId);
  }

  /**
   * Получить жилые слоты здания.
   *
   * @param {string} buildingId
   * @returns {Array<object>}
   */
  getHousingSlots(buildingId) {
    return this.slotsByBuilding.get(buildingId) || [];
  }

  /**
   * Получить свободный жилой слот в здании.
   *
   * @param {string} buildingId
   * @returns {object|null}
   */
  getFreeHousingSlot(buildingId) {
    const building = this.getBuilding(buildingId);

    if (!building || building.state !== BUILDING_STATE.NORMAL) {
      return null;
    }

    const slots = this.getHousingSlots(buildingId);

    for (const slot of slots) {
      if (!slot.occupiedBy && !slot.reservedBy) {
        return slot;
      }
    }

    return null;
  }

  /**
   * Получить любой свободный жилой слот в городе.
   *
   * @returns {object|null}
   */
  getAnyFreeHousingSlot() {
    for (const building of this.buildings.values()) {
      if (!building.residential) {
        continue;
      }

      if (building.state !== BUILDING_STATE.NORMAL) {
        continue;
      }

      const slot = this.getFreeHousingSlot(building.id);

      if (slot) {
        return slot;
      }
    }

    return null;
  }

  /**
   * Зарезервировать жилой слот.
   *
   * Используется при создании семьи и переезде.
   * Место резервируется и не может быть занято другой буквой.
   *
   * @param {string} buildingId
   * @param {string} entityId - id буквы или семьи
   * @returns {object|null}
   */
  reserveHousingSlot(buildingId, entityId) {
    const slot = this.getFreeHousingSlot(buildingId);

    if (!slot) {
      EventBus.emit(EVENTS.FAMILY.HOUSING_NOT_ENOUGH, {
        buildingId,
        entityId
      });

      return null;
    }

    slot.reservedBy = entityId;

    EventBus.emit(EVENTS.FAMILY.HOUSING_RESERVED, {
      slotId: slot.id,
      buildingId,
      entityId
    });

    return slot;
  }

  /**
   * Зарезервировать любой свободный жилой слот в городе.
   *
   * @param {string} entityId
   * @returns {object|null}
   */
  reserveAnyHousingSlot(entityId) {
    const slot = this.getAnyFreeHousingSlot();

    if (!slot) {
      EventBus.emit(EVENTS.FAMILY.HOUSING_NOT_ENOUGH, {
        buildingId: null,
        entityId
      });

      return null;
    }

    slot.reservedBy = entityId;

    EventBus.emit(EVENTS.FAMILY.HOUSING_RESERVED, {
      slotId: slot.id,
      buildingId: slot.buildingId,
      entityId
    });

    return slot;
  }

  /**
   * Занять жилой слот.
   *
   * @param {string} slotId
   * @param {string} entityId
   * @returns {boolean}
   */
  occupyHousingSlot(slotId, entityId) {
    const slot = this.slotsById.get(slotId);

    if (!slot) {
      return false;
    }

    if (slot.occupiedBy) {
      return false;
    }

    if (slot.reservedBy && slot.reservedBy !== entityId) {
      return false;
    }

    slot.occupiedBy = entityId;
    slot.reservedBy = null;

    return true;
  }

  /**
   * Освободить жилой слот.
   *
   * @param {string} slotId
   */
  releaseHousingSlot(slotId) {
    const slot = this.slotsById.get(slotId);

    if (!slot) {
      return;
    }

    const previousReservedBy = slot.reservedBy;
    const previousOccupiedBy = slot.occupiedBy;

    slot.occupiedBy = null;
    slot.reservedBy = null;

    EventBus.emit(EVENTS.FAMILY.HOUSING_RELEASED, {
      slotId,
      buildingId: slot.buildingId,
      previousOccupiedBy,
      previousReservedBy
    });
  }

  /**
   * Снять все резервации, сделанные сущностью.
   *
   * @param {string} entityId
   */
  releaseReservationsByEntity(entityId) {
    for (const slot of this.slotsById.values()) {
      if (slot.reservedBy === entityId) {
        slot.reservedBy = null;

        EventBus.emit(EVENTS.FAMILY.HOUSING_RELEASED, {
          slotId: slot.id,
          buildingId: slot.buildingId,
          previousReservedBy: entityId
        });
      }
    }
  }

  /**
   * Освободить все слоты, занятые сущностью.
   *
   * @param {string} entityId
   */
  releaseOccupiedByEntity(entityId) {
    for (const slot of this.slotsById.values()) {
      if (slot.occupiedBy === entityId) {
        slot.occupiedBy = null;

        EventBus.emit(EVENTS.FAMILY.HOUSING_RELEASED, {
          slotId: slot.id,
          buildingId: slot.buildingId,
          previousOccupiedBy: entityId
        });
      }
    }
  }

  /**
   * Получить общую жилую вместимость города.
   *
   * @returns {number}
   */
  getHousingCapacity() {
    let capacity = 0;

    for (const building of this.buildings.values()) {
      if (!building.residential) {
        continue;
      }

      if (building.state !== BUILDING_STATE.NORMAL) {
        continue;
      }

      const slots = this.getHousingSlots(building.id);
      capacity += slots.length;
    }

    return capacity;
  }

  /**
   * Получить статистику по жилью.
   *
   * @returns {{
   *   capacity:number,
   *   occupied:number,
   *   reserved:number,
   *   free:number
   * }}
   */
  getHousingStats() {
    const stats = {
      capacity: 0,
      occupied: 0,
      reserved: 0,
      free: 0
    };

    for (const slot of this.slotsById.values()) {
      const building = this.getBuilding(slot.buildingId);

      if (!building || building.state !== BUILDING_STATE.NORMAL) {
        continue;
      }

      stats.capacity += 1;

      if (slot.occupiedBy) {
        stats.occupied += 1;
      } else if (slot.reservedBy) {
        stats.reserved += 1;
      } else {
        stats.free += 1;
      }
    }

    return stats;
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация реестра зданий.
   *
   * @returns {object}
   */
  serialize() {
    const buildings = [];

    for (const building of this.buildings.values()) {
      buildings.push({
        ...building,
        routeIds: [...building.routeIds]
      });
    }

    const slots = [];

    for (const slot of this.slotsById.values()) {
      slots.push({
        ...slot
      });
    }

    return {
      buildings,
      slots
    };
  }

  /**
   * Восстановление реестра зданий из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.clear();

    if (Array.isArray(data.buildings)) {
      for (const item of data.buildings) {
        if (!item || !item.type) {
          continue;
        }

        const building = {
          ...item,
          routeIds: Array.isArray(item.routeIds)
            ? [...item.routeIds]
            : []
        };

        this.buildings.set(building.id, building);
      }
    }

    if (Array.isArray(data.slots)) {
      for (const slot of data.slots) {
        if (!slot || !slot.id || !slot.buildingId) {
          continue;
        }

        const restoredSlot = {
          ...slot
        };

        this.slotsById.set(restoredSlot.id, restoredSlot);

        if (!this.slotsByBuilding.has(restoredSlot.buildingId)) {
          this.slotsByBuilding.set(restoredSlot.buildingId, []);
        }

        this.slotsByBuilding.get(restoredSlot.buildingId).push(restoredSlot);
      }
    }
  }

  // ==========================================================
  // Внутренние помощники
  // ==========================================================

  /**
   * Вычислить положение двери и гаража.
   *
   * Дверь - выход пешком.
   * Гараж - выезд автомобиля.
   *
   * @private
   * @param {object} building
   */
  _computeEntrances(building) {
    const centerX = building.x + Math.floor(building.width / 2);
    const centerZ = building.z + Math.floor(building.depth / 2);

    // По умолчанию считаем, что дверь смотрит на юг,
    // а гараж - на север.
    building.door = {
      x: centerX,
      z: building.z + building.depth
    };

    building.garage = {
      x: centerX,
      z: building.z - 1
    };
  }
}

/**
 * Единый экземпляр реестра зданий.
 */
export const BuildingRegistry = new BuildingRegistryClass();

export default BuildingRegistry;