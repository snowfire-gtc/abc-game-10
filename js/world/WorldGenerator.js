// ============================================================
// БУКВОГРАД
// Генерация стартового мира
// Файл: js/world/WorldGenerator.js
// ============================================================

import CONFIG, { getTypographySize } from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "./MapGrid.js";

/**
 * WorldGenerator создаёт стартовый город:
 *
 * - реку кольцом вокруг города;
 * - четыре квартала 6×6, разделённые двухполосными дорогами;
 * - тротуарный периметр каждого квартала;
 * - типографию с площадью 1×N перед корпусом;
 * - два жилых дома с проездами у гаражей;
 * - парк-площадку 3×3 с фонтаном, скамейками и елями;
 * - автобусное депо с подъездной дорогой и проездами;
 * - остановки вплотную к дороге;
 * - ели за городом, кроликов и стартовые буквы.
 *
 * Публичные методы buildTypography, buildPark и placeDriveway
 * используются системой строительства игрока, чтобы построенные
 * вручную объекты выглядели и работали так же, как стартовые.
 */
class WorldGeneratorClass {
  constructor() {
    this.blockSize = 6;
    this.roadThickness = 2;
    this.lastSummary = null;
    this._seed = 123456;
  }

  // ==========================================================
  // Генерация
  // ==========================================================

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

    // Дорожная сеть готова — фиксируем направление движения
    // на всех пешеходных переходах, чтобы полосы зебры
    // легли вдоль потока транспорта.
    MapGrid.refreshCrosswalkOrientations({ silent: true });

    const summary = {
      map: {
        width: MapGrid.width,
        height: MapGrid.height
      },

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
      MapGrid.fillRect(
        startX,
        startZ + i * (blockSize + road),
        totalSize,
        road,
        TILE_BASE.ROAD
      );
    }

    for (let i = 0; i < 3; i += 1) {
      MapGrid.fillRect(
        startX + i * (blockSize + road),
        startZ,
        road,
        totalSize,
        TILE_BASE.ROAD
      );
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
      MapGrid.fillRect(block.x, block.z, block.width, block.depth, TILE_BASE.GRASS);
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
  // Проезд 1×1
  // ==========================================================

  /**
   * Проезд соединяет гараж здания с дорогой.
   * Клетка остаётся проходимой и для пешеходов.
   *
   * @param {number} x
   * @param {number} z
   * @param {string} [id]
   * @returns {boolean}
   */
  placeDriveway(x, z, id) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (tile.objectId || tile.base === TILE_BASE.BUILDING) {
      return false;
    }

    if (tile.base === TILE_BASE.WATER) {
      return false;
    }

    if (tile.base === TILE_BASE.GRASS || tile.base === TILE_BASE.PARK) {
      MapGrid.setBase(x, z, TILE_BASE.SIDEWALK, { silent: true });
    }

    MapGrid.setOverlay(x, z, TILE_OVERLAY.DRIVEWAY, {
      objectId: id || `driveway_${x}_${z}`,
      silent: true
    });

    return true;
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

  // ==========================================================
  // Типография с площадью 1×N
  // ==========================================================

  /**
   * Корпус типографии: N × 2, где N — максимальная длина слова.
   * Площадь перед корпусом: 1 × N вдоль длинной стороны.
   *
   * Клетки площади проходимы как тротуар, но несут отметки
   * печатных станков — мест, куда встают буквы для печати слова.
   *
   * @param {number} x
   * @param {number} z
   * @param {number} level
   * @param {string} id
   * @returns {object|null}
   */
  buildTypography(x, z, level = 1, id = "typography_1") {
    const size = getTypographySize(level);

    const width = size.width;
    const bodyDepth = size.bodyDepth;
    const apronZ = z + bodyDepth;

    // Площадь должна быть свободна: на ней будут стоять буквы.
    for (let i = 0; i < size.stationCount; i += 1) {
      const tile = MapGrid.getTile(x + i, apronZ);

      if (!tile) {
        return null;
      }

      if (
        tile.objectId ||
        tile.base === TILE_BASE.BUILDING ||
        tile.base === TILE_BASE.WATER
      ) {
        return null;
      }
    }

    const body = {
      id,
      type: "typography",
      x,
      z,
      width,
      depth: bodyDepth,
      rotation: 0,
      level
    };

    if (!MapGrid.placeObject(body)) {
      return null;
    }

    const stations = [];

    for (let i = 0; i < size.stationCount; i += 1) {
      const sx = x + i;

      MapGrid.setBase(sx, apronZ, TILE_BASE.SIDEWALK, { silent: true });

      MapGrid.setOverlay(sx, apronZ, TILE_OVERLAY.PRINT_STATION, {
        objectId: `${id}_station_${i}`,
        silent: true
      });

      stations.push({
        id: `${id}_station_${i}`,
        typographyId: id,
        slotIndex: i,
        x: sx,
        z: apronZ,
        state: "free",
        jobId: null,
        letterId: null
      });
    }

    const doorX = x + Math.floor(width / 2);

    // Тротуар от площади вглубь квартала.
    const pathEnd = apronZ + 4;

    for (let pz = apronZ + 1; pz < pathEnd; pz += 1) {
      const tile = MapGrid.getTile(doorX, pz);

      if (!tile) {
        continue;
      }

      if (
        tile.base === TILE_BASE.BUILDING ||
        tile.base === TILE_BASE.ROAD ||
        tile.base === TILE_BASE.ROAD_BRIDGE ||
        tile.base === TILE_BASE.WATER
      ) {
        continue;
      }

      MapGrid.setBase(doorX, pz, TILE_BASE.SIDEWALK, {
        silent: true,
        preserveOverlay: true
      });
    }

    const garage = { x: doorX, z: z - 1 };

    this.placeDriveway(garage.x, garage.z, `driveway_${id}`);

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
      reason: "typography",
      x,
      z,
      width,
      depth: size.totalDepth
    });

    return {
      ...body,
      level,

      door: { x: doorX, z: apronZ },
      garage,

      apron: {
        x,
        z: apronZ,
        width,
        depth: size.apronDepth
      },

      stations,

      apronZ,
      frontSidewalkZ: apronZ,

      totalWidth: width,
      totalDepth: size.totalDepth,
      maxWordLength: size.length
    };
  }

  _placeTypography(block) {
    const level = CONFIG.START.typographyLevel;
    const size = getTypographySize(level);

    const x = block.x + Math.max(0, Math.floor((block.width - size.width) / 2));
    const z = block.z + 1;

    return this.buildTypography(x, z, level, "typography_1");
  }

  _generatePrintStations(typographyInfo) {
    if (!typographyInfo || !Array.isArray(typographyInfo.stations)) {
      return [];
    }

    return typographyInfo.stations.map((station) => ({ ...station }));
  }

  // ==========================================================
  // Жилой дом
  // ==========================================================

  _placeHouse(block, id) {
    const width = CONFIG.BUILDINGS.house.size[0];
    const depth = CONFIG.BUILDINGS.house.size[1];

    const x = block.x + 1;
    const z = block.z + 1;

    const objectInfo = { id, type: "house", x, z, width, depth, rotation: 0 };

    if (!MapGrid.placeObject(objectInfo)) {
      return null;
    }

    const door = { x: x + Math.floor(width / 2), z: z + depth };
    const garage = { x: x + Math.floor(width / 2), z: z - 1 };

    for (let pz = door.z; pz < block.z + block.depth; pz += 1) {
      const tile = MapGrid.getTile(door.x, pz);

      if (tile && tile.base !== TILE_BASE.BUILDING && tile.base !== TILE_BASE.ROAD) {
        MapGrid.setBase(door.x, pz, TILE_BASE.SIDEWALK, {
          silent: true,
          preserveOverlay: true
        });
      }
    }

    this.placeDriveway(garage.x, garage.z, `driveway_${id}`);

    return { ...objectInfo, door, garage };
  }

  // ==========================================================
  // Парк: открытая площадка 3×3
  // ==========================================================

  /**
   * Схема парка:
   *
   *   ель      скамейка  ель
   *   скамейка фонтан    скамейка
   *   ель      скамейка  ель
   *
   * Все девять клеток — тротуар. Деревья по углам,
   * фонтанчик в центре, четыре скамейки вокруг него.
   *
   * @param {number} x
   * @param {number} z
   * @param {string} [id]
   * @returns {object}
   */
  buildPark(x, z, id = "park_1") {
    const width = 3;
    const depth = 3;

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        MapGrid.setBase(x + dx, z + dz, TILE_BASE.SIDEWALK, { silent: true });

        MapGrid.setOverlay(x + dx, z + dz, TILE_OVERLAY.NONE, {
          objectId: null,
          silent: true
        });
      }
    }

    const centerX = x + 1;
    const centerZ = z + 1;

    const corners = [
      { x, z },
      { x: x + 2, z },
      { x, z: z + 2 },
      { x: x + 2, z: z + 2 }
    ];

    for (const corner of corners) {
      MapGrid.setOverlay(corner.x, corner.z, TILE_OVERLAY.FIR, {
        objectId: `${id}_fir_${corner.x}_${corner.z}`,
        silent: true
      });
    }

    MapGrid.setOverlay(centerX, centerZ, TILE_OVERLAY.FOUNTAIN, {
      objectId: `${id}_fountain`,
      silent: true
    });

    const benches = [
      { x: centerX, z, facing: "north" },
      { x, z: centerZ, facing: "west" },
      { x: x + 2, z: centerZ, facing: "east" },
      { x: centerX, z: z + 2, facing: "south" }
    ];

    for (const bench of benches) {
      MapGrid.setOverlay(bench.x, bench.z, TILE_OVERLAY.BENCH, {
        objectId: `${id}_bench_${bench.x}_${bench.z}`,
        silent: true
      });
    }

    return {
      id,
      type: "park",
      x,
      z,
      width,
      depth,
      centerX,
      centerZ,

      openArea: true,
      floors: 0,
      residential: false,

      corners,
      benches,
      visitTargets: benches.map((bench) => ({ x: bench.x, z: bench.z }))
    };
  }

  _placePark(block) {
    const x = block.x + Math.floor((block.width - 3) / 2);
    const z = block.z + Math.floor((block.depth - 3) / 2);

    const park = this.buildPark(x, z, "park_1");

    // Тротуарные выходы от скамеек к периметру квартала.
    for (let pz = block.z; pz < z; pz += 1) {
      MapGrid.setBase(park.centerX, pz, TILE_BASE.SIDEWALK, { silent: true });
    }

    for (let pz = z + 3; pz < block.z + block.depth; pz += 1) {
      MapGrid.setBase(park.centerX, pz, TILE_BASE.SIDEWALK, { silent: true });
    }

    for (let px = block.x; px < x; px += 1) {
      MapGrid.setBase(px, park.centerZ, TILE_BASE.SIDEWALK, { silent: true });
    }

    for (let px = x + 3; px < block.x + block.width; px += 1) {
      MapGrid.setBase(px, park.centerZ, TILE_BASE.SIDEWALK, { silent: true });
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "park", x, z });

    return park;
  }

  // ==========================================================
  // Автобусное депо
  // ==========================================================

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

    // Полоса проездов перед гаражом депо.
    for (let dz = 0; dz < depth; dz += 1) {
      this.placeDriveway(depotX - 1, depotZ + dz, `driveway_depot_${dz}`);
    }

    const garage = { x: depotX - 1, z: depotZ + Math.floor(depth / 2) };
    const door = { x: depotX + Math.floor(width / 2), z: depotZ + depth };

    // Пешеходная связь с городом через переходы.
    const pathX = spurX - 1;

    for (let z = cityBottom - 2; z <= door.z; z += 1) {
      const tile = MapGrid.getTile(pathX, z);

      if (!tile) {
        continue;
      }

      if (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) {
        MapGrid.setOverlay(pathX, z, TILE_OVERLAY.CROSSWALK, {
          objectId: `depot_crosswalk_${pathX}_${z}`,
          silent: true
        });
      } else {
        MapGrid.setBase(pathX, z, TILE_BASE.SIDEWALK, { silent: true });
      }
    }

    for (let x = pathX; x < depotX + width; x += 1) {
      const tile = MapGrid.getTile(x, door.z);

      if (tile && tile.base !== TILE_BASE.ROAD && tile.base !== TILE_BASE.BUILDING) {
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

    if (!MapGrid.placeObject(objectInfo)) {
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
  // Автобусные остановки
  // ==========================================================

  _generateBusStops(city) {
    const candidates = [
      { id: "busStop_typography", x: city.startX + 2, z: city.startZ + 5 },
      { id: "busStop_park", x: city.startX + 10, z: city.startZ + 13 }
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
    for (const neighbor of MapGrid.getNeighbors8(x, z)) {
      const tile = MapGrid.getTile(neighbor.x, neighbor.z);

      if (
        tile &&
        (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE)
      ) {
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
  // Ели за городом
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

  // ==========================================================
  // Кролики
  // ==========================================================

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

  // ==========================================================
  // Стартовые буквы
  // ==========================================================

  _generateLetterSpawns(city) {
    const spawns = [
      { x: city.startX + 4, z: city.startZ + 5 },
      { x: city.startX + 5, z: city.startZ + 5 },
      { x: city.startX + 3, z: city.startZ + 5 },
      { x: city.startX + 12, z: city.startZ + 6 },
      { x: city.startX + 4, z: city.startZ + 14 }
    ];

    for (const point of spawns) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        continue;
      }

      if (tile.base === TILE_BASE.BUILDING || tile.base === TILE_BASE.WATER) {
        continue;
      }

      MapGrid.setBase(point.x, point.z, TILE_BASE.SIDEWALK, {
        silent: true,
        preserveOverlay: true
      });
    }

    return spawns;
  }

  // ==========================================================
  // Детерминированный генератор
  // ==========================================================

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