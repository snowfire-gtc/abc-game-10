// ============================================================
// БУКВОГРАД
// Модуль 20: строительство игроком
// Файл: js/buildings/BuildSystem.js
// ============================================================

import CONFIG, {
  getTypographyPrice,
  getTypographySize
} from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid, {
  TILE_BASE,
  TILE_OVERLAY
} from "../world/MapGrid.js";
import BuildingRegistry from "./BuildingRegistry.js";

/**
 * Категории строительства.
 */
export const BUILD_CATEGORY = Object.freeze({
  ROAD: "road",
  BUILDING: "building",
  TRANSPORT: "transport",
  ENVIRONMENT: "environment",
  LANDSCAPE: "landscape"
});

/**
 * Типы строительных действий.
 */
const BUILD_KIND = Object.freeze({
  TILE_BASE: "tileBase",
  ROAD_SEGMENT: "roadSegment",
  OVERLAY: "overlay",
  FOOTPRINT: "footprint",
  BUILDING: "building",
  PARK: "park",
  BUS_STOP: "busStop",
  DOCK: "dock",
  DEMOLISH: "demolish"
});

/**
 * Описание строительных предметов.
 *
 * Цены и размеры берутся из конфигурации.
 */
const BUILD_ITEMS = [
  // ==========================================================
  // Дорожная система
  // ==========================================================

  {
    id: "sidewalk",
    category: BUILD_CATEGORY.ROAD,
    label: "Тротуар",
    price: CONFIG.BUILDINGS.sidewalk.price,
    size: CONFIG.BUILDINGS.sidewalk.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.SIDEWALK,
    description: "По нему можно ходить пешком."
  },

  {
    id: "road",
    category: BUILD_CATEGORY.ROAD,
    label: "Дорога",
    price: CONFIG.BUILDINGS.road.price,
    size: CONFIG.BUILDINGS.road.size,
    kind: BUILD_KIND.ROAD_SEGMENT,
    base: TILE_BASE.ROAD,
    description: "1 клетка - 1 полоса."
  },

  {
    id: "pedestrianBridge",
    category: BUILD_CATEGORY.ROAD,
    label: "Пешеходный мост",
    price: CONFIG.BUILDINGS.pedestrianBridge.price,
    size: CONFIG.BUILDINGS.pedestrianBridge.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.PEDESTRIAN_BRIDGE,
    requiresWater: true,
    description: "Строится через воду. Только для пешеходов."
  },

  {
    id: "roadBridge",
    category: BUILD_CATEGORY.ROAD,
    label: "Дорожный мост",
    price: CONFIG.BUILDINGS.roadBridge.price,
    size: CONFIG.BUILDINGS.roadBridge.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.ROAD_BRIDGE,
    requiresWater: true,
    description: "Строится через воду. Для наземного транспорта."
  },

  {
    id: "crosswalk",
    category: BUILD_CATEGORY.ROAD,
    label: "Пешеходный переход",
    price: CONFIG.BUILDINGS.crosswalk.price,
    size: CONFIG.BUILDINGS.crosswalk.size,
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.CROSSWALK,
    requiresRoad: true,
    description: "Транспорт обязательно пропускает пешехода."
  },

  {
    id: "trafficLight",
    category: BUILD_CATEGORY.ROAD,
    label: "Светофор",
    price: CONFIG.BUILDINGS.trafficLight.price,
    size: [1, 1],
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.TRAFFIC_LIGHT,
    requiresNearRoad: true,
    description: "Регулирует движение на перекрёстке."
  },

  {
    id: "streetLamp",
    category: BUILD_CATEGORY.ROAD,
    label: "Уличный фонарь",
    price: CONFIG.BUILDINGS.streetLamp.price,
    size: CONFIG.BUILDINGS.streetLamp.size,
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.STREET_LAMP,
    requiresSidewalk: true,
    description: "Ускоряет движение в радиусе 3 клеток."
  },

  {
    id: "parking",
    category: BUILD_CATEGORY.ROAD,
    label: "Парковка",
    price: CONFIG.BUILDINGS.parking.price,
    size: CONFIG.BUILDINGS.parking.size,
    kind: BUILD_KIND.FOOTPRINT,
    base: TILE_BASE.PARKING,
    description: "Буква может оставить машину на время посещения здания."
  },

  // ==========================================================
  // Здания
  // ==========================================================

  {
    id: "house",
    category: BUILD_CATEGORY.BUILDING,
    label: "Жилой дом",
    price: CONFIG.BUILDINGS.house.price,
    size: CONFIG.BUILDINGS.house.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "house",
    description: "2 этажа. В каждой клетке этажа живёт 1 буква."
  },

  {
    id: "apartment",
    category: BUILD_CATEGORY.BUILDING,
    label: "Многоэтажка",
    price: CONFIG.BUILDINGS.apartment.price,
    size: CONFIG.BUILDINGS.apartment.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "apartment",
    description: "5 этажей. Больше жилплощади для букв."
  },

  {
    id: "typography",
    category: BUILD_CATEGORY.BUILDING,
    label: "Типография",
    price: 256,
    size: [3, 2],
    kind: BUILD_KIND.BUILDING,
    buildingType: "typography",
    dynamicPrice: true,
    dynamicSize: true,
    description: "Уровень определяет максимальную длину слова."
  },

  {
    id: "mall",
    category: BUILD_CATEGORY.BUILDING,
    label: "Торговый центр",
    price: CONFIG.BUILDINGS.mall.price,
    size: CONFIG.BUILDINGS.mall.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "mall",
    description: "Здесь буквы покупают товары."
  },

  {
    id: "zags",
    category: BUILD_CATEGORY.BUILDING,
    label: "ЗАГС",
    price: CONFIG.BUILDINGS.zags.price,
    size: [3, 3],
    kind: BUILD_KIND.BUILDING,
    buildingType: "zags",
    description: "Здесь буквы создают семьи."
  },

  {
    id: "hospital",
    category: BUILD_CATEGORY.BUILDING,
    label: "Больница",
    price: CONFIG.BUILDINGS.hospital.price,
    size: [4, 4],
    kind: BUILD_KIND.BUILDING,
    buildingType: "hospital",
    description: "Сюда скорая привозит пациентов."
  },

  {
    id: "kindergarten",
    category: BUILD_CATEGORY.BUILDING,
    label: "Детский сад",
    price: CONFIG.BUILDINGS.kindergarten.price,
    size: [3, 3],
    kind: BUILD_KIND.BUILDING,
    buildingType: "kindergarten",
    description: "Сюда ходят буквы-ляли."
  },

  {
    id: "school",
    category: BUILD_CATEGORY.BUILDING,
    label: "Школа",
    price: CONFIG.BUILDINGS.school.price,
    size: [4, 3],
    kind: BUILD_KIND.BUILDING,
    buildingType: "school",
    description: "Сюда ходят буквы-ученики."
  },

  // ==========================================================
  // Транспорт
  // ==========================================================

  {
    id: "carDealer",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Автосалон",
    price: CONFIG.BUILDINGS.carDealer.price,
    size: CONFIG.BUILDINGS.carDealer.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "carDealer",
    description: "Здесь буквы покупают автомобили."
  },

  {
    id: "busDepot",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Автомобильное депо",
    price: CONFIG.BUILDINGS.busDepot.price,
    size: CONFIG.BUILDINGS.busDepot.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "busDepot",
    description: "Здесь игрок покупает автобусы."
  },

  {
    id: "seaDepot",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Морское депо",
    price: CONFIG.BUILDINGS.seaDepot.price,
    size: CONFIG.BUILDINGS.seaDepot.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "seaDepot",
    description: "Здесь игрок покупает речные трамваи."
  },

  {
    id: "busStop",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Автобусная остановка",
    price: CONFIG.BUILDINGS.busStop.price,
    size: CONFIG.BUILDINGS.busStop.size,
    kind: BUILD_KIND.BUS_STOP,
    description: "Клетка тротуара с крышей и знаком остановки."
  },

  {
    id: "dock",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Причал",
    price: CONFIG.BUILDINGS.dock.price,
    size: CONFIG.BUILDINGS.dock.size,
    kind: BUILD_KIND.DOCK,
    description: "Тротуар со знаком и вода для швартовки."
  },

  // ==========================================================
  // Окружение
  // ==========================================================

  {
    id: "park",
    category: BUILD_CATEGORY.ENVIRONMENT,
    label: "Парк",
    price: CONFIG.BUILDINGS.park.price,
    size: CONFIG.BUILDINGS.park.size,
    kind: BUILD_KIND.PARK,
    description: "Тротуар крест-накрест, скамейки и ели по углам."
  },

  {
    id: "fountain",
    category: BUILD_CATEGORY.ENVIRONMENT,
    label: "Фонтан",
    price: CONFIG.BUILDINGS.fountain.price,
    size: CONFIG.BUILDINGS.fountain.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "fountain",
    description: "Декоративный объект."
  },

  {
    id: "mayorStatue",
    category: BUILD_CATEGORY.ENVIRONMENT,
    label: "Статуя мэра",
    price: CONFIG.BUILDINGS.mayorStatue.price,
    size: CONFIG.BUILDINGS.mayorStatue.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "mayorStatue",
    description: "Престижный декоративный объект."
  },

  // ==========================================================
  // Ландшафт
  // ==========================================================

  {
    id: "demolish",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Снос",
    price: CONFIG.BUILDINGS.landscape.demolish.price,
    size: [1, 1],
    kind: BUILD_KIND.DEMOLISH,
    description: "Удаляет объект или покрытие."
  },

  {
    id: "grass",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Клетка травы",
    price: CONFIG.BUILDINGS.landscape.grass.price,
    size: CONFIG.BUILDINGS.landscape.grass.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.GRASS,
    description: "Обычная трава."
  },

  {
    id: "water",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Клетка воды",
    price: CONFIG.BUILDINGS.landscape.water.price,
    size: CONFIG.BUILDINGS.landscape.water.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.WATER,
    description: "Вода."
  },

  {
    id: "fir",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Клетка ели",
    price: CONFIG.BUILDINGS.landscape.fir.price,
    size: CONFIG.BUILDINGS.landscape.fir.size,
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.FIR,
    requiresGrass: true,
    description: "Ель на траве."
  }
];

/**
 * Система строительства.
 *
 * Отвечает за выбор объекта, проверку размещения
 * и фактическое изменение карты/реестра зданий.
 */
class BuildSystemClass {
  constructor() {
    /**
     * Активен ли режим строительства.
     *
     * @type {boolean}
     */
    this.active = false;

    /**
     * Текущий выбранный предмет.
     *
     * @type {object|null}
     */
    this.currentItem = null;

    /**
     * Текущий поворот здания.
     *
     * @type {number}
     */
    this.rotation = 0;

    /**
     * Уровень типографии для текущего строительства.
     *
     * @type {number}
     */
    this.typographyLevel = 1;

    /**
     * Кошелёк игрока.
     * Позже будет заменён модулем экономики.
     *
     * По умолчанию - песочница с бесконечными токенами.
     *
     * @type {{getTokens:Function, spend:Function}}
     */
    this.wallet = {
      getTokens: () => Infinity,
      spend: () => true
    };

    /**
     * Последний рассчитанный призрак постройки.
     *
     * @type {object|null}
     */
    this.lastGhost = null;
  }

  /**
   * Подключить кошелёк игрока.
   *
   * @param {{getTokens:Function, spend:Function}} wallet
   */
  setWallet(wallet) {
    if (wallet && typeof wallet.getTokens === "function") {
      this.wallet = wallet;
    }
  }

  /**
   * Получить список категорий строительства.
   *
   * @returns {Array<object>}
   */
  getCategories() {
    return [
      {
        id: BUILD_CATEGORY.ROAD,
        label: "Дороги",
        icon: "🛣"
      },
      {
        id: BUILD_CATEGORY.BUILDING,
        label: "Здания",
        icon: "🏠"
      },
      {
        id: BUILD_CATEGORY.TRANSPORT,
        label: "Транспорт",
        icon: "🚌"
      },
      {
        id: BUILD_CATEGORY.ENVIRONMENT,
        label: "Окружение",
        icon: "🌳"
      },
      {
        id: BUILD_CATEGORY.LANDSCAPE,
        label: "Ландшафт",
        icon: "⛰"
      }
    ];
  }

  /**
   * Получить предметы категории.
   *
   * @param {string} categoryId
   * @returns {Array<object>}
   */
  getItemsByCategory(categoryId) {
    return BUILD_ITEMS.filter((item) => item.category === categoryId);
  }

  /**
   * Получить предмет по идентификатору.
   *
   * @param {string} itemId
   * @returns {object|null}
   */
  getItem(itemId) {
    return BUILD_ITEMS.find((item) => item.id === itemId) || null;
  }

  /**
   * Войти в режим строительства.
   *
   * @param {string} itemId
   */
  enterBuildMode(itemId) {
    const item = this.getItem(itemId);

    if (!item) {
      console.warn(`[BuildSystem] Неизвестный предмет: ${itemId}`);
      return;
    }

    this.active = true;
    this.currentItem = item;
    this.rotation = 0;

    EventBus.emit(EVENTS.BUILD.MODE_ENTERED, {
      itemId: item.id,
      category: item.category
    });

    EventBus.emit(EVENTS.BUILD.ITEM_SELECTED, {
      itemId: item.id,
      category: item.category
    });
  }

  /**
   * Выйти из режима строительства.
   */
  exitBuildMode() {
    if (!this.active) {
      return;
    }

    this.active = false;
    this.currentItem = null;
    this.lastGhost = null;

    EventBus.emit(EVENTS.BUILD.MODE_EXITED, {});
  }

  /**
   * Переключить режим строительства.
   * Если выбрана та же категория/предмет, можно выйти.
   *
   * @param {string} itemId
   */
  toggleBuildMode(itemId) {
    if (this.active && this.currentItem && this.currentItem.id === itemId) {
      this.exitBuildMode();
      return;
    }

    this.enterBuildMode(itemId);
  }

  /**
   * Повернуть здание.
   * Клавиша Пробел при постройке.
   */
  rotate() {
    this.rotation = (this.rotation + 90) % 360;

    EventBus.emit(EVENTS.BUILD.BUILDING_ROTATED, {
      itemId: this.currentItem ? this.currentItem.id : null,
      rotation: this.rotation
    });
  }

  /**
   * Установить уровень типографии.
   *
   * @param {number} level
   */
  setTypographyLevel(level) {
    this.typographyLevel = Math.max(
      1,
      Math.min(CONFIG.BUILDINGS.typography.maxLevel, level)
    );
  }

  /**
   * Получить цену предмета.
   *
   * @param {object} item
   * @returns {number}
   */
  getItemPrice(item) {
    if (!item) {
      return 0;
    }

    if (item.dynamicPrice && item.buildingType === "typography") {
      return getTypographyPrice(this.typographyLevel);
    }

    return Number(item.price) || 0;
  }

  /**
   * Получить размер предмета с учётом поворота.
   *
   * @param {object} item
   * @returns {{width:number, depth:number}}
   */
  getItemFootprint(item) {
    let width = 1;
    let depth = 1;

    if (item.dynamicSize && item.buildingType === "typography") {
      const size = getTypographySize(this.typographyLevel);
      width = size.width;
      depth = size.length;
    } else if (Array.isArray(item.size)) {
      width = item.size[0];
      depth = item.size[1];
    }

    if (this.rotation === 90 || this.rotation === 270) {
      [width, depth] = [depth, width];
    }

    return { width, depth };
  }

  /**
   * Рассчитать состояние призрака постройки.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @returns {object}
   */
  getGhost(tileX, tileZ) {
    if (!this.active || !this.currentItem) {
      return {
        active: false,
        valid: false,
        warnings: [],
        errors: ["Нет выбранного предмета"]
      };
    }

    const item = this.currentItem;
    const footprint = this.getItemFootprint(item);
    const price = this.getItemPrice(item);

    const validation = this._validatePlacement(item, tileX, tileZ);

    const ghost = {
      active: true,
      itemId: item.id,
      category: item.category,
      x: tileX,
      z: tileZ,
      rotation: this.rotation,
      width: footprint.width,
      depth: footprint.depth,
      price,
      canAfford: this._canAfford(price),
      valid: validation.valid,
      warnings: validation.warnings,
      errors: validation.errors,
      tiles: this._getFootprintTiles(tileX, tileZ, footprint.width, footprint.depth)
    };

    this.lastGhost = ghost;

    EventBus.emit(EVENTS.BUILD.GHOST_UPDATED, ghost);

    if (ghost.valid && ghost.canAfford) {
      if (ghost.warnings.length > 0) {
        EventBus.emit(EVENTS.BUILD.PLACEMENT_WARNING, ghost);
      } else {
        EventBus.emit(EVENTS.BUILD.PLACEMENT_VALID, ghost);
      }
    } else {
      EventBus.emit(EVENTS.BUILD.PLACEMENT_INVALID, ghost);
    }

    return ghost;
  }

  /**
   * Попытаться построить выбранный объект в клетке.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @returns {boolean}
   */
  tryPlace(tileX, tileZ) {
    if (!this.active || !this.currentItem) {
      return false;
    }

    const item = this.currentItem;
    const ghost = this.getGhost(tileX, tileZ);

    if (!ghost.valid) {
      EventBus.emit(EVENTS.BUILD.OBJECT_FAILED, {
        itemId: item.id,
        x: tileX,
        z: tileZ,
        errors: ghost.errors
      });

      return false;
    }

    if (!ghost.canAfford) {
      EventBus.emit(EVENTS.ECONOMY.INSUFFICIENT_FUNDS, {
        price: ghost.price,
        itemId: item.id
      });

      EventBus.emit(EVENTS.BUILD.OBJECT_FAILED, {
        itemId: item.id,
        x: tileX,
        z: tileZ,
        errors: ["Недостаточно токенов"]
      });

      return false;
    }

    const spent = this._spend(ghost.price, item);

    if (!spent) {
      EventBus.emit(EVENTS.BUILD.OBJECT_FAILED, {
        itemId: item.id,
        x: tileX,
        z: tileZ,
        errors: ["Кошелёк отклонил оплату"]
      });

      return false;
    }

    const placed = this._placeItem(item, tileX, tileZ);

    if (!placed) {
      EventBus.emit(EVENTS.BUILD.OBJECT_FAILED, {
        itemId: item.id,
        x: tileX,
        z: tileZ,
        errors: ["Ошибка размещения"]
      });

      return false;
    }

    EventBus.emit(EVENTS.BUILD.OBJECT_PLACED, {
      itemId: item.id,
      category: item.category,
      x: tileX,
      z: tileZ,
      rotation: this.rotation,
      price: ghost.price
    });

    return true;
  }

  /**
   * Внутренняя проверка размещения.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {{valid:boolean, warnings:Array<string>, errors:Array<string>}}
   */
  _validatePlacement(item, x, z) {
    const warnings = [];
    const errors = [];

    if (!MapGrid.isInBounds(x, z)) {
      errors.push("За пределами карты");

      return { valid: false, warnings, errors };
    }

    const footprint = this.getItemFootprint(item);

    switch (item.kind) {
      case BUILD_KIND.TILE_BASE:
        this._validateTileBase(item, x, z, errors);
        break;

      case BUILD_KIND.ROAD_SEGMENT:
        this._validateRoadSegment(item, x, z, footprint, errors);
        break;

      case BUILD_KIND.OVERLAY:
        this._validateOverlay(item, x, z, errors);
        break;

      case BUILD_KIND.FOOTPRINT:
        this._validateFootprintBase(item, x, z, footprint, errors);
        break;

      case BUILD_KIND.BUILDING:
        this._validateBuilding(item, x, z, footprint, warnings, errors);
        break;

      case BUILD_KIND.PARK:
        this._validatePark(item, x, z, footprint, errors);
        break;

      case BUILD_KIND.BUS_STOP:
        this._validateBusStop(item, x, z, errors);
        break;

      case BUILD_KIND.DOCK:
        this._validateDock(item, x, z, footprint, errors);
        break;

      case BUILD_KIND.DEMOLISH:
        this._validateDemolish(x, z, errors);
        break;

      default:
        errors.push("Неизвестный тип строительства");
    }

    return {
      valid: errors.length === 0,
      warnings,
      errors
    };
  }

  /**
   * Проверка обычной замены базовой клетки.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {Array<string>} errors
   */
  _validateTileBase(item, x, z, errors) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      errors.push("Нет клетки");
      return;
    }

    if (tile.objectId) {
      errors.push("Клетка занята объектом");
      return;
    }

    if (item.requiresWater && tile.base !== TILE_BASE.WATER) {
      errors.push("Нужно строить на воде");
      return;
    }

    if (!item.requiresWater && tile.base === TILE_BASE.WATER) {
      errors.push("Нельзя строить на воде");
      return;
    }

    if (tile.base === TILE_BASE.BUILDING) {
      errors.push("Нельзя строить на здании");
    }
  }

  /**
   * Проверка сегмента дороги.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @param {Array<string>} errors
   */
  _validateRoadSegment(item, x, z, footprint, errors) {
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    for (const point of tiles) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        errors.push("Часть дороги вне карты");
        return;
      }

      if (tile.base === TILE_BASE.WATER) {
        errors.push("Дорога не может стоять на воде без моста");
        return;
      }

      if (tile.base === TILE_BASE.BUILDING) {
        errors.push("Дорога не может стоять на здании");
        return;
      }

      if (tile.objectId) {
        errors.push("Клетка занята объектом");
        return;
      }
    }
  }

  /**
   * Проверка верхнего слоя.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {Array<string>} errors
   */
  _validateOverlay(item, x, z, errors) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      errors.push("Нет клетки");
      return;
    }

    if (item.requiresRoad) {
      if (tile.base !== TILE_BASE.ROAD && tile.base !== TILE_BASE.ROAD_BRIDGE) {
        errors.push("Переход строится только на дороге");
        return;
      }
    }

    if (item.requiresSidewalk) {
      if (tile.base !== TILE_BASE.SIDEWALK) {
        errors.push("Можно строить только на тротуаре");
        return;
      }
    }

    if (item.requiresGrass) {
      if (tile.base !== TILE_BASE.GRASS) {
        errors.push("Можно ставить только на траву");
        return;
      }
    }

    if (item.requiresNearRoad) {
      if (!this._isAdjacentToRoad(x, z)) {
        errors.push("Светофор должен стоять рядом с дорогой");
        return;
      }
    }

    if (tile.overlay !== TILE_OVERLAY.NONE) {
      errors.push("Клетка уже занята верхним объектом");
    }
  }

  /**
   * Проверка площадки: парковка и похожие объекты.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @param {Array<string>} errors
   */
  _validateFootprintBase(item, x, z, footprint, errors) {
    const canPlace = MapGrid.canPlaceFootprint(
      x,
      z,
      footprint.width,
      footprint.depth,
      {
        allowWater: false
      }
    );

    if (!canPlace) {
      errors.push("Недостаточно свободного места");
    }
  }

  /**
   * Проверка здания.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @param {Array<string>} warnings
   * @param {Array<string>} errors
   */
  _validateBuilding(item, x, z, footprint, warnings, errors) {
    const canPlace = MapGrid.canPlaceFootprint(
      x,
      z,
      footprint.width,
      footprint.depth,
      {
        allowWater: false
      }
    );

    if (!canPlace) {
      errors.push("Недостаточно свободного места");
      return;
    }

    // Предупреждения о двери и гараже.
    // По дизайн-документу при строительстве игроком
    // это не блокирует строительство, а только поясняет.
    const door = this._estimateDoorPosition(x, z, footprint);
    const garage = this._estimateGaragePosition(x, z, footprint);

    if (door) {
      const doorTile = MapGrid.getTile(door.x, door.z);

      if (!doorTile || doorTile.base !== TILE_BASE.SIDEWALK) {
        warnings.push("Дверь не соединена с тротуаром");
      }
    }

    if (garage) {
      const garageTile = MapGrid.getTile(garage.x, garage.z);

      const garageConnected =
        garageTile &&
        (
          garageTile.base === TILE_BASE.ROAD ||
          garageTile.base === TILE_BASE.ROAD_BRIDGE ||
          garageTile.base === TILE_BASE.PARKING
        );

      if (!garageConnected) {
        warnings.push("Гараж не соединён с дорогой");
      }
    }
  }

  /**
   * Проверка парка.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @param {Array<string>} errors
   */
  _validatePark(item, x, z, footprint, errors) {
    const canPlace = MapGrid.canPlaceFootprint(
      x,
      z,
      footprint.width,
      footprint.depth,
      {
        allowWater: false
      }
    );

    if (!canPlace) {
      errors.push("Недостаточно свободного места для парка");
    }
  }

  /**
   * Проверка автобусной остановки.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {Array<string>} errors
   */
  _validateBusStop(item, x, z, errors) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      errors.push("Нет клетки");
      return;
    }

    if (tile.base !== TILE_BASE.SIDEWALK) {
      errors.push("Остановка ставится только на тротуар");
      return;
    }

    if (tile.overlay !== TILE_OVERLAY.NONE) {
      errors.push("Тротуар уже занят другим объектом");
    }
  }

  /**
   * Проверка причала.
   *
   * Причал 2×1:
   * одна клетка тротуара и одна клетка воды.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @param {Array<string>} errors
   */
  _validateDock(item, x, z, footprint, errors) {
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    if (tiles.length < 2) {
      errors.push("Причал требует 2 клетки");
      return;
    }

    let hasWater = false;
    let hasLand = false;

    for (const point of tiles) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        errors.push("Причал выходит за пределы карты");
        return;
      }

      if (tile.base === TILE_BASE.WATER) {
        hasWater = true;
      }

      if (
        tile.base === TILE_BASE.GRASS ||
        tile.base === TILE_BASE.SIDEWALK
      ) {
        hasLand = true;
      }

      if (tile.objectId) {
        errors.push("Клетка занята объектом");
        return;
      }
    }

    if (!hasWater) {
      errors.push("Причал должен включать воду");
    }

    if (!hasLand) {
      errors.push("Причал должен включать берег/тротуар");
    }
  }

  /**
   * Проверка сноса.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {Array<string>} errors
   */
  _validateDemolish(x, z, errors) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      errors.push("Нет клетки");
      return;
    }

    const hasSomething =
      tile.objectId ||
      tile.overlay !== TILE_OVERLAY.NONE ||
      tile.base !== TILE_BASE.GRASS;

    if (!hasSomething) {
      errors.push("Здесь нечего сносить");
    }
  }

  /**
   * Фактическое размещение предмета.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeItem(item, x, z) {
    switch (item.kind) {
      case BUILD_KIND.TILE_BASE:
        return this._placeTileBase(item, x, z);

      case BUILD_KIND.ROAD_SEGMENT:
        return this._placeRoadSegment(item, x, z);

      case BUILD_KIND.OVERLAY:
        return this._placeOverlay(item, x, z);

      case BUILD_KIND.FOOTPRINT:
        return this._placeFootprintBase(item, x, z);

      case BUILD_KIND.BUILDING:
        return this._placeBuilding(item, x, z);

      case BUILD_KIND.PARK:
        return this._placePark(item, x, z);

      case BUILD_KIND.BUS_STOP:
        return this._placeBusStop(item, x, z);

      case BUILD_KIND.DOCK:
        return this._placeDock(item, x, z);

      case BUILD_KIND.DEMOLISH:
        return this._placeDemolish(x, z);

      default:
        return false;
    }
  }

  /**
   * Разместить базовую клетку.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeTileBase(item, x, z) {
    return MapGrid.setBase(x, z, item.base);
  }

  /**
   * Разместить сегмент дороги.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeRoadSegment(item, x, z) {
    const footprint = this.getItemFootprint(item);
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    for (const point of tiles) {
      MapGrid.setBase(point.x, point.z, TILE_BASE.ROAD, {
        silent: true
      });
    }

    EventBus.emit(EVENTS.MAP.ROAD_NETWORK_CHANGED, {
      x,
      z,
      width: footprint.width,
      depth: footprint.depth
    });

    return true;
  }

  /**
   * Разместить верхний объект.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeOverlay(item, x, z) {
    return MapGrid.setOverlay(x, z, item.overlay, {
      objectId: `${item.id}_${x}_${z}`
    });
  }

  /**
   * Разместить площадку с базовым типом.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeFootprintBase(item, x, z) {
    const footprint = this.getItemFootprint(item);
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    for (const point of tiles) {
      MapGrid.setBase(point.x, point.z, item.base, {
        silent: true
      });
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, {
      x,
      z,
      width: footprint.width,
      depth: footprint.depth,
      base: item.base
    });

    return true;
  }

  /**
   * Разместить здание.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeBuilding(item, x, z) {
    const building = BuildingRegistry.placeBuilding(
      item.buildingType,
      x,
      z,
      {
        rotation: this.rotation,
        level: item.buildingType === "typography"
          ? this.typographyLevel
          : 1
      }
    );

    if (!building) {
      return false;
    }

    this._emitEntranceWarnings(building);

    return true;
  }

  /**
   * Разместить парк.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placePark(item, x, z) {
    const footprint = this.getItemFootprint(item);

    // Основа парка.
    MapGrid.fillRect(x, z, footprint.width, footprint.depth, TILE_BASE.PARK);

    // Тротуар крест-накрест внутри парка.
    const centerX = x + Math.floor(footprint.width / 2);
    const centerZ = z + Math.floor(footprint.depth / 2);

    for (let dx = 0; dx < footprint.width; dx += 1) {
      MapGrid.setBase(x + dx, centerZ, TILE_BASE.SIDEWALK, {
        silent: true
      });
    }

    for (let dz = 0; dz < footprint.depth; dz += 1) {
      MapGrid.setBase(centerX, z + dz, TILE_BASE.SIDEWALK, {
        silent: true
      });
    }

    // Регистрируем парк как объект.
    BuildingRegistry.registerBuilding(
      {
        id: `park_${x}_${z}`,
        type: "park",
        x,
        z,
        width: footprint.width,
        depth: footprint.depth,
        rotation: this.rotation
      },
      {
        skipMapGrid: true
      }
    );

    return true;
  }

  /**
   * Разместить автобусную остановку.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeBusStop(item, x, z) {
    const placed = MapGrid.setOverlay(x, z, TILE_OVERLAY.BUS_STOP, {
      objectId: `busStop_${x}_${z}`
    });

    if (!placed) {
      return false;
    }

    BuildingRegistry.registerBuilding(
      {
        id: `busStop_${x}_${z}`,
        type: "busStop",
        x,
        z,
        width: 1,
        depth: 1,
        rotation: this.rotation,
        isStop: true
      },
      {
        skipMapGrid: true
      }
    );

    return true;
  }

  /**
   * Разместить причал.
   *
   * @private
   * @param {object} item
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeDock(item, x, z) {
    const footprint = this.getItemFootprint(item);
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    if (tiles.length < 2) {
      return false;
    }

    // Упрощённо размечаем причал:
    // водные клетки получают воду и оверлей причала,
    // береговые клетки превращаются в тротуар.
    for (const point of tiles) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        continue;
      }

      if (tile.base === TILE_BASE.WATER) {
        MapGrid.setOverlay(point.x, point.z, TILE_OVERLAY.DOCK_WATER, {
          objectId: `dockWater_${point.x}_${point.z}`,
          silent: true
        });
      } else {
        MapGrid.setBase(point.x, point.z, TILE_BASE.SIDEWALK, {
          silent: true
        });

        MapGrid.setOverlay(point.x, point.z, TILE_OVERLAY.DOCK_SIDE, {
          objectId: `dockSide_${point.x}_${point.z}`,
          silent: true
        });
      }
    }

    BuildingRegistry.registerBuilding(
      {
        id: `dock_${x}_${z}`,
        type: "dock",
        x,
        z,
        width: footprint.width,
        depth: footprint.depth,
        rotation: this.rotation,
        isStop: true
      },
      {
        skipMapGrid: true
      }
    );

    EventBus.emit(EVENTS.MAP.WATER_NETWORK_CHANGED, {
      x,
      z,
      width: footprint.width,
      depth: footprint.depth
    });

    return true;
  }

  /**
   * Снос объекта.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _placeDemolish(x, z) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return false;
    }

    // Если на клетке здание, сносим через реестр зданий.
    if (tile.objectId) {
      const building = BuildingRegistry.getBuilding(tile.objectId);

      if (building) {
        BuildingRegistry.demolishBuilding(building.id);
      } else {
        MapGrid.removeObject(tile.objectId);
      }

      EventBus.emit(EVENTS.BUILD.OBJECT_DEMOLISHED, {
        x,
        z,
        objectId: tile.objectId
      });

      return true;
    }

    // Если есть верхний объект, убираем его.
    if (tile.overlay !== TILE_OVERLAY.NONE) {
      MapGrid.setOverlay(x, z, TILE_OVERLAY.NONE, {
        objectId: null,
        silent: true
      });

      EventBus.emit(EVENTS.BUILD.OBJECT_DEMOLISHED, {
        x,
        z,
        overlay: tile.overlay
      });

      return true;
    }

    // Если базовое покрытие не трава, возвращаем траву.
    if (tile.base !== TILE_BASE.GRASS) {
      MapGrid.setBase(x, z, TILE_BASE.GRASS, {
        silent: true
      });

      EventBus.emit(EVENTS.BUILD.OBJECT_DEMOLISHED, {
        x,
        z,
        base: tile.base
      });

      return true;
    }

    return false;
  }

  /**
   * Получить клетки прямоугольника.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {number} width
   * @param {number} depth
   * @returns {Array<{x:number, z:number}>}
   */
  _getFootprintTiles(x, z, width, depth) {
    const tiles = [];

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        tiles.push({
          x: x + dx,
          z: z + dz
        });
      }
    }

    return tiles;
  }

  /**
   * Проверить, есть ли дорога рядом с клеткой.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  _isAdjacentToRoad(x, z) {
    const neighbors = MapGrid.getNeighbors8(x, z);

    for (const neighbor of neighbors) {
      const tile = MapGrid.getTile(neighbor.x, neighbor.z);

      if (
        tile &&
        (
          tile.base === TILE_BASE.ROAD ||
          tile.base === TILE_BASE.ROAD_BRIDGE
        )
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Примерное положение двери для предупреждений.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @returns {{x:number, z:number}|null}
   */
  _estimateDoorPosition(x, z, footprint) {
    return {
      x: x + Math.floor(footprint.width / 2),
      z: z + footprint.depth
    };
  }

  /**
   * Примерное положение гаража для предупреждений.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {{width:number, depth:number}} footprint
   * @returns {{x:number, z:number}|null}
   */
  _estimateGaragePosition(x, z, footprint) {
    return {
      x: x + Math.floor(footprint.width / 2),
      z: z - 1
    };
  }

  /**
   * Отправить предупреждения о двери и гараже.
   *
   * @private
   * @param {object} building
   */
  _emitEntranceWarnings(building) {
    if (!building) {
      return;
    }

    const warnings = [];

    if (building.door) {
      const doorTile = MapGrid.getTile(building.door.x, building.door.z);

      if (!doorTile || doorTile.base !== TILE_BASE.SIDEWALK) {
        warnings.push("Дверь не соединена с тротуаром");
      }
    }

    if (building.garage) {
      const garageTile = MapGrid.getTile(building.garage.x, building.garage.z);

      const connected =
        garageTile &&
        (
          garageTile.base === TILE_BASE.ROAD ||
          garageTile.base === TILE_BASE.ROAD_BRIDGE ||
          garageTile.base === TILE_BASE.PARKING
        );

      if (!connected) {
        warnings.push("Гараж не соединён с дорогой");
      }
    }

    if (warnings.length > 0) {
      EventBus.emit(EVENTS.BUILD.ENTRANCE_WARNING, {
        buildingId: building.id,
        type: building.type,
        warnings
      });
    }
  }

  /**
   * Проверить, хватает ли токенов.
   *
   * @private
   * @param {number} price
   * @returns {boolean}
   */
  _canAfford(price) {
    const tokens = this.wallet.getTokens();

    if (!Number.isFinite(tokens)) {
      return true;
    }

    return tokens >= price;
  }

  /**
   * Списать токены.
   *
   * @private
   * @param {number} price
   * @param {object} item
   * @returns {boolean}
   */
  _spend(price, item) {
    if (price <= 0) {
      return true;
    }

    const result = this.wallet.spend(price, {
      reason: "construction",
      itemId: item.id,
      category: item.category
    });

    if (result) {
      EventBus.emit(EVENTS.ECONOMY.PURCHASE_MADE, {
        itemId: item.id,
        category: item.category,
        price
      });
    }

    return Boolean(result);
  }
}

/**
 * Единый экземпляр системы строительства.
 */
export const BuildSystem = new BuildSystemClass();

export default BuildSystem;