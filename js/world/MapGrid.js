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

  // Проезд 1×1: соединяет гараж здания с дорогой.
  DRIVEWAY: "driveway",

  // Открытая площадка парка
  BENCH: "bench",
  FOUNTAIN: "fountain"
});

class MapGridClass {
  constructor() {
    this.width = CONFIG.MAP.width;
    this.height = CONFIG.MAP.height;
    this.tileSize = CONFIG.MAP.tileSize || 1;

    this.tiles = [];
    this.objects = new Map();

    this.reset();
  }

  reset() {
    this.tiles = new Array(this.width * this.height);
    this.objects.clear();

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
          rabbitCount: 0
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

  setBase(x, z, base, options = {}) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    tile.base = base;

    if (!options.preserveOverlay) {
      tile.overlay = TILE_OVERLAY.NONE;
      tile.objectId = null;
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

    tile.overlay = overlay;
    tile.objectId = options.objectId || null;

    this._applyOverlayRules(tile, overlay);

    if (!options.silent) {
      EventBus.emit(EVENTS.MAP.TILE_CHANGED, { x, z, tile });
    }

    return true;
  }

  fillRect(x, z, width, depth, base, options = {}) {
    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        this.setBase(x + dx, z + dz, base, { ...options, silent: true });
      }
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { x, z, width, depth, base });

    return true;
  }

  clearCell(x, z) {
    const tile = this.getTile(x, z);

    if (!tile) {
      return false;
    }

    tile.base = TILE_BASE.GRASS;
    tile.overlay = TILE_OVERLAY.NONE;
    tile.objectId = null;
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

  isWalkable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile || tile.blocked) {
      return false;
    }

    if (tile.overlay === TILE_OVERLAY.FOUNTAIN) {
      return false;
    }

    // Проезд и переход пешеходы пересекают свободно.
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

  isDriveable(x, z) {
    const tile = this.getTile(x, z);

    if (!tile || tile.blocked) {
      return false;
    }

    if (tile.base === TILE_BASE.WATER || tile.base === TILE_BASE.BUILDING) {
      return false;
    }

    // Проезд — полноценная проезжая клетка 1×1.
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

        tile.base = TILE_BASE.BUILDING;
        tile.overlay = TILE_OVERLAY.NONE;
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
          tile.objectId = null;
          tile.overlay = TILE_OVERLAY.NONE;
          tile.base = TILE_BASE.GRASS;
          tile.blocked = false;
          touched = true;
        }
      }

      if (touched) {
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

        tile.base = TILE_BASE.GRASS;
        tile.overlay = TILE_OVERLAY.NONE;
        tile.objectId = null;
        tile.blocked = false;
      }
    }

    this.objects.delete(objectId);

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "removeObject" });

    return true;
  }

  getObject(objectId) {
    return this.objects.get(objectId) || null;
  }

  canVehicleEnter(x, z) {
    const tile = this.getTile(x, z);

    if (!tile || tile.vehicleId) {
      return false;
    }

    return this.isDriveable(x, z);
  }

  reserveVehicleCell(x, z, vehicleId) {
    const tile = this.getTile(x, z);

    if (!tile || tile.vehicleId) {
      return false;
    }

    tile.vehicleId = vehicleId;

    EventBus.emit(EVENTS.MAP.CELL_OCCUPIED, { x, z, vehicleId });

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

    EventBus.emit(EVENTS.MAP.CELL_RELEASED, { x, z, vehicleId });

    return true;
  }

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
      walkable: this.isWalkable(x, z),
      driveable: this.isDriveable(x, z),
      water: this.isWaterNavigable(x, z)
    };
  }

  serialize() {
    const bases = new Array(this.tiles.length);
    const overlays = [];

    for (let i = 0; i < this.tiles.length; i += 1) {
      const tile = this.tiles[i];

      bases[i] = tile.base;

      if (tile.overlay !== TILE_OVERLAY.NONE || tile.objectId) {
        overlays.push({ i, o: tile.overlay, id: tile.objectId });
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

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "load" });
  }
}

export const MapGrid = new MapGridClass();

export default MapGrid;