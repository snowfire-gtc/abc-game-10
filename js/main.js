// ============================================================
// БУКВОГРАД
// Модуль 42: сборка проекта и запуск игры
// Файл: js/main.js
// ============================================================

import CONFIG from "./config.js";
import { EventBus } from "./core/EventBus.js";
import EVENTS from "./core/EventNames.js";
import TimeManager from "./core/TimeManager.js";
import GameLoop from "./core/GameLoop.js";
import SaveManager from "./core/SaveManager.js";
import InputManager, { INPUT_EVENTS } from "./core/InputManager.js";

import Renderer from "./render/Renderer.js";
import CameraController from "./render/CameraController.js";

import MapGrid from "./world/MapGrid.js";
import WorldGenerator from "./world/WorldGenerator.js";
import BuildingRegistry from "./buildings/BuildingRegistry.js";

import { EntityManager } from "./entities/EntityManager.js";
import LetterSystem from "./letters/LetterSystem.js";
import LetterBrain from "./letters/LetterBrain.js";
import RabbitSystem from "./entities/RabbitSystem.js";
import FamilySystem from "./families/FamilySystem.js";

import BuildSystem from "./buildings/BuildSystem.js";
import EconomySystem from "./economy/EconomySystem.js";
import PrintingSystem from "./printing/PrintingSystem.js";

import TransportSystem from "./transport/TransportSystem.js";
import TrafficSystem from "./transport/TrafficSystem.js";

import WeatherSystem from "./world/WeatherSystem.js";
import CelestialSystem from "./world/CelestialSystem.js";

import HealthSystem from "./city/HealthSystem.js";
import DisasterSystem from "./city/DisasterSystem.js";

import WorldView from "./render/WorldView.js";
import EntityView from "./render/EntityView.js";

import UIManager, { NOTIFICATION_TYPE } from "./ui/UIManager.js";
import TopBar from "./ui/TopBar.js";
import BuildPanel from "./ui/BuildPanel.js";
import WordPanel from "./ui/WordPanel.js";
import InfoPanel from "./ui/InfoPanel.js";
import NewspaperPanel from "./ui/NewspaperPanel.js";
import CompassPanel from "./ui/CompassPanel.js";
import StartScreen from "./ui/StartScreen.js";

import SettingsPanel from "./ui/SettingsPanel.js";
import ZagsPanel from "./ui/ZagsPanel.js";
import HintsSystem from "./ui/HintsSystem.js";

globalThis.BuildSystem = BuildSystem;

// ============================================================
// 1. Звуковой слой города
// ============================================================

/**
 * Процедурный звук на WebAudio.
 *
 * Все звуки привязаны к видимым событиям:
 * стройка, печать слова, ДТП, катастрофа, дождь, гул города.
 */
const AudioBus = {
  context: null,
  master: null,
  noiseBuffer: null,
  rainSource: null,
  rainGain: null,
  humGain: null,
  enabled: true,
  unlocked: false,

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

    this.master = this.context.createGain();
    this.master.gain.value = this.enabled ? 0.5 : 0;

    this.channels = {
      ambience: this.context.createGain(),
      sfx: this.context.createGain(),
      ui: this.context.createGain()
    };

    for (const gain of Object.values(this.channels)) {
      gain.gain.value = 0.8;
      gain.connect(this.master);
    }

    // Буфер шума для дождя и ударных эффектов.
    const length = this.context.sampleRate * 2;
    this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);

    const data = this.noiseBuffer.getChannelData(0);

    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    this._startAmbience();

    this.unlocked = true;
  },

  _startAmbience() {
    const ctx = this.context;

    // Дождь: отфильтрованный шум.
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
    const hum = ctx.createOscillator();
    hum.type = "sine";
    hum.frequency.value = 62;

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.035;

    hum.connect(this.humGain);
    this.humGain.connect(this.channels.ambience);
    hum.start();
  },

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);

    if (!this.unlocked) {
      return;
    }

    const now = this.context.currentTime;

    this.master.gain.cancelScheduledValues(now);
    this.master.gain.linearRampToValueAtTime(this.enabled ? this.masterVolume ?? 0.5 : 0, now + 0.18);
  },

  setRain(intensity) {
    if (!this.unlocked) {
      return;
    }

    const now = this.context.currentTime;
    const target = Math.max(0, Math.min(0.16, intensity * 0.16));

    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.linearRampToValueAtTime(target, now + 1.2);
  },

  tone(frequency, duration, type = "triangle", gain = 0.16, delay = 0) {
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

    osc.connect(env);
    env.connect(type === "triangle" && duration <= 0.08 ? this.channels.ui : this.channels.sfx);

    osc.start(start);
    osc.stop(start + duration + 0.03);
  },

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
    env.connect(this.channels.sfx);.

    source.start(start);
    source.stop(start + duration + 0.02);
  },
  
  setChannelVolume(channel, value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));

    if (channel === "master") {
      this.masterVolume = v;

      if (this.unlocked) {
        this.master.gain.value = this.enabled ? v : 0;
      }

      return;
    }

    if (this.unlocked && this.channels[channel]) {
      this.channels[channel].gain.value = v;
    }
  },

  click() {
    this.tone(680, 0.06, "triangle", 0.07);
  },

  build() {
    this.tone(240, 0.12, "sine", 0.16);
    this.tone(120, 0.22, "sine", 0.14, 0.05);
    this.burst(0.16, 1200, 0.08);
  },

  word(isWordOfDay) {
    const notes = isWordOfDay
      ? [523, 659, 784, 1046]
      : [523, 659, 784];

    notes.forEach((note, index) => {
      this.tone(note, 0.22, "triangle", 0.13, index * 0.075);
    });
  },

  accident() {
    this.tone(180, 0.3, "sawtooth", 0.14);
    this.burst(0.35, 700, 0.16);
  },

  disaster() {
    this.tone(70, 0.9, "sawtooth", 0.16);
    this.burst(0.9, 500, 0.18);
  },

  denied() {
    this.tone(220, 0.12, "square", 0.08);
    this.tone(165, 0.16, "square", 0.08, 0.09);
  }
};

// ============================================================
// 2. Состояние запуска
// ============================================================

const Boot = {
  started: false,
  hoverTimer: 0,
  lastHoverTile: null
};

// Экономика доступна глобально для модуля печати.
globalThis.EconomySystem = EconomySystem;

// ============================================================
// 3. Контекст симуляции
// ============================================================

/**
 * Система контекста: обогащает общий контекст кадра
 * игровым временем и погодой до работы остальных систем.
 */
const ContextSystem = {
  update(stepSeconds, context) {
    context.gameDeltaSeconds =
      stepSeconds * TimeManager.gameSecondsPerRealSecond;

    context.weather = WeatherSystem.getWeatherContext();
  }
};

// ============================================================
// 4. Регистрация систем
// ============================================================

function registerSimulationSystems() {
  GameLoop.registerSystem("context", ContextSystem, {
    priority: 1000,
    updateWhenPaused: true
  });

  GameLoop.registerSystem("weather", WeatherSystem, { priority: 900 });
  GameLoop.registerSystem("celestial", CelestialSystem, {
    priority: 880,
    updateWhenPaused: true
  });

  // Дорожные правила должны applied до движения транспорта.
  GameLoop.registerSystem("traffic", TrafficSystem, { priority: 850 });

  GameLoop.registerSystem("letterBrain", LetterBrain, { priority: 800 });
  GameLoop.registerSystem("printing", PrintingSystem, { priority: 780 });
  GameLoop.registerSystem("families", FamilySystem, { priority: 760 });
  GameLoop.registerSystem("transport", TransportSystem, { priority: 740 });

  GameLoop.registerSystem("entities", EntityManager, { priority: 700 });

  GameLoop.registerSystem("health", HealthSystem, { priority: 650 });
  GameLoop.registerSystem("disasters", DisasterSystem, { priority: 600 });
  GameLoop.registerSystem("hints", HintsSystem, { priority: 550 });
}

function registerFrameSystems() {
  GameLoop.registerSystem("camera", {
    frame: (delta) => CameraController.frame(delta)
  }, { priority: 900, frameWhenPaused: true });

  GameLoop.registerSystem("worldView", {
    frame: (delta) => WorldView.frame(delta)
  }, { priority: 800, frameWhenPaused: true });

  GameLoop.registerSystem("entityView", {
    frame: (delta) => EntityView.frame(delta)
  }, { priority: 700, frameWhenPaused: true });

  GameLoop.registerSystem("compass", {
    frame: (delta) => CompassPanel.frame(delta)
  }, { priority: 600, frameWhenPaused: true });

  GameLoop.registerSystem("ui", {
    frame: (delta) => UIManager.update(delta)
  }, { priority: 500, frameWhenPaused: true });

  GameLoop.registerSystem("audio", {
    frame: () => {
      const weather = WeatherSystem.getState();

      AudioBus.setRain(weather.isRaining ? 1 : 0);
    }
  }, { priority: 400, frameWhenPaused: true });

  GameLoop.registerSystem("renderer", Renderer, {
    priority: 100,
    frameWhenPaused: true
  });
}

// ============================================================
// 5. Ежедневные и служебные события
// ============================================================

function bindGameEvents() {
  // Рождение детей в семьях раз в сутки.
  EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
    FamilySystem.onDayChanged();
  }, { priority: 90 });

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

  // Звук.
  EventBus.on(EVENTS.AUDIO.ENABLED, () => AudioBus.setEnabled(true));
  EventBus.on(EVENTS.AUDIO.DISABLED, () => AudioBus.setEnabled(false));

  EventBus.on(EVENTS.UI.SOUND_TOGGLE_CHANGED, (payload) => {
    AudioBus.setEnabled(Boolean(payload && payload.enabled));
  });

  // Отклик на видимые события.
  EventBus.on(EVENTS.BUILD.OBJECT_PLACED, () => AudioBus.build());
  EventBus.on(EVENTS.BUILD.OBJECT_FAILED, () => AudioBus.denied());
  EventBus.on(EVENTS.ECONOMY.INSUFFICIENT_FUNDS, () => AudioBus.denied());

  EventBus.on(EVENTS.WORD.COMPLETED, (payload) => {
    AudioBus.word(Boolean(payload && payload.isWordOfDay));
  });

  EventBus.on(EVENTS.TRANSPORT.ACCIDENT_OCCURRED, () => AudioBus.accident());
  EventBus.on(EVENTS.DISASTER.STARTED, () => AudioBus.disaster());

  EventBus.on(EVENTS.BUILDING.REPAIRED, () => AudioBus.build());
  
  EventBus.on(EVENTS.AUDIO.VOLUME_CHANGED, (payload) => {
    if (payload) {
      AudioBus.setChannelVolume(payload.channel, payload.value);
    }
  });

  // Сохранение при закрытии страницы.
  window.addEventListener("beforeunload", () => {
    if (!Boot.started) {
      return;
    }

    EventBus.emit(EVENTS.APP.BEFORE_UNLOAD, {});
    SaveManager.save({ manual: true });
  });
}

// ============================================================
// 6. Ввод: выбор и строительство
// ============================================================

function bindInput() {
  const canvas = Renderer.getCanvas();

  InputManager.attach(canvas);

  // Разблокировка звука первым действием пользователя.
  const unlockAudio = () => {
    AudioBus.unlock();
    AudioBus.setEnabled(TopBar.soundEnabled);

    window.removeEventListener("pointerdown", unlockAudio);
    window.removeEventListener("keydown", unlockAudio);
  };

  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", unlockAudio);

  // Наведение: призрак постройки.
  EventBus.on(INPUT_EVENTS.POINTER_MOVE, (payload) => {
    if (!Boot.started || !payload) {
      return;
    }

    const now = performance.now();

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

  // Щелчок: строительство или выбор объекта.
  EventBus.on(INPUT_EVENTS.CLICK, (payload) => {
    if (!Boot.started || !payload) {
      return;
    }

    AudioBus.click();

    const hit = WorldView.pick(payload.x, payload.y);

    if (BuildSystem.active) {
      if (hit && hit.tile) {
        BuildSystem.tryPlace(hit.tile.x, hit.tile.z);
      }

      return;
    }

    if (hit && hit.entity) {
      UIManager.setSelection({
        type: hit.entity.type,
        id: hit.entity.id,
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
// 7. Запуск
// ============================================================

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
  StartScreen.init();
  SettingsPanel.init();
  ZagsPanel.init();
  GoalsPanel.init();
  HintsSystem.init();

  registerSimulationSystems();
  registerFrameSystems();
  bindGameEvents();
  bindInput();

  AudioBus.enabled = TopBar.soundEnabled;

  // В меню время стоит: город ещё не основан.
  TimeManager.pause();

  GameLoop.start();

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