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

/**
 * Стартовый состав: 3 согласных и 2 гласных.
 *
 * Из этих букв собираются настоящие двубуквенные слова:
 * ДА, ДО, НА, НО, ОТ, ТО, ТА, ОН.
 */
const START_CONSONANTS = ["Д", "Т", "Н"];
const START_VOWELS = ["А", "О"];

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
    const composition = this._getComposition();

    const chars = [
      ...composition.consonants.slice(0, composition.consonantCount),
      ...composition.vowels.slice(0, composition.vowelCount)
    ];

    const spawns =
      summary && Array.isArray(summary.letterSpawns) ? summary.letterSpawns : [];

    const houses =
      summary && summary.buildings && Array.isArray(summary.buildings.houses)
        ? summary.buildings.houses
        : [];

    const stations =
      summary && Array.isArray(summary.printStations) ? summary.printStations : [];

    const park = summary && summary.buildings ? summary.buildings.park : null;

    const parkTarget =
      park && Number.isFinite(park.centerX) && Number.isFinite(park.centerZ)
        ? { x: park.centerX, z: park.centerZ }
        : null;

    const houseDoors = houses.map((house) => house.door).filter(Boolean);

    for (let i = 0; i < chars.length; i += 1) {
      const spawnPoint = spawns[i] || {
        x: Math.floor(CONFIG.MAP.width / 2) + i,
        z: Math.floor(CONFIG.MAP.height / 2)
      };

      const letter = this.spawnLetter({
        char: chars[i],
        ageDays: 12 + i * 3,
        tileX: spawnPoint.x,
        tileZ: spawnPoint.z,
        state: LETTER_STATE.IDLE,
        tokens: 0
      });

      if (!letter) {
        continue;
      }

      letter.brainThinkCooldown = 0.4 + i * 0.35;

      if (houseDoors.length > 0) {
        const houseIndex = i % houses.length;
        const house = houses[houseIndex];
        const door = houseDoors[i % houseDoors.length];

        letter.homeId = house.id;
        letter.homeSlotId = `homeSlot_${house.id}_${i}`;
        letter.homeTarget = { x: door.x, z: door.z };
      }

      if (parkTarget) {
        letter.parkTarget = { x: parkTarget.x, z: parkTarget.z };
      }
    }

    // Двум буквам сразу назначаем печатные станки.
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    for (let i = 0; i < stations.length && i < letters.length; i += 1) {
      const station = stations[i];
      const letter = letters[i];

      letter.workId = station.typographyId;
      letter.workSlotId = station.id;
      letter.workTarget = { x: station.x, z: station.z };
    }

    EventBus.emit(EVENTS.LETTER.SPAWNED, {
      count: chars.length,
      reason: "startPopulation"
    });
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