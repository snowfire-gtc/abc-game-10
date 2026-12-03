// ============================================================
// БУКВОГРАД
// Генерация стартового мира
// Файл: js/world/WorldGenerator.js
// ============================================================

import CONFIG, { getTypographySize } from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "./MapGrid.js";

class WorldGeneratorClass {
  constructor() {
    this.blockSize = 6;
    this.roadThickness = 2;
    this.lastSummary = null;
    this._seed = 123456;
  }

  generate(options = {}) {
    this._seed = Number.isFinite(options.seed) ? options.seed : 123456;

    MapGrid.reset();

    this._generateRiver();

    const city = this._generateCityBlocks();

    this._generateSidewalks(city);

    const buildings = this._generateStartBuildings(city);

    const printStations = this._generatePrintStations(buildings.typography);

    const busStops = this._generateBusStops(city);

    this._generateFirs(city);

    const rabbitSpawns = this._generateRabbitSpawns();
    const letterSpawns = this._generateLetterSpawns(city);

    const summary = {
      map: { width: MapGrid.width, height: MapGrid.height },

      start: {
        tokens: CONFIG.START.tokens,
        letters: CONFIG.START.letters,
        busCount: CONFIG.START.busCount,
        typographyLevel: CONFIG.START.typographyLevel,
        housesCount: CONFIG.START.housesCount,
        parksCount: CONFIG.START.parksCount,
        busStopsCount: CONFIG.START.busStopsCount
      },

      city,
      buildings,
      printStations,
      busStops,
      rabbitSpawns,
      letterSpawns
    };

    this.lastSummary = summary;

    EventBus.emit(EVENTS.WORLD.GENERATED, summary);

    return summary;
  }

  // ==========================================================
  // Река
  // ==========================================================

  _generateRiver() {
    const width = MapGrid.width;
    const height = MapGrid.height;

    const centerX = width / 2;
    const centerZ = height / 2;

    const baseRadius = Math.min(width, height) * 0.36;
    const riverWidth = CONFIG.WORLD.riverWidth;

    for (let z = 0; z < height; z += 1) {
      for (let x = 0; x < width; x += 1) {
        const dx = x + 0.5 - centerX;
        const dz = z + 0.5 - centerZ;

        const distance = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);

        const wiggle =
          Math.sin(angle * 4) * 2.4 +
          Math.cos(angle * 7) * 1.2 +
          Math.sin(angle * 11) * 0.6;

        if (Math.abs(distance - (baseRadius + wiggle)) <= riverWidth / 2) {
          MapGrid.setBase(x, z, TILE_BASE.WATER, { silent: true });
        }
      }
    }

    EventBus.emit(EVENTS.WORLD.RIVER_GENERATED, {
      width: riverWidth,
      baseRadius
    });

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "river" });
  }

  // ==========================================================
  // Кварталы и дороги
  // ==========================================================

  _generateCityBlocks() {
    const blockSize = this.blockSize;
    const road = this.roadThickness;

    const totalSize = road * 3 + blockSize * 2;

    const startX = Math.floor(MapGrid.width / 2 - totalSize / 2);
    const startZ = Math.floor(MapGrid.height / 2 - totalSize / 2);

    for (let i = 0; i < 3; i += 1) {
      const offset = startZ + i * (blockSize + road);
      MapGrid.fillRect(startX, offset, totalSize, road, TILE_BASE.ROAD);
    }

    for (let i = 0; i < 3; i += 1) {
      const offset = startX + i * (blockSize + road);
      MapGrid.fillRect(offset, startZ, road, totalSize, TILE_BASE.ROAD);
    }

    const blockX1 = startX + road;
    const blockX2 = startX + road + blockSize + road;
    const blockZ1 = startZ + road;
    const blockZ2 = startZ + road + blockSize + road;

    const blocks = [
      { id: "blockNW", x: blockX1, z: blockZ1, width: blockSize, depth: blockSize },
      { id: "blockNE", x: blockX2, z: blockZ1, width: blockSize, depth: blockSize },
      { id: "blockSW", x: blockX1, z: blockZ2, width: blockSize, depth: blockSize },
      { id: "blockSE", x: blockX2, z: blockZ2, width: blockSize, depth: blockSize }
    ];

    for (const block of blocks) {
      MapGrid.fillRect(
        block.x,
        block.z,
        block.width,
        block.depth,
        TILE_BASE.GRASS
      );
    }

    return {
      startX,
      startZ,
      totalSize,
      blocks,
      middleRoadX: startX + blockSize + road,
      center: { x: MapGrid.width / 2, z: MapGrid.height / 2 },
      bounds: {
        minX: startX,
        maxX: startX + totalSize,
        minZ: startZ,
        maxZ: startZ + totalSize
      }
    };
  }

  _generateSidewalks(city) {
    for (const block of city.blocks) {
      this._placeSidewalkRing(block.x, block.z, block.width, block.depth);
    }
  }

  _placeSidewalkRing(x, z, width, depth) {
    for (let dx = 0; dx < width; dx += 1) {
      MapGrid.setBase(x + dx, z, TILE_BASE.SIDEWALK, { silent: true });
      MapGrid.setBase(x + dx, z + depth - 1, TILE_BASE.SIDEWALK, { silent: true });
    }

    for (let dz = 0; dz < depth; dz += 1) {
      MapGrid.setBase(x, z + dz, TILE_BASE.SIDEWALK, { silent: true });
      MapGrid.setBase(x + width - 1, z + dz, TILE_BASE.SIDEWALK, { silent: true });
    }

    EventBus.emit(EVENTS.MAP.SIDEWALK_NETWORK_CHANGED, { x, z, width, depth });
  }

  // ==========================================================
  // Стартовые здания
  // ==========================================================

  _generateStartBuildings(city) {
    const [blockNW, blockNE, blockSW, blockSE] = city.blocks;

    const typography = this._placeTypography(blockNW);
    const house1 = this._placeHouse(blockNE, "house_1");
    const house2 = this._placeHouse(blockSW, "house_2");
    const park = this._placePark(blockSE);
    const busDepot = this._placeBusDepot(city);

    return {
      typography,
      houses: [house1, house2],
      park,
      busDepot
    };
  }

  _placeTypography(block) {
    const level = CONFIG.START.typographyLevel;
    const size = getTypographySize(level);

    const x = block.x + 1;
    const z = block.z + 1;

    const objectInfo = {
      id: "typography_1",
      type: "typography",
      x,
      z,
      width: size.width,
      depth: size.length,
      rotation: 0,
      level
    };

    MapGrid.placeObject(objectInfo);

    const frontZ = z + size.length;

    for (let dx = 0; dx < size.width; dx += 1) {
      MapGrid.setBase(x + dx, frontZ, TILE_BASE.SIDEWALK, { silent: true });
    }

    const pathX = x + Math.floor(size.width / 2);

    for (let pz = frontZ; pz < block.z + block.depth; pz += 1) {
      MapGrid.setBase(pathX, pz, TILE_BASE.SIDEWALK, { silent: true });
    }

    return { ...objectInfo, door: { x: pathX, z: frontZ }, frontSidewalkZ: frontZ };
  }

  _placeHouse(block, id) {
    const width = CONFIG.BUILDINGS.house.size[0];
    const depth = CONFIG.BUILDINGS.house.size[1];

    const x = block.x + 1;
    const z = block.z;

    const objectInfo = { id, type: "house", x, z, width, depth, rotation: 0 };

    MapGrid.placeObject(objectInfo);

    const door = { x: x + Math.floor(width / 2), z: z + depth };

    MapGrid.setBase(door.x, door.z, TILE_BASE.SIDEWALK, { silent: true });

    const garage = { x: x + Math.floor(width / 2), z: z - 1 };

    for (let pz = door.z; pz < block.z + block.depth; pz += 1) {
      MapGrid.setBase(door.x, pz, TILE_BASE.SIDEWALK, { silent: true });
    }

    return { ...objectInfo, door, garage };
  }

  _placePark(block) {
    const width = CONFIG.BUILDINGS.park.size[0];
    const depth = CONFIG.BUILDINGS.park.size[1];

    const x = block.x + Math.floor((block.width - width) / 2);
    const z = block.z + Math.floor((block.depth - depth) / 2);

    MapGrid.fillRect(x, z, width, depth, TILE_BASE.PARK);

    const centerX = x + Math.floor(width / 2);
    const centerZ = z + Math.floor(depth / 2);

    for (let dx = 0; dx < width; dx += 1) {
      MapGrid.setBase(x + dx, centerZ, TILE_BASE.SIDEWALK, {
        silent: true,
        preserveOverlay: true
      });
    }

    for (let dz = 0; dz < depth; dz += 1) {
      MapGrid.setBase(centerX, z + dz, TILE_BASE.SIDEWALK, {
        silent: true,
        preserveOverlay: true
      });
    }

    const corners = [
      { x, z },
      { x: x + width - 1, z },
      { x, z: z + depth - 1 },
      { x: x + width - 1, z: z + depth - 1 }
    ];

    for (const corner of corners) {
      const tile = MapGrid.getTile(corner.x, corner.z);

      if (tile && tile.base === TILE_BASE.PARK) {
        MapGrid.setOverlay(corner.x, corner.z, TILE_OVERLAY.FIR, {
          objectId: `park_fir_${corner.x}_${corner.z}`,
          silent: true
        });
      }
    }

    return { id: "park_1", type: "park", x, z, width, depth, centerX, centerZ };
  }

  /**
   * Автобусное депо за южной границей города.
   *
   * Гараж выходит на подъездную дорогу, соединённую с дорожной сетью.
   * Дверь выходит на тротуар, который через переход связан с городом.
   */
  _placeBusDepot(city) {
    const size = CONFIG.BUILDINGS.busDepot.size;
    const width = size[0];
    const depth = size[1];

    const spurX = city.middleRoadX;
    const cityBottom = city.startZ + city.totalSize;

    const depotX = spurX + 3;
    const depotZ = cityBottom + 2;

    // Подъездная дорога от города к депо.
    MapGrid.fillRect(
      spurX,
      cityBottom,
      this.roadThickness,
      depotZ + depth - cityBottom,
      TILE_BASE.ROAD
    );

    // Полоса перед гаражом.
    MapGrid.fillRect(depotX - 1, depotZ, 1, depth, TILE_BASE.ROAD);

    const garage = {
      x: depotX - 1,
      z: depotZ + Math.floor(depth / 2)
    };

    const door = {
      x: depotX + Math.floor(width / 2),
      z: depotZ + depth
    };

    // Пешеходная связь: тротуар вдоль западной стороны подъездной дороги.
    const pathX = spurX - 1;

    for (let z = cityBottom - 2; z <= door.z; z += 1) {
      const tile = MapGrid.getTile(pathX, z);

      if (!tile) {
        continue;
      }

      if (tile.base === TILE_BASE.ROAD) {
        MapGrid.setOverlay(pathX, z, TILE_OVERLAY.CROSSWALK, {
          objectId: `depot_crosswalk_${pathX}_${z}`,
          silent: true
        });
      } else {
        MapGrid.setBase(pathX, z, TILE_BASE.SIDEWALK, { silent: true });
      }
    }

    // Тротуар перед дверью депо.
    for (let x = pathX; x < depotX + width; x += 1) {
      const tile = MapGrid.getTile(x, door.z);

      if (tile && tile.base !== TILE_BASE.ROAD) {
        MapGrid.setBase(x, door.z, TILE_BASE.SIDEWALK, { silent: true });
      }
    }

    const objectInfo = {
      id: "busDepot_1",
      type: "busDepot",
      x: depotX,
      z: depotZ,
      width,
      depth,
      rotation: 0
    };

    const placed = MapGrid.placeObject(objectInfo);

    if (!placed) {
      return null;
    }

    EventBus.emit(EVENTS.MAP.ROAD_NETWORK_CHANGED, {
      x: spurX,
      z: cityBottom,
      width: this.roadThickness,
      depth: depotZ + depth - cityBottom
    });

    return { ...objectInfo, door, garage };
  }

  // ==========================================================
  // Печатные станки
  // ==========================================================

  _generatePrintStations(typographyInfo) {
    const stations = [];

    const size = getTypographySize(typographyInfo.level);
    const stationCount = size.length;

    const startX = typographyInfo.x;
    const stationZ = typographyInfo.frontSidewalkZ;

    for (let i = 0; i < stationCount; i += 1) {
      const x = startX + i;

      MapGrid.setBase(x, stationZ, TILE_BASE.SIDEWALK, { silent: true });

      MapGrid.setOverlay(x, stationZ, TILE_OVERLAY.PRINT_STATION, {
        objectId: `printStation_${i + 1}`
      });

      stations.push({
        id: `printStation_${i + 1}`,
        typographyId: typographyInfo.id,
        slotIndex: i,
        x,
        z: stationZ,
        state: "free"
      });
    }

    return stations;
  }

  // ==========================================================
  // Автобусные остановки
  // ==========================================================

  /**
   * Остановки ставятся на тротуар вплотную к дороге,
   * чтобы автобус мог подъехать к ним по проезжей клетке.
   */
  _generateBusStops(city) {
    const candidates = [
      {
        id: "busStop_typography",
        x: city.startX + 2,
        z: city.startZ + 5
      },
      {
        id: "busStop_park",
        x: city.startX + 10,
        z: city.startZ + 13
      }
    ];

    const stops = [];

    for (const candidate of candidates) {
      let point = { x: candidate.x, z: candidate.z };

      if (!this._hasAdjacentRoad(point.x, point.z)) {
        const found = this._findSidewalkNextToRoad(city, point);

        if (found) {
          point = found;
        }
      }

      MapGrid.setBase(point.x, point.z, TILE_BASE.SIDEWALK, { silent: true });

      MapGrid.setOverlay(point.x, point.z, TILE_OVERLAY.BUS_STOP, {
        objectId: candidate.id
      });

      stops.push({
        id: candidate.id,
        type: "busStop",
        x: point.x,
        z: point.z
      });
    }

    return stops;
  }

  _hasAdjacentRoad(x, z) {
    const neighbors = MapGrid.getNeighbors8(x, z);

    for (const neighbor of neighbors) {
      if (MapGrid.isDriveable(neighbor.x, neighbor.z)) {
        return true;
      }
    }

    return false;
  }

  _findSidewalkNextToRoad(city, origin) {
    for (const block of city.blocks) {
      for (let dz = 0; dz < block.depth; dz += 1) {
        for (let dx = 0; dx < block.width; dx += 1) {
          const x = block.x + dx;
          const z = block.z + dz;

          const tile = MapGrid.getTile(x, z);

          if (!tile || tile.base !== TILE_BASE.SIDEWALK) {
            continue;
          }

          if (tile.overlay !== TILE_OVERLAY.NONE) {
            continue;
          }

          if (this._hasAdjacentRoad(x, z)) {
            return { x, z };
          }
        }
      }
    }

    return { x: origin.x, z: origin.z };
  }

  // ==========================================================
  // Ели, кролики, буквы
  // ==========================================================

  _generateFirs(city) {
    const random = this._createSeededRandom(this._seed + 777);
    const density = CONFIG.WORLD.firDensity;
    const bounds = city.bounds;

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile || tile.base !== TILE_BASE.GRASS) {
          continue;
        }

        if (tile.overlay !== TILE_OVERLAY.NONE || tile.blocked) {
          continue;
        }

        const insideCityZone =
          x >= bounds.minX - 3 &&
          x <= bounds.maxX + 4 &&
          z >= bounds.minZ - 3 &&
          z <= bounds.maxZ + 8;

        if (insideCityZone) {
          continue;
        }

        if (random() < density) {
          MapGrid.setOverlay(x, z, TILE_OVERLAY.FIR, {
            objectId: `fir_${x}_${z}`,
            silent: true
          });
        }
      }
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "firs" });
  }

  _generateRabbitSpawns() {
    const random = this._createSeededRandom(this._seed + 31337);
    const spawns = [];

    const requiredCount = CONFIG.WORLD.rabbitsCount;

    let attempts = 0;

    while (spawns.length < requiredCount && attempts < 5000) {
      attempts += 1;

      const x = Math.floor(random() * MapGrid.width);
      const z = Math.floor(random() * MapGrid.height);

      const tile = MapGrid.getTile(x, z);

      if (!tile) {
        continue;
      }

      if (
        tile.base === TILE_BASE.WATER ||
        tile.base === TILE_BASE.BUILDING ||
        tile.blocked
      ) {
        continue;
      }

      spawns.push({ x, z });
    }

    while (spawns.length < requiredCount) {
      spawns.push({
        x: Math.floor(MapGrid.width / 2) + spawns.length,
        z: Math.floor(MapGrid.height / 2) + spawns.length
      });
    }

    EventBus.emit(EVENTS.WORLD.RABBIT_SPAWNED, { count: spawns.length });

    return spawns;
  }

  _generateLetterSpawns(city) {
    const spawns = [
      { x: city.startX + 3, z: city.startZ + 5 },
      { x: city.startX + 4, z: city.startZ + 5 },
      { x: city.startX + 5, z: city.startZ + 5 },
      { x: city.startX + 11, z: city.startZ + 5 },
      { x: city.startX + 3, z: city.startZ + 12 }
    ];

    for (const point of spawns) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (tile && tile.base !== TILE_BASE.BUILDING) {
        MapGrid.setBase(point.x, point.z, TILE_BASE.SIDEWALK, { silent: true });
      }
    }

    return spawns;
  }

  _createSeededRandom(seed) {
    let state = seed >>> 0;

    return function random() {
      state += 0x6d2b79f5;

      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}

export const WorldGenerator = new WorldGeneratorClass();

export default WorldGenerator;