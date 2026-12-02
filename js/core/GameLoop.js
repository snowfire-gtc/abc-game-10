// ============================================================
// БУКВОГРАД
// Модуль 7: основной игровой цикл
// Файл: js/core/GameLoop.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "./EventBus.js";
import { EVENTS } from "./EventNames.js";
import TimeManager from "./TimeManager.js";

/**
 * Игровой цикл разделяет три вида работы:
 *
 * 1. Симуляция (fixed step)
 *    Логика мира: буквы, транспорт, экономика, погода.
 *    Выполняется фиксированными шагами, чтобы поведение
 *    не зависело от частоты кадров.
 *
 * 2. Кадровое обновление (per frame)
 *    Плавные вещи: анимации, интерполяция, камера.
 *
 * 3. Рендер
 *    Отрисовка сцены.
 *
 * На паузе симуляция останавливается,
 * но кадровое обновление и рендер продолжаются,
 * чтобы интерфейс оставался живым.
 */
class GameLoopClass {
  constructor(options = {}) {
    /**
     * Фиксированный шаг симуляции в секундах.
     * 0.1 = 10 логических тиков в секунду при скорости 1×.
     *
     * @type {number}
     */
    this.fixedStepSeconds = options.fixedStepSeconds ?? 0.1;

    /**
     * Максимальное число шагов симуляции за один кадр.
     * Защита от "спирали смерти", когда кадр не успевает
     * обработать накопившееся время.
     *
     * @type {number}
     */
    this.maxStepsPerFrame = options.maxStepsPerFrame ?? 8;

    /**
     * Максимальный реальный дельта-кадр в секундах.
     * Если вкладка была неактивна, мы не пытаемся
     * досимулировать весь пропущенный час.
     *
     * @type {number}
     */
    this.maxRealDeltaSeconds = options.maxRealDeltaSeconds ?? 0.25;

    /**
     * Зарегистрированные системы.
     *
     * @type {Map<string, object>}
     */
    this.systems = new Map();

    /**
     * Отсортированный список систем для симуляции.
     *
     * @type {Array<object>}
     */
    this.simulationSystems = [];

    /**
     * Отсортированный список систем для кадрового обновления.
     *
     * @type {Array<object>}
     */
    this.frameSystems = [];

    /**
     * Аккумулятор времени симуляции.
     *
     * @type {number}
     */
    this.accumulator = 0;

    /**
     * Идёт ли цикл.
     *
     * @type {boolean}
     */
    this.running = false;

    /**
     * Идентификатор requestAnimationFrame.
     *
     * @type {number|null}
     */
    this.rafId = null;

    /**
     * Время предыдущего кадра в миллисекундах.
     *
     * @type {number}
     */
    this.lastFrameTime = 0;

    /**
     * Сколько кадров прошло с запуска.
     *
     * @type {number}
     */
    this.frameCount = 0;

    /**
     * Сколько шагов симуляции прошло с запуска.
     *
     * @type {number}
     */
    this.simulationTickCount = 0;

    /**
     * Статистика производительности.
     */
    this.stats = {
      fps: 0,
      frameTimeMs: 0,
      simulationTimeMs: 0,
      renderTimeMs: 0,
      systemsCount: 0,
      stepsLastFrame: 0
    };

    /**
     * Накопители для расчёта FPS раз в секунду.
     *
     * @private
     */
    this._fpsFrames = 0;
    this._fpsAccumulatedMs = 0;

    /**
     * Счётчики ошибок систем.
     *
     * @type {Map<string, number>}
     */
    this._errorCounts = new Map();

    /**
     * Сколько ошибок подряд допускается до отключения системы.
     *
     * @type {number}
     */
    this.maxErrorsBeforeDisable = options.maxErrorsBeforeDisable ?? 30;

    /**
     * Привязанный обработчик кадра.
     *
     * @private
     */
    this._boundFrame = this._frame.bind(this);
  }

  /**
   * Зарегистрировать игровую систему.
   *
   * Система может реализовать методы:
   * - update(simDeltaSeconds, context) — фиксированный шаг симуляции
   * - frame(realDeltaSeconds, context) — обновление каждый кадр
   * - render(context) — отрисовка
   *
   * @param {string} name - уникальное имя системы
   * @param {object} system - объект системы
   * @param {{
   *   priority?:number,
   *   updateWhenPaused?:boolean,
   *   frameWhenPaused?:boolean,
   *   enabled?:boolean
   * }} options
   * @returns {Function} функция удаления системы
   */
  registerSystem(name, system, options = {}) {
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("GameLoop.registerSystem: имя системы обязательно.");
    }

    if (!system || typeof system !== "object") {
      throw new Error("GameLoop.registerSystem: система должна быть объектом.");
    }

    if (this.systems.has(name)) {
      console.warn(
        `[GameLoop] Система "${name}" уже зарегистрирована и будет заменена.`
      );
      this.unregisterSystem(name);
    }

    const entry = {
      name,
      system,
      priority: Number.isFinite(options.priority) ? options.priority : 0,

      // Интерфейс и камера обычно должны работать и на паузе.
      updateWhenPaused: Boolean(options.updateWhenPaused),
      frameWhenPaused: options.frameWhenPaused ?? true,

      enabled: options.enabled !== false
    };

    this.systems.set(name, entry);
    this._rebuildSystemLists();

    if (CONFIG.DEBUG) {
      console.log(`[GameLoop] Зарегистрирована система "${name}"`);
    }

    return () => this.unregisterSystem(name);
  }

  /**
   * Удалить систему из цикла.
   *
   * @param {string} name
   */
  unregisterSystem(name) {
    const entry = this.systems.get(name);

    if (!entry) {
      return;
    }

    if (typeof entry.system.dispose === "function") {
      try {
        entry.system.dispose();
      } catch (error) {
        console.error(`[GameLoop] Ошибка при удалении системы "${name}":`, error);
      }
    }

    this.systems.delete(name);
    this._errorCounts.delete(name);
    this._rebuildSystemLists();
  }

  /**
   * Включить или выключить систему.
   *
   * @param {string} name
   * @param {boolean} enabled
   */
  setSystemEnabled(name, enabled) {
    const entry = this.systems.get(name);

    if (!entry) {
      return;
    }

    entry.enabled = Boolean(enabled);
    this._rebuildSystemLists();
  }

  /**
   * Запустить игровой цикл.
   */
  start() {
    if (this.running) {
      return;
    }

    this.running = true;
    this.lastFrameTime = performance.now();
    this.accumulator = 0;

    this.rafId = requestAnimationFrame(this._boundFrame);

    if (CONFIG.DEBUG) {
      console.log("[GameLoop] Цикл запущен.");
    }
  }

  /**
   * Остановить игровой цикл.
   */
  stop() {
    if (!this.running) {
      return;
    }

    this.running = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (CONFIG.DEBUG) {
      console.log("[GameLoop] Цикл остановлен.");
    }
  }

  /**
   * Получить текущую статистику производительности.
   *
   * @returns {object}
   */
  getStats() {
    return {
      ...this.stats,
      systemsCount: this.systems.size,
      simulationTickCount: this.simulationTickCount,
      frameCount: this.frameCount
    };
  }

  /**
   * Основной кадр.
   *
   * @private
   * @param {number} now - время от requestAnimationFrame
   */
  _frame(now) {
    if (!this.running) {
      return;
    }

    this.rafId = requestAnimationFrame(this._boundFrame);

    const frameStart = performance.now();

    let realDeltaMs = now - this.lastFrameTime;
    this.lastFrameTime = now;

    if (!Number.isFinite(realDeltaMs) || realDeltaMs < 0) {
      realDeltaMs = 0;
    }

    let realDeltaSeconds = realDeltaMs / 1000;

    if (realDeltaSeconds > this.maxRealDeltaSeconds) {
      realDeltaSeconds = this.maxRealDeltaSeconds;
    }

    // 1. Время игры. TimeManager сам учитывает паузу и скорость.
    TimeManager.update(realDeltaMs);

    const paused = TimeManager.isPaused();
    const speed = TimeManager.getEffectiveSpeed();

    const context = {
      realDeltaSeconds,
      speed,
      paused,
      time: TimeManager.getState(),
      loop: this
    };

    // 2. Симуляция с фиксированным шагом.
    const simulationStart = performance.now();
    let stepsThisFrame = 0;

    if (!paused && speed > 0) {
      this.accumulator += realDeltaSeconds * speed;

      while (
        this.accumulator >= this.fixedStepSeconds &&
        stepsThisFrame < this.maxStepsPerFrame
      ) {
        this._updateSimulation(this.fixedStepSeconds, context);
        this.accumulator -= this.fixedStepSeconds;
        stepsThisFrame += 1;
        this.simulationTickCount += 1;
      }

      // Если мы упёрлись в лимит шагов, сбрасываем остаток,
      // чтобы не накапливать бесконечный долг.
      if (stepsThisFrame >= this.maxStepsPerFrame) {
        this.accumulator = 0;
      }
    } else {
      // На паузе даём шанс системам, которым это нужно,
      // например интерфейсу.
      this._updatePausedSystems(this.fixedStepSeconds, context);
    }

    const simulationEnd = performance.now();

    // 3. Кадровое обновление: анимации, камера, интерполяция.
    for (const entry of this.frameSystems) {
      if (paused && !entry.frameWhenPaused) {
        continue;
      }

      this._safeCall(entry, "frame", realDeltaSeconds, context);
    }

    // 4. Рендер.
    const renderStart = performance.now();

    for (const entry of this.frameSystems) {
      this._safeCall(entry, "render", context);
    }

    const renderEnd = performance.now();

    // 5. Статистика.
    this.frameCount += 1;
    this._fpsFrames += 1;
    this._fpsAccumulatedMs += realDeltaMs;

    this.stats.frameTimeMs = performance.now() - frameStart;
    this.stats.simulationTimeMs = simulationEnd - simulationStart;
    this.stats.renderTimeMs = renderEnd - renderStart;
    this.stats.stepsLastFrame = stepsThisFrame;

    if (this._fpsAccumulatedMs >= 1000) {
      this.stats.fps = Math.round(
        (this._fpsFrames * 1000) / this._fpsAccumulatedMs
      );

      this._fpsFrames = 0;
      this._fpsAccumulatedMs = 0;

      if (CONFIG.DEBUG) {
        EventBus.emit(EVENTS.DEBUG.PERFORMANCE_REPORT, this.getStats());
      }
    }
  }

  /**
   * Обновить все системы симуляции.
   *
   * @private
   * @param {number} stepSeconds
   * @param {object} context
   */
  _updateSimulation(stepSeconds, context) {
    for (const entry of this.simulationSystems) {
      this._safeCall(entry, "update", stepSeconds, context);
    }
  }

  /**
   * Обновить системы, которым разрешена работа на паузе.
   *
   * @private
   * @param {number} stepSeconds
   * @param {object} context
   */
  _updatePausedSystems(stepSeconds, context) {
    for (const entry of this.simulationSystems) {
      if (!entry.updateWhenPaused) {
        continue;
      }

      this._safeCall(entry, "update", stepSeconds, context);
    }
  }

  /**
   * Безопасный вызов метода системы.
   *
   * Ошибка одной системы не должна останавливать город.
   *
   * @private
   * @param {object} entry
   * @param {string} methodName
   * @param {...any} args
   */
  _safeCall(entry, methodName, ...args) {
    const method = entry.system[methodName];

    if (typeof method !== "function") {
      return;
    }

    try {
      method.apply(entry.system, args);

      // Успешный вызов сбрасывает счётчик ошибок.
      if (this._errorCounts.get(entry.name)) {
        this._errorCounts.set(entry.name, 0);
      }
    } catch (error) {
      const count = (this._errorCounts.get(entry.name) || 0) + 1;
      this._errorCounts.set(entry.name, count);

      console.error(
        `[GameLoop] Ошибка в системе "${entry.name}" при вызове "${methodName}":`,
        error
      );

      EventBus.emit(EVENTS.DEBUG.ERROR, {
        system: entry.name,
        method: methodName,
        error: String(error),
        count
      });

      if (count >= this.maxErrorsBeforeDisable) {
        entry.enabled = false;
        this._rebuildSystemLists();

        console.error(
          `[GameLoop] Система "${entry.name}" отключена после ${count} ошибок.`
        );
      }
    }
  }

  /**
   * Пересобрать отсортированные списки систем.
   *
   * @private
   */
  _rebuildSystemLists() {
    const all = [...this.systems.values()].filter((entry) => entry.enabled);

    this.simulationSystems = all
      .filter((entry) => typeof entry.system.update === "function")
      .sort((a, b) => b.priority - a.priority);

    this.frameSystems = all
      .filter(
        (entry) =>
          typeof entry.system.frame === "function" ||
          typeof entry.system.render === "function"
      )
      .sort((a, b) => b.priority - a.priority);

    this.stats.systemsCount = this.systems.size;
  }
}

/**
 * Единый экземпляр игрового цикла.
 */
export const GameLoop = new GameLoopClass();

export default GameLoop;