// ============================================================
// БУКВОГРАД
// Модуль 16: сущность буквы
// Файл: js/letters/Letter.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import MapGrid from "../world/MapGrid.js";
import { EntityManager } from "../entities/EntityManager.js";

/**
 * Русский алфавит для генерации новых букв.
 */
const RUSSIAN_ALPHABET = [
  "А", "Б", "В", "Г", "Д", "Е", "Ё", "Ж", "З", "И",
  "Й", "К", "Л", "М", "Н", "О", "П", "Р", "С", "Т",
  "У", "Ф", "Х", "Ц", "Ч", "Ш", "Щ", "Ъ", "Ы", "Ь",
  "Э", "Ю", "Я"
];

/**
 * Состояния буквы.
 */
export const LETTER_STATE = Object.freeze({
  NEWBORN: "newborn",
  IDLE: "idle",
  SLEEPING: "sleeping",
  MOVING: "moving",
  WORKING: "working",
  STUDYING: "studying",
  SHOPPING: "shopping",
  LEISURE: "leisure",
  VISITING_ZAGS: "visitingZags",
  PATIENT: "patient",
  DEAD: "dead",
  STAR: "star"
});

/**
 * Стадии жизни буквы.
 *
 * По дизайн-документу:
 * - рождение: 1 сутки;
 * - садик: 5 суток;
 * - школа: 10 суток;
 * - взрослая жизнь/работа: 44–64 дня;
 * - затем буква превращается в звёздочку.
 */
export const LETTER_LIFE_STAGE = Object.freeze({
  NEWBORN: "newborn",
  KINDERGARTEN: "kindergarten",
  SCHOOL: "school",
  ADULT: "adult",
  STAR: "star"
});

/**
 * Создать случайный символ буквы.
 *
 * @returns {string}
 */
function randomLetterChar() {
  const index = Math.floor(Math.random() * RUSSIAN_ALPHABET.length);
  return RUSSIAN_ALPHABET[index];
}

/**
 * Создать случайное значение длительности взрослой жизни.
 *
 * @returns {number}
 */
function randomAdultWorkDays() {
  const min = CONFIG.LETTERS.ageStages.adultWorkMinDays;
  const max = CONFIG.LETTERS.ageStages.adultWorkMaxDays;

  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Сгенерировать случайные черты характера.
 *
 * Для каждой пары черт:
 * - с вероятностью 35% буква получает положительную черту;
 * - с вероятностью 35% буква получает отрицательную черту;
 * - с вероятностью 30% черты нет.
 *
 * @returns {object}
 */
export function generateLetterTraits() {
  const traits = {};

  for (const traitPair of CONFIG.TRAITS) {
    const roll = Math.random();

    if (roll < 0.35) {
      traits[traitPair.id] = traitPair.positive.id;
    } else if (roll < 0.70) {
      traits[traitPair.id] = traitPair.negative.id;
    } else {
      traits[traitPair.id] = null;
    }
  }

  return traits;
}

/**
 * Буква-житель города.
 */
export class Letter {
  /**
   * Создать букву.
   *
   * @param {object} options
   */
  constructor(options = {}) {
    /**
     * Уникальный идентификатор.
     *
     * @type {string}
     */
    this.id = options.id || `letter_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    /**
     * Тип сущности.
     *
     * @type {string}
     */
    this.type = "letter";

    /**
     * Категория сущности.
     *
     * @type {string}
     */
    this.category = "letter";

    /**
     * Активна ли буква.
     *
     * @type {boolean}
     */
    this.active = options.active !== false;

    /**
     * Символ буквы.
     *
     * @type {string}
     */
    this.char = options.char || randomLetterChar();

    /**
     * Возраст в днях.
     *
     * @type {number}
     */
    this.ageDays = Number.isFinite(options.ageDays) ? options.ageDays : 0;

    /**
     * Индивидуальная длительность взрослой жизни.
     *
     * @type {number}
     */
    this.adultWorkDays = Number.isFinite(options.adultWorkDays)
      ? options.adultWorkDays
      : randomAdultWorkDays();

    /**
     * Личные токены буквы.
     * После создания семьи токены семьи считаются общими.
     *
     * @type {number}
     */
    this.tokens = Number.isFinite(options.tokens) ? options.tokens : 0;

    /**
     * Черты характера.
     *
     * @type {object}
     */
    this.traits = options.traits || generateLetterTraits();

    /**
     * Текущее состояние.
     *
     * @type {string}
     */
    this.state = options.state || LETTER_STATE.IDLE;

    /**
     * Дом.
     *
     * @type {string|null}
     */
    this.homeId = options.homeId || null;

    /**
     * Жилой слот в доме.
     *
     * @type {string|null}
     */
    this.homeSlotId = options.homeSlotId || null;

    /**
     * Семья.
     *
     * @type {string|null}
     */
    this.familyId = options.familyId || null;

    /**
     * Работа.
     *
     * @type {string|null}
     */
    this.workId = options.workId || null;

    /**
     * Рабочий слот/печатный станок.
     *
     * @type {string|null}
     */
    this.workSlotId = options.workSlotId || null;

    /**
     * Наличие автомобиля.
     *
     * @type {boolean}
     */
    this.hasCar = Boolean(options.hasCar);

    /**
     * Количество детей.
     *
     * @type {number}
     */
    this.childrenCount = Number.isFinite(options.childrenCount)
      ? options.childrenCount
      : 0;

    /**
     * Тайловая позиция.
     *
     * @type {number}
     */
    this.tileX = Number.isInteger(options.tileX) ? options.tileX : 0;
    this.tileZ = Number.isInteger(options.tileZ) ? options.tileZ : 0;

    const worldPosition = MapGrid.tileToWorld(this.tileX, this.tileZ);

    /**
     * Мировая позиция для рендера и движения.
     *
     * @type {number}
     */
    this.worldX = worldPosition.x;
    this.worldZ = worldPosition.z;

    /**
     * Текущий путь.
     *
     * @type {Array<{x:number, z:number}>}
     */
    this.path = Array.isArray(options.path) ? [...options.path] : [];

    /**
     * Индекс текущей точки пути.
     *
     * @type {number}
     */
    this.pathIndex = Number.isInteger(options.pathIndex)
      ? options.pathIndex
      : 0;

    /**
     * Базовая скорость движения в клетках в секунду.
     *
     * @type {number}
     */
    this.baseSpeed = Number.isFinite(options.baseSpeed)
      ? options.baseSpeed
      : 1.2;

    /**
     * Эффекты настроения.
     *
     * @type {Array<object>}
     */
    this.moodEffects = Array.isArray(options.moodEffects)
      ? [...options.moodEffects]
      : [];

    /**
     * Осталось дней лечения, если буква пациент.
     *
     * @type {number}
     */
    this.patientDaysLeft = Number.isFinite(options.patientDaysLeft)
      ? options.patientDaysLeft
      : 0;

    /**
     * Флаг, что буква умерла/стала звёздочкой.
     *
     * @type {boolean}
     */
    this.isStar = Boolean(options.isStar);

    /**
     * Последний известный тайл.
     * Используется, чтобы не отправлять лишние события позиции.
     *
     * @private
     * @type {string}
     */
    this._lastTileKey = `${this.tileX},${this.tileZ}`;

    /**
     * Кэшированное настроение.
     *
     * @private
     * @type {number}
     */
    this._lastMood = this.getMood();
  }

  /**
   * Обновление логики буквы.
   *
   * @param {number} deltaSeconds - дельта реального времени в секундах
   * @param {object} context - контекст игрового цикла
   */
  update(deltaSeconds, context) {
    if (!this.active) {
      return;
    }

    if (this.isStar || this.state === LETTER_STATE.DEAD) {
      return;
    }

    this._updateMoodTimers(deltaSeconds, context);

    if (this.state === LETTER_STATE.PATIENT) {
      return;
    }

    if (this.state === LETTER_STATE.SLEEPING) {
      return;
    }

    if (this.state === LETTER_STATE.MOVING) {
      this._move(deltaSeconds, context);
    }
  }

  /**
   * Перевести букву на следующий игровой день.
   * Вызывается системой букв или демографией.
   *
   * @param {object} context
   */
  advanceDay(context) {
    if (!this.active || this.isStar) {
      return;
    }

    this.ageDays += 1;

    // Лечение пациента.
    if (this.state === LETTER_STATE.PATIENT && this.patientDaysLeft > 0) {
      this.patientDaysLeft -= 1;

      if (this.patientDaysLeft <= 0) {
        this.recover();
      }
    }

    // Обновление стадии жизни.
    this._updateLifeStage();

    EventBus.emit(EVENTS.LETTER.AGE_CHANGED, {
      id: this.id,
      char: this.char,
      ageDays: this.ageDays,
      lifeStage: this.getLifeStage()
    });
  }

  /**
   * Получить текущую стадию жизни.
   *
   * @returns {string}
   */
  getLifeStage() {
    if (this.isStar) {
      return LETTER_LIFE_STAGE.STAR;
    }

    const stages = CONFIG.LETTERS.ageStages;

    if (this.ageDays < stages.newbornDays) {
      return LETTER_LIFE_STAGE.NEWBORN;
    }

    if (this.ageDays < stages.kindergartenDays) {
      return LETTER_LIFE_STAGE.KINDERGARTEN;
    }

    if (this.ageDays < stages.schoolDays) {
      return LETTER_LIFE_STAGE.SCHOOL;
    }

    const deathAge = stages.schoolDays + this.adultWorkDays;

    if (this.ageDays < deathAge) {
      return LETTER_LIFE_STAGE.ADULT;
    }

    return LETTER_LIFE_STAGE.STAR;
  }

  /**
   * Является ли буква взрослой.
   *
   * @returns {boolean}
   */
  isAdult() {
    return this.getLifeStage() === LETTER_LIFE_STAGE.ADULT;
  }

  /**
   * Может ли буква работать.
   *
   * @returns {boolean}
   */
  canWork() {
    return (
      this.active &&
      !this.isStar &&
      this.isAdult() &&
      this.state !== LETTER_STATE.PATIENT
    );
  }

  /**
   * Обновление стадии жизни и смерть.
   *
   * @private
   */
  _updateLifeStage() {
    const stages = CONFIG.LETTERS.ageStages;
    const deathAge = stages.schoolDays + this.adultWorkDays;

    if (this.ageDays >= deathAge && !this.isStar) {
      this.die();
      return;
    }

    EventBus.emit(EVENTS.LETTER.AGE_STAGE_CHANGED, {
      id: this.id,
      char: this.char,
      lifeStage: this.getLifeStage()
    });
  }

  /**
   * Буква умирает не в мрачном смысле,
   * а превращается в звёздочку и отправляется на небеса.
   */
  die() {
    if (this.isStar) {
      return;
    }

    this.isStar = true;
    this.active = false;
    this.state = LETTER_STATE.STAR;

    EventBus.emit(EVENTS.LETTER.DIED, {
      id: this.id,
      char: this.char,
      familyId: this.familyId,
      tokens: this.tokens,
      hasCar: this.hasCar,
      homeId: this.homeId
    });

    EventBus.emit(EVENTS.LETTER.TRANSFORMED_TO_STAR, {
      id: this.id,
      char: this.char,
      worldX: this.worldX,
      worldZ: this.worldZ
    });
  }

  /**
   * Задать путь движения.
   *
   * @param {Array<{x:number, z:number}>} path
   */
  setPath(path) {
    if (!Array.isArray(path) || path.length === 0) {
      this.path = [];
      this.pathIndex = 0;

      if (this.state === LETTER_STATE.MOVING) {
        this.setState(LETTER_STATE.IDLE);
      }

      return;
    }

    this.path = [...path];
    this.pathIndex = 0;

    this.setState(LETTER_STATE.MOVING);

    EventBus.emit(EVENTS.LETTER.GOAL_CHANGED, {
      id: this.id,
      goal: this.path[this.path.length - 1]
    });
  }

  /**
   * Установить состояние буквы.
   *
   * @param {string} newState
   */
  setState(newState) {
    if (this.state === newState) {
      return;
    }

    const oldState = this.state;
    this.state = newState;

    EventBus.emit(EVENTS.LETTER.STATE_CHANGED, {
      id: this.id,
      oldState,
      newState
    });
  }

  /**
   * Получить текущее настроение с учётом всех факторов.
   *
   * @returns {number}
   */
  getMood() {
    let mood = 5;

    // Постоянные бонусы.
    if (this.familyId) {
      mood += CONFIG.MOOD.effects.family.bonus;
    }

    if (this.childrenCount > 0) {
      mood += CONFIG.MOOD.effects.child.bonusPerChild * this.childrenCount;
    }

    if (this.hasCar) {
      mood += CONFIG.MOOD.effects.car.bonus;
    }

    // Временные бонусы.
    for (const effect of this.moodEffects) {
      mood += effect.bonus || 0;
    }

    return Math.max(
      CONFIG.MOOD.min,
      Math.min(CONFIG.MOOD.max, Math.round(mood))
    );
  }

  /**
   * Добавить временный эффект настроения.
   *
   * @param {object} effect
   * @param {string} effect.id
   * @param {number} effect.bonus
   * @param {number} [effect.durationDays]
   * @param {number} [effect.durationHours]
   * @param {boolean} [effect.permanent]
   */
  addMoodEffect(effect) {
    if (!effect || !effect.id) {
      return;
    }

    // Если эффект с таким id уже есть, заменяем его.
    this.removeMoodEffect(effect.id);

    const newEffect = {
      id: effect.id,
      bonus: Number(effect.bonus) || 0,
      permanent: Boolean(effect.permanent),
      remainingGameSeconds: null
    };

    if (!newEffect.permanent) {
      let durationSeconds = 0;

      if (Number.isFinite(effect.durationDays)) {
        durationSeconds += effect.durationDays * 86400;
      }

      if (Number.isFinite(effect.durationHours)) {
        durationSeconds += effect.durationHours * 3600;
      }

      if (durationSeconds <= 0) {
        durationSeconds = 3600;
      }

      newEffect.remainingGameSeconds = durationSeconds;
    }

    this.moodEffects.push(newEffect);

    this._emitMoodChangedIfChanged();
  }

  /**
   * Удалить эффект настроения по id.
   *
   * @param {string} effectId
   */
  removeMoodEffect(effectId) {
    const before = this.moodEffects.length;

    this.moodEffects = this.moodEffects.filter(
      (effect) => effect.id !== effectId
    );

    if (this.moodEffects.length !== before) {
      this._emitMoodChangedIfChanged();
    }
  }

  /**
   * Рассмешить букву действием игрока.
   * Игрок нажимает на смайлик в досье буквы:
   * +1 бонус в течение следующих 6 часов.
   */
  laugh() {
    this.addMoodEffect({
      id: "laugh",
      bonus: CONFIG.MOOD.effects.laugh.bonus,
      durationHours: CONFIG.MOOD.effects.laugh.durationHours
    });

    EventBus.emit(EVENTS.LETTER.LAUGHED, {
      id: this.id,
      char: this.char
    });
  }

  /**
   * Встреча с кроликом.
   *
   * Даёт бонус настроения, если кролик замечен
   * на расстоянии не более 3 клеток.
   */
  meetRabbit() {
    this.addMoodEffect({
      id: "rabbit",
      bonus: CONFIG.MOOD.effects.rabbit.bonus,
      durationHours: 1
    });

    EventBus.emit(EVENTS.LETTER.RABBIT_MET, {
      id: this.id,
      char: this.char,
      tileX: this.tileX,
      tileZ: this.tileZ
    });
  }

  /**
   * Отправить букву в больницу.
   *
   * @param {number} days - срок лечения в днях
   * @param {{reason?:string}} options
   */
  hospitalize(days, options = {}) {
    if (this.isStar) {
      return;
    }

    this.state = LETTER_STATE.PATIENT;
    this.patientDaysLeft = Math.max(1, Math.floor(days));
    this.path = [];
    this.pathIndex = 0;

    EventBus.emit(EVENTS.LETTER.HOSPITALIZED, {
      id: this.id,
      char: this.char,
      days: this.patientDaysLeft,
      reason: options.reason || "unknown"
    });
  }

  /**
   * Выздоровление.
   */
  recover() {
    if (this.state !== LETTER_STATE.PATIENT) {
      return;
    }

    this.patientDaysLeft = 0;
    this.setState(LETTER_STATE.IDLE);

    EventBus.emit(EVENTS.LETTER.RECOVERED, {
      id: this.id,
      char: this.char
    });
  }

  /**
   * Получить список активных черт характера.
   *
   * @returns {Array<string>}
   */
  getTraitList() {
    return Object.values(this.traits).filter(Boolean);
  }

  /**
   * Есть ли у буквы конкретная черта.
   *
   * @param {string} traitId
   * @returns {boolean}
   */
  hasTrait(traitId) {
    return Object.values(this.traits).includes(traitId);
  }

  /**
   * Сериализация буквы для сохранения.
   *
   * @returns {object}
   */
  serialize() {
    return {
      id: this.id,
      char: this.char,
      ageDays: this.ageDays,
      adultWorkDays: this.adultWorkDays,
      tokens: this.tokens,
      traits: this.traits,
      state: this.state,
      homeId: this.homeId,
      homeSlotId: this.homeSlotId,
      familyId: this.familyId,
      workId: this.workId,
      workSlotId: this.workSlotId,
      hasCar: this.hasCar,
      childrenCount: this.childrenCount,
      tileX: this.tileX,
      tileZ: this.tileZ,
      worldX: this.worldX,
      worldZ: this.worldZ,
      path: this.path,
      pathIndex: this.pathIndex,
      baseSpeed: this.baseSpeed,
      moodEffects: this.moodEffects,
      patientDaysLeft: this.patientDaysLeft,
      isStar: this.isStar,
      active: this.active
    };
  }

  /**
   * Восстановить букву из данных сохранения.
   *
   * @param {object} data
   * @returns {Letter}
   */
  static fromData(data) {
    return new Letter(data);
  }

  /**
   * Внутреннее движение по пути.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   */
  _move(deltaSeconds, context) {
    if (!this.path || this.pathIndex >= this.path.length) {
      this._arrive();
      return;
    }

    const targetTile = this.path[this.pathIndex];
    const targetWorld = MapGrid.tileToWorld(targetTile.x, targetTile.z);

    const dx = targetWorld.x - this.worldX;
    const dz = targetWorld.z - this.worldZ;

    const distance = Math.hypot(dx, dz);
    const speed = this._getSpeed(context);
    const step = speed * Math.max(0, deltaSeconds);

    if (distance <= step || distance < 0.0001) {
      this.worldX = targetWorld.x;
      this.worldZ = targetWorld.z;
      this.pathIndex += 1;

      this._updateTilePosition();

      if (this.pathIndex >= this.path.length) {
        this._arrive();
      }

      return;
    }

    this.worldX += (dx / distance) * step;
    this.worldZ += (dz / distance) * step;

    this._updateTilePosition();
  }

  /**
   * Получить текущую скорость движения.
   *
   * @private
   * @param {object} context
   * @returns {number}
   */
  _getSpeed(context) {
    let speed = this.baseSpeed;

    // Дети и пожилые буквы двигаются немного иначе.
    const stage = this.getLifeStage();

    if (stage === LETTER_LIFE_STAGE.NEWBORN) {
      speed *= 0.35;
    } else if (stage === LETTER_LIFE_STAGE.KINDERGARTEN) {
      speed *= 0.7;
    } else if (stage === LETTER_LIFE_STAGE.SCHOOL) {
      speed *= 0.9;
    }

    // Дождь снижает скорость движения.
    if (context && context.weather && context.weather.isRaining) {
      speed *= CONFIG.WEATHER.rainSpeedMultiplier;
    }

    return speed;
  }

  /**
   * Обновить тайловую позицию после движения.
   *
   * @private
   */
  _updateTilePosition() {
    const tile = MapGrid.worldToTile(this.worldX, this.worldZ);

    if (!MapGrid.isInBounds(tile.x, tile.z)) {
      return;
    }

    const tileKey = `${tile.x},${tile.z}`;

    if (tileKey === this._lastTileKey) {
      return;
    }

    this.tileX = tile.x;
    this.tileZ = tile.z;
    this._lastTileKey = tileKey;

    // Обновляем пространственный индекс сущностей.
    EntityManager.setTilePosition(this, this.tileX, this.tileZ);

    EventBus.emit(EVENTS.LETTER.POSITION_CHANGED, {
      id: this.id,
      tileX: this.tileX,
      tileZ: this.tileZ,
      worldX: this.worldX,
      worldZ: this.worldZ
    });
  }

  /**
   * Завершить прибытие к цели.
   *
   * @private
   */
  _arrive() {
    this.path = [];
    this.pathIndex = 0;

    this.setState(LETTER_STATE.IDLE);

    EventBus.emit(EVENTS.LETTER.ARRIVED_AT_TARGET, {
      id: this.id,
      tileX: this.tileX,
      tileZ: this.tileZ
    });
  }

  /**
   * Обновить таймеры эффектов настроения.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   */
  _updateMoodTimers(deltaSeconds, context) {
    if (!this.moodEffects.length) {
      return;
    }

    let gameDeltaSeconds = 0;

    if (context && Number.isFinite(context.gameDeltaSeconds)) {
      gameDeltaSeconds = context.gameDeltaSeconds;
    } else {
      const speed = TimeManager.getEffectiveSpeed();
      const realDelta = Math.max(0, deltaSeconds || 0);

      gameDeltaSeconds =
        realDelta * speed * TimeManager.gameSecondsPerRealSecond;
    }

    if (gameDeltaSeconds <= 0) {
      return;
    }

    let changed = false;

    for (const effect of this.moodEffects) {
      if (effect.permanent || effect.remainingGameSeconds === null) {
        continue;
      }

      effect.remainingGameSeconds -= gameDeltaSeconds;

      if (effect.remainingGameSeconds <= 0) {
        effect.remainingGameSeconds = 0;
        changed = true;
      }
    }

    if (changed) {
      this.moodEffects = this.moodEffects.filter((effect) => {
        return (
          effect.permanent ||
          effect.remainingGameSeconds === null ||
          effect.remainingGameSeconds > 0
        );
      });

      this._emitMoodChangedIfChanged();
    }
  }

  /**
   * Отправить событие изменения настроения, если значение изменилось.
   *
   * @private
   */
  _emitMoodChangedIfChanged() {
    const mood = this.getMood();

    if (mood === this._lastMood) {
      return;
    }

    const oldMood = this._lastMood;
    this._lastMood = mood;

    EventBus.emit(EVENTS.LETTER.MOOD_CHANGED, {
      id: this.id,
      char: this.char,
      oldMood,
      mood
    });
  }
}

export default Letter;