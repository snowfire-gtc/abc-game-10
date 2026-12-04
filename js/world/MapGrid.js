// ============================================================
// БУКВОГРАД
// Логическая карта мира 128×128
// Файл: js/world/MapGrid.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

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

export const TILE_OVERLAY = Object.freeze({
  NONE: "none",

  FIR: "fir",
  CROSSWALK: "crosswalk",
  TRAFFIC_LIGHT: "trafficLight",
  STREET_LAMP: "streetLamp",
  PRINT_STATION: "printStation",
  BUS_STOP: "busStop",
  DOCK_SIDE: "dockSide",
  DOCK_WATER: "dockWater",
  BUILDING_DOOR: "buildingDoor",
  BUILDING_GARAGE: "buildingGarage",

  DRIVEWAY: "driveway",

  BENCH: "bench",
  FOUNTAIN: "fountain"
});

/**
 * Направление движения автотранспорта на клетке перехода.
 *
 * "x" — транспорт едет вдоль оси X, полосы зебры вытянуты вдоль X.
 * "z" — транспорт едет вдоль оси Z, полосы зебры вытянуты вдоль Z.
 *
 * У проезда направления нет: транспорт едет по нему в любую сторону.
 */
export const CROSSWALK_AXIS = Object.freeze({
  X: "x",
  Z: "z"
});

/**
 * Насколько далеко просматриваем дорогу,
 * чтобы определить направление движения.
 */
const AXIS_SCAN_LIMIT = 10;

class MapGridClass {
  constructor() {
    this.width = CONFIG.MAP.width;
    this.height = CONFIG.MAP.height;
    this.tileSize = CONFIG.MAP.tileSize || 1;

    this.tiles = [];
    this.objects = new Map();
    this.crosswalks = new Set();

    this.reset();
  }

  // ==========================================================
  // Создание и сброс
  // ==========================================================

  reset() {
    this.tiles = new Array(this.width * this.height);
    this.objects.clear();
    this.crosswalks.clear();

    for (let z = 0; z < this.height; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        this.tiles[this._index(x, z)] = {
          x,
          z,
          base: TILE_BASE.GRASS,
          overlay: TILE_OVERLAY.NONE,
          objectId: null,
          blocked: false,
          vehicleId: null,
          letterCount: 0,
          rabbitCount: 0,
          crosswalkAxis: null
        };
      }
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "reset" });
  }

  _index(x, z) {
    return z * this.width + x;
  }

  isInBounds(x, z) {
    return x >= 0 && z >= 0 && x < this.width && z < this.height;
  }

  getTile(x, z) {
    if (!this.isInBounds(x, z)) {
      return null;
    }

    return this.tiles[this._index(x, z)] || null;
  }

  // ==========================================================
  // Координаты
  // ==========================================================

  tileToWorld(x, z) {
    return {
      x: (x + 0.5 - this.width / 2) * this.tileSize,
      z: (z + 0.5 - this.height / 2) * this.tileSize
    };
  }

  worldToTile(worldX, worldZ) {
    return {
      x: Math.floor(worldX / this.tileSize + this.width / 2),
      z: Math.floor(worldZ / this.tileSize + this.height / 2)
    };
  }

  getNeighbors4(x, z) {
    const result = [];

    const offsets = [
      { dx: 0, dz: -1 },
      { dx: 1, dz: 0 },
      { dx: 0, dz: 1 },
      { dx: -1, dz: 0 }
    ];

    for (const offset of offsets) {
      const nx = x + offset.dx;
      const nz = z + offset.dz;

      if (this.isInBounds(nx, nz)) {
        result.push({ x: nx, z: nz });
      }
    }

    return result;
  }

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
  // Изменение покрытий
  // ==========================================================

  setBase(x, z, base, options = {}) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    tile.base = base;

    if (!options.preserveOverlay) {
      this._detachOverlay(tile);
    }

    // Переход существует только на дороге.
    if (
      tile.overlay === TILE_OVERLAY.CROSSWALK &&
      base !== TILE_BASE.ROAD &&
      base !== TILE_BASE.ROAD_BRIDGE
    ) {
      this._detachOverlay(tile);
    }

    this._applyOverlayRules(tile, tile.overlay);

    if (base === TILE_BASE.WATER) {
      tile.vehicleId = null;
    }

    if (!options.silent) {
      EventBus.emit(EVENTS.MAP.TILE_CHANGED, { x, z, tile });
    }

    return true;
  }

  setOverlay(x, z, overlay, options = {}) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    this._detachOverlay(tile);

    tile.overlay = overlay;
    tile.objectId = options.objectId || null;

    if (overlay === TILE_OVERLAY.CROSSWALK) {
      this.crosswalks.add(this._index(x, z));

      // Ориентация выбирается автоматически по направлению дороги.
      tile.crosswalkAxis = this._computeCrosswalkAxis(x, z);
    }

    this._applyOverlayRules(tile, overlay);

    if (!options.silent) {
      EventBus.emit(EVENTS.MAP.TILE_CHANGED, { x, z, tile });
    }

    return true;
  }

  _detachOverlay(tile) {
    if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
      this.crosswalks.delete(this._index(tile.x, tile.z));
      tile.crosswalkAxis = null;
    }

    tile.overlay = TILE_OVERLAY.NONE;
    tile.objectId = null;
  }

  fillRect(x, z, width, depth, base, options = {}) {
    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        this.setBase(x + dx, z + dz, base, { ...options, silent: true });
      }
    }

    this.refreshCrosswalkOrientations({ silent: true });

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { x, z, width, depth, base });

    return true;
  }

  clearCell(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    this._detachOverlay(tile);

    tile.base = TILE_BASE.GRASS;
    tile.blocked = false;
    tile.vehicleId = null;

    EventBus.emit(EVENTS.MAP.TILE_CHANGED, { x, z, tile });

    return true;
  }

  _applyOverlayRules(tile, overlay) {
    switch (overlay) {
      case TILE_OVERLAY.FIR:
      case TILE_OVERLAY.FOUNTAIN:
        tile.blocked = true;
        break;

      case TILE_OVERLAY.DRIVEWAY:
      case TILE_OVERLAY.BENCH:
      case TILE_OVERLAY.CROSSWALK:
      case TILE_OVERLAY.PRINT_STATION:
      case TILE_OVERLAY.BUS_STOP:
      case TILE_OVERLAY.DOCK_SIDE:
      case TILE_OVERLAY.DOCK_WATER:
      case TILE_OVERLAY.STREET_LAMP:
      case TILE_OVERLAY.TRAFFIC_LIGHT:
      case TILE_OVERLAY.BUILDING_DOOR:
      case TILE_OVERLAY.BUILDING_GARAGE:
        tile.blocked = tile.base === TILE_BASE.BUILDING;
        break;

      default:
        tile.blocked = tile.base === TILE_BASE.BUILDING;
        break;
    }
  }

  // ==========================================================
  // Ориентация пешеходных переходов
  // ==========================================================

  /**
   * Направление движения определяется по самой длинной
   * непрерывной полосе дороги, проходящей через клетку.
   *
   * @param {number} x
   * @param {number} z
   * @returns {"x"|"z"}
   */
  _computeCrosswalkAxis(x, z) {
    let runX = 1;
    let runZ = 1;

    for (let i = 1; i <= AXIS_SCAN_LIMIT; i += 1) {
      if (this.isRoad(x - i, z)) {
        runX += 1;
      } else {
        break;
      }
    }

    for (let i = 1; i <= AXIS_SCAN_LIMIT; i += 1) {
      if (this.isRoad(x + i, z)) {
        runX += 1;
      } else {
        break;
      }
    }

    for (let i = 1; i <= AXIS_SCAN_LIMIT; i += 1) {
      if (this.isRoad(x, z - i)) {
        runZ += 1;
      } else {
        break;
      }
    }

    for (let i = 1; i <= AXIS_SCAN_LIMIT; i += 1) {
      if (this.isRoad(x, z + i)) {
        runZ += 1;
      } else {
        break;
      }
    }

    return runX >= runZ ? CROSSWALK_AXIS.X : CROSSWALK_AXIS.Z;
  }

  /**
   * Ориентация перехода для отрисовки полос зебры.
   *
   * @param {number} x
   * @param {number} z
   * @returns {"x"|"z"}
   */
  getCrosswalkAxis(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return CROSSWALK_AXIS.X;
    }

    if (tile.crosswalkAxis === CROSSWALK_AXIS.X || tile.crosswalkAxis === CROSSWALK_AXIS.Z) {
      return tile.crosswalkAxis;
    }

    return this._computeCrosswalkAxis(x, z);
  }

  /**
   * Пересчитать ориентацию всех переходов.
   * Вызывается после генерации мира и после любого строительства,
   * которое меняет дорожную сеть.
   *
   * @param {{silent?:boolean}} options
   * @returns {number} сколько переходов сменило ориентацию
   */
  refreshCrosswalkOrientations(options = {}) {
    let changed = 0;

    for (const index of this.crosswalks) {
      const tile = this.tiles[index];

      if (!tile) {
        continue;
      }

      const axis = this._computeCrosswalkAxis(tile.x, tile.z);

      if (tile.crosswalkAxis !== axis) {
        tile.crosswalkAxis = axis;
        changed += 1;
      }
    }

    if (changed > 0 && !options.silent) {
      EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
        reason: "crosswalkOrientation",
        changed
      });
    }

    return changed;
  }

  // ==========================================================
  // Предикаты покрытий
  // ==========================================================

  getBase(x, z) {
    const tile = this.getTile(x, z);
    return tile ? tile.base : null;
  }

  getOverlay(x, z) {
    const tile = this.getTile(x, z);
    return tile ? tile.overlay : null;
  }

  hasOverlay(x, z, overlay) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.overlay === overlay);
  }

  hasBase(x, z, base) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.base === base);
  }

  isGrass(x, z) {
    return this.hasBase(x, z, TILE_BASE.GRASS);
  }

  isWater(x, z) {
    return this.hasBase(x, z, TILE_BASE.WATER);
  }

  isRoad(x, z) {
    const tile = this.getTile(x, z);

    return Boolean(
      tile &&
      (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE)
    );
  }

  isSidewalk(x, z) {
    return this.hasBase(x, z, TILE_BASE.SIDEWALK);
  }

  isPark(x, z) {
    return this.hasBase(x, z, TILE_BASE.PARK);
  }

  isParking(x, z) {
    return this.hasBase(x, z, TILE_BASE.PARKING);
  }

  isBuilding(x, z) {
    return this.hasBase(x, z, TILE_BASE.BUILDING);
  }

  isPedestrianBridge(x, z) {
    return this.hasBase(x, z, TILE_BASE.PEDESTRIAN_BRIDGE);
  }

  isRoadBridge(x, z) {
    return this.hasBase(x, z, TILE_BASE.ROAD_BRIDGE);
  }

  isBlocked(x, z) {
    const tile = this.getTile(x, z);
    return Boolean(tile && tile.blocked);
  }

  isCrosswalk(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.CROSSWALK);
  }

  isDriveway(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.DRIVEWAY);
  }

  isBench(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.BENCH);
  }

  isFountain(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.FOUNTAIN);
  }

  isFir(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.FIR);
  }

  isPrintStation(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.PRINT_STATION);
  }

  isBusStop(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.BUS_STOP);
  }

  isDockSide(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.DOCK_SIDE);
  }

  isDockWater(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.DOCK_WATER);
  }

  isDock(x, z) {
    return this.isDockSide(x, z) || this.isDockWater(x, z);
  }

  isTrafficLight(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.TRAFFIC_LIGHT);
  }

  isStreetLamp(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.STREET_LAMP);
  }

  isBuildingDoor(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.BUILDING_DOOR);
  }

  isBuildingGarage(x, z) {
    return this.hasOverlay(x, z, TILE_OVERLAY.BUILDING_GARAGE);
  }

  // ==========================================================
  // Проходимость
  // ==========================================================

  isWalkable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile || tile.blocked) {
      return false;
    }

    if (tile.overlay === TILE_OVERLAY.FOUNTAIN) {
      return false;
    }

    if (
      tile.overlay === TILE_OVERLAY.CROSSWALK ||
      tile.overlay === TILE_OVERLAY.DRIVEWAY
    ) {
      return true;
    }

    return (
      tile.base === TILE_BASE.SIDEWALK ||
      tile.base === TILE_BASE.PEDESTRIAN_BRIDGE ||
      tile.base === TILE_BASE.PARK
    );
  }

  /**
   * Проезд не имеет направления: транспорт едет в любую сторону.
   */
  isDriveable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile || tile.blocked) {
      return false;
    }

    if (tile.base === TILE_BASE.WATER || tile.base === TILE_BASE.BUILDING) {
      return false;
    }

    if (tile.overlay === TILE_OVERLAY.DRIVEWAY) {
      return true;
    }

    return (
      tile.base === TILE_BASE.ROAD ||
      tile.base === TILE_BASE.ROAD_BRIDGE ||
      tile.base === TILE_BASE.PARKING
    );
  }

  isWaterNavigable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    return (
      tile.base === TILE_BASE.WATER ||
      tile.overlay === TILE_OVERLAY.DOCK_WATER
    );
  }

  // ==========================================================
  // Размещение объектов
  // ==========================================================

  canPlaceFootprint(x, z, width, depth, options = {}) {
    const allowWater = Boolean(options.allowWater);

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        const tile = this.getTile(x + dx, z + dz);

        if (!tile) {
          return false;
        }

        if (tile.objectId || tile.blocked) {
          return false;
        }

        if (tile.base === TILE_BASE.BUILDING) {
          return false;
        }

        if (!allowWater && tile.base === TILE_BASE.WATER) {
          return false;
        }
      }
    }

    return true;
  }

  placeObject(info) {
    if (!info || !info.id) {
      return false;
    }

    const width = info.width || 1;
    const depth = info.depth || 1;

    if (
      !this.canPlaceFootprint(info.x, info.z, width, depth, {
        allowWater: Boolean(info.allowWater)
      })
    ) {
      return false;
    }

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        const tile = this.getTile(info.x + dx, info.z + dz);

        this._detachOverlay(tile);

        tile.base = TILE_BASE.BUILDING;
        tile.objectId = info.id;
        tile.blocked = true;
        tile.vehicleId = null;
      }
    }

    this.objects.set(info.id, { ...info, width, depth });

    EventBus.emit(EVENTS.MAP.TILE_CHANGED, {
      x: info.x,
      z: info.z,
      tile: this.getTile(info.x, info.z)
    });

    return true;
  }

  removeObject(objectId) {
    const info = this.objects.get(objectId);

    if (!info) {
      let touched = false;

      for (const tile of this.tiles) {
        if (tile.objectId === objectId) {
          this._detachOverlay(tile);

          tile.base = TILE_BASE.GRASS;
          tile.blocked = false;
          touched = true;
        }
      }

      if (touched) {
        this.refreshCrosswalkOrientations({ silent: true });
        EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "removeObject" });
      }

      return touched;
    }

    for (let dz = 0; dz < info.depth; dz += 1) {
      for (let dx = 0; dx < info.width; dx += 1) {
        const tile = this.getTile(info.x + dx, info.z + dz);

        if (!tile) {
          continue;
        }

        this._detachOverlay(tile);

        tile.base = TILE_BASE.GRASS;
        tile.blocked = false;
      }
    }

    this.objects.delete(objectId);

    this.refreshCrosswalkOrientations({ silent: true });

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "removeObject" });

    return true;
  }

  getObject(objectId) {
    return this.objects.get(objectId) || null;
  }

  // ==========================================================
  // Занятость транспортом
  // ==========================================================

  canVehicleEnter(x, z) {
    const tile = this.getTile(x, z);

    if (!tile || tile.vehicleId) {
      return false;
    }

    return this.isDriveable(x, z);
  }

  /**
   * Публикация события с защитой от отсутствующего имени.
   * Если имя не определено в словаре событий, вызов пропускается,
   * а не роняет игровой цикл.
   */
  _emitSafe(name, payload) {
    if (typeof name !== "string" || name.length === 0) {
      return false;
    }

    EventBus.emit(name, payload);

    return true;
  }

  reserveVehicleCell(x, z, vehicleId) {
    const tile = this.getTile(x, z);

    if (!tile || tile.vehicleId) {
      return false;
    }

    tile.vehicleId = vehicleId;

    this._emitSafe(EVENTS.MAP && EVENTS.MAP.CELL_OCCUPIED, {
      x,
      z,
      vehicleId
    });

    return true;
  }

  releaseVehicleCell(x, z, vehicleId) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (vehicleId && tile.vehicleId !== vehicleId) {
      return false;
    }

    tile.vehicleId = null;

    this._emitSafe(EVENTS.MAP && EVENTS.MAP.CELL_RELEASED, {
      x,
      z,
      vehicleId
    });

    return true;
  }

  // ==========================================================
  // Счётчики живых существ
  // ==========================================================

  addLetterAt(x, z) {
    const tile = this.getTile(x, z);

    if (tile) {
      tile.letterCount += 1;
    }
  }

  removeLetterAt(x, z) {
    const tile = this.getTile(x, z);

    if (tile && tile.letterCount > 0) {
      tile.letterCount -= 1;
    }
  }

  addRabbitAt(x, z) {
    const tile = this.getTile(x, z);

    if (tile) {
      tile.rabbitCount += 1;
    }
  }

  removeRabbitAt(x, z) {
    const tile = this.getTile(x, z);

    if (tile && tile.rabbitCount > 0) {
      tile.rabbitCount -= 1;
    }
  }

  getTileState(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return null;
    }

    return {
      x: tile.x,
      z: tile.z,
      base: tile.base,
      overlay: tile.overlay,
      objectId: tile.objectId,
      blocked: tile.blocked,
      vehicleId: tile.vehicleId,
      letterCount: tile.letterCount,
      rabbitCount: tile.rabbitCount,
      crosswalkAxis: tile.crosswalkAxis,
      walkable: this.isWalkable(x, z),
      driveable: this.isDriveable(x, z),
      water: this.isWaterNavigable(x, z)
    };
  }

  // ==========================================================
  // Сохранение
  // ==========================================================

  serialize() {
    const bases = new Array(this.tiles.length);
    const overlays = [];

    for (let i = 0; i < this.tiles.length; i += 1) {
      const tile = this.tiles[i];

      bases[i] = tile.base;

      if (tile.overlay !== TILE_OVERLAY.NONE || tile.objectId) {
        overlays.push({
          i,
          o: tile.overlay,
          id: tile.objectId,
          a: tile.crosswalkAxis || undefined
        });
      }
    }

    return {
      width: this.width,
      height: this.height,
      bases,
      overlays,
      objects: [...this.objects.values()]
    };
  }

  deserialize(data) {
    if (!data) {
      return;
    }

    this.reset();

    if (Array.isArray(data.bases)) {
      for (let i = 0; i < this.tiles.length && i < data.bases.length; i += 1) {
        const tile = this.tiles[i];

        tile.base = data.bases[i] || TILE_BASE.GRASS;
        this._applyOverlayRules(tile, TILE_OVERLAY.NONE);
      }
    }

    if (Array.isArray(data.overlays)) {
      for (const entry of data.overlays) {
        const tile = this.tiles[entry.i];

        if (!tile) {
          continue;
        }

        tile.overlay = entry.o || TILE_OVERLAY.NONE;
        tile.objectId = entry.id || null;

        if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
          this.crosswalks.add(entry.i);

          tile.crosswalkAxis =
            entry.a === CROSSWALK_AXIS.X || entry.a === CROSSWALK_AXIS.Z
              ? entry.a
              : this._computeCrosswalkAxis(tile.x, tile.z);
        }

        this._applyOverlayRules(tile, tile.overlay);
      }
    }

    this.objects.clear();

    if (Array.isArray(data.objects)) {
      for (const info of data.objects) {
        if (info && info.id) {
          this.objects.set(info.id, info);
        }
      }
    }

    this.refreshCrosswalkOrientations({ silent: true });

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "load" });
  }
}

export const MapGrid = new MapGridClass();

export default MapGrid;