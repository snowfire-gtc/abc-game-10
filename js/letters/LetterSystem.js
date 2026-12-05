// ============================================================
// БУКВОГРАД
// Система букв: стартовый состав 3 согласных + 2 гласных
// Файл: js/letters/LetterSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import { EntityManager, ENTITY_CATEGORY } from "../entities/EntityManager.js";
import Letter, { LETTER_STATE, LETTER_LIFE_STAGE } from "./Letter.js";
import MapGrid, { TILE_OVERLAY } from "../world/MapGrid.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";

/**
 * Стартовое население: 23 буквы, из них 7 детей.
 */
const START_TOTAL = 23;
const START_CHILDREN = 7;

const CHILD_AGES = [1, 3, 5, 8, 10, 13, 16];

/**
 * Пулы символов для случайной генерации стартового населения.
 * Ъ, Ь и Й исключены: они не начинают слова и не нужны на старте.
 */
const VOWEL_CHARS = ["А", "Е", "Ё", "И", "О", "У", "Ы", "Э", "Ю", "Я"];

const CONSONANT_CHARS = [
  "Б", "В", "Г", "Д", "Ж", "З", "К", "Л", "М", "Н",
  "П", "Р", "С", "Т", "Ф", "Х", "Ц", "Ч", "Ш", "Щ"
];

class LetterSystemClass {
  constructor() {
    this.initialized = false;
    this.startPopulationSpawned = false;

    this._init();
  }

  _init() {
    if (this.initialized) {
      return;
    }

    EntityManager.registerFactory("letter", (data) => Letter.fromData(data));

    this._bindEvents();

    this.initialized = true;
  }

  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, (summary) => {
      this.onWorldGenerated(summary);
    });

    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this.onDayChanged();
    });
  }

  onWorldGenerated(summary) {
    this.clearAllLetters();
    this.spawnStartPopulation(summary);
    this.startPopulationSpawned = true;
  }

  clearAllLetters() {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    for (const letter of letters) {
      EntityManager.removeEntity(letter.id);
    }

    this.startPopulationSpawned = false;
  }

  /**
   * Стартовая популяция: ровно 3 согласных и 2 гласных.
   */
  spawnStartPopulation(summary) {
    const plan = this._startPopulationPlan();
    const tiles = this._collectStartTiles(summary, plan.length);

    const stations =
      summary && Array.isArray(summary.printStations) ? summary.printStations : [];

    const park = summary && summary.buildings ? summary.buildings.park : null;

    const parkTargets =
      park && Array.isArray(park.visitTargets) && park.visitTargets.length
        ? park.visitTargets
        : park && Number.isFinite(park.centerX)
          ? [{ x: park.centerX, z: park.centerZ }]
          : [];

    const houses =
      summary && summary.buildings && Array.isArray(summary.buildings.houses)
        ? summary.buildings.houses
        : [];

    let workerIndex = 0;

    for (let i = 0; i < plan.length; i += 1) {
      const entry = plan[i];

      const tile = tiles[i] || {
        x: Math.floor(MapGrid.width / 2) + (i % 5) - 2,
        z: Math.floor(MapGrid.height / 2) + Math.floor(i / 5) - 2
      };

      const letter = this.spawnLetter({
        char: entry.char,
        ageDays: entry.ageDays,
        tileX: tile.x,
        tileZ: tile.z,
        state: LETTER_STATE.IDLE,
        tokens: entry.child ? 0 : 20
      });

      if (!letter) {
        continue;
      }

      letter.brainThinkCooldown = 0.3 + (i % 7) * 0.25;

      this._assignStartHome(letter, houses);

      if (parkTargets.length > 0) {
        letter.parkTarget = parkTargets[i % parkTargets.length];
      }

      // Двое взрослых сразу занимают печатные станки.
      if (!entry.child && workerIndex < stations.length) {
        const station = stations[workerIndex];

        workerIndex += 1;

        letter.workId = station.typographyId;
        letter.workSlotId = station.id;
        letter.workTarget = { x: station.x, z: station.z };
      }
    }

    EventBus.emit(EVENTS.LETTER.SPAWNED, {
      count: plan.length,
      reason: "startPopulation"
    });
  }

  /**
   * План населения: 16 взрослых + 7 детей = 23 буквы.
   * Символы выбираются случайно, но каждый символ
   * встречается не более двух раз (повтор не более одного).
   */
  _startPopulationPlan() {
    const chars = this._rollStartChars(START_TOTAL);

    const plan = [];

    for (let i = 0; i < START_TOTAL; i += 1) {
      const child = i >= START_TOTAL - START_CHILDREN;

      plan.push({
        char: chars[i] || "А",
        ageDays: child
          ? CHILD_AGES[i - (START_TOTAL - START_CHILDREN)]
          : 18 + ((i * 7) % 22),
        child
      });
    }

    return plan;
  }

  /**
   * Случайный набор символов с ограничением «не более двух одинаковых»
   * и сбалансированным соотношением гласных и согласных.
   *
   * @param {number} count
   * @returns {Array<string>}
   */
  _rollStartChars(count) {
    const vowelsTarget = Math.max(4, Math.round(count * 0.45));
    const consonantsTarget = count - vowelsTarget;

    const pick = (source, need) => {
      // Мешок: каждый символ доступен максимум дважды.
      const bag = [];

      for (const ch of source) {
        bag.push(ch);
        bag.push(ch);
      }

      for (let i = bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }

      const out = [];
      const used = new Map();

      for (const ch of bag) {
        if (out.length >= need) {
          break;
        }

        const c = used.get(ch) || 0;

        if (c >= 2) {
          continue;
        }

        used.set(ch, c + 1);
        out.push(ch);
      }

      return out;
    };

    const chars = [
      ...pick(VOWEL_CHARS, vowelsTarget),
      ...pick(CONSONANT_CHARS, consonantsTarget)
    ];

    // Перемешиваем итоговый набор.
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }

    return chars;
  }

  _assignStartHome(letter, houses) {
    for (const house of houses) {
      const slot = BuildingRegistry.getFreeHousingSlot(house.id);

      if (!slot) {
        continue;
      }

      if (!BuildingRegistry.occupyHousingSlot(slot.id, letter.id)) {
        continue;
      }

      letter.homeId = house.id;
      letter.homeSlotId = slot.id;

      const door = BuildingRegistry.getDoorTarget(house.id);

      if (door) {
        letter.homeTarget = { x: door.x, z: door.z };
      }

      return true;
    }

    return false;
  }

  /**
   * Точки появления: заданные генератором плюс свободные
   * тротуары внутри города, чтобы расселить всех 23.
   */
  _collectStartTiles(summary, count) {
    const tiles = [];

    const spawns =
      summary && Array.isArray(summary.letterSpawns) ? summary.letterSpawns : [];

    for (const point of spawns) {
      tiles.push({ x: point.x, z: point.z });
    }

    const pool = [];

    const bounds = summary && summary.city ? summary.city.bounds : null;

    const minX = bounds ? bounds.minX : 0;
    const maxX = bounds ? bounds.maxX : MapGrid.width - 1;
    const minZ = bounds ? bounds.minZ : 0;
    const maxZ = bounds ? bounds.maxZ : MapGrid.height - 1;

    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (!MapGrid.isWalkable(x, z)) {
          continue;
        }

        const tile = MapGrid.getTile(x, z);

        if (!tile || tile.objectId) {
          continue;
        }

        if (tile.overlay !== TILE_OVERLAY_NONE) {
          continue;
        }

        pool.push({ x, z });
      }
    }

    while (tiles.length < count && pool.length > 0) {
      const index = Math.floor(Math.random() * pool.length);

      tiles.push(pool.splice(index, 1)[0]);
    }

    while (tiles.length < count) {
      const x = Math.floor(MapGrid.width / 2) + (tiles.length % 7) - 3;
      const z = Math.floor(MapGrid.height / 2) + Math.floor(tiles.length / 7) - 3;

      MapGrid.setBase(x, z, "sidewalk", { silent: true });

      tiles.push({ x, z });
    }

    return tiles;
  }

  _getComposition() {
    const configured = CONFIG.START.letterComposition || {};

    const consonants =
      Array.isArray(configured.consonants) && configured.consonants.length >= 3
        ? configured.consonants
        : START_CONSONANTS;

    const vowels =
      Array.isArray(configured.vowels) && configured.vowels.length >= 2
        ? configured.vowels
        : START_VOWELS;

    return {
      consonants,
      vowels,
      consonantCount: 3,
      vowelCount: 2
    };
  }

  spawnLetter(options = {}) {
    const letter = new Letter(options);

    EntityManager.addEntity(letter);
    EntityManager.setTilePosition(letter, letter.tileX, letter.tileZ);

    EventBus.emit(EVENTS.LETTER.SPAWNED, {
      id: letter.id,
      char: letter.char,
      ageDays: letter.ageDays,
      lifeStage: letter.getLifeStage()
    });

    return letter;
  }

  onDayChanged() {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    const removeIds = [];

    for (const letter of letters) {
      if (!letter) {
        continue;
      }

      if (letter.isStar) {
        removeIds.push(letter.id);
        continue;
      }

      letter.advanceDay();

      if (letter.isStar) {
        removeIds.push(letter.id);
      }
    }

    for (const id of removeIds) {
      EntityManager.removeEntity(id);
    }
  }

  getPopulationSummary() {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    const summary = {
      total: letters.length,
      active: 0,
      workers: 0,
      children: 0,
      patients: 0,
      stars: 0,
      consonants: 0,
      vowels: 0
    };

    const vowels = new Set(["А", "Е", "Ё", "И", "О", "У", "Ы", "Э", "Ю", "Я"]);

    for (const letter of letters) {
      if (letter.isStar) {
        summary.stars += 1;
        continue;
      }

      if (letter.active) {
        summary.active += 1;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        summary.patients += 1;
      }

      if (letter.canWork && letter.canWork()) {
        summary.workers += 1;
      }

      if (vowels.has(letter.char)) {
        summary.vowels += 1;
      } else {
        summary.consonants += 1;
      }

      const stage = letter.getLifeStage();

      if (
        stage === LETTER_LIFE_STAGE.NEWBORN ||
        stage === LETTER_LIFE_STAGE.KINDERGARTEN ||
        stage === LETTER_LIFE_STAGE.SCHOOL
      ) {
        summary.children += 1;
      }
    }

    return summary;
  }
}

export const LetterSystem = new LetterSystemClass();

export default LetterSystem;