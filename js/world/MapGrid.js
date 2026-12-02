// ============================================================
// БУКВОГРАД
// Модуль 12: игровая карта
// Файл: js/world/MapGrid.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

/**
 * Базовые типы клеток.
 */
export const TILE_BASE = Object.freeze({
  GRASS: "grass",
  WATER: "water",
  ROAD: "road",
  SIDEWALK: "sidewalk",
  PEDESTRIAN_BRIDGE: "pedestrianBridge",
  ROAD_BRIDGE: "roadBridge",
  BUILDING: "building",
  PARK: "park",
  PARKING: "parking"
});

/**
 * Верхние слои и объекты на клетках.
 */
export const TILE_OVERLAY = Object.freeze({
  NONE: "none",

  FIR: "fir",

  CROSSWALK: "crosswalk",
  TRAFFIC_LIGHT: "trafficLight",
  STREET_LAMP: "streetLamp",

  BUS_STOP: "busStop",
  DOCK_SIDE: "dockSide",
  DOCK_WATER: "dockWater",

  PRINT_STATION: "printStation",

  BUILDING_DOOR: "buildingDoor",
  BUILDING_GARAGE: "buildingGarage"
});

/**
 * Создать пустую клетку.
 *
 * @param {string} [base]
 * @returns {object}
 */
function createTile(base = TILE_BASE.GRASS) {
  return {
    base,
    overlay: TILE_OVERLAY.NONE,

    // Id объекта, который занимает клетку:
    // здание, остановка, станок и т.д.
    objectId: null,

    // Заблокирована ли клетка для обычного прохождения.
    // Например, здание или ель.
    blocked: false,

    // Динамическая занятость.
    // Важно: несколько букв могут находиться в одной клетке,
    // но две единицы транспорта не могут.
    vehicleId: null,
    letterCount: 0,
    rabbitCount: 0
  };
}

/**
 * MapGrid хранит логическую карту города.
 *
 * Координаты тайлов:
 * x: 0..width-1
 * z: 0..height-1
 *
 * Мировые координаты центрируются относительно нуля:
 * центр карты находится примерно в (0, 0).
 */
class MapGridClass {
  constructor(options = {}) {
    /**
     * Ширина карты в клетках.
     *
     * @type {number}
     */
    this.width = options.width ?? CONFIG.MAP.width;

    /**
     * Высота карты в клетках.
     *
     * @type {number}
     */
    this.height = options.height ?? CONFIG.MAP.height;

    /**
     * Размер одной клетки в мировых единицах.
     *
     * @type {number}
     */
    this.tileSize = options.tileSize ?? CONFIG.MAP.tileSize;

    /**
     * Плоский массив клеток.
     *
     * @type {Array<object>}
     */
    this.tiles = [];

    /**
     * Размещённые объекты с footprint.
     *
     * @type {Map<string, object>}
     */
    this.objects = new Map();

    this.reset();
  }

  /**
   * Полностью очистить карту и заполнить травой.
   */
  reset() {
    this.tiles = new Array(this.width * this.height);

    for (let i = 0; i < this.tiles.length; i += 1) {
      this.tiles[i] = createTile(TILE_BASE.GRASS);
    }

    this.objects.clear();
  }

  /**
   * Проверка, что координаты тайла находятся в пределах карты.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isInBounds(x, z) {
    return (
      Number.isInteger(x) &&
      Number.isInteger(z) &&
      x >= 0 &&
      x < this.width &&
      z >= 0 &&
      z < this.height
    );
  }

  /**
   * Получить индекс клетки в плоском массиве.
   *
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  getIndex(x, z) {
    return z * this.width + x;
  }

  /**
   * Получить клетку.
   *
   * @param {number} x
   * @param {number} z
   * @returns {object|null}
   */
  getTile(x, z) {
    if (!this.isInBounds(x, z)) {
      return null;
    }

    return this.tiles[this.getIndex(x, z)];
  }

  /**
   * Получить копию данных клетки.
   * Полезно для отладки и интерфейса.
   *
   * @param {number} x
   * @param {number} z
   * @returns {object|null}
   */
  getTileState(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return null;
    }

    return {
      x,
      z,
      base: tile.base,
      overlay: tile.overlay,
      objectId: tile.objectId,
      blocked: tile.blocked,
      vehicleId: tile.vehicleId,
      letterCount: tile.letterCount,
      rabbitCount: tile.rabbitCount,
      walkable: this.isWalkable(x, z),
      driveable: this.isDriveable(x, z),
      water: this.isWater(x, z),
      road: this.isRoad(x, z),
      sidewalk: this.isSidewalk(x, z)
    };
  }

  /**
   * Установить базовый тип клетки.
   *
   * @param {number} x
   * @param {number} z
   * @param {string} base
   * @param {{preserveOverlay?:boolean, silent?:boolean}} options
   * @returns {boolean}
   */
  setBase(x, z, base, options = {}) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    tile.base = base;

    if (!options.preserveOverlay) {
      tile.overlay = TILE_OVERLAY.NONE;
    }

    tile.blocked = this._isBaseBlocked(base);

    if (!options.silent) {
      EventBus.emit(EVENTS.MAP.TILE_CHANGED, {
        x,
        z,
        tile: this.getTileState(x, z)
      });
    }

    return true;
  }

  /**
   * Установить верхний слой клетки.
   *
   * @param {number} x
   * @param {number} z
   * @param {string} overlay
   * @param {{objectId?:string|null, silent?:boolean}} options
   * @returns {boolean}
   */
  setOverlay(x, z, overlay, options = {}) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    tile.overlay = overlay;

    if (Object.prototype.hasOwnProperty.call(options, "objectId")) {
      tile.objectId = options.objectId;
    }

    // Некоторые верхние объекты блокируют клетку.
    if (overlay === TILE_OVERLAY.FIR) {
      tile.blocked = true;
    } else if (tile.base !== TILE_BASE.BUILDING) {
      tile.blocked = this._isBaseBlocked(tile.base);
    }

    if (!options.silent) {
      EventBus.emit(EVENTS.MAP.TILE_CHANGED, {
        x,
        z,
        tile: this.getTileState(x, z)
      });
    }

    return true;
  }

  /**
   * Очистить клетку до травы.
   *
   * @param {number} x
   * @param {number} z
   */
  clearCell(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return;
    }

    tile.base = TILE_BASE.GRASS;
    tile.overlay = TILE_OVERLAY.NONE;
    tile.objectId = null;
    tile.blocked = false;

    EventBus.emit(EVENTS.MAP.TILE_CHANGED, {
      x,
      z,
      tile: this.getTileState(x, z)
    });
  }

  /**
   * Заполнить прямоугольную область базовым типом.
   *
   * @param {number} startX
   * @param {number} startZ
   * @param {number} width
   * @param {number} height
   * @param {string} base
   */
  fillRect(startX, startZ, width, height, base) {
    for (let z = startZ; z < startZ + height; z += 1) {
      for (let x = startX; x < startX + width; x += 1) {
        this.setBase(x, z, base, { silent: true });
      }
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
      startX,
      startZ,
      width,
      height,
      base
    });
  }

  // ==========================================================
  // Преобразование координат
  // ==========================================================

  /**
   * Тайл -> мировые координаты.
   * Возвращает центр клетки.
   *
   * @param {number} x
   * @param {number} z
   * @returns {{x:number, z:number}}
   */
  tileToWorld(x, z) {
    return {
      x: (x - this.width / 2 + 0.5) * this.tileSize,
      z: (z - this.height / 2 + 0.5) * this.tileSize
    };
  }

  /**
   * Мировые координаты -> тайл.
   *
   * @param {number} worldX
   * @param {number} worldZ
   * @returns {{x:number, z:number}}
   */
  worldToTile(worldX, worldZ) {
    return {
      x: Math.floor(worldX / this.tileSize + this.width / 2),
      z: Math.floor(worldZ / this.tileSize + this.height / 2)
    };
  }

  // ==========================================================
  // Проверки типов клеток
  // ==========================================================

  /**
   * Является ли клетка водой.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isWater(x, z) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.base === TILE_BASE.WATER);
  }

  /**
   * Является ли клетка дорогой.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isRoad(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    return (
      tile.base === TILE_BASE.ROAD ||
      tile.base === TILE_BASE.ROAD_BRIDGE
    );
  }

  /**
   * Является ли клетка тротуаром.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isSidewalk(x, z) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.base === TILE_BASE.SIDEWALK);
  }

  /**
   * Является ли клетка пешеходным переходом.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isCrosswalk(x, z) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.overlay === TILE_OVERLAY.CROSSWALK);
  }

  /**
   * Является ли клетка пешеходным мостом.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isPedestrianBridge(x, z) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.base === TILE_BASE.PEDESTRIAN_BRIDGE);
  }

  /**
   * Является ли клетка дорожным мостом.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isRoadBridge(x, z) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.base === TILE_BASE.ROAD_BRIDGE);
  }

  /**
   * Проходима ли клетка для букв по правилам.
   *
   * По дизайн-документу буквы могут ходить пешком только по:
   * - тротуарам;
   * - пешеходным переходам;
   * - пешеходным мостам.
   *
   * Парк также считается прогулочной зоной.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isWalkable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (tile.blocked) {
      return false;
    }

    if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
      return true;
    }

    switch (tile.base) {
      case TILE_BASE.SIDEWALK:
      case TILE_BASE.PEDESTRIAN_BRIDGE:
      case TILE_BASE.PARK:
        return true;

      default:
        return false;
    }
  }

  /**
   * Может ли клетка использоваться транспортом.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isDriveable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (tile.blocked) {
      return false;
    }

    switch (tile.base) {
      case TILE_BASE.ROAD:
      case TILE_BASE.ROAD_BRIDGE:
      case TILE_BASE.PARKING:
        return true;

      default:
        return false;
    }
  }

  /**
   * Может ли по воде двигаться речной трамвай.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isWaterNavigable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    // Речные трамваи проплывают под мостами.
    return tile.base === TILE_BASE.WATER;
  }

  /**
   * Может ли буква перебежать эту дорогу вне перехода.
   * Используется чертой "преступная" и отчаянными буквами.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  isJaywalkableRoad(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    return tile.base === TILE_BASE.ROAD;
  }

  /**
   * Соседние клетки по 4 направлениям.
   *
   * @param {number} x
   * @param {number} z
   * @returns {Array<{x:number, z:number}>}
   */
  getNeighbors4(x, z) {
    const result = [];

    const candidates = [
      { x: x + 1, z },
      { x: x - 1, z },
      { x, z: z + 1 },
      { x, z: z - 1 }
    ];

    for (const candidate of candidates) {
      if (this.isInBounds(candidate.x, candidate.z)) {
        result.push(candidate);
      }
    }

    return result;
  }

  /**
   * Соседние клетки по 8 направлениям.
   *
   * @param {number} x
   * @param {number} z
   * @returns {Array<{x:number, z:number}>}
   */
  getNeighbors8(x, z) {
    const result = [];

    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dz === 0) {
          continue;
        }

        const nx = x + dx;
        const nz = z + dz;

        if (this.isInBounds(nx, nz)) {
          result.push({ x: nx, z: nz });
        }
      }
    }

    return result;
  }

  // ==========================================================
  // Размещение объектов и зданий
  // ==========================================================

  /**
   * Проверить, можно ли разместить прямоугольный объект.
   *
   * @param {number} x
   * @param {number} z
   * @param {number} width
   * @param {number} depth
   * @param {{allowWater?:boolean}} options
   * @returns {boolean}
   */
  canPlaceFootprint(x, z, width, depth, options = {}) {
    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        const tx = x + dx;
        const tz = z + dz;

        const tile = this.getTile(tx, tz);

        if (!tile) {
          return false;
        }

        if (tile.objectId) {
          return false;
        }

        if (tile.blocked) {
          return false;
        }

        if (!options.allowWater && tile.base === TILE_BASE.WATER) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Разместить прямоугольный объект.
   *
   * @param {object} objectInfo
   * @param {number} objectInfo.x
   * @param {number} objectInfo.z
   * @param {number} objectInfo.width
   * @param {number} objectInfo.depth
   * @param {string} objectInfo.id
   * @param {string} [objectInfo.type]
   * @param {number} [objectInfo.rotation]
   * @param {boolean} [objectInfo.allowWater]
   * @returns {boolean}
   */
  placeObject(objectInfo) {
    if (!objectInfo || !objectInfo.id) {
      return false;
    }

    let { width, depth } = objectInfo;

    // Поворот на 90 градусов меняет ширину и глубину местами.
    if (objectInfo.rotation === 90 || objectInfo.rotation === 270) {
      [width, depth] = [depth, width];
    }

    const x = objectInfo.x;
    const z = objectInfo.z;

    if (!this.canPlaceFootprint(x, z, width, depth, {
      allowWater: Boolean(objectInfo.allowWater)
    })) {
      return false;
    }

    const record = {
      id: objectInfo.id,
      type: objectInfo.type || "object",
      x,
      z,
      width,
      depth,
      rotation: objectInfo.rotation || 0
    };

    this.objects.set(record.id, record);

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        const tx = x + dx;
        const tz = z + dz;

        const tile = this.getTile(tx, tz);

        if (!tile) {
          continue;
        }

        tile.base = TILE_BASE.BUILDING;
        tile.overlay = TILE_OVERLAY.NONE;
        tile.objectId = record.id;
        tile.blocked = true;
      }
    }

    EventBus.emit(EVENTS.MAP.TILE_BLOCKED, {
      objectId: record.id,
      x,
      z,
      width,
      depth
    });

    return true;
  }

  /**
   * Удалить объект и освободить его клетки.
   *
   * @param {string} objectId
   * @returns {boolean}
   */
  removeObject(objectId) {
    const record = this.objects.get(objectId);

    if (!record) {
      return false;
    }

    for (let dz = 0; dz < record.depth; dz += 1) {
      for (let dx = 0; dx < record.width; dx += 1) {
        const tx = record.x + dx;
        const tz = record.z + dz;

        const tile = this.getTile(tx, tz);

        if (!tile) {
          continue;
        }

        if (tile.objectId === objectId) {
          tile.base = TILE_BASE.GRASS;
          tile.overlay = TILE_OVERLAY.NONE;
          tile.objectId = null;
          tile.blocked = false;
        }
      }
    }

    this.objects.delete(objectId);

    EventBus.emit(EVENTS.MAP.TILE_FREED, {
      objectId,
      x: record.x,
      z: record.z,
      width: record.width,
      depth: record.depth
    });

    return true;
  }

  /**
   * Получить объект по id.
   *
   * @param {string} objectId
   * @returns {object|null}
   */
  getObject(objectId) {
    return this.objects.get(objectId) || null;
  }

  // ==========================================================
  // Динамическая занятость
  // ==========================================================

  /**
   * Может ли транспорт заехать на клетку.
   *
   * Две единицы транспорта не могут находиться в одной клетке.
   *
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  canVehicleEnter(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (!this.isDriveable(x, z)) {
      return false;
    }

    return tile.vehicleId === null;
  }

  /**
   * Зарезервировать клетку для транспорта.
   *
   * @param {number} x
   * @param {number} z
   * @param {string} vehicleId
   * @returns {boolean}
   */
  reserveVehicleCell(x, z, vehicleId) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (!this.canVehicleEnter(x, z)) {
      return false;
    }

    tile.vehicleId = vehicleId;

    EventBus.emit(EVENTS.MAP.CELL_OCCUPIED, {
      x,
      z,
      vehicleId
    });

    return true;
  }

  /**
   * Освободить клетку транспорта.
   *
   * @param {number} x
   * @param {number} z
   * @param {string} vehicleId
   * @returns {boolean}
   */
  releaseVehicleCell(x, z, vehicleId) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (tile.vehicleId !== vehicleId) {
      return false;
    }

    tile.vehicleId = null;

    EventBus.emit(EVENTS.MAP.CELL_FREED, {
      x,
      z,
      vehicleId
    });

    return true;
  }

  /**
   * Получить транспорт на клетке.
   *
   * @param {number} x
   * @param {number} z
   * @returns {string|null}
   */
  getVehicleAt(x, z) {
    const tile = this.getTile(x, z);
    return tile ? tile.vehicleId : null;
  }

  /**
   * Добавить букву на клетку.
   * Несколько букв могут находиться в одной клетке.
   *
   * @param {number} x
   * @param {number} z
   */
  addLetterAt(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return;
    }

    tile.letterCount += 1;
  }

  /**
   * Убрать букву с клетки.
   *
   * @param {number} x
   * @param {number} z
   */
  removeLetterAt(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return;
    }

    tile.letterCount = Math.max(0, tile.letterCount - 1);
  }

  /**
   * Получить количество букв на клетке.
   *
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  getLetterCountAt(x, z) {
    const tile = this.getTile(x, z);
    return tile ? tile.letterCount : 0;
  }

  /**
   * Добавить кролика на клетку.
   *
   * @param {number} x
   * @param {number} z
   */
  addRabbitAt(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return;
    }

    tile.rabbitCount += 1;
  }

  /**
   * Убрать кролика с клетки.
   *
   * @param {number} x
   * @param {number} z
   */
  removeRabbitAt(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return;
    }

    tile.rabbitCount = Math.max(0, tile.rabbitCount - 1);
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация карты.
   *
   * Сохраняем только отличающиеся от травы клетки,
   * чтобы не раздувать сохранение.
   *
   * @returns {object}
   */
  serialize() {
    const nonDefaultTiles = [];

    for (let z = 0; z < this.height; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const tile = this.getTile(x, z);

        if (!tile) {
          continue;
        }

        const isDefault =
          tile.base === TILE_BASE.GRASS &&
          tile.overlay === TILE_OVERLAY.NONE &&
          tile.objectId === null &&
          tile.blocked === false;

        if (!isDefault) {
          nonDefaultTiles.push({
            x,
            z,
            base: tile.base,
            overlay: tile.overlay,
            objectId: tile.objectId,
            blocked: tile.blocked
          });
        }
      }
    }

    return {
      width: this.width,
      height: this.height,
      tileSize: this.tileSize,
      tiles: nonDefaultTiles,
      objects: [...this.objects.values()]
    };
  }

  /**
   * Восстановление карты из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.width = data.width ?? CONFIG.MAP.width;
    this.height = data.height ?? CONFIG.MAP.height;
    this.tileSize = data.tileSize ?? CONFIG.MAP.tileSize;

    this.reset();

    if (Array.isArray(data.tiles)) {
      for (const item of data.tiles) {
        const tile = this.getTile(item.x, item.z);

        if (!tile) {
          continue;
        }

        tile.base = item.base ?? TILE_BASE.GRASS;
        tile.overlay = item.overlay ?? TILE_OVERLAY.NONE;
        tile.objectId = item.objectId ?? null;
        tile.blocked = Boolean(item.blocked);
      }
    }

    this.objects.clear();

    if (Array.isArray(data.objects)) {
      for (const objectInfo of data.objects) {
        if (objectInfo && objectInfo.id) {
          this.objects.set(objectInfo.id, objectInfo);
        }
      }
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
      restored: true
    });
  }

  // ==========================================================
  // Внутренние помощники
  // ==========================================================

  /**
   * Заблокирован ли базовый тип клетки сам по себе.
   *
   * @private
   * @param {string} base
   * @returns {boolean}
   */
  _isBaseBlocked(base) {
    switch (base) {
      case TILE_BASE.BUILDING:
        return true;

      case TILE_BASE.WATER:
        // Вода блокирует обычное пешеходное движение,
        // но не считается "зданием".
        return false;

      default:
        return false;
    }
  }
}

/**
 * Единый экземпляр карты.
 */
export const MapGrid = new MapGridClass();

export default MapGrid;