// ============================================================
// БУКВОГРАД
// Модуль 17: мозг буквы / базовое поведение
// Файл: js/letters/LetterBrain.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import MapGrid from "../world/MapGrid.js";
import Pathfinding from "../world/Pathfinding.js";
import { EntityManager, ENTITY_CATEGORY } from "../entities/EntityManager.js";
import { LETTER_STATE, LETTER_LIFE_STAGE } from "./Letter.js";

/**
 * LetterBrain принимает решения для букв.
 *
 * Он обновляет всех активных букв и решает,
 * что буква должна делать в текущий момент времени.
 *
 * Целевые точки буква может получать от других систем:
 * - letter.homeTarget — дверь дома;
 * - letter.workTarget — печатный станок или вход на работу;
 * - letter.schoolTarget — школа;
 * - letter.kindergartenTarget — детский сад;
 * - letter.mallTarget — торговый центр;
 * - letter.parkTarget — парк;
 * - letter.zagsTarget — ЗАГС.
 */
class LetterBrainClass {
  constructor() {
    /**
     * Минимальная пауза между размышлениями буквы.
     *
     * @type {number}
     */
    this.minThinkInterval = 0.8;

    /**
     * Максимальная пауза между размышлениями буквы.
     *
     * @type {number}
     */
    this.maxThinkInterval = 2.5;

    /**
     * Радиус случайной прогулки, если нет конкретной цели.
     *
     * @type {number}
     */
    this.wanderRadius = 8;

    this._bindEvents();
  }

  /**
   * Подписка на события букв.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.LETTER.ARRIVED_AT_TARGET, (payload) => {
      this._onLetterArrived(payload);
    });
  }

  /**
   * Обновление поведения всех букв.
   * Вызывается игровым циклом как система симуляции.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    if (!letters.length) {
      return;
    }

    const gameDeltaSeconds = this._getGameDeltaSeconds(deltaSeconds, context);

    for (const letter of letters) {
      if (!letter.active) {
        continue;
      }

      if (letter.isStar) {
        continue;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        continue;
      }

      if (letter.state === LETTER_STATE.DEAD) {
        continue;
      }

      this._updateTimers(letter, deltaSeconds, gameDeltaSeconds);
      this._handleRabbitEncounter(letter);

      // Пока буква уже движется, не перебиваем её маршрут слишком часто.
      if (letter.state === LETTER_STATE.MOVING) {
        continue;
      }

      if ((letter.brainThinkCooldown || 0) > 0) {
        continue;
      }

      this._think(letter, context);

      letter.brainThinkCooldown =
        this.minThinkInterval +
        Math.random() * (this.maxThinkInterval - this.minThinkInterval);
    }
  }

  /**
   * Обновление служебных таймеров буквы.
   *
   * @private
   * @param {object} letter
   * @param {number} deltaSeconds
   * @param {number} gameDeltaSeconds
   */
  _updateTimers(letter, deltaSeconds, gameDeltaSeconds) {
    if (Number.isFinite(letter.brainThinkCooldown)) {
      letter.brainThinkCooldown -= deltaSeconds;

      if (letter.brainThinkCooldown < 0) {
        letter.brainThinkCooldown = 0;
      }
    }

    if (Number.isFinite(letter.brainRabbitCooldown)) {
      letter.brainRabbitCooldown -= gameDeltaSeconds;

      if (letter.brainRabbitCooldown < 0) {
        letter.brainRabbitCooldown = 0;
      }
    }
  }

  /**
   * Главная функция принятия решения.
   *
   * @private
   * @param {object} letter
   * @param {object} context
   */
  _think(letter, context) {
    const timeState = TimeManager.getState();
    const phase = timeState.phase;

    const lifeStage = letter.getLifeStage();

    if (lifeStage === LETTER_LIFE_STAGE.NEWBORN) {
      this._decideNewborn(letter);
      return;
    }

    if (lifeStage === LETTER_LIFE_STAGE.KINDERGARTEN) {
      this._decideKindergarten(letter, phase);
      return;
    }

    if (lifeStage === LETTER_LIFE_STAGE.SCHOOL) {
      this._decideSchool(letter, phase);
      return;
    }

    if (lifeStage === LETTER_LIFE_STAGE.ADULT) {
      this._decideAdult(letter, phase, context);
      return;
    }

    // Если буква уже звёздочка, ничего не делаем.
    if (lifeStage === LETTER_LIFE_STAGE.STAR) {
      return;
    }

    this._wander(letter);
  }

  /**
   * Поведение новорождённой буквы.
   *
   * @private
   * @param {object} letter
   */
  _decideNewborn(letter) {
    const homeTarget = this._getTarget(letter, "homeTarget");

    if (homeTarget && !this._isAtTarget(letter, homeTarget)) {
      this._goTo(letter, homeTarget, LETTER_STATE.SLEEPING, "home");
      return;
    }

    letter.setState(LETTER_STATE.SLEEPING);
  }

  /**
   * Поведение буквы из детского сада.
   *
   * @private
   * @param {object} letter
   * @param {string} phase
   */
  _decideKindergarten(letter, phase) {
    const kindergartenTarget = this._getTarget(letter, "kindergartenTarget");
    const homeTarget = this._getTarget(letter, "homeTarget");

    if (phase === "morning" || phase === "day") {
      if (kindergartenTarget) {
        if (this._isAtTarget(letter, kindergartenTarget)) {
          letter.setState(LETTER_STATE.STUDYING);
        } else {
          this._goTo(
            letter,
            kindergartenTarget,
            LETTER_STATE.STUDYING,
            "kindergarten"
          );
        }

        return;
      }
    }

    if (phase === "evening" || phase === "night") {
      if (homeTarget) {
        if (this._isAtTarget(letter, homeTarget)) {
          letter.setState(LETTER_STATE.SLEEPING);
        } else {
          this._goTo(letter, homeTarget, LETTER_STATE.SLEEPING, "home");
        }

        return;
      }
    }

    this._wander(letter);
  }

  /**
   * Поведение школьника.
   *
   * @private
   * @param {object} letter
   * @param {string} phase
   */
  _decideSchool(letter, phase) {
    const schoolTarget = this._getTarget(letter, "schoolTarget");
    const homeTarget = this._getTarget(letter, "homeTarget");

    if (phase === "morning" || phase === "day") {
      if (schoolTarget) {
        if (this._isAtTarget(letter, schoolTarget)) {
          letter.setState(LETTER_STATE.STUDYING);
        } else {
          this._goTo(letter, schoolTarget, LETTER_STATE.STUDYING, "school");
        }

        return;
      }
    }

    if (phase === "evening" || phase === "night") {
      if (homeTarget) {
        if (this._isAtTarget(letter, homeTarget)) {
          letter.setState(LETTER_STATE.SLEEPING);
        } else {
          this._goTo(letter, homeTarget, LETTER_STATE.SLEEPING, "home");
        }

        return;
      }
    }

    this._wander(letter);
  }

  /**
   * Поведение взрослой буквы.
   *
   * @private
   * @param {object} letter
   * @param {string} phase
   * @param {object} context
   */
  _decideAdult(letter, phase, context) {
    const workTarget = this._getTarget(letter, "workTarget");
    const homeTarget = this._getTarget(letter, "homeTarget");
    const parkTarget = this._getTarget(letter, "parkTarget");
    const mallTarget = this._getTarget(letter, "mallTarget");

    // Утром взрослые отправляются на работу.
    if (phase === "morning") {
      // Ленивые буквы чаще сначала идут в парк.
      if (letter.hasTrait("lazy") && parkTarget && Math.random() < 0.45) {
        this._goTo(letter, parkTarget, LETTER_STATE.LEISURE, "park");
        return;
      }

      if (letter.canWork() && workTarget) {
        // Пунктуальные и работящие идут на работу увереннее.
        if (letter.hasTrait("punctual") || letter.hasTrait("hardworking")) {
          this._goTo(letter, workTarget, LETTER_STATE.WORKING, "work");
          return;
        }

        // Раздолбайские могут немного задержаться.
        if (letter.hasTrait("sloppy") && Math.random() < 0.25) {
          this._wander(letter);
          return;
        }

        this._goTo(letter, workTarget, LETTER_STATE.WORKING, "work");
        return;
      }

      this._wander(letter);
      return;
    }

    // Днём взрослые работают.
    if (phase === "day") {
      if (letter.canWork() && workTarget) {
        if (this._isAtTarget(letter, workTarget)) {
          letter.setState(LETTER_STATE.WORKING);
        } else {
          this._goTo(letter, workTarget, LETTER_STATE.WORKING, "work");
        }

        return;
      }

      // Безработные буквы гуляют или отдыхают.
      if (parkTarget && Math.random() < 0.4) {
        this._goTo(letter, parkTarget, LETTER_STATE.LEISURE, "park");
        return;
      }

      this._wander(letter);
      return;
    }

    // Вечером буквы отправляются за покупками или отдыхать.
    if (phase === "evening") {
      const wantsShopping = this._wantsShopping(letter);

      if (wantsShopping && mallTarget) {
        this._goTo(letter, mallTarget, LETTER_STATE.SHOPPING, "mall");
        return;
      }

      if (parkTarget && Math.random() < 0.55) {
        this._goTo(letter, parkTarget, LETTER_STATE.LEISURE, "park");
        return;
      }

      if (homeTarget && Math.random() < 0.35) {
        this._goTo(letter, homeTarget, LETTER_STATE.IDLE, "home");
        return;
      }

      this._wander(letter);
      return;
    }

    // Ночью буквы отдыхают дома.
    if (phase === "night") {
      if (homeTarget) {
        if (this._isAtTarget(letter, homeTarget)) {
          letter.setState(LETTER_STATE.SLEEPING);
        } else {
          this._goTo(letter, homeTarget, LETTER_STATE.SLEEPING, "home");
        }

        return;
      }

      this._wander(letter);
    }
  }

  /**
   * Определить, хочет ли буква пойти за покупками.
   *
   * @private
   * @param {object} letter
   * @returns {boolean}
   */
  _wantsShopping(letter) {
    // Щедрые покупают чаще и обычно больше.
    if (letter.hasTrait("generous")) {
      return Math.random() < 0.8;
    }

    // Алчные часто копят токены и ничего не покупают.
    if (letter.hasTrait("greedy")) {
      return Math.random() < 0.15;
    }

    return Math.random() < 0.45;
  }

  /**
   * Случайная прогулка без конкретной цели.
   *
   * @private
   * @param {object} letter
   */
  _wander(letter) {
    const target = this._findRandomWalkableTarget(letter);

    if (!target) {
      letter.setState(LETTER_STATE.IDLE);
      return;
    }

    this._goTo(letter, target, LETTER_STATE.IDLE, "wander");
  }

  /**
   * Отправить букву к цели.
   *
   * @private
   * @param {object} letter
   * @param {{x:number, z:number}} target
   * @param {string} arrivalState
   * @param {string} destinationType
   */
  _goTo(letter, target, arrivalState, destinationType) {
    if (!target) {
      return;
    }

    if (this._isAtTarget(letter, target)) {
      letter.brainDestinationType = destinationType;
      letter.setState(arrivalState);
      return;
    }

    const allowJaywalk = this._allowJaywalk(letter);
    const allowSwim = this._allowSwim(letter);

    const path = Pathfinding.findPedestrianPath(
      { x: letter.tileX, z: letter.tileZ },
      { x: target.x, z: target.z },
      {
        allowJaywalk,
        allowSwim,
        goalSearchRadius: 4
      }
    );

    if (!path || path.length === 0) {
      letter.setState(LETTER_STATE.IDLE);
      return;
    }

    letter.brainDestinationType = destinationType;
    letter.brainArrivalState = arrivalState;

    letter.setPath(path);
  }

  /**
   * Разрешено ли букве перебегать дорогу.
   *
   * По дизайн-документу:
   * - иногда буквы перебегают дорогу без перехода;
   * - преступная черта делает это чаще.
   *
   * @private
   * @param {object} letter
   * @returns {boolean}
   */
  _allowJaywalk(letter) {
    if (letter.hasTrait("decent")) {
      return false;
    }

    if (letter.hasTrait("criminal")) {
      return true;
    }

    // Небольшой шанс нарушить правила даже у обычной буквы.
    if (!letter.brainJaywalkRoll) {
      letter.brainJaywalkRoll = Math.random() < 0.12;
    }

    return letter.brainJaywalkRoll;
  }

  /**
   * Может ли буква переплывать воду.
   *
   * По дизайн-документу:
   * "Отчаянные буквы перебираются вплавь".
   *
   * @private
   * @param {object} letter
   * @returns {boolean}
   */
  _allowSwim(letter) {
    if (letter.hasTrait("decent")) {
      return false;
    }

    if (letter.isDesperate === undefined) {
      letter.isDesperate = Math.random() < 0.05;
    }

    return Boolean(letter.isDesperate);
  }

  /**
   * Найти случайную прогулочную цель рядом с буквой.
   *
   * @private
   * @param {object} letter
   * @returns {{x:number, z:number}|null}
   */
  _findRandomWalkableTarget(letter) {
    const attempts = 16;

    for (let i = 0; i < attempts; i += 1) {
      const dx = Math.floor(
        (Math.random() * 2 - 1) * this.wanderRadius
      );

      const dz = Math.floor(
        (Math.random() * 2 - 1) * this.wanderRadius
      );

      const x = letter.tileX + dx;
      const z = letter.tileZ + dz;

      if (!MapGrid.isInBounds(x, z)) {
        continue;
      }

      const nearest = Pathfinding.findNearestPassable(
        { x, z },
        "pedestrian",
        {
          allowJaywalk: false,
          allowSwim: false
        },
        3
      );

      if (nearest) {
        return nearest;
      }
    }

    return null;
  }

  /**
   * Обработка встречи с кроликом.
   *
   * Если кролик находится на расстоянии не более 3 клеток,
   * буква получает бонус настроения.
   *
   * @private
   * @param {object} letter
   */
  _handleRabbitEncounter(letter) {
    if ((letter.brainRabbitCooldown || 0) > 0) {
      return;
    }

    const radius = CONFIG.RABBITS.moodBonusRadius;

    const rabbits = EntityManager.getRabbitsNear(
      letter.tileX,
      letter.tileZ,
      radius
    );

    if (!rabbits.length) {
      return;
    }

    letter.meetRabbit();

    // Не выдаём бонус каждую секунду.
    // Охлаждение примерно на 6 игровых часов.
    letter.brainRabbitCooldown = 6 * 3600;
  }

  /**
   * Обработчик прибытия буквы к цели.
   *
   * @private
   * @param {object} payload
   */
  _onLetterArrived(payload) {
    if (!payload || !payload.id) {
      return;
    }

    const letter = EntityManager.getEntity(payload.id);

    if (!letter) {
      return;
    }

    const destinationType = letter.brainDestinationType;
    const arrivalState = letter.brainArrivalState;

    // Парк даёт бонус настроения на 3 суток.
    if (destinationType === "park") {
      letter.addMoodEffect({
        id: "park",
        bonus: CONFIG.MOOD.effects.park.bonus,
        durationDays: CONFIG.MOOD.effects.park.durationDays
      });
    }

    // Торговый центр даёт бонус настроения на 1 сутки.
    if (destinationType === "mall") {
      letter.addMoodEffect({
        id: "goods",
        bonus: CONFIG.MOOD.effects.goods.bonus,
        durationDays: CONFIG.MOOD.effects.goods.durationDays
      });
    }

    if (arrivalState) {
      letter.setState(arrivalState);
    } else {
      letter.setState(LETTER_STATE.IDLE);
    }

    letter.brainDestinationType = null;
    letter.brainArrivalState = null;
  }

  /**
   * Получить целевую точку буквы по имени.
   *
   * @private
   * @param {object} letter
   * @param {string} key
   * @returns {{x:number, z:number}|null}
   */
  _getTarget(letter, key) {
    if (!letter) {
      return null;
    }

    if (letter[key]) {
      return letter[key];
    }

    if (letter.targets && letter.targets[key]) {
      return letter.targets[key];
    }

    return null;
  }

  /**
   * Проверить, находится ли буква рядом с целью.
   *
   * @private
   * @param {object} letter
   * @param {{x:number, z:number}} target
   * @returns {boolean}
   */
  _isAtTarget(letter, target) {
    if (!target) {
      return false;
    }

    const dx = Math.abs(letter.tileX - target.x);
    const dz = Math.abs(letter.tileZ - target.z);

    return dx <= 1 && dz <= 1;
  }

  /**
   * Получить дельту игрового времени в секундах.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   * @returns {number}
   */
  _getGameDeltaSeconds(deltaSeconds, context) {
    if (context && Number.isFinite(context.gameDeltaSeconds)) {
      return context.gameDeltaSeconds;
    }

    const speed = TimeManager.getEffectiveSpeed();

    return (
      Math.max(0, deltaSeconds || 0) *
      speed *
      TimeManager.gameSecondsPerRealSecond
    );
  }
}

/**
 * Единый экземпляр мозга букв.
 */
export const LetterBrain = new LetterBrainClass();

export default LetterBrain;