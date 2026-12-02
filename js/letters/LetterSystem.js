// ============================================================
// БУКВОГРАД
// Модуль 18: система букв
// Файл: js/letters/LetterSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";
import Letter, {
  LETTER_STATE,
  LETTER_LIFE_STAGE
} from "./Letter.js";

/**
 * Стартовые роли букв.
 *
 * По дизайн-документу стартует 7 букв.
 * Для осмысленного старта удобно иметь:
 * - рабочих букв для типографии;
 * - нескольких взрослых без работы;
 * - школьника;
 * - ребёнка из детского сада.
 */
const START_LETTER_ROLES = [
  "worker",
  "worker",
  "adult",
  "adult",
  "adult",
  "school",
  "kindergarten"
];

/**
 * LetterSystem управляет жизненным циклом букв на уровне города.
 *
 * Он не принимает поведенческие решения - этим занимается LetterBrain.
 * Здесь находятся вопросы:
 * - создания;
 * - взросления;
 * - смерти;
 * - стартового распределения;
 * - статистики.
 */
class LetterSystemClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Была ли уже создана стартовая популяция.
     *
     * @type {boolean}
     */
    this.startPopulationSpawned = false;

    this._init();
  }

  /**
   * Инициализация системы букв.
   *
   * @private
   */
  _init() {
    if (this.initialized) {
      return;
    }

    // Фабрика для восстановления букв из сохранения.
    EntityManager.registerFactory("letter", (data) => {
      return Letter.fromData(data);
    });

    this._bindEvents();

    this.initialized = true;
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    // После генерации мира создаём стартовых букв.
    EventBus.on(EVENTS.WORLD.GENERATED, (summary) => {
      this.onWorldGenerated(summary);
    });

    // Каждый игровой день буквы взрослеют.
    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this.onDayChanged();
    });
  }

  /**
   * Обработчик генерации мира.
   *
   * @param {object} summary
   */
  onWorldGenerated(summary) {
    // Если мир генерируется заново, очищаем старых букв.
    this.clearAllLetters();

    this.spawnStartPopulation(summary);

    this.startPopulationSpawned = true;
  }

  /**
   * Удалить всех букв.
   * Используется при сбросе города.
   */
  clearAllLetters() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    for (const letter of letters) {
      EntityManager.removeEntity(letter.id);
    }

    this.startPopulationSpawned = false;
  }

  /**
   * Создать стартовую популяцию букв.
   *
   * @param {object} summary - сводка из WorldGenerator
   */
  spawnStartPopulation(summary) {
    const count = CONFIG.START.letters;

    const spawns =
      summary && Array.isArray(summary.letterSpawns)
        ? summary.letterSpawns
        : [];

    const houses =
      summary && summary.buildings && Array.isArray(summary.buildings.houses)
        ? summary.buildings.houses
        : [];

    const stations =
      summary && Array.isArray(summary.printStations)
        ? summary.printStations
        : [];

    const park =
      summary && summary.buildings ? summary.buildings.park : null;

    const parkTarget =
      park && Number.isFinite(park.centerX) && Number.isFinite(park.centerZ)
        ? { x: park.centerX, z: park.centerZ }
        : null;

    const houseDoors = houses
      .map((house) => house.door)
      .filter(Boolean);

    let stationIndex = 0;

    for (let i = 0; i < count; i += 1) {
      const role = START_LETTER_ROLES[i % START_LETTER_ROLES.length];

      const spawnPoint = spawns[i] || {
        x: Math.floor(CONFIG.MAP.width / 2),
        z: Math.floor(CONFIG.MAP.height / 2)
      };

      const ageDays = this._getAgeForRole(role);

      const letter = this.spawnLetter({
        ageDays,
        tileX: spawnPoint.x,
        tileZ: spawnPoint.z,
        state: LETTER_STATE.IDLE,
        tokens: 0
      });

      if (!letter) {
        continue;
      }

      // Небольшая задержка перед первым решением,
      // чтобы все буквы не рванули одновременно.
      letter.brainThinkCooldown = Math.random() * 2;

      // Дом.
      if (houseDoors.length > 0) {
        const houseIndex = i % houses.length;
        const house = houses[houseIndex];
        const door = houseDoors[i % houseDoors.length];

        letter.homeId = house.id;
        letter.homeSlotId = `homeSlot_${house.id}_${i}`;
        letter.homeTarget = {
          x: door.x,
          z: door.z
        };
      }

      // Парк.
      if (parkTarget) {
        letter.parkTarget = {
          x: parkTarget.x,
          z: parkTarget.z
        };
      }

      // Работа на типографии.
      if (role === "worker" && stations.length > 0) {
        const station = stations[stationIndex % stations.length];
        stationIndex += 1;

        letter.workId = station.typographyId;
        letter.workSlotId = station.id;
        letter.workTarget = {
          x: station.x,
          z: station.z
        };
      }

      // Для школьников и детского сада цели могут быть назначены позже
      // системой зданий, когда появятся соответствующие здания.
      if (role === "school") {
        letter.schoolTarget = null;
      }

      if (role === "kindergarten") {
        letter.kindergartenTarget = null;
      }
    }

    EventBus.emit(EVENTS.LETTER.SPAWNED, {
      count,
      reason: "startPopulation"
    });
  }

  /**
   * Создать одну букву и добавить её в EntityManager.
   *
   * @param {object} options
   * @returns {object|null}
   */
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

  /**
   * Обработчик смены дня.
   *
   * Буквы взрослеют, пациенты лечатся,
   * умершие буквы удаляются из активной симуляции.
   */
  onDayChanged() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    const removeIds = [];

    for (const letter of letters) {
      if (!letter) {
        continue;
      }

      // Если буква уже звёздочка, просто готовим её к удалению.
      if (letter.isStar) {
        removeIds.push(letter.id);
        continue;
      }

      letter.advanceDay();

      if (letter.isStar) {
        removeIds.push(letter.id);
      }
    }

    // Удаляем звёздочки из активной симуляции.
    // Визуальный эффект звёздочки позже будет обработан отдельно.
    for (const id of removeIds) {
      EntityManager.removeEntity(id);
    }
  }

  /**
   * Получить базовую статистику населения.
   *
   * @returns {{
   *   total:number,
   *   active:number,
   *   workers:number,
   *   children:number,
   *   patients:number,
   *   stars:number
   * }}
   */
  getPopulationSummary() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    const summary = {
      total: letters.length,
      active: 0,
      workers: 0,
      children: 0,
      patients: 0,
      stars: 0
    };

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

      if (letter.canWork() && letter.workId) {
        summary.workers += 1;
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

  /**
   * Подобрать возраст для стартовой роли.
   *
   * @private
   * @param {string} role
   * @returns {number}
   */
  _getAgeForRole(role) {
    switch (role) {
      case "worker":
        // Взрослая буква, уже прошедшая школу.
        return 12 + Math.floor(Math.random() * 20);

      case "adult":
        return 11 + Math.floor(Math.random() * 30);

      case "school":
        // Школа начинается после 5 суток и длится до 10 суток.
        return 6 + Math.floor(Math.random() * 4);

      case "kindergarten":
        // Садик начинается после 1 суток и длится до 5 суток.
        return 2 + Math.floor(Math.random() * 3);

      default:
        return 12 + Math.floor(Math.random() * 20);
    }
  }
}

/**
 * Единый экземпляр системы букв.
 */
export const LetterSystem = new LetterSystemClass();

export default LetterSystem;