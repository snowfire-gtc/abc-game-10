// ============================================================
// БУКВОГРАД
// Модуль 33: верхняя панель
// Файл: js/ui/TopBar.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL,
  NOTIFICATION_TYPE
} from "./UIManager.js";

import EconomySystem from "../economy/EconomySystem.js";
import FamilySystem from "../families/FamilySystem.js";
import WeatherSystem from "../world/WeatherSystem.js";
import WorldGenerator from "../world/WorldGenerator.js";
import Renderer from "../render/Renderer.js";

/**
 * Ключ локального хранения состояния звука.
 *
 * @type {string}
 */
const SOUND_STORAGE_KEY = "bukvograd_sound_enabled";

/**
 * TopBar — верхняя панель игры.
 *
 * Панель строится один раз,
 * а затем только обновляет динамические значения,
 * чтобы не пересоздавать DOM каждый кадр.
 */
class TopBarClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Включён ли звук.
     *
     * @type {boolean}
     */
    this.soundEnabled = true;

    /**
     * Текущая сложность.
     *
     * @type {string}
     */
    this.difficultyId = "normal";

    /**
     * Ссылки на элементы интерфейса.
     *
     * @type {object}
     */
    this.elements = {};

    /**
     * Кнопки скорости.
     *
     * @type {Array<{speed:number, button:HTMLElement}>}
     */
    this.speedButtons = [];
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Инициализация верхней панели.
   *
   * @returns {boolean}
   */
  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const container = UIManager.getContainer(CONFIG.UI_IDS.topPanel);

    if (!container) {
      console.warn("[TopBar] Контейнер верхней панели не найден.");
      return false;
    }

    this._loadSoundState();
    this._build(container);
    this._bindEvents();

    UIManager.registerPanel(UI_PANEL.TOP, {
      element: container,
      open: true,
      render: () => this.render()
    });

    this.initialized = true;

    this.render();

    return true;
  }

  /**
   * Загрузить состояние звука.
   *
   * @private
   */
  _loadSoundState() {
    try {
      const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);

      if (raw !== null) {
        this.soundEnabled = raw === "1";
      }
    } catch (error) {
      this.soundEnabled = true;
    }
  }

  /**
   * Сохранить состояние звука.
   *
   * @private
   */
  _saveSoundState() {
    try {
      window.localStorage.setItem(
        SOUND_STORAGE_KEY,
        this.soundEnabled ? "1" : "0"
      );
    } catch (error) {
      // Игнорируем недоступность localStorage.
    }
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    // Клавиша "ввод" — быстрая пауза/продолжение.
    EventBus.on(INPUT_EVENTS.PAUSE_TOGGLE_REQUESTED, () => {
      TimeManager.togglePause();
    });

    EventBus.on(EVENTS.TIME.SPEED_CHANGED, () => {
      UIManager.markDirty(UI_PANEL.TOP);
    });

    EventBus.on(EVENTS.TIME.GAME_PAUSED, () => {
      UIManager.markDirty(UI_PANEL.TOP);
    });

    EventBus.on(EVENTS.TIME.GAME_RESUMED, () => {
      UIManager.markDirty(UI_PANEL.TOP);
    });

    EventBus.on(EVENTS.GAME.DIFFICULTY_SELECTED, (payload) => {
      if (payload && payload.difficulty) {
        this.difficultyId = payload.difficulty;
      }
    });
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  /**
   * Построить статическую структуру панели.
   *
   * @private
   * @param {HTMLElement} container
   */
  _build(container) {
    clearElement(container);

    // --------------------------------------------------------
    // Левая часть: логотип
    // --------------------------------------------------------

    const logo = createElement("div", { className: "top-logo" }, [
      this._createLogo(),
      createElement("span", { text: "Буквоград" })
    ]);

    const left = createElement("div", { className: "top-left" }, [logo]);

    // --------------------------------------------------------
    // Центр: ресурсы и время
    // --------------------------------------------------------

    this.elements.tokens = createElement("span", {
      className: "resource-value",
      text: "0"
    });

    this.elements.population = createElement("span", {
      className: "resource-value",
      text: "0/0"
    });

    this.elements.wordsToday = createElement("span", {
      className: "resource-value",
      text: "0"
    });

    this.elements.wordsTotal = createElement("span", {
      className: "resource-value",
      text: "0"
    });

    const resourceBar = createElement("div", { className: "resource-bar" }, [
      this._createResource("₮", this.elements.tokens, "Токены игрока"),
      this._createResource("👥", this.elements.population, "Население / лимит"),
      this._createResource("📦", this.elements.wordsToday, "Слова за день"),
      this._createResource("⭐", this.elements.wordsTotal, "Слова за игру")
    ]);

    this.elements.timeLabel = createElement("span", {
      className: "time-label",
      text: "☀ 06:00, День 1"
    });

    this.elements.pauseButton = UIManager.createButton({
      icon: "❚❚",
      iconOnly: true,
      small: true,
      title: "Пауза / продолжить (Ввод)",
      onClick: () => TimeManager.togglePause()
    });

    this.speedButtons = [];

    const speedGroup = createElement("div", { className: "speed-buttons" });

    for (const speed of [1, 2, 4]) {
      const button = UIManager.createButton({
        label: `${speed}×`,
        small: true,
        title: `Скорость ${speed}×`,
        onClick: () => TimeManager.setSpeed(speed)
      });

      this.speedButtons.push({ speed, button });
      speedGroup.appendChild(button);
    }

    const timeControl = createElement("div", { className: "time-control" }, [
      this.elements.timeLabel,
      this.elements.pauseButton,
      speedGroup
    ]);

    const center = createElement("div", { className: "top-center" }, [
      resourceBar,
      createElement("div", { className: "divider" }),
      timeControl
    ]);

    // --------------------------------------------------------
    // Правая часть: быстрые меню
    // --------------------------------------------------------

    this.elements.soundButton = UIManager.createButton({
      icon: "🔊",
      iconOnly: true,
      small: true,
      onClick: () => this.toggleSound()
    });

    const newspaperButton = UIManager.createButton({
      icon: "📰",
      iconOnly: true,
      small: true,
      title: "Вестник Буквограда",
      onClick: () => UIManager.togglePanel(UI_PANEL.NEWSPAPER)
    });

    const dictionaryButton = UIManager.createButton({
      icon: "📖",
      iconOnly: true,
      small: true,
      title: "Словарь города",
      onClick: () => this._openDictionary()
    });

    const zagsButton = UIManager.createButton({
      icon: "♥",
      iconOnly: true,
      small: true,
      title: "ЗАГС",
      onClick: () => this._openZags()
    });
	
    const goalsButton = UIManager.createButton({
      icon: "🎯",
      iconOnly: true,
      small: true,
      title: "Цели и прогрессия",
      onClick: () => {
        const panel = UIManager.getPanel("goals");

        if (panel) {
          UIManager.togglePanel("goals");
          return;
        }
      }
    });

    const settingsButton = UIManager.createButton({
      icon: "⚙",
      iconOnly: true,
      small: true,
      title: "Настройки",
      onClick: () => this._openSettings()
    });

    const resetButton = UIManager.createButton({
      icon: "⟲",
      iconOnly: true,
      small: true,
      danger: true,
      title: "Сброс прогресса",
      onClick: () => this._confirmReset()
    });

    const quickMenu = createElement("div", { className: "quick-menu" }, [
      this.elements.soundButton,
      newspaperButton,
      dictionaryButton,
      zagsButton,
	  goalsButton,
      settingsButton,
      resetButton
    ]);

    const right = createElement("div", { className: "top-right" }, [quickMenu]);

    container.appendChild(left);
    container.appendChild(center);
    container.appendChild(right);

    UIManager.applySoundState(this.elements.soundButton, this.soundEnabled);
  }

  /**
   * Создать элемент ресурса.
   *
   * @private
   * @param {string} icon
   * @param {HTMLElement} valueNode
   * @param {string} title
   * @returns {HTMLElement}
   */
  _createResource(icon, valueNode, title) {
    const node = createElement("div", {
      className: "resource-item",
      title
    }, [
      createElement("span", { className: "resource-icon", text: icon }),
      valueNode
    ]);

    UIManager.attachTooltip(node, title);

    return node;
  }

  /**
   * Создать логотип: буквы АБ внутри шестиугольника.
   *
   * Буквы формируют две грани кубика:
   * правая наклонная палка "А" сливается
   * с левой вертикальной палкой "Б".
   *
   * @private
   * @returns {SVGElement}
   */
  _createLogo() {
    const ns = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 64 64");
    svg.setAttribute("width", "34");
    svg.setAttribute("height", "34");
    svg.setAttribute("aria-label", "Буквоград");

    // Градиент заливки в стиле игры.
    const defs = document.createElementNS(ns, "defs");

    const gradient = document.createElementNS(ns, "linearGradient");
    gradient.setAttribute("id", "bukvogradLogoFill");
    gradient.setAttribute("x1", "0");
    gradient.setAttribute("y1", "0");
    gradient.setAttribute("x2", "1");
    gradient.setAttribute("y2", "1");

    const stopA = document.createElementNS(ns, "stop");
    stopA.setAttribute("offset", "0%");
    stopA.setAttribute("stop-color", "#ffd34d");

    const stopB = document.createElementNS(ns, "stop");
    stopB.setAttribute("offset", "100%");
    stopB.setAttribute("stop-color", "#ffb800");

    gradient.appendChild(stopA);
    gradient.appendChild(stopB);
    defs.appendChild(gradient);
    svg.appendChild(defs);

    // Шестиугольник.
    const hexagon = document.createElementNS(ns, "polygon");
    hexagon.setAttribute(
      "points",
      "32,3 57,17.5 57,46.5 32,61 7,46.5 7,17.5"
    );
    hexagon.setAttribute("fill", "url(#bukvogradLogoFill)");
    hexagon.setAttribute("stroke", "#2c3a66");
    hexagon.setAttribute("stroke-width", "2");
    svg.appendChild(hexagon);

    // Общая грань кубика:
    // правая наклонная палка "А" и левая вертикальная палка "Б".
    const sharedEdge = document.createElementNS(ns, "path");
    sharedEdge.setAttribute("d", "M30 17 L34 47");
    sharedEdge.setAttribute("stroke", "#000000");
    sharedEdge.setAttribute("stroke-width", "4");
    sharedEdge.setAttribute("stroke-linecap", "round");
    sharedEdge.setAttribute("fill", "none");
    svg.appendChild(sharedEdge);

    // Левая палка буквы "А".
    const letterA = document.createElementNS(ns, "path");
    letterA.setAttribute("d", "M30 17 L18 47 M22.5 36 L32 36");
    letterA.setAttribute("stroke", "#000000");
    letterA.setAttribute("stroke-width", "4");
    letterA.setAttribute("stroke-linecap", "round");
    letterA.setAttribute("fill", "none");
    svg.appendChild(letterA);

    // Буква "Б": верхняя перекладина и чаша справа от общей грани.
    const letterB = document.createElementNS(ns, "path");
    letterB.setAttribute(
      "d",
      "M30 17 L46 17 M32.5 32 L41 32 Q47 32 47 39.5 Q47 47 41 47 L34 47"
    );
    letterB.setAttribute("stroke", "#000000");
    letterB.setAttribute("stroke-width", "4");
    letterB.setAttribute("stroke-linecap", "round");
    letterB.setAttribute("stroke-linejoin", "round");
    letterB.setAttribute("fill", "none");
    svg.appendChild(letterB);

    return svg;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновить динамические значения панели.
   */
  render() {
    if (!this.initialized) {
      return;
    }

    const resources = EconomySystem.getResourceSummary();

    this.elements.tokens.textContent = UIManager.formatTokens(resources.tokens);

    this.elements.population.textContent =
      `${UIManager.formatNumber(resources.population)}` +
      `/${UIManager.formatNumber(resources.housingLimit)}`;

    this.elements.wordsToday.textContent = UIManager.formatNumber(
      resources.wordsToday
    );

    this.elements.wordsTotal.textContent = UIManager.formatNumber(
      resources.wordsTotal
    );

    // Время и погода.
    const timeState = TimeManager.getState();
    const weather = WeatherSystem.getState();

    const icon = weather.isRaining ? "🌧" : timeState.phaseIcon;

    this.elements.timeLabel.textContent =
      `${icon} ${timeState.timeLabel}, ${timeState.dayLabel}`;

    this.elements.timeLabel.title =
      `${timeState.phaseLabel}. ${weather.weatherLabel}, ` +
      `${weather.temperature}°C, влажность ${weather.humidity}%`;

    // Состояния кнопок времени.
    const paused = TimeManager.isPaused();
    const speed = TimeManager.speed;

    UIManager.setActive(this.elements.pauseButton, paused);

    for (const entry of this.speedButtons) {
      UIManager.setActive(entry.button, !paused && speed === entry.speed);
    }

    UIManager.applySoundState(this.elements.soundButton, this.soundEnabled);
  }

  // ==========================================================
  // Звук
  // ==========================================================

  /**
   * Переключить звук.
   */
  toggleSound() {
    this.setSoundEnabled(!this.soundEnabled);
  }

  /**
   * Установить состояние звука.
   *
   * @param {boolean} enabled
   */
  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);

    this._saveSoundState();

    UIManager.applySoundState(this.elements.soundButton, this.soundEnabled);

    if (this.soundEnabled) {
      EventBus.emit(EVENTS.AUDIO.ENABLED, {});
    } else {
      EventBus.emit(EVENTS.AUDIO.DISABLED, {});
    }

    EventBus.emit(EVENTS.UI.SOUND_TOGGLE_CHANGED, {
      enabled: this.soundEnabled
    });
  }

  // ==========================================================
  // Быстрые меню
  // ==========================================================

  /**
   * Открыть словарь города.
   *
   * @private
   */
  _openDictionary() {
    const panel = UIManager.getPanel("dictionary");

    if (panel) {
      UIManager.togglePanel("dictionary");
      EventBus.emit(EVENTS.DICTIONARY.PANEL_OPENED, {});
      return;
    }

    const resources = EconomySystem.getResourceSummary();

    UIManager.openModal({
      title: "Словарь города",
      body: UIManager.createDataBlock([
        {
          label: "Слов собрано за игру",
          value: UIManager.formatNumber(resources.wordsTotal)
        },
        {
          label: "Слов собрано за день",
          value: UIManager.formatNumber(resources.wordsToday)
        }
      ]),
      actions: [
        {
          label: "Закрыть",
          active: true,
          onClick: () => UIManager.closeModal()
        }
      ]
    });
  }

  /**
   * Открыть панель ЗАГСа.
   *
   * @private
   */
  _openZags() {
    const panel = UIManager.getPanel("zags");

    if (panel) {
      UIManager.togglePanel("zags");
      return;
    }
	
    const state = FamilySystem.getZagsPanelState();

    const body = createElement("div", { className: "col" });

    body.appendChild(
      UIManager.createDataBlock([
        { label: "Семей зарегистрировано", value: state.families.length },
        { label: "Одиноких букв", value: state.singles.length },
        { label: "Пар в процессе", value: state.pendingMarriages.length }
      ])
    );

    body.appendChild(UIManager.createDivider());

    const familiesTitle = createElement("div", {
      className: "info-section-title",
      text: "Семьи-слоги"
    });

    body.appendChild(familiesTitle);

    if (!state.families.length) {
      body.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Пока нет ни одной семьи. Постройте ЗАГС и обеспечьте свободную жилплощадь."
        })
      );
    } else {
      const list = createElement("div", { className: "list" });

      for (const family of state.families) {
        list.appendChild(
          UIManager.createListItem({
            text:
              `${family.syllable || "—"} · ` +
              `участников: ${family.memberIds.length} · ` +
              `детей: ${family.childIds.length} · ` +
              `бюджет: ${UIManager.formatTokens(family.sharedTokens)}₮`
          })
        );
      }

      body.appendChild(list);
    }

    UIManager.openModal({
      title: "♥ ЗАГС",
      body,
      actions: [
        {
          label: "Закрыть",
          active: true,
          onClick: () => UIManager.closeModal()
        }
      ]
    });
  }

  /**
   * Открыть настройки.
   *
   * @private
   */
  _openSettings() {
    const panel = UIManager.getPanel("settings");

    if (panel) {
      UIManager.togglePanel("settings");
      EventBus.emit(EVENTS.UI.SETTINGS_OPENED, {});
      return;
    }
	
    const body = createElement("div", { className: "col" });

    // Звук.
    const soundCheckbox = createElement("input", {
      attrs: { type: "checkbox" }
    });
    soundCheckbox.checked = this.soundEnabled;
    soundCheckbox.addEventListener("change", () => {
      this.setSoundEnabled(soundCheckbox.checked);
    });

    body.appendChild(
      createElement("label", { className: "checkbox-row" }, [
        soundCheckbox,
        createElement("span", { text: "Звук" })
      ])
    );

    // Тени.
    const shadowsCheckbox = createElement("input", {
      attrs: { type: "checkbox" }
    });
    shadowsCheckbox.checked = Boolean(CONFIG.GRAPHICS.shadowsEnabled);
    shadowsCheckbox.addEventListener("change", () => {
      CONFIG.GRAPHICS.shadowsEnabled = shadowsCheckbox.checked;
      Renderer.setShadowsEnabled(shadowsCheckbox.checked);
    });

    body.appendChild(
      createElement("label", { className: "checkbox-row" }, [
        shadowsCheckbox,
        createElement("span", { text: "Динамические тени" })
      ])
    );

    // Автосохранение.
    const autosaveCheckbox = createElement("input", {
      attrs: { type: "checkbox" }
    });
    autosaveCheckbox.checked = SaveManager.autosaveEnabled;
    autosaveCheckbox.addEventListener("change", () => {
      SaveManager.setAutosaveEnabled(autosaveCheckbox.checked);
    });

    body.appendChild(
      createElement("label", { className: "checkbox-row" }, [
        autosaveCheckbox,
        createElement("span", { text: "Автосохранение при смене дня" })
      ])
    );

    body.appendChild(UIManager.createDivider());

    const saveRow = createElement("div", { className: "row" }, [
      UIManager.createButton({
        label: "Сохранить город",
        small: true,
        onClick: () => {
          const saved = SaveManager.save({ manual: true });

          UIManager.notify(
            saved ? "Город сохранён" : "Не удалось сохранить город",
            saved ? NOTIFICATION_TYPE.SUCCESS : NOTIFICATION_TYPE.DANGER
          );
        }
      }),
      UIManager.createButton({
        label: "Загрузить город",
        small: true,
        onClick: () => {
          const loaded = SaveManager.load();

          UIManager.notify(
            loaded ? "Город загружен" : "Сохранение не найдено",
            loaded ? NOTIFICATION_TYPE.SUCCESS : NOTIFICATION_TYPE.WARNING
          );
        }
      })
    ]);

    body.appendChild(saveRow);

    body.appendChild(
      createElement("div", {
        className: "muted small",
        text: `Версия ${CONFIG.VERSION}`
      })
    );

    UIManager.openModal({
      title: "⚙ Настройки",
      body,
      actions: [
        {
          label: "Закрыть",
          active: true,
          onClick: () => UIManager.closeModal()
        }
      ]
    });

    EventBus.emit(EVENTS.UI.SETTINGS_OPENED, {});
  }

  /**
   * Подтверждение сброса прогресса.
   *
   * @private
   */
  _confirmReset() {
    EventBus.emit(EVENTS.UI.RESET_CONFIRMATION_OPENED, {});

    UIManager.confirm({
      title: "⟲ Сброс прогресса",
      message:
        "Текущий город и сохранение будут удалены. Основать новый город?",
      confirmLabel: "Сбросить",
      cancelLabel: "Отмена",
      danger: true,
      onConfirm: () => {
        EventBus.emit(EVENTS.UI.RESET_CONFIRMED, {});
        this._performReset();
      }
    });
  }

  /**
   * Выполнить сброс и основать новый город.
   *
   * @private
   */
  _performReset() {
    EventBus.emit(EVENTS.GAME.RESET_REQUESTED, {
      difficulty: this.difficultyId
    });

    SaveManager.clearSave();

    TimeManager.reset();

    WorldGenerator.generate();

    EventBus.emit(EVENTS.GAME.RESET_COMPLETED, {});

    UIManager.notify("Новый город основан", NOTIFICATION_TYPE.SUCCESS);

    this.render();
  }
}

/**
 * Единый экземпляр верхней панели.
 */
export const TopBar = new TopBarClass();

export default TopBar;