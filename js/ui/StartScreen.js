// ============================================================
// БУКВОГРАД
// Модуль 39: стартовое меню
// Файл: js/ui/StartScreen.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import UIManager, {
  createElement,
  clearElement
} from "./UIManager.js";

import MapGrid from "../world/MapGrid.js";
import WorldGenerator from "../world/WorldGenerator.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import { EntityManager } from "../entities/EntityManager.js";

import EconomySystem from "../economy/EconomySystem.js";
import LetterSystem from "../letters/LetterSystem.js";
import RabbitSystem from "../entities/RabbitSystem.js";
import TransportSystem from "../transport/TransportSystem.js";
import DisasterSystem from "../city/DisasterSystem.js";

/**
 * Порядок трудностей в меню.
 *
 * @type {Array<string>}
 */
const DIFFICULTY_ORDER = ["sandbox", "normal", "hardcore"];

/**
 * StartScreen — стартовое меню игры.
 */
class StartScreenClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Выбранная сложность.
     *
     * @type {string}
     */
    this.difficultyId = "normal";

    /**
     * Идёт ли основание или восстановление города.
     *
     * @type {boolean}
     */
    this.busy = false;

    /**
     * Ссылки на элементы меню.
     *
     * @type {object}
     */
    this.elements = {};

    /**
     * Кнопки выбора сложности.
     *
     * @type {Map<string, HTMLElement>}
     */
    this.difficultyButtons = new Map();

    /**
     * Зарегистрированы ли базовые провайдеры сохранения.
     *
     * @private
     * @type {boolean}
     */
    this._coreProvidersRegistered = false;

    /**
     * Внешние обработчики, которые может задать bootstrap.
     *
     * @private
     * @type {object}
     */
    this._handlers = {};
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Инициализация стартового меню.
   *
   * @returns {boolean}
   */
  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const container = UIManager.getContainer(CONFIG.UI_IDS.loadingScreen);

    if (!container) {
      console.warn("[StartScreen] Контейнер стартового экрана не найден.");
      return false;
    }

    this._registerCoreSaveProviders();
    this._build(container);

    this.initialized = true;

    this.refreshSaveInfo();
    this._updateDifficultyButtons();

    EventBus.emit(EVENTS.START_MENU.OPENED, {
      version: CONFIG.VERSION,
      hasSave: SaveManager.hasSave()
    });

    return true;
  }

  /**
   * Задать внешние обработчики основания и восстановления.
   *
   * Bootstrap может переопределить стандартное поведение.
   *
   * @param {{foundCity?:Function, restoreCity?:Function}} handlers
   */
  setHandlers(handlers = {}) {
    this._handlers = handlers || {};
  }

  /**
   * Регистрация базовых провайдеров сохранения.
   *
   * Порядок приоритетов важен:
   * карта → здания → сущности → время → экономика → остальные системы.
   *
   * @private
   */
  _registerCoreSaveProviders() {
    if (this._coreProvidersRegistered) {
      return;
    }

    SaveManager.registerProvider(
      "map",
      {
        serialize: () => MapGrid.serialize(),
        deserialize: (data) => MapGrid.deserialize(data)
      },
      { priority: 130 }
    );

    SaveManager.registerProvider(
      "buildings",
      {
        serialize: () => BuildingRegistry.serialize(),
        deserialize: (data) => BuildingRegistry.deserialize(data)
      },
      { priority: 125 }
    );

    SaveManager.registerProvider(
      "entities",
      {
        serialize: () => EntityManager.serialize(),
        deserialize: (data) => EntityManager.deserialize(data),
        getSummary: () => {
          const population = LetterSystem.getPopulationSummary();

          return {
            residents: population.active
          };
        }
      },
      { priority: 120 }
    );

    SaveManager.registerProvider(
      "time",
      {
        serialize: () => TimeManager.serialize(),
        deserialize: (data) => TimeManager.deserialize(data)
      },
      { priority: 115 }
    );

    this._coreProvidersRegistered = true;
  }

  // ==========================================================
  // Построение меню
  // ==========================================================

  /**
   * Построить стартовое меню.
   *
   * @private
   * @param {HTMLElement} container
   */
  _build(container) {
    clearElement(container);

    // --------------------------------------------------------
    // Логотип и название
    // --------------------------------------------------------

    const logo = createElement(
      "div",
      {
        className: "row",
        style: { gap: "14px", alignItems: "center" }
      },
      [
        this._createLogo(72),
        createElement("div", { className: "logo", text: "Буквоград" })
      ]
    );

    const subtitle = createElement("div", {
      className: "muted",
      text: "Город живого алфавита · градостроительный симулятор"
    });

    // --------------------------------------------------------
    // Состояние сохранённого города
    // --------------------------------------------------------

    this.elements.saveCard = createElement("div", {
      style: {
        background: CONFIG.COLORS.inactiveBgRgba,
        border: `1px solid ${CONFIG.COLORS.panelBorder}`,
        borderRadius: "14px",
        padding: "12px 14px",
        minWidth: "min(460px, 86vw)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.35)"
      }
    });

    // --------------------------------------------------------
    // Выбор сложности
    // --------------------------------------------------------

    this.difficultyButtons.clear();

    const difficultyRow = createElement("div", {
      className: "row",
      style: { gap: "8px", flexWrap: "wrap", justifyContent: "center" }
    });

    for (const id of DIFFICULTY_ORDER) {
      const difficulty = CONFIG.START_MENU.difficulties[id];

      if (!difficulty) {
        continue;
      }

      const button = UIManager.createButton({
        label: difficulty.label,
        title: difficulty.description,
        onClick: () => this.selectDifficulty(id)
      });

      UIManager.attachTooltip(button, difficulty.description);

      this.difficultyButtons.set(id, button);
      difficultyRow.appendChild(button);
    }

    this.elements.difficultyHint = createElement("div", {
      className: "muted small",
      text: ""
    });

    const difficultyBlock = createElement(
      "div",
      {
        className: "col",
        style: { alignItems: "center", gap: "6px" }
      },
      [
        createElement("div", { className: "small muted", text: "Сложность" }),
        difficultyRow,
        this.elements.difficultyHint
      ]
    );

    // --------------------------------------------------------
    // Кнопки действий
    // --------------------------------------------------------

    this.elements.foundButton = UIManager.createButton({
      label: CONFIG.START_MENU.buttons.foundCity,
      active: true,
      onClick: () => this.foundCity()
    });

    this.elements.restoreButton = UIManager.createButton({
      label: CONFIG.START_MENU.buttons.restoreCity,
      onClick: () => this.restoreCity()
    });

    const actions = createElement(
      "div",
      {
        className: "row",
        style: { gap: "10px", flexWrap: "wrap", justifyContent: "center" }
      },
      [this.elements.foundButton, this.elements.restoreButton]
    );

    // --------------------------------------------------------
    // Прогресс загрузки
    // --------------------------------------------------------

    this.elements.progressText = createElement("div", {
      className: "loading-text",
      text: "Выберите сложность и основать город"
    });

    this.elements.progressFill = createElement("div", {
      className: "loading-fill"
    });

    const progressBar = createElement("div", { className: "loading-bar" }, [
      this.elements.progressFill
    ]);

    this.elements.error = createElement("div", {
      className: "loading-error",
      text: ""
    });

    this.elements.error.hidden = true;

    // --------------------------------------------------------
    // Версия
    // --------------------------------------------------------

    const version = createElement("div", {
      className: "muted small",
      text: `Версия ${CONFIG.VERSION}`
    });

    container.appendChild(logo);
    container.appendChild(subtitle);
    container.appendChild(this.elements.saveCard);
    container.appendChild(difficultyBlock);
    container.appendChild(actions);
    container.appendChild(progressBar);
    container.appendChild(this.elements.progressText);
    container.appendChild(this.elements.error);
    container.appendChild(version);

    // Переназначаем ссылки UIManager на новые узлы прогресса,
    // чтобы setLoadingProgress работал с актуальным прогресс-баром.
    UIManager.containers.loadingText = this.elements.progressText;
    UIManager.containers.loadingFill = this.elements.progressFill;
    UIManager.containers.loadingError = this.elements.error;
  }

  /**
   * Создать логотип: буквы АБ внутри шестиугольника.
   *
   * @private
   * @param {number} size
   * @returns {SVGElement}
   */
  _createLogo(size) {
    const ns = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 64 64");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("aria-label", "Буквоград");

    const defs = document.createElementNS(ns, "defs");

    const gradient = document.createElementNS(ns, "linearGradient");
    gradient.setAttribute("id", "bukvogradStartLogoFill");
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

    const hexagon = document.createElementNS(ns, "polygon");
    hexagon.setAttribute(
      "points",
      "32,3 57,17.5 57,46.5 32,61 7,46.5 7,17.5"
    );
    hexagon.setAttribute("fill", "url(#bukvogradStartLogoFill)");
    hexagon.setAttribute("stroke", "#2c3a66");
    hexagon.setAttribute("stroke-width", "2");
    svg.appendChild(hexagon);

    // Общая грань: правая наклонная палка "А" и левая вертикальная "Б".
    const sharedEdge = document.createElementNS(ns, "path");
    sharedEdge.setAttribute("d", "M30 17 L34 47");
    sharedEdge.setAttribute("stroke", "#000000");
    sharedEdge.setAttribute("stroke-width", "4");
    sharedEdge.setAttribute("stroke-linecap", "round");
    sharedEdge.setAttribute("fill", "none");
    svg.appendChild(sharedEdge);

    const letterA = document.createElementNS(ns, "path");
    letterA.setAttribute("d", "M30 17 L18 47 M22.5 36 L32 36");
    letterA.setAttribute("stroke", "#000000");
    letterA.setAttribute("stroke-width", "4");
    letterA.setAttribute("stroke-linecap", "round");
    letterA.setAttribute("fill", "none");
    svg.appendChild(letterA);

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
  // Состояние сохранения
  // ==========================================================

  /**
   * Обновить карточку сохранённого города.
   */
  refreshSaveInfo() {
    if (!this.elements.saveCard) {
      return;
    }

    clearElement(this.elements.saveCard);

    const info = SaveManager.getSaveInfo();

    if (!info) {
      this.elements.saveCard.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Сохранённый город не найден. Основать новый город?"
        })
      );

      this.elements.restoreButton.disabled = true;

      return;
    }

    const summary = info.summary || {};

    const residents = Number.isFinite(summary.residents)
      ? summary.residents
      : 0;

    const words = Number.isFinite(summary.wordsTotal)
      ? summary.wordsTotal
      : 0;

    const tokensText = summary.tokensInfinite
      ? "∞"
      : UIManager.formatTokens(summary.tokens || 0);

    const title = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("strong", { text: "Сохранённый город" }),
        UIManager.createBadge(`v${info.version || CONFIG.VERSION}`, true)
      ]
    );

    const rows = UIManager.createDataBlock([
      { label: "Жителей", value: UIManager.formatNumber(residents) },
      { label: "Слов собрано", value: UIManager.formatNumber(words) },
      { label: "Токенов", value: `${tokensText}₮` }
    ]);

    this.elements.saveCard.appendChild(title);
    this.elements.saveCard.appendChild(rows);

    if (info.savedAt) {
      const date = new Date(info.savedAt);

      if (!Number.isNaN(date.getTime())) {
        this.elements.saveCard.appendChild(
          createElement("div", {
            className: "muted small",
            text: `Сохранено: ${date.toLocaleString("ru-RU")}`
          })
        );
      }
    }

    this.elements.restoreButton.disabled = this.busy;
  }

  // ==========================================================
  // Сложность
  // ==========================================================

  /**
   * Выбрать сложность.
   *
   * @param {string} difficultyId
   */
  selectDifficulty(difficultyId) {
    if (this.busy) {
      return;
    }

    if (!CONFIG.START_MENU.difficulties[difficultyId]) {
      return;
    }

    this.difficultyId = difficultyId;

    this._updateDifficultyButtons();

    EventBus.emit(EVENTS.START_MENU.DIFFICULTY_CHANGED, {
      difficulty: difficultyId
    });

    EventBus.emit(EVENTS.GAME.DIFFICULTY_SELECTED, {
      difficulty: difficultyId
    });
  }

  /**
   * Обновить кнопки сложности.
   *
   * @private
   */
  _updateDifficultyButtons() {
    for (const [id, button] of this.difficultyButtons.entries()) {
      UIManager.setActive(button, id === this.difficultyId);
    }

    const difficulty = CONFIG.START_MENU.difficulties[this.difficultyId];

    this.elements.difficultyHint.textContent = difficulty
      ? difficulty.description
      : "";
  }

  // ==========================================================
  // Показ и скрытие меню
  // ==========================================================

  /**
   * Показать стартовое меню.
   */
   /**
   * Показать стартовое меню.
   */
  show() {
    UIManager.showLoading();

    this.busy = false;

    // Безопасно управляем состоянием кнопок.
    if (this.elements.foundButton) {
      this.elements.foundButton.disabled = false;
    }

    if (this.elements.restoreButton) {
      this.elements.restoreButton.disabled = !SaveManager.hasSave();
    }

    if (this.elements.error) {
      this.elements.error.hidden = true;
    }

    for (const button of this.difficultyButtons.values()) {
      if (button) {
        button.disabled = false;
      }
    }

    UIManager.setLoadingProgress(0);
    UIManager.setLoadingText("Выберите сложность и основать город");

    this.refreshSaveInfo();
    this._updateDifficultyButtons();

    EventBus.emit(EVENTS.START_MENU.OPENED, {
      version: CONFIG.VERSION,
      hasSave: SaveManager.hasSave()
    });
  }

  /**
   * Скрыть стартовое меню и показать интерфейс города.
   */
  hide() {
    UIManager.showUI();

    EventBus.emit(EVENTS.START_MENU.CLOSED, {});
  }

  // ==========================================================
  // Основание города
  // ==========================================================

  /**
   * Основать новый город.
   */
  foundCity() {
    if (this.busy) {
      return;
    }

    EventBus.emit(EVENTS.START_MENU.FOUND_CITY_CLICKED, {
      difficulty: this.difficultyId
    });

    if (typeof this._handlers.foundCity === "function") {
      this._handlers.foundCity(this.difficultyId);
      return;
    }

    this._runSequence(
      [
        {
          label: "Подготовка города…",
          action: () => {
            EventBus.emit(EVENTS.GAME.RESET_REQUESTED, {
              difficulty: this.difficultyId
            });

            EconomySystem.resetForNewGame(this.difficultyId);
            DisasterSystem.setDifficulty(this.difficultyId);
          }
        },
        {
          label: "Генерация карты, реки и кварталов…",
          action: () => {
            TimeManager.reset();
            WorldGenerator.generate();
          }
        },
        {
          label: "Проверка входов, станков и маршрутов…",
          action: () => {
            const routes = TransportSystem.getAllRoutes();
            const rabbits = RabbitSystem.getActiveRabbits();

            console.info(
              `[StartScreen] Город основан: маршрутов ${routes.length}, ` +
                `кроликов ${rabbits.length}`
            );
          }
        },
        {
          label: "Запуск симуляции…",
          action: () => {
            SaveManager.save({ manual: true });

            EventBus.emit(EVENTS.GAME.NEW_CITY_FOUNDED, {
              difficulty: this.difficultyId
            });

            EventBus.emit(EVENTS.GAME.STARTED, {
              difficulty: this.difficultyId,
              restored: false
            });
          }
        }
      ],
      () => {
        this.hide();

        UIManager.notify(
          `Буквоград основан · сложность: ` +
            `${CONFIG.START_MENU.difficulties[this.difficultyId].label}`,
          "success",
          4
        );
      }
    );
  }

  // ==========================================================
  // Восстановление города
  // ==========================================================

  /**
   * Восстановить сохранённый город.
   */
  restoreCity() {
    if (this.busy) {
      return;
    }

    if (!SaveManager.hasSave()) {
      UIManager.notify("Сохранение не найдено", "warning", 3);
      this.refreshSaveInfo();
      return;
    }

    EventBus.emit(EVENTS.START_MENU.RESTORE_CITY_CLICKED, {});

    if (typeof this._handlers.restoreCity === "function") {
      this._handlers.restoreCity();
      return;
    }

    let loaded = false;

    this._runSequence(
      [
        {
          label: "Чтение сохранения…",
          action: () => {
            this._registerCoreSaveProviders();
          }
        },
        {
          label: "Восстановление карты, зданий и жителей…",
          action: () => {
            loaded = SaveManager.load();

            if (!loaded) {
              throw new Error("Не удалось прочитать сохранение");
            }
          }
        },
        {
          label: "Запуск симуляции…",
          action: () => {
            const population = LetterSystem.getPopulationSummary();
            const routes = TransportSystem.getAllRoutes();

            EventBus.emit(EVENTS.GAME.CITY_RESTORED, {
              residents: population.active,
              routes: routes.length
            });

            EventBus.emit(EVENTS.GAME.STARTED, {
              difficulty: this.difficultyId,
              restored: true
            });
          }
        }
      ],
      () => {
        this.hide();

        const population = LetterSystem.getPopulationSummary();

        UIManager.notify(
          `Город восстановлен: жителей ${population.active}`,
          "success",
          4
        );
      }
    );
  }

  // ==========================================================
  // Последовательность с прогрессом
  // ==========================================================

  /**
   * Выполнить последовательность шагов с прогресс-баром.
   *
   * @private
   * @param {Array<{label:string, action:Function}>} steps
   * @param {Function} onComplete
   */
  _runSequence(steps, onComplete) {
    this.busy = true;

    if (this.elements.foundButton) {
      this.elements.foundButton.disabled = true;
    }

    if (this.elements.restoreButton) {
      this.elements.restoreButton.disabled = true;
    }

    if (this.elements.error) {
      this.elements.error.hidden = true;
    }

    for (const button of this.difficultyButtons.values()) {
      if (button) {
        button.disabled = true;
      }
    }

    let index = 0;

    const finish = () => {
      this.busy = false;

      if (this.elements.foundButton) {
        this.elements.foundButton.disabled = false;
      }

      for (const button of this.difficultyButtons.values()) {
        if (button) {
          button.disabled = false;
        }
      }

      this.refreshSaveInfo();

      if (typeof onComplete === "function") {
        onComplete();
      }
    };

    const fail = (error) => {
      this.busy = false;

      if (this.elements.foundButton) {
        this.elements.foundButton.disabled = false;
      }

      if (this.elements.restoreButton) {
        this.elements.restoreButton.disabled = !SaveManager.hasSave();
      }

      for (const button of this.difficultyButtons.values()) {
        if (button) {
          button.disabled = false;
        }
      }

      UIManager.showLoadingError(
        `Ошибка: ${error && error.message ? error.message : error}`
      );

      UIManager.setLoadingText("Не удалось запустить город");

      EventBus.emit(EVENTS.APP.ERROR, {
        module: "StartScreen",
        error: String(error)
      });
    };

    const runNext = () => {
      if (index >= steps.length) {
        UIManager.setLoadingProgress(1);
        finish();
        return;
      }

      const step = steps[index];

      UIManager.setLoadingText(step.label);
      UIManager.setLoadingProgress(index / steps.length);

      EventBus.emit(EVENTS.START_MENU.PROGRESS_UPDATED, {
        step: index,
        total: steps.length,
        label: step.label
      });

      window.setTimeout(() => {
        try {
          step.action();
        } catch (error) {
          console.error("[StartScreen] Ошибка шага запуска:", error);
          fail(error);
          return;
        }

        index += 1;

        UIManager.setLoadingProgress(index / steps.length);

        window.setTimeout(runNext, 60);
      }, 40);
    };

    runNext();
  }

    const fail = (error) => {
      this.busy = false;

      this.elements.foundButton.disabled = false;
      this.elements.restoreButton.disabled = !SaveManager.hasSave();

      for (const button of this.difficultyButtons.values()) {
        button.disabled = false;
      }

      UIManager.showLoadingError(
        `Ошибка: ${error && error.message ? error.message : error}`
      );

      UIManager.setLoadingText("Не удалось запустить город");

      EventBus.emit(EVENTS.APP.ERROR, {
        module: "StartScreen",
        error: String(error)
      });
    };

    const runNext = () => {
      if (index >= steps.length) {
        UIManager.setLoadingProgress(1);
        finish();
        return;
      }

      const step = steps[index];

      UIManager.setLoadingText(step.label);
      UIManager.setLoadingProgress(index / steps.length);

      EventBus.emit(EVENTS.START_MENU.PROGRESS_UPDATED, {
        step: index,
        total: steps.length,
        label: step.label
      });

      window.setTimeout(() => {
        try {
          step.action();
        } catch (error) {
          console.error("[StartScreen] Ошибка шага запуска:", error);
          fail(error);
          return;
        }

        index += 1;

        UIManager.setLoadingProgress(index / steps.length);

        window.setTimeout(runNext, 60);
      }, 40);
    };

    runNext();
  }
}

/**
 * Единый экземпляр стартового меню.
 */
export const StartScreen = new StartScreenClass();

export default StartScreen;