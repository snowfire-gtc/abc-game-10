// ============================================================
// БУКВОГРАД
// Строительство игроком
// Файл: js/buildings/BuildSystem.js
// ============================================================

import CONFIG, {
  getTypographyPrice,
  getTypographySize
} from "../config.js";

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "../world/MapGrid.js";
import WorldGenerator from "../world/WorldGenerator.js";
import BuildingRegistry from "./BuildingRegistry.js";
import { INPUT_EVENTS } from "../core/InputManager.js";
import UIManager, { NOTIFICATION_TYPE } from "../ui/UIManager.js";

/**
 * Категории панели строительства.
 */
export const BUILD_CATEGORY = Object.freeze({
  ROAD: "road",
  BUILDING: "building",
  TRANSPORT: "transport",
  ENVIRONMENT: "environment",
  LANDSCAPE: "landscape",
  DEMOLISH: "demolish"
});

/**
 * Способы размещения.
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
 * Цена проезда 1×1.
 */
const DRIVEWAY_PRICE = 5;

/**
 * Чтение параметров здания из конфигурации с запасными значениями.
 *
 * @param {string} id
 * @param {{price:number, size:Array<number>}} fallback
 * @returns {{price:number, size:Array<number>}}
 */
function buildingDef(id, fallback) {
  const source = (CONFIG.BUILDINGS && CONFIG.BUILDINGS[id]) || {};

  return {
    price: Number.isFinite(source.price) ? source.price : fallback.price,
    size:
      Array.isArray(source.size) && source.size.length >= 2
        ? source.size
        : fallback.size
  };
}

/**
 * Чтение параметров ландшафта.
 *
 * @param {string} id
 * @param {{price:number, size:Array<number>}} fallback
 * @returns {{price:number, size:Array<number>}}
 */
function landscapeDef(id, fallback) {
  const landscape = (CONFIG.BUILDINGS && CONFIG.BUILDINGS.landscape) || {};
  const source = landscape[id] || {};

  return {
    price: Number.isFinite(source.price) ? source.price : fallback.price,
    size:
      Array.isArray(source.size) && source.size.length >= 2
        ? source.size
        : fallback.size
  };
}

const SIDEWALK = buildingDef("sidewalk", { price: 4, size: [1, 1] });
const ROAD = buildingDef("road", { price: 8, size: [1, 1] });
const PED_BRIDGE = buildingDef("pedestrianBridge", { price: 50, size: [1, 1] });
const ROAD_BRIDGE = buildingDef("roadBridge", { price: 50, size: [2, 1] });
const CROSSWALK = buildingDef("crosswalk", { price: 20, size: [1, 1] });
const TRAFFIC_LIGHT = buildingDef("trafficLight", { price: 40, size: [1, 1] });
const STREET_LAMP = buildingDef("streetLamp", { price: 300, size: [1, 1] });
const PARKING = buildingDef("parking", { price: 100, size: [2, 2] });

const HOUSE = buildingDef("house", { price: 300, size: [2, 3] });
const APARTMENT = buildingDef("apartment", { price: 2000, size: [3, 4] });
const MALL = buildingDef("mall", { price: 300, size: [4, 3] });
const ZAGS = buildingDef("zags", { price: 300, size: [3, 3] });
const HOSPITAL = buildingDef("hospital", { price: 300, size: [4, 4] });
const KINDERGARTEN = buildingDef("kindergarten", { price: 300, size: [3, 3] });
const SCHOOL = buildingDef("school", { price: 300, size: [4, 3] });
const CAR_DEALER = buildingDef("carDealer", { price: 300, size: [3, 3] });
const BUS_DEPOT = buildingDef("busDepot", { price: 300, size: [4, 3] });
const SEA_DEPOT = buildingDef("seaDepot", { price: 300, size: [3, 3] });
const BUS_STOP = buildingDef("busStop", { price: 20, size: [1, 1] });
const DOCK = buildingDef("dock", { price: 50, size: [1, 2] });
const PARK = buildingDef("park", { price: 512, size: [3, 3] });
const FOUNTAIN = buildingDef("fountain", { price: 1024, size: [1, 1] });
const MAYOR_STATUE = buildingDef("mayorStatue", { price: 2048, size: [1, 1] });

const DEMOLISH = landscapeDef("demolish", { price: 1, size: [1, 1] });
const GRASS = landscapeDef("grass", { price: 1, size: [1, 1] });
const WATER = landscapeDef("water", { price: 2, size: [1, 1] });
const FIR = landscapeDef("fir", { price: 3, size: [1, 1] });

/**
 * Пункты меню строительства.
 * «Проезд» стоит рядом с дорогой.
 */
const BUILD_ITEMS = [
  // ---------- Дорожная система ----------
  {
    id: "sidewalk",
    category: BUILD_CATEGORY.ROAD,
    label: "Тротуар",
    price: SIDEWALK.price,
    size: SIDEWALK.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.SIDEWALK,
    description: "По нему можно ходить пешком."
  },
  {
    id: "road",
    category: BUILD_CATEGORY.ROAD,
    label: "Дорога",
    price: ROAD.price,
    size: ROAD.size,
    kind: BUILD_KIND.ROAD_SEGMENT,
    base: TILE_BASE.ROAD,
    description:
      "1 клетка — 1 полоса. Здания не могут стоять вплотную к дороге."
  },
  {
    id: "driveway",
    category: BUILD_CATEGORY.ROAD,
    label: "Проезд",
    price: DRIVEWAY_PRICE,
    size: [1, 1],
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.DRIVEWAY,
    requiresDriveway: true,
    description:
      "1×1, 5₮. Соединяет гараж здания с дорогой. Пешеходы проходят свободно."
  },
  {
    id: "pedestrianBridge",
    category: BUILD_CATEGORY.ROAD,
    label: "Пешеходный мост",
    price: PED_BRIDGE.price,
    size: PED_BRIDGE.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.PEDESTRIAN_BRIDGE,
    requiresWater: true,
    description: "Строится через воду. Только для пешеходов."
  },
  {
    id: "roadBridge",
    category: BUILD_CATEGORY.ROAD,
    label: "Дорожный мост",
    price: ROAD_BRIDGE.price,
    size: ROAD_BRIDGE.size,
    kind: BUILD_KIND.FOOTPRINT,
    base: TILE_BASE.ROAD_BRIDGE,
    allowWater: true,
    description:
      "Участок 2×1, 50₮. Строится через воду и по суше. Для наземного транспорта."
  },
  {
    id: "crosswalk",
    category: BUILD_CATEGORY.ROAD,
    label: "Пешеходный переход",
    price: CROSSWALK.price,
    size: CROSSWALK.size,
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.CROSSWALK,
    requiresRoad: true,
    description: "Транспорт обязательно пропускает пешехода."
  },
  {
    id: "trafficLight",
    category: BUILD_CATEGORY.ROAD,
    label: "Светофор",
    price: TRAFFIC_LIGHT.price,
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
    price: STREET_LAMP.price,
    size: STREET_LAMP.size,
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.STREET_LAMP,
    requiresSidewalk: true,
    description: "Ускоряет движение в радиусе 3 клеток."
  },
  {
    id: "parking",
    category: BUILD_CATEGORY.ROAD,
    label: "Парковка",
    price: PARKING.price,
    size: PARKING.size,
    kind: BUILD_KIND.FOOTPRINT,
    base: TILE_BASE.PARKING,
    description: "Буква может оставить машину на время посещения здания."
  },

  // ---------- Здания ----------
  {
    id: "house",
    category: BUILD_CATEGORY.BUILDING,
    label: "Жилой дом",
    price: HOUSE.price,
    size: HOUSE.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "house",
    description: "2 этажа. Гараж выходит на проезд, дверь — на тротуар."
  },
  {
    id: "apartment",
    category: BUILD_CATEGORY.BUILDING,
    label: "Многоэтажка",
    price: APARTMENT.price,
    size: APARTMENT.size,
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
    description:
      "Корпус N×2 и площадь 1×N перед ним. N — максимальная длина слова уровня."
  },
  {
    id: "mall",
    category: BUILD_CATEGORY.BUILDING,
    label: "Торговый центр",
    price: MALL.price,
    size: MALL.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "mall",
    description: "Здесь буквы покупают товары."
  },
  {
    id: "zags",
    category: BUILD_CATEGORY.BUILDING,
    label: "ЗАГС",
    price: ZAGS.price,
    size: ZAGS.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "zags",
    description: "Здесь буквы создают семьи-слоги."
  },
  {
    id: "hospital",
    category: BUILD_CATEGORY.BUILDING,
    label: "Больница",
    price: HOSPITAL.price,
    size: HOSPITAL.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "hospital",
    description: "Сюда скорая привозит пациентов."
  },
  {
    id: "kindergarten",
    category: BUILD_CATEGORY.BUILDING,
    label: "Детский сад",
    price: KINDERGARTEN.price,
    size: KINDERGARTEN.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "kindergarten",
    description: "Сюда ходят буквы-ляли."
  },
  {
    id: "school",
    category: BUILD_CATEGORY.BUILDING,
    label: "Школа",
    price: SCHOOL.price,
    size: SCHOOL.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "school",
    description: "Сюда ходят буквы-ученики."
  },

  // ---------- Транспорт ----------
  {
    id: "carDealer",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Автосалон",
    price: CAR_DEALER.price,
    size: CAR_DEALER.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "carDealer",
    description: "Здесь буквы покупают автомобили."
  },
  {
    id: "busDepot",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Автомобильное депо",
    price: BUS_DEPOT.price,
    size: BUS_DEPOT.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "busDepot",
    description: "Здесь игрок покупает автобусы. Гараж выходит на проезд."
  },
  {
    id: "seaDepot",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Морское депо",
    price: SEA_DEPOT.price,
    size: SEA_DEPOT.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "seaDepot",
    description: "Здесь игрок покупает речные трамваи."
  },
  {
    id: "busStop",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Автобусная остановка",
    price: BUS_STOP.price,
    size: BUS_STOP.size,
    kind: BUILD_KIND.BUS_STOP,
    description: "Тротуар с крышей и знаком. Нужен подъезд для автобуса."
  },
  {
    id: "dock",
    category: BUILD_CATEGORY.TRANSPORT,
    label: "Причал",
    price: DOCK.price,
    size: DOCK.size,
    kind: BUILD_KIND.DOCK,
    description: "Тротуар со знаком и вода для швартовки."
  },

  // ---------- Окружение ----------
  {
    id: "park",
    category: BUILD_CATEGORY.ENVIRONMENT,
    label: "Парк",
    price: PARK.price,
    size: PARK.size,
    kind: BUILD_KIND.PARK,
    description: "Открытая площадка 3×3: ели по углам, фонтан, скамейки."
  },
  {
    id: "fountain",
    category: BUILD_CATEGORY.ENVIRONMENT,
    label: "Фонтан",
    price: FOUNTAIN.price,
    size: FOUNTAIN.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "fountain",
    description: "Декоративный объект."
  },
  {
    id: "mayorStatue",
    category: BUILD_CATEGORY.ENVIRONMENT,
    label: "Статуя мэра",
    price: MAYOR_STATUE.price,
    size: MAYOR_STATUE.size,
    kind: BUILD_KIND.BUILDING,
    buildingType: "mayorStatue",
    description: "Престижный декоративный объект."
  },

  // ---------- Ландшафт ----------
{
    id: "demolish",
    category: BUILD_CATEGORY.DEMOLISH,
    label: "Снос",
    price: DEMOLISH.price,
    size: DEMOLISH.size,
    kind: BUILD_KIND.DEMOLISH,
    description:
      "Удаляет объект или покрытие. Воду сносить нельзя — замените её травой."
  },
  {
    id: "grass",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Клетка травы",
    price: GRASS.price,
    size: GRASS.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.GRASS,
    allowOnWater: true,
    description: "Обычная трава. Может заменить воду."
  },
  {
    id: "water",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Клетка воды",
    price: WATER.price,
    size: WATER.size,
    kind: BUILD_KIND.TILE_BASE,
    base: TILE_BASE.WATER,
    description: "Вода."
  },
  {
    id: "fir",
    category: BUILD_CATEGORY.LANDSCAPE,
    label: "Клетка ели",
    price: FIR.price,
    size: FIR.size,
    kind: BUILD_KIND.OVERLAY,
    overlay: TILE_OVERLAY.FIR,
    requiresGrass: true,
    description: "Ель на траве."
  }
];

/**
 * BuildSystem управляет режимом строительства игрока.
 */
class BuildSystemClass {
  constructor() {
    this.active = false;
    this.currentItem = null;
    this.rotation = 0;
    this.typographyLevel = 1;
    this.lastGhost = null;

    this._lastRotateAt = 0;
    this._hintedItem = null;

    this.wallet = {
      getTokens: () => Infinity,
      spend: () => true
    };

    this._bindInputEvents();
  }

  // ==========================================================
  // Кошелёк
  // ==========================================================

  setWallet(wallet) {
    if (
      wallet &&
      typeof wallet.getTokens === "function" &&
      typeof wallet.spend === "function"
    ) {
      this.wallet = wallet;
    }
  }

  // ==========================================================
  // Меню
  // ==========================================================

  getCategories() {
    return [
      { id: BUILD_CATEGORY.ROAD, label: "Дороги", icon: "🛣" },
      { id: BUILD_CATEGORY.BUILDING, label: "Здания", icon: "🏠" },
      { id: BUILD_CATEGORY.TRANSPORT, label: "Транспорт", icon: "🚌" },
      { id: BUILD_CATEGORY.ENVIRONMENT, label: "Окружение", icon: "🌳" },
      { id: BUILD_CATEGORY.LANDSCAPE, label: "Ландшафт", icon: "⛰" },
      { id: BUILD_CATEGORY.DEMOLISH, label: "Снос", icon: "⛏" }
    ];
  }

  getItemsByCategory(categoryId) {
    return BUILD_ITEMS.filter((item) => item.category === categoryId);
  }

  getItem(itemId) {
    return BUILD_ITEMS.find((item) => item.id === itemId) || null;
  }

  // ==========================================================
  // Режим строительства
  // ==========================================================

  enterBuildMode(itemId) {
    const item = this.getItem(itemId);

    if (!item) {
      return false;
    }

    this.active = true;
    this.currentItem = item;
    this.rotation = 0;
    this._ghostSignature = "";

    EventBus.emit(EVENTS.BUILD.MODE_ENTERED, {
      itemId: item.id,
      category: item.category
    });

    EventBus.emit(EVENTS.BUILD.ITEM_SELECTED, {
      itemId: item.id,
      category: item.category
    });

    // Однократная подсказка при выборе нового предмета.
    if (this._hintedItem !== item.id) {
      this._hintedItem = item.id;

      UIManager.notify(
        `${item.label}: ЛКМ — поставить, Пробел — поворот, ESC — выход.`,
        NOTIFICATION_TYPE.INFO,
        3
      );
    }

    return true;
  }

  exitBuildMode() {
    if (!this.active) {
      return;
    }

    this.active = false;
    this.currentItem = null;
    this.lastGhost = null;
    this._ghostSignature = "";

    EventBus.emit(EVENTS.BUILD.MODE_EXITED, {});
  }

  toggleBuildMode(itemId) {
    if (this.active && this.currentItem && this.currentItem.id === itemId) {
      this.exitBuildMode();
      return;
    }

    this.enterBuildMode(itemId);
  }
  
  /**
   * Подписка на клавиатурные запросы навигации:
   * «Пробел» — поворот, «Esc» — выход из режима.
   */
  _bindInputEvents() {
    EventBus.on(INPUT_EVENTS.ROTATE_BUILDING_REQUESTED, () => {
      this.tryRotate();
    });

    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (this.active) {
        this.exitBuildMode();
      }
    });
  }

  /**
   * Поворот с подсказками.
   *
   * Если объект симметричен или поворот запрещён (типография),
   * игрок получает понятное уведомление вместо тишины.
   */
  tryRotate() {
    if (!this.active || !this.currentItem) {
      return;
    }

    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();

    // Защита от двойного срабатывания одного нажатия.
    if (now - this._lastRotateAt < 80) {
      return;
    }

    this._lastRotateAt = now;

    const item = this.currentItem;

    if (item.dynamicSize && item.buildingType === "typography") {
      UIManager.notify(
        "Типография не поворачивается: площадь станков всегда с южной стороны.",
        NOTIFICATION_TYPE.WARNING,
        2.5
      );
      return;
    }

    const base = this._getBaseFootprint(item);

    if (base.width === base.depth) {
      UIManager.notify(
        `${item.label}: объект симметричен — поворот не меняет его форму.`,
        NOTIFICATION_TYPE.INFO,
        2
      );
      return;
    }

    this.rotate();
  }

  /**
   * Базовый (неповёрнутый) след предмета.
   */
  _getBaseFootprint(item) {
    let width = 1;
    let depth = 1;

    if (item.dynamicSize && item.buildingType === "typography") {
      const size = getTypographySize(this.typographyLevel);

      width = size.width;
      depth = size.totalDepth;
    } else if (Array.isArray(item.size)) {
      width = item.size[0];
      depth = item.size[1];
    }

    return { width, depth };
  }

  rotate() {
    if (!this.active || !this.currentItem) {
      return;
    }

    // Площадь типографии всегда располагается с южной стороны корпуса.
    if (this.currentItem.buildingType === "typography") {
      this.rotation = 0;

      EventBus.emit(EVENTS.BUILD.BUILDING_ROTATED, {
        itemId: this.currentItem.id,
        rotation: 0
      });

      return;
    }

    this.rotation = (this.rotation + 90) % 360;
    this._ghostSignature = "";

    EventBus.emit(EVENTS.BUILD.BUILDING_ROTATED, {
      itemId: this.currentItem.id,
      rotation: this.rotation
    });
  }

  setTypographyLevel(level) {
    const maxLevel = (CONFIG.BUILDINGS.typography && CONFIG.BUILDINGS.typography.maxLevel) || 9;

    this.typographyLevel = Math.max(1, Math.min(maxLevel, Math.floor(level) || 1));
    this._ghostSignature = "";
  }

  // ==========================================================
  // Цена и размер
  // ==========================================================

  getItemPrice(item) {
    if (!item) {
      return 0;
    }

    if (item.dynamicPrice && item.buildingType === "typography") {
      return getTypographyPrice(this.typographyLevel);
    }

    return Number(item.price) || 0;
  }

  getItemFootprint(item) {
    if (!item) {
      return { width: 1, depth: 1 };
    }

    let width = 1;
    let depth = 1;

    if (item.dynamicSize && item.buildingType === "typography") {
      const size = getTypographySize(this.typographyLevel);

      // Полный след: корпус N×2 плюс площадь 1×N.
      return {
        width: size.width,
        depth: size.totalDepth
      };
    }

    if (Array.isArray(item.size)) {
      width = item.size[0];
      depth = item.size[1];
    }

    if (this.rotation === 90 || this.rotation === 270) {
      const swap = width;
      width = depth;
      depth = swap;
    }

    return { width, depth };
  }

  // ==========================================================
  // Призрак
  // ==========================================================

  getGhost(tileX, tileZ) {
    if (!this.active || !this.currentItem) {
      return { active: false, valid: false, warnings: [], errors: [] };
    }

    const item = this.currentItem;
    const footprint = this.getItemFootprint(item);
    const price = this.getItemPrice(item);

    const validation = this._validatePlacement(item, tileX, tileZ);
    const canAfford = this._canAfford(price);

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
      canAfford,
      valid: validation.valid,
      warnings: validation.warnings,
      errors: validation.errors,
      tiles: this._getFootprintTiles(tileX, tileZ, footprint.width, footprint.depth)
    };

    this.lastGhost = ghost;

    const signature = [
      item.id,
      tileX,
      tileZ,
      this.rotation,
      this.typographyLevel,
      ghost.valid,
      canAfford,
      validation.warnings.join(";"),
      validation.errors.join(";")
    ].join("|");

    if (signature !== this._ghostSignature) {
      this._ghostSignature = signature;

      EventBus.emit(EVENTS.BUILD.GHOST_UPDATED, ghost);

      if (ghost.valid && canAfford) {
        if (ghost.warnings.length > 0) {
          EventBus.emit(EVENTS.BUILD.PLACEMENT_WARNING, ghost);
        } else {
          EventBus.emit(EVENTS.BUILD.PLACEMENT_VALID, ghost);
        }
      } else {
        EventBus.emit(EVENTS.BUILD.PLACEMENT_INVALID, ghost);
      }
    }

    return ghost;
  }

  // ==========================================================
  // Размещение
  // ==========================================================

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

    if (!this._spend(ghost.price, item)) {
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

    // Любая правка дорожной сети меняет направление движения:
    // переходы пересчитывают свою ориентацию автоматически.
    MapGrid.refreshCrosswalkOrientations();

    this._ghostSignature = "";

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

  // ==========================================================
  // Проверки
  // ==========================================================

  _validatePlacement(item, x, z) {
    const warnings = [];
    const errors = [];

    if (!MapGrid.isInBounds(x, z)) {
      return { valid: false, warnings, errors: ["За пределами карты"] };
    }

    const footprint = this.getItemFootprint(item);

    switch (item.kind) {
      case BUILD_KIND.TILE_BASE:
        this._validateTileBase(item, x, z, errors);
        break;

      case BUILD_KIND.ROAD_SEGMENT:
        this._validateRoadSegment(x, z, footprint, errors);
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
        this._validatePark(x, z, footprint, errors);
        break;

      case BUILD_KIND.BUS_STOP:
        this._validateBusStop(x, z, warnings, errors);
        break;

      case BUILD_KIND.DOCK:
        this._validateDock(x, z, footprint, errors);
        break;

      case BUILD_KIND.DEMOLISH:
        this._validateDemolish(x, z, errors);
        break;

      default:
        errors.push("Неизвестный тип строительства");
    }

    return { valid: errors.length === 0, warnings, errors };
  }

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

    // Трава может заменить воду, остальные покрытия — нет.
    if (
      !item.requiresWater &&
      tile.base === TILE_BASE.WATER &&
      !item.allowOnWater
    ) {
      errors.push("Нельзя строить на воде");
      return;
    }

    if (tile.base === TILE_BASE.BUILDING) {
      errors.push("Нельзя строить на здании");
    }
  }

  _validateRoadSegment(x, z, footprint, errors) {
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

      if (tile.base === TILE_BASE.BUILDING || tile.objectId) {
        errors.push("Клетка занята зданием");
        return;
      }

      if (tile.overlay === TILE_OVERLAY.DRIVEWAY) {
        errors.push("Здесь уже проезд — сначала снесите его");
        return;
      }
    }

    // Дорога не может проходить вплотную к существующему зданию.
    for (const point of tiles) {
      for (const neighbor of MapGrid.getNeighbors8(point.x, point.z)) {
        const tile = MapGrid.getTile(neighbor.x, neighbor.z);

        if (tile && tile.base === TILE_BASE.BUILDING) {
          errors.push("Дорога не может проходить вплотную к зданию — нужен проезд");
          return;
        }
      }
    }
  }

  _validateOverlay(item, x, z, errors) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      errors.push("Нет клетки");
      return;
    }

    if (item.requiresDriveway) {
      this._validateDriveway(x, z, tile, errors);
      return;
    }

    if (item.requiresRoad) {
      if (tile.base !== TILE_BASE.ROAD && tile.base !== TILE_BASE.ROAD_BRIDGE) {
        errors.push("Переход строится только на дороге");
        return;
      }
    }

    if (item.requiresSidewalk && tile.base !== TILE_BASE.SIDEWALK) {
      errors.push("Можно строить только на тротуаре");
      return;
    }

    if (item.requiresGrass && tile.base !== TILE_BASE.GRASS) {
      errors.push("Можно ставить только на траву");
      return;
    }

    if (item.requiresNearRoad && !this._isAdjacentToRoad(x, z)) {
      errors.push("Светофор должен стоять рядом с дорогой");
      return;
    }

    if (tile.overlay !== TILE_OVERLAY.NONE) {
      errors.push("Клетка уже занята верхним объектом");
    }
  }

  /**
   * Проезд 1×1 ставится между гаражом и дорогой.
   */
  _validateDriveway(x, z, tile, errors) {
    if (tile.objectId || tile.base === TILE_BASE.BUILDING) {
      errors.push("Проезд нельзя ставить на здание");
      return;
    }

    if (tile.base === TILE_BASE.WATER) {
      errors.push("Проезд нельзя ставить на воду");
      return;
    }

    if (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) {
      errors.push("Здесь уже дорога — проезд не нужен");
      return;
    }

    if (tile.overlay === TILE_OVERLAY.DRIVEWAY) {
      errors.push("Здесь уже есть проезд");
      return;
    }

    if (tile.overlay !== TILE_OVERLAY.NONE) {
      errors.push("Клетка занята другим объектом");
      return;
    }

    if (!this._hasVehicleAccess(x, z)) {
      errors.push("Проезд должен примыкать к дороге или другому проезду");
    }
  }

  _hasVehicleAccess(x, z) {
    for (const neighbor of MapGrid.getNeighbors4(x, z)) {
      const tile = MapGrid.getTile(neighbor.x, neighbor.z);

      if (!tile) {
        continue;
      }

      if (
        tile.base === TILE_BASE.ROAD ||
        tile.base === TILE_BASE.ROAD_BRIDGE ||
        tile.base === TILE_BASE.PARKING ||
        tile.overlay === TILE_OVERLAY.DRIVEWAY
      ) {
        return true;
      }
    }

    return false;
  }

  _validateFootprintBase(item, x, z, footprint, errors) {
    if (
      !MapGrid.canPlaceFootprint(x, z, footprint.width, footprint.depth, {
        allowWater: Boolean(item && item.allowWater)
      })
    ) {
      errors.push("Недостаточно свободного места");
    }
  }

  _validateBuilding(item, x, z, footprint, warnings, errors) {
    if (
      !MapGrid.canPlaceFootprint(x, z, footprint.width, footprint.depth, {
        allowWater: false
      })
    ) {
      errors.push("Недостаточно свободного места");
      return;
    }

    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    for (const point of tiles) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        errors.push("Здание выходит за пределы карты");
        return;
      }

      if (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) {
        errors.push("Нельзя строить на дороге");
        return;
      }

      if (tile.overlay !== TILE_OVERLAY.NONE) {
        errors.push("Клетка занята объектом — сначала снесите его");
        return;
      }
    }

    // Здание не может стоять в соседней клетке с дорогой.
    if (this._footprintTouchesRoad(x, z, footprint)) {
      errors.push("Здание не может стоять вплотную к дороге — оставьте клетку под проезд");
      return;
    }

    const isTypography = item.buildingType === "typography";

    if (isTypography) {
      const size = getTypographySize(this.typographyLevel);
      const apronZ = z + size.bodyDepth;

      for (let i = 0; i < size.stationCount; i += 1) {
        const tile = MapGrid.getTile(x + i, apronZ);

        if (!tile) {
          errors.push("Площадь типографии выходит за пределы карты");
          return;
        }

        if (
          tile.objectId ||
          tile.base === TILE_BASE.BUILDING ||
          tile.base === TILE_BASE.WATER ||
          tile.base === TILE_BASE.ROAD ||
          tile.base === TILE_BASE.ROAD_BRIDGE
        ) {
          errors.push("Площадь перед типографией должна быть свободна");
          return;
        }
      }
    }

    const door = this._estimateDoorPosition(item, x, z, footprint);
    const garage = this._estimateGaragePosition(x, z, footprint);

    // Дверь типографии выходит на собственную площадь,
    // которая станет проходимой после постройки.
    if (door && !isTypography) {
      if (!MapGrid.isWalkable(door.x, door.z)) {
        warnings.push("Дверь не соединена с тротуаром");
      }
    }

    if (garage) {
      const garageTile = MapGrid.getTile(garage.x, garage.z);

      if (!garageTile || garageTile.overlay !== TILE_OVERLAY.DRIVEWAY) {
        warnings.push("Гараж должен выходить на проезд 1×1");
      } else if (!this._hasVehicleAccess(garage.x, garage.z)) {
        warnings.push("Проезд у гаража не доходит до дороги");
      }
    }
  }

  _footprintTouchesRoad(x, z, footprint) {
    const inside = new Set();

    for (const point of this._getFootprintTiles(x, z, footprint.width, footprint.depth)) {
      inside.add(`${point.x},${point.z}`);
    }

    for (const key of inside) {
      const [px, pz] = key.split(",").map(Number);

      for (const neighbor of MapGrid.getNeighbors8(px, pz)) {
        if (inside.has(`${neighbor.x},${neighbor.z}`)) {
          continue;
        }

        const tile = MapGrid.getTile(neighbor.x, neighbor.z);

        if (!tile) {
          continue;
        }

        if (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) {
          return true;
        }
      }
    }

    return false;
  }

  _validatePark(x, z, footprint, errors) {
    if (
      !MapGrid.canPlaceFootprint(x, z, footprint.width, footprint.depth, {
        allowWater: false
      })
    ) {
      errors.push("Недостаточно свободного места для парка");
      return;
    }

    for (const point of this._getFootprintTiles(x, z, footprint.width, footprint.depth)) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        errors.push("Парк выходит за пределы карты");
        return;
      }

      if (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) {
        errors.push("Парк нельзя разбивать на дороге");
        return;
      }
    }
  }

  _validateBusStop(x, z, warnings, errors) {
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
      return;
    }

    if (!this._hasVehicleAccess(x, z)) {
      warnings.push("Нет подъезда: автобус не сможет подъехать к остановке");
    }
  }

  _validateDock(x, z, footprint, errors) {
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

      if (tile.objectId) {
        errors.push("Клетка занята объектом");
        return;
      }

      if (tile.base === TILE_BASE.WATER) {
        hasWater = true;
      }

      if (tile.base === TILE_BASE.GRASS || tile.base === TILE_BASE.SIDEWALK) {
        hasLand = true;
      }
    }

    if (!hasWater) {
      errors.push("Причал должен включать воду");
    }

    if (!hasLand) {
      errors.push("Причал должен включать берег");
    }
  }

  _validateDemolish(x, z, errors) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      errors.push("Нет клетки");
      return;
    }

    if (tile.base === TILE_BASE.WATER) {
      errors.push("Воду нельзя снести — замените её травой из категории «Ландшафт»");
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

  // ==========================================================
  // Размещение по типам
  // ==========================================================

  _placeItem(item, x, z) {
    switch (item.kind) {
      case BUILD_KIND.TILE_BASE:
        return MapGrid.setBase(x, z, item.base);

      case BUILD_KIND.ROAD_SEGMENT:
        return this._placeRoadSegment(x, z);

      case BUILD_KIND.OVERLAY:
        return this._placeOverlay(item, x, z);

      case BUILD_KIND.FOOTPRINT:
        return this._placeFootprintBase(item, x, z);

      case BUILD_KIND.BUILDING:
        return this._placeBuilding(item, x, z);

      case BUILD_KIND.PARK:
        return this._placePark(x, z);

      case BUILD_KIND.BUS_STOP:
        return this._placeBusStop(x, z);

      case BUILD_KIND.DOCK:
        return this._placeDock(x, z);

      case BUILD_KIND.DEMOLISH:
        return this._placeDemolish(x, z);

      default:
        return false;
    }
  }

  _placeRoadSegment(x, z) {
    const footprint = this.getItemFootprint(this.currentItem);
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    for (const point of tiles) {
      MapGrid.setBase(point.x, point.z, TILE_BASE.ROAD, { silent: true });
    }

    EventBus.emit(EVENTS.MAP.ROAD_NETWORK_CHANGED, {
      x,
      z,
      width: footprint.width,
      depth: footprint.depth
    });

    return true;
  }

  _placeOverlay(item, x, z) {
    if (item.overlay === TILE_OVERLAY.DRIVEWAY) {
      const placed = WorldGenerator.placeDriveway(
        x,
        z,
        `driveway_${x}_${z}_${this._nextId()}`
      );

      if (placed) {
        EventBus.emit(EVENTS.MAP.ROAD_NETWORK_CHANGED, { x, z, width: 1, depth: 1 });
      }

      return placed;
    }

    return MapGrid.setOverlay(x, z, item.overlay, {
      objectId: `${item.id}_${x}_${z}_${this._nextId()}`
    });
  }

  _placeFootprintBase(item, x, z) {
    const footprint = this.getItemFootprint(item);
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    for (const point of tiles) {
      MapGrid.setBase(point.x, point.z, item.base, { silent: true });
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

  _placeBuilding(item, x, z) {
    // Типография строится вместе с площадью 1×N перед корпусом.
    if (item.buildingType === "typography") {
      const typography = WorldGenerator.buildTypography(
        x,
        z,
        this.typographyLevel,
        `typography_${x}_${z}_${this._nextId()}`
      );

      if (!typography) {
        return false;
      }

      const registered = BuildingRegistry.registerBuilding(typography, {
        skipMapGrid: true
      });

      const building = registered || BuildingRegistry.getBuilding(typography.id);

      if (!building) {
        return false;
      }

      this._emitEntranceWarnings(building);

      return true;
    }

    const footprint = this.getItemFootprint(item);

    const info = {
      id: `${item.buildingType}_${x}_${z}_${this._nextId()}`,
      type: item.buildingType,
      x,
      z,
      width: footprint.width,
      depth: footprint.depth,
      rotation: this.rotation,
      level: 1
    };

    if (!MapGrid.placeObject(info)) {
      return false;
    }

    const registered = BuildingRegistry.registerBuilding(info, {
      skipMapGrid: true
    });

    const building = registered || BuildingRegistry.getBuilding(info.id);

    if (!building) {
      MapGrid.removeObject(info.id);
      return false;
    }

    this._emitEntranceWarnings(building);

    return true;
  }

  _placePark(x, z) {
    const park = WorldGenerator.buildPark(x, z, `park_${x}_${z}_${this._nextId()}`);

    const registered = BuildingRegistry.registerBuilding(park, {
      skipMapGrid: true
    });

    if (!registered && !BuildingRegistry.getBuilding(park.id)) {
      return false;
    }

    EventBus.emit(EVENTS.MAP.TERRAIN_CHANGED, { reason: "park", x, z });

    return true;
  }

  _placeBusStop(x, z) {
    const id = `busStop_${x}_${z}_${this._nextId()}`;

    const placed = MapGrid.setOverlay(x, z, TILE_OVERLAY.BUS_STOP, {
      objectId: id
    });

    if (!placed) {
      return false;
    }

    BuildingRegistry.registerBuilding(
      {
        id,
        type: "busStop",
        x,
        z,
        width: 1,
        depth: 1,
        rotation: this.rotation,
        isStop: true
      },
      { skipMapGrid: true }
    );

    return true;
  }

  _placeDock(x, z) {
    const footprint = this.getItemFootprint(this.currentItem);
    const tiles = this._getFootprintTiles(x, z, footprint.width, footprint.depth);

    if (tiles.length < 2) {
      return false;
    }

    const id = `dock_${x}_${z}_${this._nextId()}`;

    for (const point of tiles) {
      const tile = MapGrid.getTile(point.x, point.z);

      if (!tile) {
        continue;
      }

      if (tile.base === TILE_BASE.WATER) {
        MapGrid.setOverlay(point.x, point.z, TILE_OVERLAY.DOCK_WATER, {
          objectId: `${id}_water_${point.x}_${point.z}`,
          silent: true
        });
      } else {
        MapGrid.setBase(point.x, point.z, TILE_BASE.SIDEWALK, { silent: true });

        MapGrid.setOverlay(point.x, point.z, TILE_OVERLAY.DOCK_SIDE, {
          objectId: `${id}_side_${point.x}_${point.z}`,
          silent: true
        });
      }
    }

    BuildingRegistry.registerBuilding(
      {
        id,
        type: "dock",
        x,
        z,
        width: footprint.width,
        depth: footprint.depth,
        rotation: this.rotation,
        isStop: true
      },
      { skipMapGrid: true }
    );

    EventBus.emit(EVENTS.MAP.WATER_NETWORK_CHANGED, { x, z });

    return true;
  }

  _placeDemolish(x, z) {
    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (tile.base === TILE_BASE.WATER) {
      return false;
    }

    if (tile.objectId) {
      const objectId = tile.objectId;
      const building = BuildingRegistry.getBuilding(objectId);

      if (building) {
        BuildingRegistry.demolishBuilding(building.id);
      } else {
        MapGrid.removeObject(objectId);
      }

      EventBus.emit(EVENTS.BUILD.OBJECT_DEMOLISHED, { x, z, objectId });

      return true;
    }

    if (tile.overlay !== TILE_OVERLAY.NONE) {
      const previous = tile.overlay;

      MapGrid.setOverlay(x, z, TILE_OVERLAY.NONE, {
        objectId: null,
        silent: true
      });

      if (previous === TILE_OVERLAY.DRIVEWAY) {
        EventBus.emit(EVENTS.MAP.ROAD_NETWORK_CHANGED, { x, z, width: 1, depth: 1 });
      }

      EventBus.emit(EVENTS.BUILD.OBJECT_DEMOLISHED, { x, z, overlay: previous });

      return true;
    }

    if (tile.base !== TILE_BASE.GRASS) {
      const previous = tile.base;

      MapGrid.setBase(x, z, TILE_BASE.GRASS, { silent: true });

      EventBus.emit(EVENTS.BUILD.OBJECT_DEMOLISHED, { x, z, base: previous });

      return true;
    }

    return false;
  }

  // ==========================================================
  // Вспомогательные
  // ==========================================================

  _getFootprintTiles(x, z, width, depth) {
    const tiles = [];

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        tiles.push({ x: x + dx, z: z + dz });
      }
    }

    return tiles;
  }

  _isAdjacentToRoad(x, z) {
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

  _estimateDoorPosition(item, x, z, footprint) {
    if (item && item.buildingType === "typography") {
      const size = getTypographySize(this.typographyLevel);

      return {
        x: x + Math.floor(size.width / 2),
        z: z + size.bodyDepth
      };
    }

    if (this.rotation === 90) {
      return { x: x + footprint.width, z: z + Math.floor(footprint.depth / 2) };
    }

    if (this.rotation === 180) {
      return { x: x + Math.floor(footprint.width / 2), z: z - 1 };
    }

    if (this.rotation === 270) {
      return { x: x - 1, z: z + Math.floor(footprint.depth / 2) };
    }

    return { x: x + Math.floor(footprint.width / 2), z: z + footprint.depth };
  }

  _estimateGaragePosition(x, z, footprint) {
    if (this.rotation === 90) {
      return { x: x - 1, z: z + Math.floor(footprint.depth / 2) };
    }

    if (this.rotation === 180) {
      return { x: x + Math.floor(footprint.width / 2), z: z + footprint.depth };
    }

    if (this.rotation === 270) {
      return { x: x + footprint.width, z: z + Math.floor(footprint.depth / 2) };
    }

    return { x: x + Math.floor(footprint.width / 2), z: z - 1 };
  }

  _emitEntranceWarnings(building) {
    if (!building) {
      return;
    }

    const warnings = [];

    if (building.door && !MapGrid.isWalkable(building.door.x, building.door.z)) {
      warnings.push("Дверь не соединена с тротуаром");
    }

    if (building.garage) {
      const tile = MapGrid.getTile(building.garage.x, building.garage.z);

      if (!tile || tile.overlay !== TILE_OVERLAY.DRIVEWAY) {
        warnings.push("Гараж должен выходить на проезд 1×1");
      } else if (!this._hasVehicleAccess(building.garage.x, building.garage.z)) {
        warnings.push("Проезд у гаража не доходит до дороги");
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

  _canAfford(price) {
    const tokens = this.wallet.getTokens();

    if (!Number.isFinite(tokens)) {
      return true;
    }

    return tokens >= price;
  }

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

  _nextId() {
    this._idCounter += 1;
    return this._idCounter.toString(36);
  }
}

export const BuildSystem = new BuildSystemClass();

export default BuildSystem;