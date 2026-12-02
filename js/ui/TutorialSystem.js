// ============================================================
// БУКВОГРАД
// Модуль 48: интерактивное обучение
// Файл: js/ui/TutorialSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import SaveManager from "../core/SaveManager.js";

import UIManager, {
  createElement,
  NOTIFICATION_TYPE
} from "./UIManager.js";

import MapGrid, { TILE_BASE } from "../world/MapGrid.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import TransportSystem from "../transport/TransportSystem.js";
import FamilySystem from "../families/FamilySystem.js";
import BuildSystem from "../buildings/BuildSystem.js";

/**
 * Ключ локального хранения прогресса обучения.
 */
const STORAGE_KEY = "bukvograd_tutorial_v1";

/**
 * Состояния шага обучения.
 */
const STEP_STATE = Object.freeze({
  PENDING: "pending",
  ACTIVE: "active",
  COMPLETED: "completed",
  SKIPPED: "skipped"
});

/**
 * Шаги обучения.
 *
 * Каждый шаг содержит:
 * - id: уникальный идентификатор;
 * - title: заголовок;
 * - description: описание шага;
 * - instruction: конкретная инструкция игроку;
 * - category: категория шага (camera, build, printing, social);
 * - requires: функция, проверяющая, можно ли показать шаг;
 * - check: функция, проверяющая, выполнен ли шаг;
 * - focus: объект или функция для подсветки и перехода.
 */
const TUTORIAL_STEPS = [
  {
    id: "camera",
    title: "Освойте камеру",
    description:
      "Управляйте видом города: перемещайте карту мышью и масштабируйте колесом.",
    instruction:
      "Зажмите левую кнопку мыши и потяните карту. Покрутите колесо, чтобы приблизить.",
    category: "camera",
    requires: () => true,
    check: () => {
      // Проверяем, что игрок хотя бы немного подвигал камеру
      // (камера сместилась от стартовой позиции).
      return false; // Реальная проверка будет в _updateCameraMovement
    },
    focus: { type: "ui", target: "gameCanvas" }
  },
  {
    id: "sidewalk",
    title: "Постройте тротуар",
    description:
      "Буквы ходят только по тротуарам, переходам и мостам. Откройте панель строительства.",
    instruction:
      "Нажмите на категорию «Дороги», выберите «Тротуар» и постройте 3 клетки рядом с типографией.",
    category: "build",
    requires: () => {
      // Показываем только после того, как игрок освоил камеру
      const camera = TUTORIAL_STEPS[0];
      return camera && camera.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      let sidewalkCount = 0;

      for (let z = 0; z < MapGrid.height; z += 1) {
        for (let x = 0; x < MapGrid.width; x += 1) {
          const tile = MapGrid.getTile(x, z);

          if (tile && tile.base === TILE_BASE.SIDEWALK) {
            sidewalkCount += 1;
          }
        }
      }

      // В стартовом мире уже есть тротуары,
      // поэтому считаем дополнительные.
      return sidewalkCount > 8;
    },
    focus: { type: "button", target: "build-category-road" }
  },
  {
    id: "road",
    title: "Проложите дорогу",
    description:
      "Транспорт движется по дорогам. Соедините типографию с жилыми домами.",
    instruction:
      "В категории «Дороги» выберите «Дорога» и постройте путь от типографии к дому.",
    category: "build",
    requires: () => {
      const sidewalk = TUTORIAL_STEPS[1];
      return sidewalk && sidewalk.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      const roads = BuildingRegistry.getAllBuildings().filter(
        (b) => b.type === "road"
      );

      // Или проверяем клетки карты
      let roadCount = 0;

      for (let z = 0; z < MapGrid.height; z += 1) {
        for (let x = 0; x < MapGrid.width; x += 1) {
          const tile = MapGrid.getTile(x, z);

          if (tile && tile.base === TILE_BASE.ROAD) {
            roadCount += 1;
          }
        }
      }

      return roadCount > 4;
    },
    focus: { type: "button", target: "build-category-road" }
  },
  {
    id: "firstWord",
    title: "Соберите первое слово",
    description:
      "Типография печатает слова. Откройте панель сборки слова и примите заказ.",
    instruction:
      "Нажмите на любой доступный заказ в нижней панели. Буквы встанут на станки и начнут печатать.",
    category: "printing",
    requires: () => {
      const road = TUTORIAL_STEPS[2];
      return road && road.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      // Проверяем через глобальный счётчик слов
      const resources = BuildingRegistry.getAllBuildings();
      const wordsCompleted =
        window._bukvogradWordsCompleted || 0;

      return wordsCompleted >= 1;
    },
    focus: { type: "panel", target: "wordPanel" }
  },
  {
    id: "zags",
    title: "Постройте ЗАГС",
    description:
      "Буквы создают семьи-слоги в ЗАГСе. Для этого нужно здание и свободная жилплощадь.",
    instruction:
      "В категории «Здания» выберите «ЗАГС» и постройте его рядом с тротуаром.",
    category: "social",
    requires: () => {
      const word = TUTORIAL_STEPS[3];
      return word && word.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      const zags = BuildingRegistry.getBuildingsByType("zags");
      return zags.length >= 1;
    },
    focus: { type: "button", target: "build-category-building" }
  },
  {
    id: "secondHouse",
    title: "Постройте второй дом",
    description:
      "Семьям нужно жильё. Постройте ещё один жилой дом, чтобы было где жить.",
    instruction:
      "В категории «Здания» выберите «Жилой дом» и постройте его рядом с тротуаром.",
    category: "social",
    requires: () => {
      const zags = TUTORIAL_STEPS[4];
      return zags && zags.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      const houses = BuildingRegistry.getBuildingsByType("house");
      return houses.length >= 3; // В стартовом мире 2 дома
    },
    focus: { type: "button", target: "build-category-building" }
  },
  {
    id: "firstFamily",
    title: "Дождитесь семьи",
    description:
      "Одинокие буквы встретятся и создадут семью-слог. Это произойдёт автоматически.",
    instruction:
      "Нажмите «⏩ 2×» для ускорения времени и наблюдайте за буквами.",
    category: "social",
    requires: () => {
      const house = TUTORIAL_STEPS[5];
      return house && house.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      const families = FamilySystem.getAllFamilies();
      return families.length >= 1;
    },
    focus: { type: "ui", target: "top-speed-controls" }
  },
  {
    id: "park",
    title: "Постройте парк",
    description:
      "Парк даёт буквам +1 к настроению на 3 суток. Это сделает город счастливее.",
    instruction:
      "В категории «Окружение» выберите «Парк» и постройте его в жилом районе.",
    category: "social",
    requires: () => {
      const family = TUTORIAL_STEPS[6];
      return family && family.state === STEP_STATE.COMPLETED;
    },
    check: () => {
      const parks = BuildingRegistry.getBuildingsByType("park");
      return parks.length >= 2; // В стартовом мире 1 парк
    },
    focus: { type: "button", target: "build-category-environment" }
  }
];

/**
 * TutorialSystem — интерактивное обучение для новых игроков.
 */
class TutorialSystemClass {
  constructor() {
    this.initialized = false;
    this.enabled = true;
    this.steps = [...TUTORIAL_STEPS];

    this.element = null;
    this.elements = {};

    this._progress = {
      completed: [],
      skipped: [],
      started: false
    };

    this._currentStepIndex = -1;
    this._checkTimer = 0;
    this._checkInterval = 1; // Проверять выполнение каждую секунду
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    this._loadProgress();
    this._applyProgressToSteps();

    const uiRoot = UIManager.getContainer(CONFIG.UI_IDS.uiRoot);

    if (!uiRoot) {
      return false;
    }

    this.element = createElement("div", {
      className: "panel tutorial-panel",
      style: {
        right: "10px",
        top: "76px",
        width: "min(340px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 200px)",
        zIndex: "29",
        display: "flex",
        flexDirection: "column",
        gap: "10px"
      }
    });

    uiRoot.appendChild(this.element);

    UIManager.registerPanel("tutorial", {
      element: this.element,
      open: false,
      render: () => this.render()
    });

    this._bindEvents();

    this.initialized = true;

    // Если обучение ещё не начато и это новая игра,
    // показываем приветствие.
    if (!this._progress.started) {
      this._showWelcome();
    } else {
      this._showNextStep();
    }

    return true;
  }

  _loadProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw);

      if (parsed && typeof parsed === "object") {
        this._progress = {
          completed: Array.isArray(parsed.completed)
            ? parsed.completed
            : [],
          skipped: Array.isArray(parsed.skipped) ? parsed.skipped : [],
          started: Boolean(parsed.started)
        };
      }
    } catch (error) {
      // Игнорируем.
    }
  }

  _saveProgress() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(this._progress)
      );
    } catch (error) {
      // Игнорируем.
    }
  }

  _applyProgressToSteps() {
    for (const step of this.steps) {
      if (this._progress.completed.includes(step.id)) {
        step.state = STEP_STATE.COMPLETED;
      } else if (this._progress.skipped.includes(step.id)) {
        step.state = STEP_STATE.SKIPPED;
      } else {
        step.state = STEP_STATE.PENDING;
      }
    }
  }

  _bindEvents() {
    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this.resetProgress();
    });

    EventBus.on(EVENTS.WORD.COMPLETED, () => {
      window._bukvogradWordsCompleted =
        (window._bukvogradWordsCompleted || 0) + 1;
    });

    EventBus.on(EVENTS.GAME.STARTED, () => {
      if (!this._progress.started) {
        this._progress.started = true;
        this._saveProgress();
        this._showWelcome();
      }
    });
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  update(deltaSeconds) {
    if (!this.initialized || !this.enabled) {
      return;
    }

    this._checkTimer += deltaSeconds;

    if (this._checkTimer < this._checkInterval) {
      return;
    }

    this._checkTimer = 0;

    const currentStep = this._getCurrentStep();

    if (!currentStep) {
      return;
    }

    if (currentStep.state !== STEP_STATE.ACTIVE) {
      return;
    }

    if (typeof currentStep.check !== "function") {
      return;
    }

    try {
      const completed = currentStep.check();

      if (completed) {
        this._completeCurrentStep();
      }
    } catch (error) {
      // Игнорируем ошибки проверки.
    }
  }

  _getCurrentStep() {
    if (this._currentStepIndex < 0) {
      return null;
    }

    return this.steps[this._currentStepIndex] || null;
  }

  _getNextStepIndex() {
    for (let i = 0; i < this.steps.length; i += 1) {
      const step = this.steps[i];

      if (
        step.state === STEP_STATE.PENDING ||
        step.state === STEP_STATE.ACTIVE
      ) {
        if (
          typeof step.requires !== "function" ||
          step.requires()
        ) {
          return i;
        }
      }
    }

    return -1;
  }

  _completeCurrentStep() {
    const current = this._getCurrentStep();

    if (!current) {
      return;
    }

    current.state = STEP_STATE.COMPLETED;

    if (!this._progress.completed.includes(current.id)) {
      this._progress.completed.push(current.id);
    }

    this._saveProgress();

    UIManager.notify(
      `✓ ${current.title}`,
      NOTIFICATION_TYPE.SUCCESS,
      3
    );

    this._showNextStep();
  }

  _showNextStep() {
    const nextIndex = this._getNextStepIndex();

    if (nextIndex === -1) {
      this._showCompletion();
      return;
    }

    this._currentStepIndex = nextIndex;
    this.steps[nextIndex].state = STEP_STATE.ACTIVE;

    UIManager.openPanel("tutorial");
    UIManager.markDirty("tutorial");

    // Подсвечиваем нужный элемент.
    this._focusOnStep(this.steps[nextIndex]);
  }

  _showWelcome() {
    UIManager.openModal({
      title: "📚 Добро пожаловать в Буквоград!",
      body: createElement("div", { className: "col" }, [
        createElement("p", {
          text:
            "Вы собираетесь стать мэром города живого алфавита. " +
            "Буквы здесь — настоящие жители: ходят на работу, создают семьи, " +
            "рожают детей и гуляют в парках."
        }),
        createElement("p", {
          text:
            "Интерактивное обучение проведёт вас через основные механики: " +
            "от управления камерой до первой семьи. Каждый шаг занимает меньше минуты."
        })
      ]),
      actions: [
        {
          label: "Пропустить",
          onClick: () => {
            UIManager.closeModal();
            this._skipAll();
          }
        },
        {
          label: "Начать обучение",
          active: true,
          onClick: () => {
            UIManager.closeModal();
            this._progress.started = true;
            this._saveProgress();
            this._showNextStep();
          }
        }
      ]
    });
  }

  _showCompletion() {
    this._currentStepIndex = -1;

    UIManager.closePanel("tutorial");

    UIManager.openModal({
      title: "🎉 Обучение завершено!",
      body: createElement("div", { className: "col" }, [
        createElement("p", {
          text:
            "Поздравляем! Вы освоили основы Буквограда. Теперь город в ваших руках."
        }),
        createElement("p", {
          text:
            "Продолжайте строить, печатать слова и растить население. " +
            "Цели и прогрессия покажут долгосрочные задачи."
        })
      ]),
      actions: [
        {
          label: "Продолжить игру",
          active: true,
          onClick: () => UIManager.closeModal()
        }
      ]
    });

    UIManager.notify(
      "🎓 Обучение завершено! Вы готовы управлять городом.",
      NOTIFICATION_TYPE.SUCCESS,
      5
    );
  }

  _focusOnStep(step) {
    if (!step || !step.focus) {
      return;
    }

    const { type, target } = step.focus;

    if (type === "button") {
      // Подсвечиваем кнопку в панели строительства.
      const button = document.querySelector(`[data-tutorial-id="${target}"]`);

      if (button) {
        button.classList.add("tutorial-highlight");

        window.setTimeout(() => {
          button.classList.remove("tutorial-highlight");
        }, 3000);
      }
    }

    if (type === "panel") {
      // Открываем нужную панель.
      UIManager.openPanel(target);
    }
  }

  // ==========================================================
  // Управление прогрессом
  // ==========================================================

  skipCurrentStep() {
    const current = this._getCurrentStep();

    if (!current) {
      return;
    }

    current.state = STEP_STATE.SKIPPED;

    if (!this._progress.skipped.includes(current.id)) {
      this._progress.skipped.push(current.id);
    }

    this._saveProgress();

    UIManager.notify(
      `Пропущено: ${current.title}`,
      NOTIFICATION_TYPE.INFO,
      2
    );

    this._showNextStep();
  }

  _skipAll() {
    for (const step of this.steps) {
      if (step.state === STEP_STATE.PENDING) {
        step.state = STEP_STATE.SKIPPED;

        if (!this._progress.skipped.includes(step.id)) {
          this._progress.skipped.push(step.id);
        }
      }
    }

    this._saveProgress();
    this._currentStepIndex = -1;

    UIManager.closePanel("tutorial");
  }

  resetProgress() {
    this._progress = {
      completed: [],
      skipped: [],
      started: false
    };

    for (const step of this.steps) {
      step.state = STEP_STATE.PENDING;
    }

    this._currentStepIndex = -1;

    this._saveProgress();
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  render() {
    if (!this.initialized || !this.element) {
      return;
    }

    const current = this._getCurrentStep();

    this.element.hidden = !current || current.state !== STEP_STATE.ACTIVE;

    if (this.element.hidden) {
      return;
    }

    this.element.innerHTML = "";

    // Заголовок.
    const header = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("span", {
          className: "small",
          text: `Шаг ${this._currentStepIndex + 1} из ${this.steps.length}`
        }),
        UIManager.createButton({
          icon: "✕",
          iconOnly: true,
          small: true,
          title: "Пропустить шаг",
          onClick: () => this.skipCurrentStep()
        })
      ]
    );

    // Прогресс-бар.
    const completedCount = this.steps.filter(
      (s) => s.state === STEP_STATE.COMPLETED
    ).length;

    const progressPercent = Math.round(
      (completedCount / this.steps.length) * 100
    );

    const progressFill = createElement("div", {
      style: {
        width: `${progressPercent}%`,
        height: "6px",
        background: CONFIG.COLORS.success,
        borderRadius: "999px",
        transition: "width 0.3s ease"
      }
    });

    const progressBar = createElement(
      "div",
      {
        style: {
          width: "100%",
          height: "6px",
          background: "rgba(255,255,255,0.08)",
          borderRadius: "999px",
          overflow: "hidden",
          marginTop: "6px"
        }
      },
      [progressFill]
    );

    // Основной контент.
    const icon = createElement("span", {
      style: { fontSize: "28px" },
      text: this._getCategoryIcon(current.category)
    });

    const content = createElement("div", {
      className: "col",
      style: { flex: "1", gap: "6px" }
    });

    content.appendChild(
      createElement("div", {
        style: { fontWeight: "800", fontSize: "15px" },
        text: current.title
      })
    );

    content.appendChild(
      createElement("div", {
        className: "muted small",
        text: current.description
      })
    );

    content.appendChild(
      createElement("div", {
        style: {
          marginTop: "8px",
          padding: "8px",
          background: "rgba(255,255,255,0.06)",
          borderLeft: `3px solid ${CONFIG.COLORS.warning}`,
          borderRadius: "4px"
        },
        text: current.instruction
      })
    );

    const body = createElement(
      "div",
      { className: "row", style: { gap: "12px" } },
      [icon, content]
    );

    // Кнопки действий.
    const actions = createElement("div", {
      className: "row",
      style: { gap: "8px", justifyContent: "flex-end" }
    });

    actions.appendChild(
      UIManager.createButton({
        label: "Пропустить",
        small: true,
        onClick: () => this.skipCurrentStep()
      })
    );

    this.element.appendChild(header);
    this.element.appendChild(progressBar);
    this.element.appendChild(UIManager.createDivider());
    this.element.appendChild(body);
    this.element.appendChild(actions);
  }

  _getCategoryIcon(category) {
    const icons = {
      camera: "🎥",
      build: "🏗️",
      printing: "📦",
      social: "👥"
    };

    return icons[category] || "📚";
  }
}

/**
 * Единый экземпляр системы обучения.
 */
export const TutorialSystem = new TutorialSystemClass();

export default TutorialSystem;