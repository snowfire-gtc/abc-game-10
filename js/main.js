// ============================================================
// БУКВОГРАД
// Точка входа: сборка проекта и запуск игры
// Файл: js/main.js
// ============================================================

// ------------------------------------------------------------
// 1. Конфигурация и ядро
// ------------------------------------------------------------

import CONFIG from "./config.js";
import { EventBus } from "./core/EventBus.js";
import EVENTS from "./core/EventNames.js";
import TimeManager from "./core/TimeManager.js";
import GameLoop from "./core/GameLoop.js";
import SaveManager from "./core/SaveManager.js";
import InputManager, { INPUT_EVENTS } from "./core/InputManager.js";

// ------------------------------------------------------------
// 2. Рендер и камера
// ------------------------------------------------------------

import Renderer from "./render/Renderer.js";
import CameraController from "./render/CameraController.js";
import WorldView from "./render/WorldView.js";
import EntityView from "./render/EntityView.js";
import NavigationController from "./render/NavigationController.js";

// ------------------------------------------------------------
// 3. Мир и здания
// ------------------------------------------------------------

import MapGrid from "./world/MapGrid.js";
import WorldGenerator from "./world/WorldGenerator.js";
import BuildingRegistry from "./buildings/BuildingRegistry.js";
import BuildSystem from "./buildings/BuildSystem.js";

// ------------------------------------------------------------
// 4. Сущности и симуляция
// ------------------------------------------------------------

import { EntityManager } from "./entities/EntityManager.js";
import LetterSystem from "./letters/LetterSystem.js";
import LetterBrain from "./letters/LetterBrain.js";
import RabbitSystem from "./entities/RabbitSystem.js";
import BirdSystem from "./entities/BirdSystem.js";
import FamilySystem from "./families/FamilySystem.js";

import EconomySystem from "./economy/EconomySystem.js";
import PrintingSystem from "./printing/PrintingSystem.js";

import TransportSystem from "./transport/TransportSystem.js";
import TrafficSystem from "./transport/TrafficSystem.js";
import BusSchedule from "./transport/BusSchedule.js";

import WeatherSystem from "./world/WeatherSystem.js";
import CelestialSystem from "./world/CelestialSystem.js";

import HealthSystem from "./city/HealthSystem.js";
import DisasterSystem from "./city/DisasterSystem.js";

// ------------------------------------------------------------
// 5. Пользовательский интерфейс
// ------------------------------------------------------------

import UIManager, { NOTIFICATION_TYPE } from "./ui/UIManager.js";
import TopBar from "./ui/TopBar.js";
import BuildPanel from "./ui/BuildPanel.js";
import WordPanel from "./ui/WordPanel.js";
import InfoPanel from "./ui/InfoPanel.js";
import NewspaperPanel from "./ui/NewspaperPanel.js";
import CompassPanel from "./ui/CompassPanel.js";
import DictionaryPanel from "./ui/DictionaryPanel.js";
import ZagsPanel from "./ui/ZagsPanel.js";
import GoalsPanel from "./ui/GoalsPanel.js";
import SettingsPanel from "./ui/SettingsPanel.js";
import HintsSystem from "./ui/HintsSystem.js";
import StartScreen from "./ui/StartScreen.js";

// ============================================================
// 1. Процедурный звук города
// ============================================================

/**
 * AudioBus — процедурный звуковой слой города.
 *
 * Все звуки генерируются в реальном времени через WebAudio API:
 * - низкий гул города;
 * - шум дождя через отфильтрованный белый шум;
 * - тоны для строительства, печати слов, аварий, катастроф.
 *
 * Каналы громкости:
 * - master — общая громкость;
 * - ambience — амбиент и дождь;
 * - sfx — эффекты города (стройка, аварии);
 * - ui — интерфейс (клики, уведомления).
 */
const AudioBus = {
  context: null,
  master: null,
  masterVolume: 0.5,
  channels: null,
  noiseBuffer: null,
  rainSource: null,
  rainGain: null,
  humOsc: null,
  humGain: null,
  enabled: true,
  unlocked: false,

  /**
   * Разблокировать WebAudio после первого действия пользователя.
   * Большинство браузеров требуют жест пользователя для запуска звука.
   */
  unlock() {
    if (this.unlocked) {
      return;
    }

    const Ctor = window.AudioContext || window.webkitAudioContext;

    if (!Ctor) {
      return;
    }

    try {
      this.context = new Ctor();
    } catch (error) {
      console.warn("[Audio] WebAudio недоступен:", error);
      return;
    }

    // Главный канал.
    this.master = this.context.createGain();
    this.master.gain.value = this.enabled ? this.masterVolume : 0;
    this.master.connect(this.context.destination);

    // Каналы громкости.
    this.channels = {
      ambience: this.context.createGain(),
      sfx: this.context.createGain(),
      ui: this.context.createGain()
    };

    this.channels.ambience.gain.value = 0.8;
    this.channels.sfx.gain.value = 0.8;
    this.channels.ui.gain.value = 0.8;

    for (const gain of Object.values(this.channels)) {
      gain.connect(this.master);
    }

    // Буфер белого шума для дождя и ударных эффектов.
    const length = this.context.sampleRate * 2;
    this.noiseBuffer = this.context.createBuffer(
      1,
      length,
      this.context.sampleRate
    );

    const data = this.noiseBuffer.getChannelData(0);

    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    this._startAmbience();

    this.unlocked = true;
  },

  /**
   * Запустить непрерывный амбиент:
   * - отфильтрованный шум для дождя;
   * - низкий гул города.
   */
  _startAmbience() {
    const ctx = this.context;

    // Дождь.
    this.rainSource = ctx.createBufferSource();
    this.rainSource.buffer = this.noiseBuffer;
    this.rainSource.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.6;

    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;

    this.rainSource.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.channels.ambience);
    this.rainSource.start();

    // Низкий гул города.
    this.humOsc = ctx.createOscillator();
    this.humOsc.type = "sine";
    this.humOsc.frequency.value = 62;

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.035;

    this.humOsc.connect(this.humGain);
    this.humGain.connect(this.channels.ambience);
    this.humOsc.start();
  },

  /**
   * Включить или выключить звук.
   *
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);

    if (!this.unlocked) {
      return;
    }

    const now = this.context.currentTime;

    this.master.gain.cancelScheduledValues(now);
    this.master.gain.linearRampToValueAtTime(
      this.enabled ? this.masterVolume : 0,
      now + 0.18
    );
  },

  /**
   * Установить громкость конкретного канала.
   *
   * @param {string} channel - master | ambience | sfx | ui
   * @param {number} value - 0..1
   */
  setChannelVolume(channel, value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));

    if (channel === "master") {
      this.masterVolume = v;

      if (this.unlocked) {
        this.master.gain.value = this.enabled ? v : 0;
      }

      return;
    }

    if (this.unlocked && this.channels && this.channels[channel]) {
      this.channels[channel].gain.value = v;
    }
  },

  /**
   * Установить интенсивность дождя.
   *
   * @param {number} intensity - 0..1
   */
  setRain(intensity) {
    if (!this.unlocked) {
      return;
    }

    const now = this.context.currentTime;
    const target = Math.max(0, Math.min(0.16, intensity * 0.16));

    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.linearRampToValueAtTime(target, now + 1.2);
  },

  /**
   * Воспроизвести тон заданной частоты и длительности.
   *
   * @param {number} frequency
   * @param {number} duration
   * @param {string} type - "sine" | "triangle" | "square" | "sawtooth"
   * @param {number} gain
   * @param {number} delay
   * @param {string} channel - "sfx" | "ui" | "ambience"
   */
  tone(
    frequency,
    duration,
    type = "triangle",
    gain = 0.16,
    delay = 0,
    channel = "sfx"
  ) {
    if (!this.unlocked || !this.enabled) {
      return;
    }

    const ctx = this.context;
    const start = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    const target =
      this.channels && this.channels[channel]
        ? this.channels[channel]
        : this.channels.sfx;

    osc.connect(env);
    env.connect(target);

    osc.start(start);
    osc.stop(start + duration + 0.03);
  },

  /**
   * Воспроизвести короткий шумовой всплеск (стройка, авария).
   *
   * @param {number} duration
   * @param {number} frequency
   * @param {number} gain
   */
  burst(duration = 0.22, frequency = 900, gain = 0.14) {
    if (!this.unlocked || !this.enabled) {
      return;
    }

    const ctx = this.context;
    const start = ctx.currentTime;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(180, start + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    source.connect(filter);
    filter.connect(env);
    env.connect(this.channels.sfx);

    source.start(start);
    source.stop(start + duration + 0.02);
  },

  /** Короткий клик интерфейса. */
  click() {
    this.tone(680, 0.06, "triangle", 0.07, 0, "ui");
  },

  /** Звук строительства или починки. */
  build() {
    this.tone(240, 0.12, "sine", 0.16, 0, "sfx");
    this.tone(120, 0.22, "sine", 0.14, 0.05, "sfx");
    this.burst(0.16, 1200, 0.08);
  },

  /** Мелодичный звук сборки слова. */
  word(isWordOfDay) {
    const notes = isWordOfDay
      ? [523, 659, 784, 1046]
      : [523, 659, 784];

    notes.forEach((note, index) => {
      this.tone(note, 0.22, "triangle", 0.13, index * 0.075, "sfx");
    });
  },

  /** Звук ДТП. */
  accident() {
    this.tone(180, 0.3, "sawtooth", 0.14, 0, "sfx");
    this.burst(0.35, 700, 0.16);
  },

  /** Тревожный звук катастрофы. */
  disaster() {
    this.tone(70, 0.9, "sawtooth", 0.16, 0, "sfx");
    this.burst(0.9, 500, 0.18);
  },

  /** Отказ действия (не хватает токенов, нельзя построить). */
  denied() {
    this.tone(220, 0.12, "square", 0.08, 0, "ui");
    this.tone(165, 0.16, "square", 0.08, 0.09, "ui");
  }
};

// ============================================================
// 2. Состояние запуска
// ============================================================

/**
 * Boot хранит глобальное состояние запуска игры:
 * - started: город уже запущен, стартовое меню скрыто;
 * - hoverTimer: throttling наведения мыши для призрака постройки;
 * - lastHoverTile: последний известный тайл под курсором.
 */
const Boot = {
  started: false,
  hoverTimer: 0,
  lastHoverTile: null
};

// ------------------------------------------------------------
// 3. Глобальные мосты между модулями
// ------------------------------------------------------------

// Экономика нужна модулю PrintingSystem без циклического импорта.
globalThis.EconomySystem = EconomySystem;

// BuildSystem нужна HintsSystem и другим модулям,
// которые не должны напрямую зависеть от строительства.
globalThis.BuildSystem = BuildSystem;

// AudioBus тоже делаем доступным глобально,
// чтобы SettingsPanel мог менять громкость каналов.
globalThis.AudioBus = AudioBus;

// ============================================================
// 4. Контекст кадра
// ============================================================

/**
 * ContextSystem — служебная система с самым высоким приоритетом.
 *
 * Обогащает общий контекст кадра:
 * - игровым дельта-временем с учётом скорости симуляции;
 * - погодой для транспорта и букв;
 * - фазой суток для систем, которым это важно.
 *
 * Регистрируется первой, чтобы все последующие системы
 * могли пользоваться уже готовыми данными.
 */
const ContextSystem = {
  update(stepSeconds, context) {
    context.gameDeltaSeconds =
      stepSeconds * TimeManager.gameSecondsPerRealSecond;

    context.weather = WeatherSystem.getWeatherContext();
    context.time = TimeManager.getState();
    context.sky = CelestialSystem.getSkyState();
  }
};

// ============================================================
// 5. Регистрация систем симуляции
// ============================================================

/**
 * Зарегистрировать все системы симуляции.
 *
 * Приоритеты идут от высокого к низкому,
 * чтобы зависимости обрабатывались в правильном порядке:
 *
 * 1. context (1000) — подготовка контекста кадра.
 * 2. weather (900) — облака, дождь, ветер.
 * 3. celestial (880) — солнце, луна, звёзды.
 * 4. traffic (850) — дорожные правила до движения транспорта.
 * 5. letterBrain (800) — решения букв.
 * 6. printing (780) — процесс печати слов.
 * 7. families (760) — знакомства, ЗАГС, дети.
 * 8. transport (740) — маршруты и пассажиры.
 * 9. entities (700) — движение букв, транспорта, кроликов.
 * 10. health (650) — болезни и скорая помощь.
 * 11. disasters (600) — катастрофы.
 * 12. hints (550) — подсказки игроку.
 */
function registerSimulationSystems() {
  GameLoop.registerSystem("context", ContextSystem, {
    priority: 1000,
    updateWhenPaused: true
  });

  GameLoop.registerSystem("weather", WeatherSystem, {
    priority: 900
  });

  GameLoop.registerSystem("celestial", CelestialSystem, {
    priority: 880,
    updateWhenPaused: true
  });

  GameLoop.registerSystem("traffic", TrafficSystem, {
    priority: 850
  });

  GameLoop.registerSystem("letterBrain", LetterBrain, {
    priority: 800
  });

  GameLoop.registerSystem("printing", PrintingSystem, {
    priority: 780
  });

  GameLoop.registerSystem("families", FamilySystem, {
    priority: 760
  });

  GameLoop.registerSystem("transport", TransportSystem, {
    priority: 740
  });
  
  GameLoop.registerSystem("busSchedule", BusSchedule, { 
    priority: 560 
  });

  GameLoop.registerSystem("entities", EntityManager, {
    priority: 700
  });

  GameLoop.registerSystem("birds", BirdSystem, {
    priority: 640
  });
  
  GameLoop.registerSystem("health", HealthSystem, {
    priority: 650
  });

  GameLoop.registerSystem("disasters", DisasterSystem, {
    priority: 600
  });

  GameLoop.registerSystem("hints", HintsSystem, {
    priority: 550
  });
}

// ============================================================
// 6. Регистрация кадровых систем
// ==========================================================

/**
 * Зарегистрировать системы, работающие каждый кадр.
 *
 * Кадровые системы отвечают за плавные эффекты,
 * визуализацию и интерфейс:
 *
 * 1. camera (900) — обновление позиции и поворота камеры.
 * 2. worldView (800) — обновление карты, зданий, облаков.
 * 3. entityView (700) — обновление букв и транспорта.
 * 4. compass (600) — роза компаса.
 * 5. ui (500) — обновление панелей интерфейса.
 * 6. audio (400) — интенсивность дождя в звуке.
 * 7. renderer (100) — отрисовка кадра последней.
 *
 * Все кадровые системы работают на паузе,
 * чтобы интерфейс и камера оставались живыми.
 */
function registerFrameSystems() {
  GameLoop.registerSystem(
    "camera",
    {
      frame: (delta) => CameraController.frame(delta)
    },
    { priority: 900, frameWhenPaused: true }
  );

  GameLoop.registerSystem(
    "worldView",
    {
      frame: (delta) => WorldView.frame(delta)
    },
    { priority: 800, frameWhenPaused: true }
  );

  GameLoop.registerSystem(
    "entityView",
    {
      frame: (delta) => EntityView.frame(delta)
    },
    { priority: 700, frameWhenPaused: true }
  );

  GameLoop.registerSystem(
    "compass",
    {
      frame: (delta) => CompassPanel.frame(delta)
    },
    { priority: 600, frameWhenPaused: true }
  );

  GameLoop.registerSystem(
    "ui",
    {
      frame: (delta) => UIManager.update(delta)
    },
    { priority: 500, frameWhenPaused: true }
  );

  GameLoop.registerSystem(
    "audio",
    {
      frame: () => {
        const weather = WeatherSystem.getState();

        AudioBus.setRain(weather.isRaining ? 1 : 0);
      }
    },
    { priority: 400, frameWhenPaused: true }
  );

  GameLoop.registerSystem(
    "renderer",
    {
      frame: () => Renderer.frame(),
      render: () => Renderer.render()
    },
    { priority: 100, frameWhenPaused: true }
  );
}

// ============================================================
// 7. Игровые события
// ============================================================

/**
 * Подписка на события, которые связывают системы между собой.
 */
function bindGameEvents() {
  // Рождение детей в семьях при смене дня.
  EventBus.on(
    EVENTS.TIME.DAY_CHANGED,
    () => {
      FamilySystem.onDayChanged();
    },
    { priority: 90 }
  );

  // Синхронизация режима строительства с вводом.
  EventBus.on(EVENTS.BUILD.MODE_ENTERED, () => {
    InputManager.setBuildMode(true);
  });

  EventBus.on(EVENTS.BUILD.MODE_EXITED, () => {
    InputManager.setBuildMode(false);
    WorldView.setHoverTile(null, null);
  });

  // Запуск игры из стартового меню.
  EventBus.on(EVENTS.GAME.STARTED, () => {
    Boot.started = true;

    // Возвращаем камеру к центру города.
    if (CameraController.targetGoal) {
      CameraController.targetGoal.set(0, 0, 0);
    }

    CameraController.exitFirstPerson();
    CameraController.stopFollow();

    TimeManager.resume();

    UIManager.clearSelection();
    UIManager.markAllDirty();

    WorldView.rebuild();
  });

  // Звук: включение / выключение.
  EventBus.on(EVENTS.AUDIO.ENABLED, () => AudioBus.setEnabled(true));
  EventBus.on(EVENTS.AUDIO.DISABLED, () => AudioBus.setEnabled(false));

  EventBus.on(EVENTS.UI.SOUND_TOGGLE_CHANGED, (payload) => {
    AudioBus.setEnabled(Boolean(payload && payload.enabled));
  });

  // Громкость по каналам.
  EventBus.on(EVENTS.AUDIO.VOLUME_CHANGED, (payload) => {
    if (payload) {
      AudioBus.setChannelVolume(payload.channel, payload.value);
    }
  });

  // Звуковой отклик на видимые события города.
  EventBus.on(EVENTS.BUILD.OBJECT_PLACED, () => AudioBus.build());
  EventBus.on(EVENTS.BUILD.OBJECT_FAILED, () => AudioBus.denied());
  EventBus.on(EVENTS.ECONOMY.INSUFFICIENT_FUNDS, () => AudioBus.denied());

  EventBus.on(EVENTS.WORD.COMPLETED, (payload) => {
    AudioBus.word(Boolean(payload && payload.isWordOfDay));
  });

  EventBus.on(EVENTS.TRANSPORT.ACCIDENT_OCCURRED, () => AudioBus.accident());
  EventBus.on(EVENTS.DISASTER.STARTED, () => AudioBus.disaster());
  EventBus.on(EVENTS.BUILDING.REPAIRED, () => AudioBus.build());

  // Сохранение при закрытии вкладки.
  window.addEventListener("beforeunload", () => {
    if (!Boot.started) {
      return;
    }

    EventBus.emit(EVENTS.APP.BEFORE_UNLOAD, {});
    SaveManager.save({ manual: true });
  });

  // Синхронизация сложности с системой катастроф и экономикой.
  EventBus.on(EVENTS.GAME.DIFFICULTY_SELECTED, (payload) => {
    if (!payload || !payload.difficulty) {
      return;
    }

    EconomySystem.setDifficulty(payload.difficulty);
    DisasterSystem.setDifficulty(payload.difficulty);
  });
}

// ============================================================
// 8. Ввод: выбор объектов и строительство
// ============================================================

/**
 * Настройка ввода мыши и клавиатуры.
 */
function bindInput() {
  const canvas = Renderer.getCanvas();

  InputManager.attach(canvas);

  // --------------------------------------------------------
  // Разблокировка звука при первом действии пользователя.
  // --------------------------------------------------------

  const unlockAudio = () => {
    AudioBus.unlock();
    AudioBus.setEnabled(TopBar.soundEnabled);

    // Применяем сохранённые громкости из SettingsPanel,
    // если они уже инициализированы.
    if (SettingsPanel.settings && SettingsPanel.settings.volumes) {
      for (const [channel, value] of Object.entries(
        SettingsPanel.settings.volumes
      )) {
        AudioBus.setChannelVolume(channel, value);
      }
    }

    window.removeEventListener("pointerdown", unlockAudio);
    window.removeEventListener("keydown", unlockAudio);
  };

  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", unlockAudio);

  // --------------------------------------------------------
  // Наведение: призрак постройки под курсором.
  // --------------------------------------------------------

  EventBus.on(INPUT_EVENTS.POINTER_MOVE, (payload) => {
    if (!Boot.started || !payload) {
      return;
    }

    const now = performance.now();

    // Throttling, чтобы не пикировать карту каждый кадр.
    if (now - Boot.hoverTimer < 55) {
      return;
    }

    Boot.hoverTimer = now;

    const tile = WorldView.getTileFromScreen(payload.x, payload.y);

    if (!tile) {
      Boot.lastHoverTile = null;
      WorldView.setHoverTile(null, null);
      return;
    }

    if (
      Boot.lastHoverTile &&
      Boot.lastHoverTile.x === tile.x &&
      Boot.lastHoverTile.z === tile.z
    ) {
      return;
    }

    Boot.lastHoverTile = tile;

    WorldView.setHoverTile(tile.x, tile.z);
  });

  // --------------------------------------------------------
  // Щелчок: строительство или выбор объекта.
  // --------------------------------------------------------

  EventBus.on(INPUT_EVENTS.CLICK, (payload) => {
    if (!Boot.started || !payload) {
      return;
    }

    AudioBus.click();

    const hit = WorldView.pick(payload.x, payload.y);

    // В режиме строительства — ставим объект в клетку.
    if (BuildSystem.active) {
      if (hit && hit.tile) {
        BuildSystem.tryPlace(hit.tile.x, hit.tile.z);
      }

      return;
    }

    // Иначе — выбираем сущность или клетку.
    if (hit && hit.entity) {
      UIManager.setSelection({
        type: hit.entity.type,
        id: hit.entity.id,
        data: hit.tile
      });

      return;
    }

    if (hit && hit.building) {
      const isDepot =
        hit.building.type === "busDepot" ||
        hit.building.type === "seaDepot";

      UIManager.setSelection({
        type: isDepot ? "depot" : "building",
        id: hit.building.id,
        data: hit.tile
      });

      return;
    }

    if (hit && hit.tile) {
      UIManager.setSelection({
        type: "tile",
        id: `tile_${hit.tile.x}_${hit.tile.z}`,
        data: hit.tile
      });

      return;
    }

    UIManager.clearSelection();
  });
}

// ============================================================
// 9. Запуск
// ============================================================

/**
 * Основная точка входа.
 *
 * Последовательность инициализации:
 *
 * 1. Проверить, что three.min.js загружен.
 * 2. Создать WebGL-рендер и изометрическую камеру.
 * 3. Инициализировать визуализацию мира и сущностей.
 * 4. Построить все панели интерфейса.
 * 5. Зарегистрировать системы симуляции и кадра.
 * 6. Подписаться на игровые события и настроить ввод.
 * 7. Запустить стартовое меню с прогресс-баром.
 */
function boot() {
  UIManager.init();

  if (!window.THREE) {
    UIManager.setLoadingText("Не удалось загрузить three.min.js");
    UIManager.showLoadingError(
      "Библиотека three.min.js не загрузилась. Проверьте подключение к интернету " +
        "и доступность CDN, затем обновите страницу."
    );

    return;
  }

  const rendererReady = Renderer.init(CONFIG.CANVAS_ID);

  if (!rendererReady) {
    UIManager.setLoadingText("WebGL недоступен");
    UIManager.showLoadingError(
      "Браузер не смог создать WebGL-контекст. Включите аппаратное ускорение " +
        "или откройте игру в другом браузере."
    );

    return;
  }

  // Камера и визуализация.
  CameraController.init();
  WorldView.init();
  EntityView.init();

  // Панели интерфейса.
  TopBar.init();
  BuildPanel.init();
  WordPanel.init();
  InfoPanel.init();
  NewspaperPanel.init();
  CompassPanel.init();
  DictionaryPanel.init();
  ZagsPanel.init();
  GoalsPanel.init();
  SettingsPanel.init();
  HintsSystem.init();
  StartScreen.init();

  // Системы симуляции и кадра.
  registerSimulationSystems();
  registerFrameSystems();
  bindGameEvents();
  bindInput();
  NavigationController.init();

  // Синхронизация звука с верхней панелью.
  AudioBus.enabled = TopBar.soundEnabled;

  // В стартовом меню время стоит: город ещё не основан.
  TimeManager.pause();

  // Запуск игрового цикла.
  GameLoop.start();

  // Показ стартового меню.
  StartScreen.show();

  UIManager.setLoadingProgress(1);
  UIManager.setLoadingText("Готово к основанию города");

  EventBus.emit(EVENTS.APP.READY, {
    version: CONFIG.VERSION
  });

  console.info(
    `[Буквоград] Версия ${CONFIG.VERSION} · карта ${MapGrid.width}×${MapGrid.height} · ` +
      `систем в цикле: ${GameLoop.getStats().systemsCount}`
  );
}

// ------------------------------------------------------------
// 10. Обработка ошибок запуска
// ------------------------------------------------------------

try {
  boot();
} catch (error) {
  console.error("[Буквоград] Ошибка запуска:", error);

  UIManager.init();
  UIManager.setLoadingText("Ошибка запуска");
  UIManager.showLoadingError(
    `Не удалось запустить игру: ${error && error.message ? error.message : error}`
  );

  EventBus.emit(EVENTS.APP.ERROR, {
    module: "main",
    error: String(error)
  });
}