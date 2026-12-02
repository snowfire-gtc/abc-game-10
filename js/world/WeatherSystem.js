// ============================================================
// БУКВОГРАД
// Модуль 26: погода
// Файл: js/world/WeatherSystem.js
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

/**
 * Минимальная длительность дождя в секундах симуляции.
 *
 * @type {number}
 */
const MIN_RAIN_DURATION = 25;

/**
 * Максимальная длительность дождя в секундах симуляции.
 *
 * @type {number}
 */
const MAX_RAIN_DURATION = 90;

/**
 * WeatherSystem управляет облаками, дождём, ветром,
 * температурой и влажностью.
 *
 * Облака в этом модуле являются логическими объектами.
 * Рендер позже будет использовать их координаты,
 * чтобы рисовать только мягкие тёмные тени облаков.
 */
class WeatherSystemClass {
  constructor() {
    /**
     * Активные облака.
     *
     * @type {Array<object>}
     */
    this.clouds = [];

    /**
     * Идёт ли сейчас дождь хотя бы из одного облака.
     *
     * @type {boolean}
     */
    this.isRaining = false;

    /**
     * Ветер.
     *
     * @type {{angle:number, strength:number}}
     */
    this.wind = {
      angle: Math.random() * Math.PI * 2,
      strength: 0.6
    };

    /**
     * Целевое направление ветра.
     *
     * @private
     * @type {number}
     */
    this._targetWindAngle = this.wind.angle;

    /**
     * Целевая сила ветра.
     *
     * @private
     * @type {number}
     */
    this._targetWindStrength = this.wind.strength;

    /**
     * Таймер смены ветра.
     *
     * @private
     * @type {number}
     */
    this._windChangeTimer = 20;

    /**
     * Температура.
     * Условный параметр для панели состояния мира.
     *
     * @type {number}
     */
    this.temperature = 18;

    /**
     * Влажность.
     * Условный параметр для панели состояния мира.
     *
     * @type {number}
     */
    this.humidity = 50;

    /**
     * Счётчик идентификаторов облаков.
     *
     * @private
     * @type {number}
     */
    this._cloudIdCounter = 0;

    this._bindEvents();
    this._registerSaveProvider();
    this._initClouds();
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
    EventBus.on(EVENTS.WORLD.GENERATED, () => {
      this.reset();
    });

    EventBus.on(EVENTS.LETTER.SPAWNED, (payload) => {
      this._onLetterSpawned(payload);
    });
  }

  /**
   * Регистрация в сохранениях.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "weather",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 70 }
    );
  }

  /**
   * Создать начальные облака.
   *
   * @private
   */
  _initClouds() {
    this.clouds = [];

    const maxClouds = CONFIG.WEATHER.maxClouds || 12;

    for (let i = 0; i < maxClouds; i += 1) {
      this._spawnCloud();
    }

    this._updateGlobalRainState(false);
  }

  /**
   * Сброс погоды к начальному состоянию.
   */
  reset() {
    this.clouds = [];
    this.isRaining = false;

    this.wind = {
      angle: Math.random() * Math.PI * 2,
      strength: 0.6
    };

    this._targetWindAngle = this.wind.angle;
    this._targetWindStrength = this.wind.strength;
    this._windChangeTimer = 20;

    this.temperature = 18;
    this.humidity = 50;

    this._initClouds();

    EventBus.emit(EVENTS.WORLD.WEATHER_CHANGED, this.getState());
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление погоды.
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

    this._updateWind(simDelta);
    this._updateClouds(simDelta);
    this._updateTemperatureAndHumidity(simDelta);

    const rainingNow = this.clouds.some((cloud) => cloud.raining);

    if (rainingNow !== this.isRaining) {
      this._updateGlobalRainState(rainingNow);
    }
  }

  /**
   * Обновление ветра.
   *
   * @private
   * @param {number} simDelta
   */
  _updateWind(simDelta) {
    this._windChangeTimer -= simDelta;

    if (this._windChangeTimer <= 0) {
      this._windChangeTimer = 18 + Math.random() * 30;

      this._targetWindAngle = Math.random() * Math.PI * 2;
      this._targetWindStrength = 0.25 + Math.random() * 0.9;

      EventBus.emit(EVENTS.WORLD.WEATHER_CHANGED, this.getState());
    }

    // Плавно приближаем ветер к целевым значениям.
    const k = Math.min(1, simDelta * 0.15);

    this.wind.angle += this._normalizeAngle(
      this._targetWindAngle - this.wind.angle
    ) * k;

    this.wind.strength +=
      (this._targetWindStrength - this.wind.strength) * k;
  }

  /**
   * Обновление облаков и дождя.
   *
   * @private
   * @param {number} simDelta
   */
  _updateClouds(simDelta) {
    const rainChancePerDay = CONFIG.WEATHER.rainChancePerDay || 0.25;
    const daySeconds = CONFIG.TIME.realSecondsPerGameDay || 600;

    // Приблизительная вероятность дождя для облака в секунду.
    const baseRainChancePerSecond = rainChancePerDay / daySeconds;

    for (const cloud of this.clouds) {
      // Движение облака по ветру.
      const movementSpeed =
        this.wind.strength * cloud.speedFactor * 0.25;

      cloud.x += Math.cos(this.wind.angle) * movementSpeed * simDelta;
      cloud.z += Math.sin(this.wind.angle) * movementSpeed * simDelta;

      this._wrapCloud(cloud);

      // Лёгкая пульсация тени.
      cloud.shadowOpacity =
        CONFIG.WEATHER.cloudShadowOpacity +
        Math.sin(Date.now() * 0.0004 + cloud.shapeSeed) * 0.03;

      // Логика дождя.
      if (cloud.raining) {
        cloud.rainTimer -= simDelta;

        if (cloud.rainTimer <= 0) {
          cloud.raining = false;
          cloud.rainTimer = 0;

          EventBus.emit(EVENTS.WORLD.WEATHER_CHANGED, this.getState());
        }
      } else {
        const chance =
          baseRainChancePerSecond * cloud.rainAffinity * simDelta;

        if (Math.random() < chance) {
          cloud.raining = true;
          cloud.rainTimer =
            MIN_RAIN_DURATION +
            Math.random() * (MAX_RAIN_DURATION - MIN_RAIN_DURATION);

          EventBus.emit(EVENTS.WORLD.WEATHER_CHANGED, this.getState());
        }
      }
    }
  }

  /**
   * Обновление температуры и влажности.
   *
   * @private
   * @param {number} simDelta
   */
  _updateTemperatureAndHumidity(simDelta) {
    const dayProgress = TimeManager.getDayProgress();

    // Простая суточная температура:
    // холоднее ночью, теплее днём.
    const sunFactor = Math.sin(dayProgress * Math.PI * 2 - Math.PI / 2);

    let targetTemperature = 15 + sunFactor * 6;

    if (this.isRaining) {
      targetTemperature -= 2.5;
    }

    let targetHumidity = this.isRaining ? 88 : 45;

    const k = Math.min(1, simDelta * 0.05);

    this.temperature += (targetTemperature - this.temperature) * k;
    this.humidity += (targetHumidity - this.humidity) * k;

    this.temperature = Math.max(-5, Math.min(35, this.temperature));
    this.humidity = Math.max(5, Math.min(100, this.humidity));
  }

  /**
   * Обернуть облако вокруг карты.
   *
   * @private
   * @param {object} cloud
   */
  _wrapCloud(cloud) {
    const margin = 20;

    const width = CONFIG.MAP.width;
    const height = CONFIG.MAP.height;

    if (cloud.x < -margin) {
      cloud.x = width + margin;
    }

    if (cloud.x > width + margin) {
      cloud.x = -margin;
    }

    if (cloud.z < -margin) {
      cloud.z = height + margin;
    }

    if (cloud.z > height + margin) {
      cloud.z = -margin;
    }
  }

  // ==========================================================
  // Дождь и настроение
  // ==========================================================

  /**
   * Обновить глобальное состояние дождя.
   *
   * @private
   * @param {boolean} raining
   */
  _updateGlobalRainState(raining) {
    const wasRaining = this.isRaining;

    this.isRaining = raining;

    if (raining && !wasRaining) {
      EventBus.emit(EVENTS.WORLD.RAIN_STARTED, this.getState());
    }

    if (!raining && wasRaining) {
      EventBus.emit(EVENTS.WORLD.RAIN_STOPPED, this.getState());
      EventBus.emit(EVENTS.WORLD.CLEAR_WEATHER_STARTED, this.getState());
    }

    this._applyClearWeatherBonus();
  }

  /**
   * Применить или убрать бонус настроения «ясная погода».
   *
   * По дизайн-документу:
   * ясная погода даёт +1, если нет дождя.
   *
   * @private
   */
  _applyClearWeatherBonus() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    for (const letter of letters) {
      if (!letter || typeof letter.addMoodEffect !== "function") {
        continue;
      }

      if (this.isRaining) {
        if (typeof letter.removeMoodEffect === "function") {
          letter.removeMoodEffect("clearWeather");
        }
      } else {
        letter.addMoodEffect({
          id: "clearWeather",
          bonus: CONFIG.MOOD.effects.clearWeather.bonus,
          permanent: true
        });
      }
    }
  }

  /**
   * Обработчик появления новой буквы.
   * Если погода ясная, сразу выдаём бонус.
   *
   * @private
   * @param {object} payload
   */
  _onLetterSpawned(payload) {
    if (this.isRaining) {
      return;
    }

    if (!payload || !payload.id) {
      return;
    }

    const letter = EntityManager.getEntity(payload.id);

    if (!letter || typeof letter.addMoodEffect !== "function") {
      return;
    }

    letter.addMoodEffect({
      id: "clearWeather",
      bonus: CONFIG.MOOD.effects.clearWeather.bonus,
      permanent: true
    });
  }

  // ==========================================================
  // Облака
  // ==========================================================

  /**
   * Создать новое облако.
   *
   * @private
   * @returns {object}
   */
  _spawnCloud() {
    this._cloudIdCounter += 1;

    const minSize = CONFIG.WEATHER.cloudMinSize || 3;
    const maxSize = CONFIG.WEATHER.cloudMaxSize || 10;

    const cloud = {
      id: `cloud_${this._cloudIdCounter}`,
      x: Math.random() * CONFIG.MAP.width,
      z: Math.random() * CONFIG.MAP.height,
      scale: minSize + Math.random() * (maxSize - minSize),
      shapeSeed: Math.floor(Math.random() * 100000),
      speedFactor: 0.6 + Math.random() * 0.9,
      raining: false,
      rainTimer: 0,
      rainAffinity: 0.4 + Math.random() * 1.4,
      shadowOpacity: CONFIG.WEATHER.cloudShadowOpacity
    };

    this.clouds.push(cloud);

    EventBus.emit(EVENTS.WORLD.CLOUD_SPAWNED, {
      id: cloud.id,
      x: cloud.x,
      z: cloud.z,
      scale: cloud.scale
    });

    return cloud;
  }

  /**
   * Получить все облака для рендера.
   *
   * @returns {Array<object>}
   */
  getClouds() {
    return this.clouds.map((cloud) => ({
      id: cloud.id,
      x: cloud.x,
      z: cloud.z,
      scale: cloud.scale,
      shapeSeed: cloud.shapeSeed,
      raining: cloud.raining,
      shadowOpacity: cloud.shadowOpacity
    }));
  }

  /**
   * Получить активные зоны дождя.
   *
   * @returns {Array<object>}
   */
  getRainZones() {
    return this.clouds
      .filter((cloud) => cloud.raining)
      .map((cloud) => ({
        id: cloud.id,
        x: cloud.x,
        z: cloud.z,
        radius: cloud.scale * 1.4,
        intensity: 0.6 + (cloud.rainTimer > 0 ? 0.2 : 0)
      }));
  }

  // ==========================================================
  // Публичное состояние
  // ==========================================================

  /**
   * Получить состояние погоды для интерфейса и систем.
   *
   * @returns {object}
   */
  getState() {
    const rainingClouds = this.clouds.filter((cloud) => cloud.raining);

    return {
      isRaining: this.isRaining,
      rainingCloudsCount: rainingClouds.length,
      cloudsCount: this.clouds.length,
      windDirection: this.wind.angle,
      windStrength: this.wind.strength,
      temperature: Math.round(this.temperature),
      humidity: Math.round(this.humidity),
      precipitationChance: Math.round(
        (CONFIG.WEATHER.rainChancePerDay || 0) * 100
      ),
      weatherLabel: this.isRaining ? "Дождь" : "Ясно"
    };
  }

  /**
   * Получить погодный контекст для движения.
   *
   * Используется транспортом и буквами:
   * дождь снижает скорость движения.
   *
   * @returns {object}
   */
  getWeatherContext() {
    return {
      isRaining: this.isRaining,
      rainSpeedMultiplier: CONFIG.WEATHER.rainSpeedMultiplier,
      windStrength: this.wind.strength,
      windDirection: this.wind.angle
    };
  }

  /**
   * Проверить, идёт ли дождь в конкретной клетке.
   *
   * @param {number} tileX
   * @param {number} tileZ
   * @returns {boolean}
   */
  isRainingAt(tileX, tileZ) {
    for (const cloud of this.clouds) {
      if (!cloud.raining) {
        continue;
      }

      const radius = cloud.scale * 1.4;

      const dx = cloud.x - tileX;
      const dz = cloud.z - tileZ;

      if (dx * dx + dz * dz <= radius * radius) {
        return true;
      }
    }

    return false;
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация погоды.
   *
   * @returns {object}
   */
  serialize() {
    return {
      clouds: this.clouds.map((cloud) => ({
        id: cloud.id,
        x: cloud.x,
        z: cloud.z,
        scale: cloud.scale,
        shapeSeed: cloud.shapeSeed,
        speedFactor: cloud.speedFactor,
        raining: cloud.raining,
        rainTimer: cloud.rainTimer,
        rainAffinity: cloud.rainAffinity,
        shadowOpacity: cloud.shadowOpacity
      })),
      wind: {
        angle: this.wind.angle,
        strength: this.wind.strength
      },
      temperature: this.temperature,
      humidity: this.humidity,
      isRaining: this.isRaining
    };
  }

  /**
   * Восстановление погоды из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.clouds = Array.isArray(data.clouds)
      ? data.clouds.map((cloud) => ({
          id: cloud.id || `cloud_${Math.random()}`,
          x: Number.isFinite(cloud.x) ? cloud.x : 0,
          z: Number.isFinite(cloud.z) ? cloud.z : 0,
          scale: Number.isFinite(cloud.scale) ? cloud.scale : 5,
          shapeSeed: Number.isFinite(cloud.shapeSeed)
            ? cloud.shapeSeed
            : 0,
          speedFactor: Number.isFinite(cloud.speedFactor)
            ? cloud.speedFactor
            : 1,
          raining: Boolean(cloud.raining),
          rainTimer: Number.isFinite(cloud.rainTimer)
            ? cloud.rainTimer
            : 0,
          rainAffinity: Number.isFinite(cloud.rainAffinity)
            ? cloud.rainAffinity
            : 1,
          shadowOpacity: Number.isFinite(cloud.shadowOpacity)
            ? cloud.shadowOpacity
            : CONFIG.WEATHER.cloudShadowOpacity
        }))
      : [];

    if (data.wind) {
      this.wind.angle = Number.isFinite(data.wind.angle)
        ? data.wind.angle
        : 0;

      this.wind.strength = Number.isFinite(data.wind.strength)
        ? data.wind.strength
        : 0.6;

      this._targetWindAngle = this.wind.angle;
      this._targetWindStrength = this.wind.strength;
    }

    this.temperature = Number.isFinite(data.temperature)
      ? data.temperature
      : 18;

    this.humidity = Number.isFinite(data.humidity)
      ? data.humidity
      : 50;

    this.isRaining = Boolean(data.isRaining);

    this._applyClearWeatherBonus();

    EventBus.emit(EVENTS.WORLD.WEATHER_CHANGED, this.getState());
  }

  // ==========================================================
  // Вспомогательные методы
  // ==========================================================

  /**
   * Нормализовать разницу углов.
   *
   * @private
   * @param {number} angle
   * @returns {number}
   */
  _normalizeAngle(angle) {
    while (angle > Math.PI) {
      angle -= Math.PI * 2;
    }

    while (angle < -Math.PI) {
      angle += Math.PI * 2;
    }

    return angle;
  }
}

/**
 * Единый экземпляр системы погоды.
 */
export const WeatherSystem = new WeatherSystemClass();

export default WeatherSystem;