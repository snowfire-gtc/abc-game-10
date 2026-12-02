// ============================================================
// БУКВОГРАД
// Модуль 27: небесные тела
// Файл: js/world/CelestialSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

/**
 * Час восхода солнца.
 *
 * @type {number}
 */
const SUNRISE_HOUR = 6;

/**
 * Час заката солнца.
 *
 * @type {number}
 */
const SUNSET_HOUR = 21;

/**
 * Длительность светового дня в часах.
 *
 * @type {number}
 */
const DAY_LENGTH_HOURS = SUNSET_HOUR - SUNRISE_HOUR;

/**
 * Длительность ночи в часах.
 *
 * @type {number}
 */
const NIGHT_LENGTH_HOURS = 24 - DAY_LENGTH_HOURS;

/**
 * Максимальное количество мемориальных звёздочек.
 *
 * @type {number}
 */
const MAX_MEMORIAL_STARS = 200;

/**
 * CelestialSystem рассчитывает солнце, луну, звёзды и тени.
 *
 * Система координат:
 * - +X: восток;
 * - +Z: юг;
 * - -X: запад;
 * - -Z: север.
 *
 * Это согласуется с дизайн-документом:
 * солнце встаёт на востоке, проходит через юг и садится на западе.
 */
class CelestialSystemClass {
  constructor() {
    /**
     * Статичное звёздное небо.
     *
     * @type {Array<object>}
     */
    this.starField = this._generateStarField(180);

    /**
     * Мемориальные звёздочки умерших букв.
     *
     * @type {Array<object>}
     */
    this.memorialStars = [];

    /**
     * Была ли прошлая проверка ночью.
     * Используется для событий.
     *
     * @private
     * @type {boolean}
     */
    this._wasNight = false;

    /**
     * Было ли солнце видно при прошлой проверке.
     *
     * @private
     * @type {boolean}
     */
    this._wasSunVisible = false;

    /**
     * Была ли луна видна при прошлой проверке.
     *
     * @private
     * @type {boolean}
     */
    this._wasMoonVisible = false;

    this._bindEvents();
    this._registerSaveProvider();
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(EVENTS.LETTER.TRANSFORMED_TO_STAR, (payload) => {
      this.addMemorialStar(payload);
    });
  }

  /**
   * Регистрация в сохранениях.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "celestial",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 60 }
    );
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление небесной системы.
   * Вызывается игровым циклом.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    const sky = this.getSkyState();

    // События появления солнца.
    if (sky.sunVisible && !this._wasSunVisible) {
      EventBus.emit(EVENTS.WORLD.SUN_POSITION_CHANGED, {
        sun: sky.sun,
        shadow: sky.shadow
      });
    }

    // События появления луны.
    if (sky.moonVisible && !this._wasMoonVisible) {
      EventBus.emit(EVENTS.WORLD.MOON_VISIBLE, {
        moon: sky.moon
      });
    }

    // События звёздного неба.
    if (sky.isNight && !this._wasNight) {
      EventBus.emit(EVENTS.WORLD.STARS_VISIBLE, {
        starsCount: this.starField.length,
        memorialStarsCount: this.memorialStars.length
      });
    }

    this._wasNight = sky.isNight;
    this._wasSunVisible = sky.sunVisible;
    this._wasMoonVisible = sky.moonVisible;

    // Лёгкая анимация мемориальных звёздочек.
    this._updateMemorialStars(deltaSeconds, context);
  }

  /**
   * Обновить мемориальные звёздочки.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   */
  _updateMemorialStars(deltaSeconds, context) {
    if (!this.memorialStars.length) {
      return;
    }

    const speed = TimeManager.getEffectiveSpeed();
    const delta = Math.max(0, deltaSeconds || 0) * Math.max(0, speed);

    for (const star of this.memorialStars) {
      star.age += delta;
    }
  }

  // ==========================================================
  // Состояние неба
  // ==========================================================

  /**
   * Получить полное состояние неба.
   *
   * @returns {object}
   */
  getSkyState() {
    const timeState = TimeManager.getState();

    const hourDecimal =
      timeState.hour + timeState.minute / 60;

    const isDay =
      hourDecimal >= SUNRISE_HOUR && hourDecimal < SUNSET_HOUR;

    const isNight = !isDay;

    const sun = this._getSunState(hourDecimal);
    const moon = this._getMoonState(hourDecimal);

    const starsVisible = isNight;
    const shadow = this._getShadowState(sun, moon);

    const ambient = this._getAmbientIntensity(sun, moon);

    return {
      hourDecimal,
      day: timeState.day,
      phase: timeState.phase,
      isDay,
      isNight,
      sunVisible: sun.visible,
      moonVisible: moon.visible,
      starsVisible,
      sun,
      moon,
      shadow,
      ambient,
      starFieldSize: this.starField.length,
      memorialStarsCount: this.memorialStars.length
    };
  }

  /**
   * Получить состояние солнца.
   *
   * @private
   * @param {number} hourDecimal
   * @returns {object}
   */
  _getSunState(hourDecimal) {
    const visible =
      hourDecimal >= SUNRISE_HOUR && hourDecimal < SUNSET_HOUR;

    if (!visible) {
      return {
        visible: false,
        elevation: 0,
        intensity: 0,
        position: { x: 0, y: -1, z: 0 },
        horizontal: { x: 0, z: 0 },
        azimuth: 0
      };
    }

    // Прогресс дня от восхода до заката: 0..1.
    const t = Math.max(
      0,
      Math.min(1, (hourDecimal - SUNRISE_HOUR) / DAY_LENGTH_HOURS)
    );

    // Угол движения солнца:
    // 0 - восток,
    // PI/2 - юг,
    // PI - запад.
    const theta = t * Math.PI;

    // Высота солнца над горизонтом: 0..1.
    const elevation = Math.sin(t * Math.PI);

    // Горизонтальное направление на солнце.
    const horizontal = {
      x: Math.cos(theta),
      z: Math.sin(theta)
    };

    // Позиция солнца на условном небесном куполе.
    const horizontalScale = Math.sqrt(
      Math.max(0, 1 - elevation * elevation)
    );

    const position = {
      x: horizontal.x * horizontalScale,
      y: elevation,
      z: horizontal.z * horizontalScale
    };

    return {
      visible: true,
      elevation,
      intensity: elevation,
      position,
      horizontal,
      azimuth: theta
    };
  }

  /**
   * Получить состояние луны.
   *
   * @private
   * @param {number} hourDecimal
   * @returns {object}
   */
  _getMoonState(hourDecimal) {
    const visible =
      hourDecimal >= SUNSET_HOUR || hourDecimal < SUNRISE_HOUR;

    if (!visible) {
      return {
        visible: false,
        elevation: 0,
        intensity: 0,
        position: { x: 0, y: -1, z: 0 },
        horizontal: { x: 0, z: 0 },
        nightProgress: 0
      };
    }

    // Прогресс ночи:
    // 21:00 -> 0.0
    // 00:00 -> 3/9
    // 06:00 -> 1.0
    let nightProgress = 0;

    if (hourDecimal >= SUNSET_HOUR) {
      nightProgress = (hourDecimal - SUNSET_HOUR) / NIGHT_LENGTH_HOURS;
    } else {
      nightProgress =
        (hourDecimal + (24 - SUNSET_HOUR)) / NIGHT_LENGTH_HOURS;
    }

    nightProgress = Math.max(0, Math.min(1, nightProgress));

    const theta = nightProgress * Math.PI;
    const elevation = Math.sin(nightProgress * Math.PI);

    const horizontal = {
      x: Math.cos(theta),
      z: Math.sin(theta)
    };

    const horizontalScale = Math.sqrt(
      Math.max(0, 1 - elevation * elevation)
    );

    const position = {
      x: horizontal.x * horizontalScale,
      y: elevation,
      z: horizontal.z * horizontalScale
    };

    return {
      visible: true,
      elevation,
      intensity: elevation * 0.35,
      position,
      horizontal,
      nightProgress
    };
  }

  /**
   * Получить параметры теней.
   *
   * Направление и длина теней меняются с ходом солнца.
   * Максимальная длина теней - не более 6 клеток.
   *
   * @private
   * @param {object} sun
   * @param {object} moon
   * @returns {object}
   */
  _getShadowState(sun, moon) {
    const maxShadowLength =
      CONFIG.SUN.maxShadowLengthCells || 6;

    if (sun.visible) {
      const elevation = Math.max(0, Math.min(1, sun.elevation));

      // Чем ниже солнце, тем длиннее тени.
      let length = maxShadowLength * (1 - elevation);

      // Небольшая минимальная длина, чтобы тени не исчезали полностью.
      length = Math.max(0.4, Math.min(maxShadowLength, length));

      return {
        source: "sun",
        direction: {
          x: -sun.horizontal.x,
          z: -sun.horizontal.z
        },
        length,
        intensity: 0.35 + elevation * 0.6,
        elevation
      };
    }

    if (moon.visible) {
      const elevation = Math.max(0, Math.min(1, moon.elevation));

      // Ночью тени слабее и короче.
      let length = 1 + (1 - elevation) * 3;

      length = Math.max(0.4, Math.min(4, length));

      return {
        source: "moon",
        direction: {
          x: -moon.horizontal.x,
          z: -moon.horizontal.z
        },
        length,
        intensity: 0.12 + elevation * 0.18,
        elevation
      };
    }

    return {
      source: "none",
      direction: { x: 0, z: 0 },
      length: 0,
      intensity: 0,
      elevation: 0
    };
  }

  /**
   * Получить общую интенсивность окружающего освещения.
   *
   * @private
   * @param {object} sun
   * @param {object} moon
   * @returns {number}
   */
  _getAmbientIntensity(sun, moon) {
    if (sun.visible) {
      return 0.35 + sun.elevation * 0.55;
    }

    if (moon.visible) {
      return 0.22 + moon.elevation * 0.12;
    }

    return 0.2;
  }

  // ==========================================================
  // Звёзды
  // ==========================================================

  /**
   * Сгенерировать звёздное небо.
   *
   * @private
   * @param {number} count
   * @returns {Array<object>}
   */
  _generateStarField(count) {
    const stars = [];

    let seed = 987654321;

    const random = () => {
      seed += 0x6d2b79f5;

      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let i = 0; i < count; i += 1) {
      // Распределяем звёзды по верхней полусфере.
      const azimuth = random() * Math.PI * 2;
      const elevation = Math.asin(random());

      const cosElevation = Math.cos(elevation);

      stars.push({
        id: `star_${i}`,
        x: Math.cos(azimuth) * cosElevation,
        y: Math.sin(elevation),
        z: Math.sin(azimuth) * cosElevation,
        size: 0.4 + random() * 1.6,
        brightness: 0.35 + random() * 0.65,
        twinklePhase: random() * Math.PI * 2,
        twinkleSpeed: 0.5 + random() * 2.5
      });
    }

    return stars;
  }

  /**
   * Получить звёздное небо.
   *
   * @returns {Array<object>}
   */
  getStarField() {
    return this.starField;
  }

  /**
   * Добавить мемориальную звёздочку буквы.
   *
   * По дизайн-документу буквы не умирают,
   * а превращаются в звёздочки и отправляются на небеса.
   *
   * @param {object} payload
   */
  addMemorialStar(payload) {
    if (!payload) {
      return;
    }

    const star = {
      id: payload.id || `memorial_${Date.now()}`,
      char: payload.char || "★",
      worldX: Number.isFinite(payload.worldX) ? payload.worldX : 0,
      worldZ: Number.isFinite(payload.worldZ) ? payload.worldZ : 0,
      createdAt: Date.now(),
      age: 0
    };

    this.memorialStars.push(star);

    while (this.memorialStars.length > MAX_MEMORIAL_STARS) {
      this.memorialStars.shift();
    }

    EventBus.emit(EVENTS.WORLD.STARS_VISIBLE, {
      reason: "memorialStar",
      char: star.char,
      memorialStarsCount: this.memorialStars.length
    });
  }

  /**
   * Получить мемориальные звёздочки.
   *
   * @returns {Array<object>}
   */
  getMemorialStars() {
    return [...this.memorialStars];
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация небесной системы.
   *
   * @returns {object}
   */
  serialize() {
    return {
      memorialStars: this.memorialStars.map((star) => ({
        id: star.id,
        char: star.char,
        worldX: star.worldX,
        worldZ: star.worldZ,
        createdAt: star.createdAt,
        age: star.age
      }))
    };
  }

  /**
   * Восстановление небесной системы.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.memorialStars = Array.isArray(data.memorialStars)
      ? data.memorialStars.map((star) => ({
          id: star.id || `memorial_${Math.random()}`,
          char: star.char || "★",
          worldX: Number.isFinite(star.worldX) ? star.worldX : 0,
          worldZ: Number.isFinite(star.worldZ) ? star.worldZ : 0,
          createdAt: Number.isFinite(star.createdAt)
            ? star.createdAt
            : Date.now(),
          age: Number.isFinite(star.age) ? star.age : 0
        }))
      : [];

    while (this.memorialStars.length > MAX_MEMORIAL_STARS) {
      this.memorialStars.shift();
    }
  }
}

/**
 * Единый экземпляр небесной системы.
 */
export const CelestialSystem = new CelestialSystemClass();

export default CelestialSystem;