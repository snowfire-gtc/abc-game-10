// ============================================================
// БУКВОГРАД
// Модуль 29: семьи
// Файл: js/families/FamilySystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

import {
  LETTER_STATE,
  LETTER_LIFE_STAGE
} from "../letters/Letter.js";

import BuildingRegistry from "../buildings/BuildingRegistry.js";
import Pathfinding from "../world/Pathfinding.js";
import MapGrid from "../world/MapGrid.js";

/**
 * Гласные русского алфавита.
 *
 * @type {Set<string>}
 */
const VOWELS = new Set([
  "А", "Е", "Ё", "И", "О", "У", "Ы", "Э", "Ю", "Я"
]);

/**
 * Алфавит для генерации детей.
 *
 * @type {Array<string>}
 */
const RUSSIAN_ALPHABET = [
  "А", "Б", "В", "Г", "Д", "Е", "Ё", "Ж", "З", "И",
  "Й", "К", "Л", "М", "Н", "О", "П", "Р", "С", "Т",
  "У", "Ф", "Х", "Ц", "Ч", "Ш", "Щ", "Ъ", "Ы", "Ь",
  "Э", "Ю", "Я"
];

/**
 * Базовая вероятность создать семью при встрече.
 * По дизайн-документу: 5%.
 *
 * @type {number}
 */
const BASE_FAMILY_CHANCE = 0.05;

/**
 * Минимальный интервал между попытками знакомства.
 *
 * @type {number}
 */
const MEET_COOLDOWN_SECONDS = 18;

/**
 * Интервал проверки встреч.
 *
 * @type {number}
 */
const MEET_SCAN_INTERVAL = 2.5;

/**
 * Проверить, являются ли две буквы слогом.
 *
 * ЗАГС разрешает брак только буквам, образующим слоги.
 *
 * @param {string} charA
 * @param {string} charB
 * @returns {boolean}
 */
export function canFormSyllable(charA, charB) {
  if (!charA || !charB) {
    return false;
  }

  const a = String(charA).toUpperCase();
  const b = String(charB).toUpperCase();

  const aIsVowel = VOWELS.has(a);
  const bIsVowel = VOWELS.has(b);

  // Пара должна содержать хотя бы одну гласную.
  if (!aIsVowel && !bIsVowel) {
    return false;
  }

  // Две одинаковые буквы не считаем полноценным слогом.
  if (a === b) {
    return false;
  }

  return true;
}

/**
 * FamilySystem управляет семьями-слогами.
 */
class FamilySystemClass {
  constructor() {
    /**
     * Все семьи.
     *
     * @type {Map<string, object>}
     */
    this.families = new Map();

    /**
     * Активные процессы регистрации брака.
     *
     * @type {Map<string, object>}
     */
    this.pendingMarriages = new Map();

    /**
     * Таймер сканирования встреч.
     *
     * @private
     * @type {number}
     */
    this._meetTimer = MEET_SCAN_INTERVAL;

    /**
     * Счётчик идентификаторов.
     *
     * @private
     * @type {number}
     */
    this._idCounter = 0;

    this._bindEvents();
    this._registerSaveProvider();
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.LETTER.AGE_STAGE_CHANGED, (payload) => {
      this._onLetterAgeStageChanged(payload);
    });

    EventBus.on(EVENTS.LETTER.DIED, (payload) => {
      this._onLetterDied(payload);
    });

    EventBus.on(EVENTS.ECONOMY.LETTER_TOKENS_CHANGED, (payload) => {
      this._onLetterTokensChanged(payload);
    });

    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this._reset();
    });
  }

  /**
   * Регистрация в сохранениях.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "families",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 85 }
    );
  }

  /**
   * Сброс семей при новой игре.
   *
   * @private
   */
  _reset() {
    this.families.clear();
    this.pendingMarriages.clear();
    this._meetTimer = MEET_SCAN_INTERVAL;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление системы семей.
   * Вызывается игровым циклом.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    const speed = TimeManager.getEffectiveSpeed();

    if (speed <= 0) {
      return;
    }

    const simDelta = Math.max(0, deltaSeconds || 0) * speed;

    this._updateCooldowns(simDelta);
    this._updatePendingMarriages(simDelta);

    this._meetTimer -= simDelta;

    if (this._meetTimer <= 0) {
      this._meetTimer = MEET_SCAN_INTERVAL;
      this._tryArrangeMeetings();
    }
  }

  /**
   * Обновить таймеры знакомства.
   *
   * @private
   * @param {number} simDelta
   */
  _updateCooldowns(simDelta) {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    for (const letter of letters) {
      if (!letter) {
        continue;
      }

      if (Number.isFinite(letter._familyMeetCooldown)) {
        letter._familyMeetCooldown -= simDelta;

        if (letter._familyMeetCooldown < 0) {
          letter._familyMeetCooldown = 0;
        }
      }
    }
  }

  // ==========================================================
  // Знакомства
  // ==========================================================

  /**
   * Попытаться устроить встречи одиноких букв.
   *
   * @private
   */
  _tryArrangeMeetings() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    for (const letter of letters) {
      if (!this._isEligibleSingle(letter)) {
        continue;
      }

      if ((letter._familyMeetCooldown || 0) > 0) {
        continue;
      }

      const partner = this._findEligiblePartnerNear(letter);

      if (!partner) {
        letter._familyMeetCooldown = MEET_COOLDOWN_SECONDS;
        continue;
      }

      let chance = BASE_FAMILY_CHANCE;

      // Семейная черта ускоряет создание семьи.
      if (
        typeof letter.hasTrait === "function" &&
        letter.hasTrait("family")
      ) {
        chance *= 2;
      }

      if (
        typeof partner.hasTrait === "function" &&
        partner.hasTrait("family")
      ) {
        chance *= 2;
      }

      // Одинокая черта снижает вероятность.
      if (
        typeof letter.hasTrait === "function" &&
        letter.hasTrait("lone")
      ) {
        chance *= 0.35;
      }

      if (
        typeof partner.hasTrait === "function" &&
        partner.hasTrait("lone")
      ) {
        chance *= 0.35;
      }

      chance = Math.min(0.9, chance);

      letter._familyMeetCooldown = MEET_COOLDOWN_SECONDS * 2;
      partner._familyMeetCooldown = MEET_COOLDOWN_SECONDS * 2;

      if (Math.random() < chance) {
        this._startMarriageProcess(letter, partner);
        return;
      }
    }
  }

  /**
   * Проверить, может ли буква участвовать в знакомстве.
   *
   * @private
   * @param {object} letter
   * @returns {boolean}
   */
  _isEligibleSingle(letter) {
    if (!letter) {
      return false;
    }

    if (!letter.active) {
      return false;
    }

    if (letter.isStar) {
      return false;
    }

    if (letter.familyId) {
      return false;
    }

    if (letter._pendingMarriageId) {
      return false;
    }

    if (letter.state === LETTER_STATE.PATIENT) {
      return false;
    }

    // Буква, стоящая на станке или идущая к нему, не знакомится.
    if (letter.printJobId) {
      return false;
    }

    if (typeof letter.isAdult === "function") {
      return letter.isAdult();
    }

    return false;
  }

  /**
   * Найти подходящую пару рядом.
   *
   * @private
   * @param {object} letter
   * @returns {object|null}
   */
  _findEligiblePartnerNear(letter) {
    const nearbyLetters = EntityManager.getLettersNear(
      letter.tileX,
      letter.tileZ,
      3
    );

    for (const candidate of nearbyLetters) {
      if (!candidate || candidate.id === letter.id) {
        continue;
      }

      if (!this._isEligibleSingle(candidate)) {
        continue;
      }

      if (!canFormSyllable(letter.char, candidate.char)) {
        continue;
      }

      return candidate;
    }

    return null;
  }

  // ==========================================================
  // Регистрация брака
  // ==========================================================

  /**
   * Запустить процесс регистрации семьи.
   *
   * @private
   * @param {object} letterA
   * @param {object} letterB
   */
  _startMarriageProcess(letterA, letterB) {
    const zags = this._findZags();

    if (!zags) {
      return;
    }

    const housing = this._chooseHousingForCouple(letterA, letterB);

    if (!housing) {
      EventBus.emit(EVENTS.FAMILY.REJECTED, {
        reason: "noHousing",
        letterAId: letterA.id,
        letterBId: letterB.id
      });

      return;
    }

    const pendingId = this._createId("pendingFamily");

    const reservedSlot = BuildingRegistry.reserveHousingSlot(
      housing.homeId,
      pendingId
    );

    if (!reservedSlot) {
      EventBus.emit(EVENTS.FAMILY.REJECTED, {
        reason: "housingReservationFailed",
        letterAId: letterA.id,
        letterBId: letterB.id
      });

      return;
    }

    const pending = {
      id: pendingId,
      letterAId: letterA.id,
      letterBId: letterB.id,
      hostId: housing.hostId,
      movingId: housing.movingId,
      homeId: housing.homeId,
      slotId: reservedSlot.id,
      zagsId: zags.id,
      state: "going",
      arrivedA: false,
      arrivedB: false,
      timer: 0,
      timeout: 60
    };

    this.pendingMarriages.set(pendingId, pending);

    letterA._pendingMarriageId = pendingId;
    letterB._pendingMarriageId = pendingId;

    const zagsTarget = this._getZagsTarget(zags);

    const pathA = this._getPathToZags(letterA, zagsTarget);
    const pathB = this._getPathToZags(letterB, zagsTarget);

    // Если путь не найден, завершаем регистрацию условно сразу.
    if (!pathA || !pathB) {
      pending.state = "ready";
      return;
    }

    if (typeof letterA.setPath === "function") {
      letterA.setPath(pathA);
    }

    if (typeof letterB.setPath === "function") {
      letterB.setPath(pathB);
    }
  }

  /**
   * Найти ЗАГС.
   *
   * @private
   * @returns {object|null}
   */
  _findZags() {
    const zagsBuildings = BuildingRegistry.getBuildingsByType("zags");

    for (const building of zagsBuildings) {
      if (building.state === "normal") {
        return building;
      }
    }

    return null;
  }

  /**
   * Получить цель у ЗАГСа.
   *
   * @private
   * @param {object} zags
   * @returns {{x:number, z:number}}
   */
  _getZagsTarget(zags) {
    const door = BuildingRegistry.getDoorTarget(zags.id);

    if (door) {
      return door;
    }

    return {
      x: zags.x,
      z: zags.z
    };
  }

  /**
   * Найти путь буквы к ЗАГСу.
   *
   * @private
   * @param {object} letter
   * @param {{x:number, z:number}} target
   * @returns {Array<{x:number, z:number}>|null}
   */
  _getPathToZags(letter, target) {
    if (!letter || !target) {
      return null;
    }

    const allowJaywalk =
      typeof letter.hasTrait === "function" &&
      letter.hasTrait("criminal");

    const path = Pathfinding.findPedestrianPath(
      { x: letter.tileX, z: letter.tileZ },
      { x: target.x, z: target.z },
      {
        allowJaywalk,
        allowSwim: false,
        goalSearchRadius: 4
      }
    );

    if (!path || path.length === 0) {
      return null;
    }

    return path;
  }

  /**
   * Выбрать жильё для пары.
   *
   * @private
   * @param {object} letterA
   * @param {object} letterB
   * @returns {{hostId:string, movingId:string, homeId:string}|null}
   */
  _chooseHousingForCouple(letterA, letterB) {
    if (letterA.homeId) {
      const slot = BuildingRegistry.getFreeHousingSlot(letterA.homeId);

      if (slot) {
        return {
          hostId: letterA.id,
          movingId: letterB.id,
          homeId: letterA.homeId
        };
      }
    }

    if (letterB.homeId) {
      const slot = BuildingRegistry.getFreeHousingSlot(letterB.homeId);

      if (slot) {
        return {
          hostId: letterB.id,
          movingId: letterA.id,
          homeId: letterB.homeId
        };
      }
    }

    return null;
  }

  /**
   * Обновление активных регистраций брака.
   *
   * @private
   * @param {number} simDelta
   */
  _updatePendingMarriages(simDelta) {
    for (const pending of [...this.pendingMarriages.values()]) {
      pending.timer += simDelta;

      const letterA = EntityManager.getEntity(pending.letterAId);
      const letterB = EntityManager.getEntity(pending.letterBId);

      // Если одна из букв исчезла, стала звёздочкой или пациентом,
      // регистрация отменяется.
      if (
        !letterA ||
        !letterB ||
        letterA.isStar ||
        letterB.isStar ||
        letterA.state === LETTER_STATE.PATIENT ||
        letterB.state === LETTER_STATE.PATIENT ||
        letterA.familyId ||
        letterB.familyId
      ) {
        this._rejectPendingMarriage(pending, "partnerUnavailable");
        continue;
      }

      if (pending.state === "ready") {
        this._finalizeMarriage(pending);
        continue;
      }

      const zags = BuildingRegistry.getBuilding(pending.zagsId);

      if (!zags || zags.state !== "normal") {
        this._rejectPendingMarriage(pending, "zagsUnavailable");
        continue;
      }

      const zagsTarget = this._getZagsTarget(zags);

      if (!pending.arrivedA) {
        pending.arrivedA = this._isNearTarget(letterA, zagsTarget);
      }

      if (!pending.arrivedB) {
        pending.arrivedB = this._isNearTarget(letterB, zagsTarget);
      }

      if (pending.arrivedA && pending.arrivedB) {
        this._finalizeMarriage(pending);
        continue;
      }

      if (pending.timer >= pending.timeout) {
        this._rejectPendingMarriage(pending, "timeout");
      }
    }
  }

  /**
   * Проверить, находится ли буква рядом с целью.
   *
   * @private
   * @param {object} letter
   * @param {{x:number, z:number}} target
   * @returns {boolean}
   */
  _isNearTarget(letter, target) {
    if (!letter || !target) {
      return false;
    }

    const dx = Math.abs(letter.tileX - target.x);
    const dz = Math.abs(letter.tileZ - target.z);

    return dx <= 2 && dz <= 2;
  }

  /**
   * Отклонить регистрацию брака.
   *
   * @private
   * @param {object} pending
   * @param {string} reason
   */
  _rejectPendingMarriage(pending, reason) {
    const letterA = EntityManager.getEntity(pending.letterAId);
    const letterB = EntityManager.getEntity(pending.letterBId);

    if (letterA) {
      letterA._pendingMarriageId = null;
    }

    if (letterB) {
      letterB._pendingMarriageId = null;
    }

    if (pending.slotId) {
      BuildingRegistry.releaseHousingSlot(pending.slotId);
    }

    this.pendingMarriages.delete(pending.id);

    EventBus.emit(EVENTS.FAMILY.REJECTED, {
      pendingId: pending.id,
      reason
    });
  }

  /**
   * Завершить регистрацию семьи.
   *
   * @private
   * @param {object} pending
   */
  _finalizeMarriage(pending) {
    const host = EntityManager.getEntity(pending.hostId);
    const moving = EntityManager.getEntity(pending.movingId);

    if (!host || !moving) {
      this._rejectPendingMarriage(pending, "partnerUnavailable");
      return;
    }

    if (host.familyId || moving.familyId) {
      this._rejectPendingMarriage(pending, "alreadyInFamily");
      return;
    }

    const slot = BuildingRegistry.slotsById.get(pending.slotId);

    if (!slot || slot.reservedBy !== pending.id) {
      this._rejectPendingMarriage(pending, "housingLost");
      return;
    }

    // Освобождаем старое жильё переезжающей буквы.
    BuildingRegistry.releaseOccupiedByEntity(moving.id);
    BuildingRegistry.releaseReservationsByEntity(moving.id);

    // Занимаем зарезервированную жилплощадь.
    const occupied = BuildingRegistry.occupyHousingSlot(
      pending.slotId,
      moving.id
    );

    if (!occupied) {
      this._rejectPendingMarriage(pending, "housingOccupationFailed");
      return;
    }

    const familyId = this._createId("family");

    const syllable = `${host.char || ""}${moving.char || ""}`;

    const family = {
      id: familyId,
      syllable,
      memberIds: [host.id, moving.id],
      parentIds: [host.id, moving.id],
      childIds: [],
      homeId: pending.homeId,
      sharedTokens: 0,
      childCooldownDays: this._rollChildCooldown(),
      createdAt: Date.now()
    };

    // Объединяем токены семьи.
    const totalTokens =
      Math.floor(Number(host.tokens) || 0) +
      Math.floor(Number(moving.tokens) || 0);

    family.sharedTokens = totalTokens;

    host.tokens = totalTokens;
    moving.tokens = totalTokens;

    // Привязываем буквы к семье и дому.
    host.familyId = familyId;
    moving.familyId = familyId;

    host.homeId = pending.homeId;
    moving.homeId = pending.homeId;

    moving.homeSlotId = pending.slotId;

    const homeTarget = BuildingRegistry.getDoorTarget(pending.homeId);

    if (homeTarget) {
      host.homeTarget = { ...homeTarget };
      moving.homeTarget = { ...homeTarget };
    }

    this.families.set(familyId, family);

    host._pendingMarriageId = null;
    moving._pendingMarriageId = null;

    this.pendingMarriages.delete(pending.id);

    EventBus.emit(EVENTS.FAMILY.CREATED, {
      familyId,
      syllable,
      memberIds: [...family.memberIds],
      homeId: family.homeId,
      sharedTokens: family.sharedTokens
    });

    EventBus.emit(EVENTS.FAMILY.REGISTERED_IN_ZAGS, {
      familyId,
      zagsId: pending.zagsId
    });

    EventBus.emit(EVENTS.FAMILY.MOVED_TOGETHER, {
      familyId,
      movingId: moving.id,
      hostId: host.id,
      homeId: pending.homeId
    });

    EventBus.emit(EVENTS.FAMILY.BUDGET_CHANGED, {
      familyId,
      sharedTokens: family.sharedTokens
    });
  }

  // ==========================================================
  // Дети
  // ==========================================================

  /**
   * Обработчик смены дня.
   * Обрабатывает рождение детей.
   */
  onDayChanged() {
    for (const family of this.families.values()) {
      family.childCooldownDays -= 1;

      if (family.childCooldownDays <= 0) {
        const born = this._tryBirthChild(family);

        if (born) {
          family.childCooldownDays = this._rollChildCooldown();
        } else {
          // Если нет жилплощади, пробуем снова через несколько дней.
          family.childCooldownDays = 3;
        }
      }
    }
  }

  /**
   * Попытаться родить ребёнка.
   *
   * @private
   * @param {object} family
   * @returns {boolean}
   */
  _tryBirthChild(family) {
    if (!family.homeId) {
      return false;
    }

    const slot = BuildingRegistry.getFreeHousingSlot(family.homeId);

    if (!slot) {
      EventBus.emit(EVENTS.FAMILY.HOUSING_NOT_ENOUGH, {
        familyId: family.id,
        buildingId: family.homeId
      });

      return false;
    }

    const homeTarget = BuildingRegistry.getDoorTarget(family.homeId);

    const spawnTile = homeTarget || {
      x: Math.floor(MapGrid.width / 2),
      z: Math.floor(MapGrid.height / 2)
    };

    const child = this._spawnChildLetter(family, spawnTile, slot.id);

    if (!child) {
      return false;
    }

    family.memberIds.push(child.id);
    family.childIds.push(child.id);

    // Родители получают постоянный бонус за ребёнка
    // через поле childrenCount.
    for (const parentId of family.parentIds) {
      const parent = EntityManager.getEntity(parentId);

      if (parent && Number.isFinite(parent.childrenCount)) {
        parent.childrenCount += 1;
      }
    }

    EventBus.emit(EVENTS.FAMILY.CHILD_BORN, {
      familyId: family.id,
      childId: child.id,
      homeId: family.homeId,
      char: child.char
    });

    return true;
  }

  /**
   * Создать букву-ребёнка.
   *
   * @private
   * @param {object} family
   * @param {{x:number, z:number}} spawnTile
   * @param {string} slotId
   * @returns {object|null}
   */
  _spawnChildLetter(family, spawnTile, slotId) {
    // Используем динамическое создание через фабрику,
    // чтобы не усложнять связь с модулем Letter.
    const factory = EntityManager.factories.get("letter");

    let child = null;

    if (typeof factory === "function") {
      child = factory(
        {
          ageDays: 0,
          tileX: spawnTile.x,
          tileZ: spawnTile.z,
          tokens: 0,
          familyId: family.id,
          homeId: family.homeId,
          homeSlotId: slotId
        },
        {
          type: "letter"
        }
      );
    }

    if (!child) {
      return null;
    }

    if (!child.id) {
      child.id = this._createId("letter");
    }

    child.familyId = family.id;
    child.homeId = family.homeId;
    child.homeSlotId = slotId;

    const homeTarget = BuildingRegistry.getDoorTarget(family.homeId);

    if (homeTarget) {
      child.homeTarget = { ...homeTarget };
    }

    EntityManager.addEntity(child);
    EntityManager.setTilePosition(child, spawnTile.x, spawnTile.z);

    const occupied = BuildingRegistry.occupyHousingSlot(slotId, child.id);

    if (!occupied) {
      EntityManager.removeEntity(child.id);
      return null;
    }

    return child;
  }

  /**
   * Случайный интервал рождения детей: 7–37 суток.
   *
   * @private
   * @returns {number}
   */
  _rollChildCooldown() {
    const min = CONFIG.FAMILIES.childIntervalMinDays;
    const max = CONFIG.FAMILIES.childIntervalMaxDays;

    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  // ==========================================================
  // Взросление и выход из семьи
  // ==========================================================

  /**
   * Обработчик изменения стадии жизни буквы.
   *
   * @private
   * @param {object} payload
   */
  _onLetterAgeStageChanged(payload) {
    if (!payload || !payload.id) {
      return;
    }

    if (payload.lifeStage !== LETTER_LIFE_STAGE.ADULT) {
      return;
    }

    const letter = EntityManager.getEntity(payload.id);

    if (!letter || !letter.familyId) {
      return;
    }

    const family = this.getFamily(letter.familyId);

    if (!family) {
      return;
    }

    if (!family.childIds.includes(letter.id)) {
      return;
    }

    this._childLeavesFamily(letter, family);
  }

  /**
   * Повзрослевший ребёнок выходит из семьи.
   *
   * По дизайн-документу:
   * - передаётся 1 автомобиль, если у каждого живого родителя уже есть автомобиль;
   * - передаётся 1 клетка жилплощади;
   * - передаётся равная доля токенов семьи.
   *
   * @private
   * @param {object} letter
   * @param {object} family
   */
  _childLeavesFamily(letter, family) {
    const totalMembers = family.memberIds.length || 1;

    const share = Math.floor((family.sharedTokens || 0) / totalMembers);

    family.sharedTokens = Math.max(0, family.sharedTokens - share);

    // Убираем ребёнка из семьи.
    family.memberIds = family.memberIds.filter((id) => id !== letter.id);
    family.childIds = family.childIds.filter((id) => id !== letter.id);

    // Родители теряют одного ребёнка для постоянного бонуса.
    for (const parentId of family.parentIds) {
      const parent = EntityManager.getEntity(parentId);

      if (parent && Number.isFinite(parent.childrenCount)) {
        parent.childrenCount = Math.max(0, parent.childrenCount - 1);
      }
    }

    // Обновляем токены оставшихся членов семьи.
    for (const memberId of family.memberIds) {
      const member = EntityManager.getEntity(memberId);

      if (member) {
        member.tokens = family.sharedTokens;
      }
    }

    // Выделяем долю токенов уходящей букве.
    letter.tokens = share;
    letter.familyId = null;

    // Автомобиль, если у каждого живого родителя уже есть автомобиль.
    const livingParents = [];

    for (const parentId of family.parentIds) {
      const parent = EntityManager.getEntity(parentId);

      if (parent && parent.active && !parent.isStar) {
        livingParents.push(parent);
      }
    }

    if (
      livingParents.length > 0 &&
      livingParents.every((parent) => parent.hasCar)
    ) {
      letter.hasCar = true;
    }

    // Выделяем отдельную жилплощадь.
    const slot = BuildingRegistry.reserveAnyHousingSlot(letter.id);

    if (slot) {
      BuildingRegistry.occupyHousingSlot(slot.id, letter.id);

      letter.homeId = slot.buildingId;
      letter.homeSlotId = slot.id;

      const homeTarget = BuildingRegistry.getDoorTarget(slot.buildingId);

      if (homeTarget) {
        letter.homeTarget = { ...homeTarget };
      }
    } else {
      letter.homeId = null;
      letter.homeSlotId = null;
      letter.homeTarget = null;
    }

    EventBus.emit(EVENTS.FAMILY.CHILD_LEFT_FAMILY, {
      familyId: family.id,
      letterId: letter.id,
      share,
      hasCar: Boolean(letter.hasCar),
      homeId: letter.homeId
    });

    EventBus.emit(EVENTS.LETTER.FAMILY_LEFT, {
      letterId: letter.id,
      familyId: family.id
    });

    EventBus.emit(EVENTS.FAMILY.BUDGET_CHANGED, {
      familyId: family.id,
      sharedTokens: family.sharedTokens
    });
  }

  // ==========================================================
  // Смерть и наследство
  // ==========================================================

  /**
   * Обработчик смерти буквы.
   *
   * По дизайн-документу:
   * при смерти буквы все её токены, квартиры и автомобили
   * передаются семье.
   *
   * @private
   * @param {object} payload
   */
  _onLetterDied(payload) {
    if (!payload || !payload.id) {
      return;
    }

    const letter = EntityManager.getEntity(payload.id);

    const familyId =
      payload.familyId || (letter ? letter.familyId : null);

    if (!familyId) {
      return;
    }

    const family = this.getFamily(familyId);

    if (!family) {
      return;
    }

    family.memberIds = family.memberIds.filter((id) => id !== payload.id);
    family.parentIds = family.parentIds.filter((id) => id !== payload.id);
    family.childIds = family.childIds.filter((id) => id !== payload.id);

    // Освобождаем жилплощадь умершей буквы,
    // но она остаётся доступной для семьи.
    BuildingRegistry.releaseOccupiedByEntity(payload.id);
    BuildingRegistry.releaseReservationsByEntity(payload.id);

    // Автомобиль может перейти одному из оставшихся членов семьи.
    if (letter && letter.hasCar && family.memberIds.length > 0) {
      for (const memberId of family.memberIds) {
        const member = EntityManager.getEntity(memberId);

        if (member && !member.hasCar && member.active && !member.isStar) {
          member.hasCar = true;
          break;
        }
      }
    }

    // Если семья осталась без участников, удаляем её.
    if (family.memberIds.length === 0) {
      this.families.delete(family.id);
    }

    EventBus.emit(EVENTS.FAMILY.INHERITANCE_TRANSFERRED, {
      familyId,
      deceasedId: payload.id,
      tokens: payload.tokens || 0,
      hasCar: Boolean(payload.hasCar),
      homeId: payload.homeId || null
    });
  }

  // ==========================================================
  // Общий бюджет
  // ==========================================================

  /**
   * Обработчик изменения токенов буквы.
   * Если буква состоит в семье, бюджет семьи становится общим.
   *
   * @private
   * @param {object} payload
   */
  _onLetterTokensChanged(payload) {
    if (!payload || !payload.letterId) {
      return;
    }

    const letter = EntityManager.getEntity(payload.letterId);

    if (!letter || !letter.familyId) {
      return;
    }

    const family = this.getFamily(letter.familyId);

    if (!family) {
      return;
    }

    const delta = Math.floor(Number(payload.delta) || 0);

    if (delta === 0) {
      return;
    }

    family.sharedTokens = Math.max(
      0,
      Math.floor((family.sharedTokens || 0) + delta)
    );

    // Поддерживаем одинаковое отображение общего бюджета
    // у всех членов семьи.
    for (const memberId of family.memberIds) {
      const member = EntityManager.getEntity(memberId);

      if (member) {
        member.tokens = family.sharedTokens;
      }
    }

    EventBus.emit(EVENTS.FAMILY.BUDGET_CHANGED, {
      familyId: family.id,
      sharedTokens: family.sharedTokens,
      delta
    });
  }

  // ==========================================================
  // Запросы и интерфейс
  // ==========================================================

  /**
   * Получить семью по идентификатору.
   *
   * @param {string} familyId
   * @returns {object|null}
   */
  getFamily(familyId) {
    return this.families.get(familyId) || null;
  }

  /**
   * Получить все семьи.
   *
   * @returns {Array<object>}
   */
  getAllFamilies() {
    return [...this.families.values()].map((family) => ({
      ...family,
      memberIds: [...family.memberIds],
      parentIds: [...family.parentIds],
      childIds: [...family.childIds]
    }));
  }

  /**
   * Получить семью буквы.
   *
   * @param {string} letterId
   * @returns {object|null}
   */
  getFamilyByLetter(letterId) {
    const letter = EntityManager.getEntity(letterId);

    if (!letter || !letter.familyId) {
      return null;
    }

    return this.getFamily(letter.familyId);
  }

  /**
   * Получить состояние панели ЗАГСа.
   *
   * @returns {object}
   */
  getZagsPanelState() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    const singles = letters.filter((letter) => {
      return (
        letter &&
        letter.active &&
        !letter.isStar &&
        !letter.familyId &&
        typeof letter.isAdult === "function" &&
        letter.isAdult()
      );
    });

    return {
      families: this.getAllFamilies(),
      singles: singles.map((letter) => ({
        id: letter.id,
        char: letter.char,
        ageDays: letter.ageDays,
        homeId: letter.homeId,
        tokens: letter.tokens
      })),
      pendingMarriages: [...this.pendingMarriages.values()].map((pending) => ({
        id: pending.id,
        letterAId: pending.letterAId,
        letterBId: pending.letterBId,
        state: pending.state,
        timer: pending.timer,
        timeout: pending.timeout
      }))
    };
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация семей.
   *
   * @returns {object}
   */
  serialize() {
    const families = [];

    for (const family of this.families.values()) {
      families.push({
        id: family.id,
        syllable: family.syllable,
        memberIds: [...family.memberIds],
        parentIds: [...family.parentIds],
        childIds: [...family.childIds],
        homeId: family.homeId,
        sharedTokens: family.sharedTokens,
        childCooldownDays: family.childCooldownDays,
        createdAt: family.createdAt
      });
    }

    return {
      families
    };
  }

  /**
   * Восстановление семей из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data || !Array.isArray(data.families)) {
      return;
    }

    this.families.clear();
    this.pendingMarriages.clear();

    for (const family of data.families) {
      if (!family || !family.id) {
        continue;
      }

      this.families.set(family.id, {
        id: family.id,
        syllable: family.syllable || "",
        memberIds: Array.isArray(family.memberIds)
          ? [...family.memberIds]
          : [],
        parentIds: Array.isArray(family.parentIds)
          ? [...family.parentIds]
          : [],
        childIds: Array.isArray(family.childIds)
          ? [...family.childIds]
          : [],
        homeId: family.homeId || null,
        sharedTokens: Number.isFinite(family.sharedTokens)
          ? family.sharedTokens
          : 0,
        childCooldownDays: Number.isFinite(family.childCooldownDays)
          ? family.childCooldownDays
          : this._rollChildCooldown(),
        createdAt: Number.isFinite(family.createdAt)
          ? family.createdAt
          : Date.now()
      });
    }
  }

  // ==========================================================
  // Вспомогательные методы
  // ==========================================================

  /**
   * Создать уникальный идентификатор.
   *
   * @private
   * @param {string} prefix
   * @returns {string}
   */
  _createId(prefix = "id") {
    this._idCounter += 1;

    return `${prefix}_${Date.now().toString(36)}_${this._idCounter}`;
  }
}

/**
 * Единый экземпляр системы семей.
 */
export const FamilySystem = new FamilySystemClass();

export default FamilySystem;