// ============================================================
// БУКВОГРАД
// Модуль 13: генерация стартового мира
// Файл: js/world/WorldGenerator.js
// ============================================================

import CONFIG, { getTypographySize } from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "./MapGrid.js";

/**
 * WorldGenerator создаёт стартовый мир.
 *
 * Требования дизайн-документа:
 * - карта 128×128;
 * - вокруг города изгибающаяся река шириной 3 клетки;
 * - 4 квартала 6×6 без учёта дорог, окружённых дорогой;
 * - перекрёсток в центре;
 * - 1 типография первого уровня;
 * - 2 жилых дома;
 * - 1 парк;
 * - 2 автобусные остановки, одна у типографии;
 * - ели на траве;
 * - 5 кроликов.
 */
class WorldGeneratorClass {
  constructor() {
    /**
     * Базовый размер квартала.
     *
     * @type {number}
     */
    this.blockSize = 6;

    /**
     * Ширина дороги в клетках.
     * Для стартовой генерации используем полноценные 2 клетки,
     * чтобы соответствовать правилу:
     * "Дорога: размер 2×1, 1 клетка - 1 полоса".
     *
     * @type {number}
     */
    this.roadThickness = 2;

    /**
     * Результаты последней генерации.
     *
     * @type {object|null}
     */
    this.lastSummary = null;

    /**
     * Сид для детерминированной случайности.
     *
     * @private
     * @type {number}
     */
    this._seed = 123456;
  }

  /**
   * Сгенерировать стартовый мир.
   *
   * @param {{seed?:number}} options
   * @returns {object} стартовая сводка
   */
  generate(options = {}) {
    this._seed = Number.isFinite(options.seed)
      ? options.seed
      : 123456;

    // Полностью очищаем карту.
    MapGrid.reset();

    // 1. Ландшафт и река.
    this._generateRiver();

    // 2. Стартовые кварталы и дороги.
    const city = this._generateCityBlocks();

    // 3. Тротуары внутри кварталов.
    this._generateSidewalks(city);

    // 4. Стартовые здания.
    const buildings = this._generateStartBuildings(city);

    // 5. Печатные станки типографии.
    const printStations = this._generatePrintStations(buildings.typography);

    // 6. Автобусные остановки.
    const busStops = this._generateBusStops();

    // 7. Ели.
    this._generateFirs(city);

    // 8. Точки появления кроликов.
    const rabbitSpawns = this._generateRabbitSpawns();

    // 9. Точки появления букв.
    const letterSpawns = this._generateLetterSpawns();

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

  /**
   * Генерация изгибающейся реки вокруг города.
   *
   * Река имеет ширину 3 клетки и проходит вокруг центральной части карты.
   *
   * @private
   */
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

        // Изгиб реки.
        // Несколько синусоид дают неровную, но предсказуемую форму.
        const wiggle =
          Math.sin(angle * 4) * 2.4 +
          Math.cos(angle * 7) * 1.2 +
          Math.sin(angle * 11) * 0.6;

        const riverRadius = baseRadius + wiggle;

        if (Math.abs(distance - riverRadius) <= riverWidth / 2) {
          MapGrid.setBase(x, z, TILE_BASE.WATER, {
            silent: true
          });
        }
      }
    }

    EventBus.emit(EVENTS.WORLD.RIVER_GENERATED, {
      width: riverWidth,
      baseRadius
    });

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
      reason: "river"
    });
  }

  /**
   * Генерация четырёх кварталов 6×6,
   * окружённых дорогами, с перекрёстком в центре.
   *
   * @private
   * @returns {object}
   */
  _generateCityBlocks() {
    const blockSize = this.blockSize;
    const road = this.roadThickness;

    // Схема:
    // дорога + квартал + дорога + квартал + дорога
    // 2 + 6 + 2 + 6 + 2 = 18
    const totalSize = road * 3 + blockSize * 2;

    const startX = Math.floor(MapGrid.width / 2 - totalSize / 2);
    const startZ = Math.floor(MapGrid.height / 2 - totalSize / 2);

    // Горизонтальные дорожные полосы.
    for (let i = 0; i < 3; i += 1) {
      const offset = startZ + i * (blockSize + road);

      MapGrid.fillRect(
        startX,
        offset,
        totalSize,
        road,
        TILE_BASE.ROAD
      );
    }

    // Вертикальные дорожные полосы.
    for (let i = 0; i < 3; i += 1) {
      const offset = startX + i * (blockSize + road);

      MapGrid.fillRect(
        offset,
        startZ,
        road,
        totalSize,
        TILE_BASE.ROAD
      );
    }

    // Координаты четырёх кварталов.
    const blockX1 = startX + road;
    const blockX2 = startX + road + blockSize + road;

    const blockZ1 = startZ + road;
    const blockZ2 = startZ + road + blockSize + road;

    const blocks = [
      {
        id: "blockNW",
        x: blockX1,
        z: blockZ1,
        width: blockSize,
        depth: blockSize,
        label: "Северо-западный квартал"
      },
      {
        id: "blockNE",
        x: blockX2,
        z: blockZ1,
        width: blockSize,
        depth: blockSize,
        label: "Северо-восточный квартал"
      },
      {
        id: "blockSW",
        x: blockX1,
        z: blockZ2,
        width: blockSize,
        depth: blockSize,
        label: "Юго-западный квартал"
      },
      {
        id: "blockSE",
        x: blockX2,
        z: blockZ2,
        width: blockSize,
        depth: blockSize,
        label: "Юго-восточный квартал"
      }
    ];

    // Заполняем кварталы травой, чтобы убрать случайные следы реки.
    for (const block of blocks) {
      MapGrid.fillRect(
        block.x,
        block.z,
        block.width,
        block.depth,
        TILE_BASE.GRASS
      );
    }

    const city = {
      startX,
      startZ,
      totalSize,
      blocks,
      center: {
        x: MapGrid.width / 2,
        z: MapGrid.height / 2
      },
      bounds: {
        minX: startX,
        maxX: startX + totalSize,
        minZ: startZ,
        maxZ: startZ + totalSize
      }
    };

    return city;
  }

  /**
   * Тротуары внутри кварталов.
   *
   * Для стартовой генерации делаем тротуарное кольцо
   * по внутреннему периметру каждого квартала.
   * Это обеспечивает базовую связность дверей зданий.
   *
   * @private
   * @param {object} city
   */
  _generateSidewalks(city) {
    for (const block of city.blocks) {
      this._placeSidewalkRing(block.x, block.z, block.width, block.depth);
    }

    // Дополнительные дорожки к ключевым точкам.
    // Их добавим вместе со зданиями.
  }

  /**
   * Разместить тротуарное кольцо по периметру квартала.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {number} width
   * @param {number} depth
   */
  _placeSidewalkRing(x, z, width, depth) {
    // Верхняя и нижняя линии.
    for (let dx = 0; dx < width; dx += 1) {
      MapGrid.setBase(x + dx, z, TILE_BASE.SIDEWALK, { silent: true });
      MapGrid.setBase(
        x + dx,
        z + depth - 1,
        TILE_BASE.SIDEWALK,
        { silent: true }
      );
    }

    // Левая и правая линии.
    for (let dz = 0; dz < depth; dz += 1) {
      MapGrid.setBase(x, z + dz, TILE_BASE.SIDEWALK, { silent: true });
      MapGrid.setBase(
        x + width - 1,
        z + dz,
        TILE_BASE.SIDEWALK,
        { silent: true }
      );
    }

    EventBus.emit(EVENTS.MAP.SIDEWALK_NETWORK_CHANGED, {
      x,
      z,
      width,
      depth
    });
  }

  /**
   * Размещение стартовых зданий:
   * - типография в северо-западном квартале;
   * - дом в северо-восточном квартале;
   * - дом в юго-западном квартале;
   * - парк в юго-восточном квартале.
   *
   * @private
   * @param {object} city
   * @returns {object}
   */
  _generateStartBuildings(city) {
    const [blockNW, blockNE, blockSW, blockSE] = city.blocks;

    const typographyInfo = this._placeTypography(blockNW);
    const house1Info = this._placeHouse(blockNE, "house_1");
    const house2Info = this._placeHouse(blockSW, "house_2");
    const parkInfo = this._placePark(blockSE);

    return {
      typography: typographyInfo,
      houses: [house1Info, house2Info],
      park: parkInfo
    };
  }

  /**
   * Разместить типографию.
   *
   * @private
   * @param {object} block
   * @returns {object}
   */
  _placeTypography(block) {
    const level = CONFIG.START.typographyLevel;
    const size = getTypographySize(level);

    // Размещаем типографию ближе к северной части квартала,
    // чтобы печатные станки оказались перед ней с юга.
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

    // Тротуар перед типографией.
    const frontZ = z + size.length;

    for (let dx = 0; dx < size.width; dx += 1) {
      MapGrid.setBase(x + dx, frontZ, TILE_BASE.SIDEWALK, {
        silent: true
      });
    }

    // Дополнительная дорожка к тротуарному кольцу квартала.
    const pathX = x + Math.floor(size.width / 2);

    for (let pz = frontZ; pz < block.z + block.depth; pz += 1) {
      MapGrid.setBase(pathX, pz, TILE_BASE.SIDEWALK, {
        silent: true
      });
    }

    return {
      ...objectInfo,
      door: {
        x: x + Math.floor(size.width / 2),
        z: frontZ
      },
      frontSidewalkZ: frontZ
    };
  }

  /**
   * Разместить жилой дом.
   *
   * Дверь дома должна выходить на тротуар,
   * а гараж - на дорогу.
   *
   * @private
   * @param {object} block
   * @param {string} id
   * @returns {object}
   */
  _placeHouse(block, id) {
    // Размер жилого дома 2×3.
    const width = CONFIG.BUILDINGS.house.size[0];
    const depth = CONFIG.BUILDINGS.house.size[1];

    // Дом размещаем ближе к северной дороге,
    // чтобы гараж смотрел на север,
    // а дверь - на юг, к тротуару.
    const x = block.x + 1;
    const z = block.z;

    const objectInfo = {
      id,
      type: "house",
      x,
      z,
      width,
      depth,
      rotation: 0
    };

    MapGrid.placeObject(objectInfo);

    // Дверь с южной стороны дома.
    const door = {
      x: x + Math.floor(width / 2),
      z: z + depth
    };

    // Тротуар у двери.
    MapGrid.setBase(door.x, door.z, TILE_BASE.SIDEWALK, {
      silent: true
    });

    // Гараж с северной стороны дома.
    // Севернее дома находится дорожная полоса.
    const garage = {
      x: x + Math.floor(width / 2),
      z: z - 1
    };

    // Дорожка от двери к тротуарному кольцу.
    for (
      let pz = door.z;
      pz < block.z + block.depth;
      pz += 1
    ) {
      MapGrid.setBase(door.x, pz, TILE_BASE.SIDEWALK, {
        silent: true
      });
    }

    return {
      ...objectInfo,
      door,
      garage
    };
  }

  /**
   * Разместить парк.
   *
   * Парк:
   * - цена 512;
   * - размер 3×3;
   * - внутри тротуар крест-накрест;
   * - ели по углам.
   *
   * @private
   * @param {object} block
   * @returns {object}
   */
  _placePark(block) {
    const width = CONFIG.BUILDINGS.park.size[0];
    const depth = CONFIG.BUILDINGS.park.size[1];

    const x = block.x + Math.floor((block.width - width) / 2);
    const z = block.z + Math.floor((block.depth - depth) / 2);

    // Основа парка.
    MapGrid.fillRect(x, z, width, depth, TILE_BASE.PARK);

    // Тротуар крест-накрест внутри парка.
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

    // Ели по углам парка.
    const corners = [
      { x, z },
      { x: x + width - 1, z },
      { x, z: z + depth - 1 },
      { x: x + width - 1, z: z + depth - 1 }
    ];

    for (const corner of corners) {
      // Если угол не занят тротуаром, сажаем ель.
      const tile = MapGrid.getTile(corner.x, corner.z);

      if (tile && tile.base === TILE_BASE.PARK) {
        MapGrid.setOverlay(corner.x, corner.z, TILE_OVERLAY.FIR, {
          objectId: `park_fir_${corner.x}_${corner.z}`
        });
      }
    }

    return {
      id: "park_1",
      type: "park",
      x,
      z,
      width,
      depth,
      centerX,
      centerZ
    };
  }

  /**
   * Разместить печатные станки типографии.
   *
   * Печатный станок - это клетка тротуара с жёлтым диском.
   * Когда буква встаёт на него, диск становится зелёным.
   *
   * @private
   * @param {object} typographyInfo
   * @returns {Array<object>}
   */
  _generatePrintStations(typographyInfo) {
    const stations = [];

    const level = typographyInfo.level || CONFIG.START.typographyLevel;
    const size = getTypographySize(level);

    // Количество станков соответствует максимальной длине слова.
    const stationCount = size.length;

    const startX = typographyInfo.x;
    const stationZ = typographyInfo.frontSidewalkZ;

    for (let i = 0; i < stationCount; i += 1) {
      const x = startX + i;
      const z = stationZ;

      // Клетка должна быть тротуаром.
      MapGrid.setBase(x, z, TILE_BASE.SIDEWALK, {
        silent: true
      });

      MapGrid.setOverlay(x, z, TILE_OVERLAY.PRINT_STATION, {
        objectId: `printStation_${i + 1}`
      });

      stations.push({
        id: `printStation_${i + 1}`,
        typographyId: typographyInfo.id,
        slotIndex: i,
        x,
        z,
        state: "free"
      });
    }

    return stations;
  }

  /**
   * Разместить автобусные остановки.
   *
   * По дизайн-документу:
   * - 2 автобусные остановки;
   * - одна из них у типографии.
   *
   * @private
   * @returns {Array<object>}
   */
  _generateBusStops() {
    const stops = [];

    // Остановка рядом с типографией.
    // Используем тротуар перед типографией.
    const typographyStop = {
      id: "busStop_typography",
      x: 60,
      z: 60
    };

    // Остановка рядом с парком и домами.
    const parkStop = {
      id: "busStop_park",
      x: 65,
      z: 60
    };

    const candidates = [typographyStop, parkStop];

    for (const stop of candidates) {
      // Остановка должна стоять на тротуаре.
      MapGrid.setBase(stop.x, stop.z, TILE_BASE.SIDEWALK, {
        silent: true
      });

      MapGrid.setOverlay(stop.x, stop.z, TILE_OVERLAY.BUS_STOP, {
        objectId: stop.id
      });

      stops.push({
        ...stop,
        type: "busStop"
      });
    }

    return stops;
  }

  /**
   * Расставить ели на свободных клетках травы.
   *
   * @private
   * @param {object} city
   */
  _generateFirs(city) {
    const random = this._createSeededRandom(this._seed + 777);
    const density = CONFIG.WORLD.firDensity;

    const cityBounds = city.bounds;

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        // Ели растут только на траве.
        if (tile.base !== TILE_BASE.GRASS) {
          continue;
        }

        if (tile.overlay !== TILE_OVERLAY.NONE) {
          continue;
        }

        if (tile.blocked) {
          continue;
        }

        // Не сажаем ели впритык к стартовым кварталам.
        const insideCityZone =
          x >= cityBounds.minX - 3 &&
          x <= cityBounds.maxX + 3 &&
          z >= cityBounds.minZ - 3 &&
          z <= cityBounds.maxZ + 3;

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

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
      reason: "firs"
    });
  }

  /**
   * Подготовить точки появления кроликов.
   *
   * Кролики:
   - всего 5;
   - не заходят в воду;
   - не заходят на клетки зданий;
   - могут бегать по дорогам и мостам.
   *
   * @private
   * @returns {Array<{x:number, z:number}>}
   */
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

      // Кролик не должен появляться в воде.
      if (tile.base === TILE_BASE.WATER) {
        continue;
      }

      // Кролик не должен появляться на клетках зданий.
      if (tile.base === TILE_BASE.BUILDING) {
        continue;
      }

      if (tile.blocked) {
        continue;
      }

      spawns.push({ x, z });
    }

    // Если не нашли достаточно безопасных мест,
    // добавляем запасные точки рядом с центром.
    while (spawns.length < requiredCount) {
      spawns.push({
        x: Math.floor(MapGrid.width / 2) + spawns.length,
        z: Math.floor(MapGrid.height / 2) + spawns.length
      });
    }

    EventBus.emit(EVENTS.WORLD.RABBIT_SPAWNED, {
      count: spawns.length
    });

    return spawns;
  }

  /**
   * Подготовить точки появления стартовых букв.
   *
   * @private
   * @returns {Array<{x:number, z:number}>}
   */
  _generateLetterSpawns() {
    // Стартовые точки рядом с тротуарами и зданиями.
    // Позже система букв создаст сами сущности.
    const spawns = [
      { x: 58, z: 60 },
      { x: 59, z: 60 },
      { x: 60, z: 60 },
      { x: 66, z: 60 },
      { x: 67, z: 60 },
      { x: 58, z: 67 },
      { x: 57, z: 67 }
    ];

    // Гарантируем, что все эти клетки являются тротуарами.
    for (const point of spawns) {
      MapGrid.setBase(point.x, point.z, TILE_BASE.SIDEWALK, {
        silent: true
      });
    }

    return spawns;
  }

  /**
   * Простой детерминированный генератор случайных чисел.
   *
   * @private
   * @param {number} seed
   * @returns {Function}
   */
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

/**
 * Единый экземпляр генератора мира.
 */
export const WorldGenerator = new WorldGeneratorClass();

export default WorldGenerator;