// ============================================================
// БУКВОГРАД
// Модуль 6: менеджер игрового времени
// Файл: js/core/TimeManager.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "./EventBus.js";
import { EVENTS } from "./EventNames.js";

const SECONDS_PER_DAY = 86400;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;

/**
 * TimeManager хранит игровое время и обновляет его
 * на основе реального времени кадра и выбранной скорости симуляции.
 *
 * Основные обязанности:
 * - хранить текущий игровой день, час, минуту;
 * - определять фазу суток;
 * - поддерживать паузу;
 * - поддерживать скорости 1×, 2×, 4×;
 * - публиковать события времени через EventBus.
 */
class TimeManagerClass {
  constructor() {
    /**
     * Полное количество игровых секунд с начала игры.
     *
     * @type {number}
     */
    this.totalGameSeconds = 0;

    /**
     * Текущая скорость симуляции, когда игра не на паузе.
     * Допустимые значения: 1, 2, 4.
     *
     * @type {number}
     */
    this.speed = 1;

    /**
     * Флаг паузы.
     *
     * @type {boolean}
     */
    this.paused = false;

    /**
     * Сколько игровых секунд проходит за одну реальную секунду
     * при скорости 1×.
     *
     * По умолчанию:
     * 1 игровой день = 600 реальных секунд.
     *
     * @type {number}
     */
    this.gameSecondsPerRealSecond =
      SECONDS_PER_DAY / CONFIG.TIME.realSecondsPerGameDay;

    /**
     * Максимальный обрабатываемый реальный дельта-кадр.
     * Нужен, чтобы при долгом отсутствии кадра
     * не происходил слишком резкий скачок симуляции.
     *
     * @type {number}
     */
    this.maxRealDeltaSeconds = 1;

    /**
     * Последнее известное состояние времени.
     * Используется для определения изменений.
     *
     * @private
     * @type {object}
     */
    this._lastState = null;

    this.reset();
  }

  /**
   * Сброс времени к началу нового игрового дня.
   * По умолчанию стартуем утром, чтобы сразу показать дневной цикл.
   *
   * @param {number} [startHour] - стартовый час
   */
  reset(startHour) {
    const morningStartHour = CONFIG.TIME.phases.morning.startHour;
    const safeStartHour = Number.isFinite(startHour)
      ? startHour
      : morningStartHour;

    this.totalGameSeconds = safeStartHour * SECONDS_PER_HOUR;
    this.speed = 1;
    this.paused = false;

    this._lastState = this.getState();
  }

  /**
   * Обновление игрового времени.
   * Вызывается основным игровым циклом каждый кадр.
   *
   * @param {number} deltaMs - реальный дельта-кадр в миллисекундах
   */
  update(deltaMs) {
    if (this.paused) {
      return;
    }

    if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
      return;
    }

    const effectiveSpeed = this.getEffectiveSpeed();

    if (effectiveSpeed <= 0) {
      return;
    }

    let realDeltaSeconds = deltaMs / 1000;

    if (realDeltaSeconds > this.maxRealDeltaSeconds) {
      realDeltaSeconds = this.maxRealDeltaSeconds;
    }

    const gameDeltaSeconds =
      realDeltaSeconds * effectiveSpeed * this.gameSecondsPerRealSecond;

    const before = this.getState();

    this.totalGameSeconds += gameDeltaSeconds;

    const after = this.getState();

    this._emitTimeChanges(before, after, gameDeltaSeconds);

    this._lastState = after;
  }

  /**
   * Установить скорость симуляции.
   *
   * Значение 0 трактуется как пауза.
   *
   * @param {number} value - 0, 1, 2 или 4
   */
  setSpeed(value) {
    const numericValue = Number(value);

    if (numericValue === 0) {
      this.pause();
      return;
    }

    const allowedSpeeds = CONFIG.TIME.speeds.filter((speed) => speed > 0);
    const safeSpeed = allowedSpeeds.includes(numericValue)
      ? numericValue
      : 1;

    const wasPaused = this.paused;

    if (this.speed === safeSpeed && !wasPaused) {
      return;
    }

    this.speed = safeSpeed;
    this.paused = false;

    EventBus.emit(EVENTS.TIME.SPEED_CHANGED, {
      speed: this.speed,
      paused: this.paused,
      state: this.getState()
    });

    if (wasPaused) {
      EventBus.emit(EVENTS.TIME.GAME_RESUMED, this.getState());
    }
  }

  /**
   * Поставить игру на паузу.
   */
  pause() {
    if (this.paused) {
      return;
    }

    this.paused = true;

    EventBus.emit(EVENTS.TIME.GAME_PAUSED, this.getState());
  }

  /**
   * Снять игру с паузы.
   */
  resume() {
    if (!this.paused) {
      return;
    }

    this.paused = false;

    EventBus.emit(EVENTS.TIME.GAME_RESUMED, this.getState());
  }

  /**
   * Переключить паузу.
   */
  togglePause() {
    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  /**
   * Вернуть эффективную скорость с учётом паузы.
   *
   * @returns {number}
   */
  getEffectiveSpeed() {
    return this.paused ? 0 : this.speed;
  }

  /**
   * Проверка, стоит ли игра на паузе.
   *
   * @returns {boolean}
   */
  isPaused() {
    return this.paused;
  }

  /**
   * Получить текущее состояние времени.
   *
   * @returns {{
   *   totalGameSeconds:number,
   *   day:number,
   *   hour:number,
   *   minute:number,
   *   phase:string,
   *   phaseLabel:string,
   *   phaseIcon:string,
   *   timeLabel:string,
   *   dayLabel:string,
   *   fullLabel:string,
   *   isNight:boolean
   * }}
   */
  getState() {
    const wrappedSeconds = this.totalGameSeconds % SECONDS_PER_DAY;

    const day = Math.floor(this.totalGameSeconds / SECONDS_PER_DAY) + 1;
    const hour = Math.floor(wrappedSeconds / SECONDS_PER_HOUR);
    const minute = Math.floor(
      (wrappedSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE
    );

    const phase = this.getPhaseByHour(hour);
    const phaseInfo = this.getPhaseInfo(phase);

    const timeLabel = `${this._pad(hour)}:${this._pad(minute)}`;
    const dayLabel = `День ${day}`;
    const fullLabel = `${phaseInfo.icon} ${timeLabel}, ${dayLabel}`;

    return {
      totalGameSeconds: this.totalGameSeconds,
      day,
      hour,
      minute,
      phase,
      phaseLabel: phaseInfo.label,
      phaseIcon: phaseInfo.icon,
      timeLabel,
      dayLabel,
      fullLabel,
      isNight: phase === CONFIG.TIME.phases.night.id
    };
  }

  /**
   * Получить фазу суток по часу.
   *
   * Фазы по дизайн-документу:
   * - утро: буквы отправляются на работу;
   * - день: работают;
   * - вечер: отправляются за покупками;
   * - ночь: отдыхают.
   *
   * @param {number} hour
   * @returns {string}
   */
  getPhaseByHour(hour) {
    const phases = CONFIG.TIME.phases;

    if (hour >= phases.morning.startHour && hour < phases.morning.endHour) {
      return phases.morning.id;
    }

    if (hour >= phases.day.startHour && hour < phases.day.endHour) {
      return phases.day.id;
    }

    if (hour >= phases.evening.startHour && hour < phases.evening.endHour) {
      return phases.evening.id;
    }

    return phases.night.id;
  }

  /**
   * Получить информацию о фазе суток.
   *
   * @param {string} phaseId
   * @returns {{id:string, label:string, icon:string}}
   */
  getPhaseInfo(phaseId) {
    const phases = CONFIG.TIME.phases;

    if (phases[phaseId]) {
      return {
        id: phases[phaseId].id,
        label: phases[phaseId].label,
        icon: phases[phaseId].icon
      };
    }

    return {
      id: phases.day.id,
      label: phases.day.label,
      icon: phases.day.icon
    };
  }

  /**
   * Получить целевое поведение букв для текущей фазы.
   *
   * @returns {string}
   */
  getCurrentBehaviorGoal() {
    const state = this.getState();
    return CONFIG.TIME.behaviorByPhase[state.phase] || "restAtHome";
  }

  /**
   * Получить прогресс текущего дня от 0 до 1.
   *
   * @returns {number}
   */
  getDayProgress() {
    const wrappedSeconds = this.totalGameSeconds % SECONDS_PER_DAY;
    return wrappedSeconds / SECONDS_PER_DAY;
  }

  /**
   * Установить игровое время вручную.
   * Полезно для отладки и стартовых сценариев.
   *
   * @param {{day?:number, hour?:number, minute?:number}} options
   */
  setTime(options = {}) {
    const day = Number.isFinite(options.day) ? Math.max(1, options.day) : 1;
    const hour = Number.isFinite(options.hour)
      ? Math.max(0, Math.min(23, options.hour))
      : 6;
    const minute = Number.isFinite(options.minute)
      ? Math.max(0, Math.min(59, options.minute))
      : 0;

    this.totalGameSeconds =
      (day - 1) * SECONDS_PER_DAY +
      hour * SECONDS_PER_HOUR +
      minute * SECONDS_PER_MINUTE;

    const state = this.getState();

    EventBus.emit(EVENTS.TIME.HOUR_CHANGED, state);
    EventBus.emit(EVENTS.TIME.DAY_CHANGED, state);
    EventBus.emit(EVENTS.TIME.PHASE_CHANGED, state);

    this._lastState = state;
  }

  /**
   * Быстро перемотать время на несколько дней вперёд.
   * Использовать осторожно, желательно для отладки.
   *
   * @param {number} days
   */
  advanceDays(days) {
    const safeDays = Math.max(0, Number(days) || 0);
    const before = this.getState();

    this.totalGameSeconds += safeDays * SECONDS_PER_DAY;

    const after = this.getState();

    this._emitTimeChanges(before, after, safeDays * SECONDS_PER_DAY);

    this._lastState = after;
  }

  /**
   * Сериализация времени для сохранения.
   *
   * @returns {object}
   */
  serialize() {
    return {
      totalGameSeconds: this.totalGameSeconds,
      speed: this.speed,
      paused: this.paused
    };
  }

  /**
   * Восстановление времени из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    if (Number.isFinite(data.totalGameSeconds)) {
      this.totalGameSeconds = Math.max(0, data.totalGameSeconds);
    }

    if (Number.isFinite(data.speed)) {
      const allowedSpeeds = CONFIG.TIME.speeds.filter((speed) => speed > 0);
      this.speed = allowedSpeeds.includes(data.speed) ? data.speed : 1;
    }

    this.paused = Boolean(data.paused);

    this._lastState = this.getState();

    EventBus.emit(EVENTS.TIME.SPEED_CHANGED, {
      speed: this.speed,
      paused: this.paused,
      state: this.getState()
    });
  }

  /**
   * Публикация событий при изменении времени.
   *
   * @private
   * @param {object} before
   * @param {object} after
   * @param {number} deltaGameSeconds
   */
  _emitTimeChanges(before, after, deltaGameSeconds) {
    const basePayload = {
      before,
      after,
      deltaGameSeconds,
      effectiveSpeed: this.getEffectiveSpeed()
    };

    // Общий тик времени.
    // Используется системами, которым нужно регулярное обновление.
    EventBus.emit(EVENTS.TIME.TICK, {
      ...basePayload,
      state: after
    });

    // Смена игрового часа.
    if (before.hour !== after.hour) {
      EventBus.emit(EVENTS.TIME.HOUR_CHANGED, {
        ...basePayload,
        state: after
      });
    }

    // Смена игрового дня.
    if (before.day !== after.day) {
      EventBus.emit(EVENTS.TIME.DAY_CHANGED, {
        ...basePayload,
        state: after
      });
    }

    // Смена фазы суток.
    if (before.phase !== after.phase) {
      EventBus.emit(EVENTS.TIME.PHASE_CHANGED, {
        ...basePayload,
        state: after
      });

      if (after.phase === CONFIG.TIME.phases.morning.id) {
        EventBus.emit(EVENTS.TIME.MORNING_STARTED, after);
      }

      if (after.phase === CONFIG.TIME.phases.day.id) {
        EventBus.emit(EVENTS.TIME.DAY_STARTED, after);
      }

      if (after.phase === CONFIG.TIME.phases.evening.id) {
        EventBus.emit(EVENTS.TIME.EVENING_STARTED, after);
      }

      if (after.phase === CONFIG.TIME.phases.night.id) {
        EventBus.emit(EVENTS.TIME.NIGHT_STARTED, after);
      }
    }
  }

  /**
   * Дополнение числа ведущим нулём.
   *
   * @private
   * @param {number} value
   * @returns {string}
   */
  _pad(value) {
    return String(value).padStart(2, "0");
  }
}

/**
 * Единый экземпляр менеджера времени.
 */
export const TimeManager = new TimeManagerClass();

export default TimeManager;