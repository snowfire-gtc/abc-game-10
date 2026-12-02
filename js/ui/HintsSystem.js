// ============================================================
// БУКВОГРАД
// Модуль 47: система подсказок
// Файл: js/ui/HintsSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import { EntityManager, ENTITY_CATEGORY } from "../entities/EntityManager.js";
import { LETTER_STATE, LETTER_LIFE_STAGE } from "../letters/Letter.js";
import BuildingRegistry, { BUILDING_STATE } from "../buildings/BuildingRegistry.js";
import PrintingSystem from "../printing/PrintingSystem.js";
import TransportSystem from "../transport/TransportSystem.js";
import Pathfinding from "../world/Pathfinding.js";
import MapGrid from "../world/MapGrid.js";

import UIManager, {
  createElement,
  clearElement,
  NOTIFICATION_TYPE
} from "./UIManager.js";

/**
 * Ключ хранения отключённых подсказок.
 */
const STORAGE_KEY = "bukvograd_hints_v1";

/**
 * Кулдаун между подсказками одного типа в секундах.
 */
const COOLDOWN_SECONDS = 45;

/**
 * Максимальное число подсказок в истории за сессию.
 */
const MAX_HISTORY = 40;

/**
 * Приоритеты подсказок.
 */
const PRIORITY = Object.freeze({
  CRITICAL: 100,
  HIGH: 80,
  MEDIUM: 60,
  LOW: 40,
  INFO: 20
});

/**
 * HintsSystem — ненавязчивые подсказки игроку.
 */
class HintsSystemClass {
  constructor() {
    this.initialized = false;
    this.enabled = true;

    this.element = null;
    this.elements = {};

    this._cooldowns = new Map();
    this._history = [];
    this._dismissed = new Set();
    this._currentHint = null;

    this._scanTimer = 0;
    this._scanInterval = 2.5;

    this._lastWordsToday = 0;
    this._noWordsTimer = 0;
    this._noWordsThreshold = 120;
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    this._loadDismissed();

    const uiRoot = UIManager.getContainer(CONFIG.UI_IDS.uiRoot);

    if (!uiRoot) {
      return false;
    }

    const element = createElement("div", {
      className: "panel",
      style: {
        right: "10px",
        bottom: "160px",
        width: "min(320px, calc(100vw - 24px))",
        zIndex: "28",
        display: "flex",
        flexDirection: "column",
        gap: "8px"
      }
    });

    uiRoot.appendChild(element);
    this.element = element;

    this._build();

    UIManager.registerPanel("hints", {
      element,
      open: true,
      render: () => this.render()
    });

    this._bindEvents();

    this.initialized = true;

    return true;
  }

  _loadDismissed() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          this._dismissed.add(id);
        }
      }
    } catch (error) {
      // Игнорируем.
    }
  }

  _persistDismissed() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify([...this._dismissed])
      );
    } catch (error) {
      // Игнорируем.
    }
  }

  _bindEvents() {
    EventBus.on(EVENTS.UI.SETTINGS_CHANGED, (payload) => {
      if (payload && typeof payload.hintsEnabled === "boolean") {
        this.setEnabled(payload.hintsEnabled);
      }
    });

    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this._cooldowns.clear();
      this._history = [];
      this._currentHint = null;
      this._noWordsTimer = 0;
    });
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  _build() {
    clearElement(this.element);

    this.elements.header = createElement("div", {
      className: "row",
      style: { justifyContent: "space-between", width: "100%" }
    }, [
      createElement("span", {
        className: "small",
        text: "💡 Подсказка"
      }),
      UIManager.createButton({
        icon: "✕",
        iconOnly: true,
        small: true,
        title: "Скрыть подсказку",
        onClick: () => this._dismissCurrent()
      })
    ]);

    this.elements.icon = createElement("span", {
      style: { fontSize: "22px" }
    });

    this.elements.title = createElement("div", {
      style: { fontWeight: "800", fontSize: "14px" }
    });

    this.elements.text = createElement("div", {
      className: "muted small",
      style: { lineHeight: "1.3" }
    });

    this.elements.actions = createElement("div", {
      className: "row",
      style: { gap: "6px", marginTop: "4px" }
    });

    this.elements.body = createElement("div", {
      className: "row",
      style: { gap: "10px", alignItems: "flex-start" }
    });

    this.elements.content = createElement("div", {
      className: "col",
      style: { flex: "1", gap: "4px" }
    });

    this.elements.body.appendChild(this.elements.icon);
    this.elements.body.appendChild(this.elements.content);

    this.elements.content.appendChild(this.elements.title);
    this.elements.content.appendChild(this.elements.text);
    this.elements.content.appendChild(this.elements.actions);

    this.element.appendChild(this.elements.header);
    this.element.appendChild(this.elements.body);

    this.element.hidden = true;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  update(deltaSeconds) {
    if (!this.initialized || !this.enabled) {
      return;
    }

    const speed = TimeManager.getEffectiveSpeed();

    if (speed <= 0) {
      return;
    }

    const simDelta = Math.max(0, deltaSeconds || 0) * speed;

    this._updateCooldowns(simDelta);
    this._updateNoWordsTimer(simDelta);

    this._scanTimer += simDelta;

    if (this._scanTimer < this._scanInterval) {
      return;
    }

    this._scanTimer = 0;

    if (this._currentHint) {
      return;
    }

    const hint = this._scanForHints();

    if (hint) {
      this._showHint(hint);
    }
  }

  _updateCooldowns(simDelta) {
    for (const [id, value] of this._cooldowns.entries()) {
      const next = value - simDelta;

      if (next <= 0) {
        this._cooldowns.delete(id);
      } else {
        this._cooldowns.set(id, next);
      }
    }
  }

  _updateNoWordsTimer(simDelta) {
    const current = PrintingSystem.orders.reduce(
      (sum, order) => sum + (order.status === "completed" ? 1 : 0),
      0
    );

    if (current > this._lastWordsToday) {
      this._noWordsTimer = 0;
    } else {
      this._noWordsTimer += simDelta;
    }

    this._lastWordsToday = current;
  }

  // ==========================================================
  // Детекторы проблем
  // ==========================================================

  _scanForHints() {
    const candidates = [
      this._checkDisasters(),
      this._checkHospital(),
      this._checkNoWords(),
      this._checkHousing(),
      this._checkRoutes(),
      this._checkZags(),
      this._checkWorkers(),
      this._checkPark(),
      this._checkCarDealer(),
      this._checkTypographyPath()
    ].filter(Boolean);

    if (!candidates.length) {
      return null;
    }

    candidates.sort((a, b) => b.priority - a.priority);

    for (const candidate of candidates) {
      if (this._dismissed.has(candidate.id)) {
        continue;
      }

      if (this._cooldowns.has(candidate.id)) {
        continue;
      }

      return candidate;
    }

    return null;
  }

  _checkDisasters() {
    const buildings = BuildingRegistry.getAllBuildings();

    for (const building of buildings) {
      if (building.state !== BUILDING_STATE.NORMAL) {
        return {
          id: `disaster:${building.id}`,
          priority: PRIORITY.CRITICAL,
          icon: "🔥",
          title: "Повреждённое здание",
          text:
            `${building.label || building.type} повреждено. ` +
            `Почините его, чтобы оно снова работало.`,
          focus: { type: "building", id: building.id }
        };
      }
    }

    return null;
  }

  _checkHospital() {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    let patients = 0;

    for (const letter of letters) {
      if (letter && letter.state === LETTER_STATE.PATIENT) {
        patients += 1;
      }
    }

    if (patients === 0) {
      return null;
    }

    const hospitals = BuildingRegistry.getBuildingsByType("hospital");

    if (hospitals.length === 0) {
      return {
        id: "hospital:missing",
        priority: PRIORITY.HIGH,
        icon: "🚑",
        title: "Нет больницы",
        text:
          `В городе ${patients} пациентов, но больницы нет. ` +
          `Постройте больницу, чтобы лечить больных.`,
        focus: null,
        action: {
          label: "Построить больницу",
          onClick: () => this._enterBuild("hospital", "Больница")
        }
      };
    }

    return null;
  }

  _checkNoWords() {
    if (this._noWordsTimer < this._noWordsThreshold) {
      return null;
    }

    const state = PrintingSystem.getPanelState();

    if (state.activeJob) {
      return null;
    }

    if (state.orders.some((order) => order.status === "completed")) {
      return null;
    }

    return {
      id: "words:idle",
      priority: PRIORITY.MEDIUM,
      icon: "📦",
      title: "Типография простаивает",
      text:
        "Примите заказ на панели сборки слова. Буквы встанут на станки, " +
        "и город получит токены. Если не собирать слова — город теряет 10% токенов в сутки.",
      focus: null
    };
  }

  _checkHousing() {
    const housing = BuildingRegistry.getHousingStats();

    if (housing.free > 0) {
      return null;
    }

    const families = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER)
      .filter((letter) => letter && !letter.isStar && !letter.familyId);

    if (families.length < 2) {
      return null;
    }

    return {
      id: "housing:full",
      priority: PRIORITY.MEDIUM,
      icon: "🏠",
      title: "Нет свободной жилплощади",
      text:
        "Все клетки жилья заняты. Семьи не смогут переехать, а дети не смогут " +
        "выйти из семьи. Постройте ещё один жилой дом.",
      focus: null,
      action: {
        label: "Построить дом",
        onClick: () => this._enterBuild("house", "Жилой дом")
      }
    };
  }

  _checkRoutes() {
    const routes = TransportSystem.getAllRoutes();

    for (const route of routes) {
      if (route.stopIds.length < 2) {
        return {
          id: `route:empty:${route.id}`,
          priority: PRIORITY.LOW,
          icon: "🚌",
          title: "Маршрут без остановок",
          text:
            `Маршрут ${route.id} имеет меньше двух остановок. ` +
            `Добавьте остановки, чтобы автобус начал возить пассажиров.`,
          focus: route.vehicleId
            ? { type: "vehicle", id: route.vehicleId }
            : null
        };
      }
    }

    return null;
  }

  _checkZags() {
    const zags = BuildingRegistry.getBuildingsByType("zags");

    if (zags.length > 0) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    let adults = 0;

    for (const letter of letters) {
      if (
        letter &&
        !letter.isStar &&
        !letter.familyId &&
        letter.getLifeStage &&
        letter.getLifeStage() === LETTER_LIFE_STAGE.ADULT
      ) {
        adults += 1;
      }
    }

    if (adults < 2) {
      return null;
    }

    return {
      id: "zags:missing",
      priority: PRIORITY.LOW,
      icon: "♥",
      title: "Нет ЗАГСа",
      text:
        `В городе ${adults} одиноких взрослых букв. Постройте ЗАГС, ` +
        `чтобы они могли создавать семьи.`,
      focus: null,
      action: {
        label: "Построить ЗАГС",
        onClick: () => this._enterBuild("zags", "ЗАГС")
      }
    };
  }

  _checkWorkers() {
    const stations = PrintingSystem.getPanelState().stations;

    if (!stations.length) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    let workers = 0;

    for (const letter of letters) {
      if (
        letter &&
        !letter.isStar &&
        letter.canWork &&
        letter.canWork()
      ) {
        workers += 1;
      }
    }

    if (workers >= stations.length) {
      return null;
    }

    return {
      id: "workers:few",
      priority: PRIORITY.MEDIUM,
      icon: "🔤",
      title: "Мало рабочих букв",
      text:
        `Типография имеет ${stations.length} станков, но рабочих букв только ${workers}. ` +
        `Дождитесь, пока дети вырастут, или основайте больше семей.`,
      focus: null
    };
  }

  _checkPark() {
    const parks = BuildingRegistry.getBuildingsByType("park");

    if (parks.length > 0) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    let adults = 0;

    for (const letter of letters) {
      if (
        letter &&
        !letter.isStar &&
        letter.getLifeStage &&
        letter.getLifeStage() === LETTER_LIFE_STAGE.ADULT
      ) {
        adults += 1;
      }
    }

    if (adults < 5) {
      return null;
    }

    return {
      id: "park:missing",
      priority: PRIORITY.LOW,
      icon: "🌳",
      title: "Нет парка",
      text:
        "Буквы хотят отдыхать в парке: это даёт +1 к настроению на 3 суток. " +
        "Постройте парк, чтобы город был счастливее.",
      focus: null,
      action: {
        label: "Построить парк",
        onClick: () => this._enterBuild("park", "Парк")
      }
    };
  }

  _checkCarDealer() {
    const dealers = BuildingRegistry.getBuildingsByType("carDealer");

    if (dealers.length > 0) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    let rich = 0;

    for (const letter of letters) {
      if (
        letter &&
        !letter.isStar &&
        !letter.hasCar &&
        letter.tokens >= CONFIG.ECONOMY.carPrice &&
        letter.getLifeStage &&
        letter.getLifeStage() === LETTER_LIFE_STAGE.ADULT
      ) {
        rich += 1;
      }
    }

    if (rich < 2) {
      return null;
    }

    return {
      id: "carDealer:missing",
      priority: PRIORITY.LOW,
      icon: "🚗",
      title: "Нет автосалона",
      text:
        `${rich} букв накопили на автомобиль, но автосалона нет. ` +
        `Постройте автосалон, чтобы буквы купили машины.`,
      focus: null,
      action: {
        label: "Построить автосалон",
        onClick: () => this._enterBuild("carDealer", "Автосалон")
      }
    };
  }

  _checkTypographyPath() {
    const stations = PrintingSystem.getPanelState().stations;

    if (!stations.length) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    for (const letter of letters) {
      if (
        !letter ||
        letter.isStar ||
        !letter.canWork ||
        !letter.canWork()
      ) {
        continue;
      }

      if (!letter.homeTarget) {
        continue;
      }

      const station = stations[0];

      if (!station) {
        continue;
      }

      const path = Pathfinding.findPedestrianPath(
        { x: letter.tileX, z: letter.tileZ },
        { x: station.x, z: station.z },
        {
          allowJaywalk: false,
          allowSwim: false,
          maxIterations: 200
        }
      );

      if (!path || path.length === 0) {
        return {
          id: "path:typography",
          priority: PRIORITY.HIGH,
          icon: "🚧",
          title: "Буква не может дойти до типографии",
          text:
            `Буква ${letter.char} не находит путь до печатного станка. ` +
            `Постройте тротуары от дома буквы до типографии.`,
          focus: { type: "letter", id: letter.id }
        };
      }

      // Проверяем только первую букву без пути.
      break;
    }

    return null;
  }

  // ==========================================================
  // Показ подсказок
  // ==========================================================

  _showHint(hint) {
    this._currentHint = hint;

    this.elements.icon.textContent = hint.icon || "💡";
    this.elements.title.textContent = hint.title;
    this.elements.text.textContent = hint.text;

    clearElement(this.elements.actions);

    if (hint.focus) {
      this.elements.actions.appendChild(
        UIManager.createButton({
          label: "Перейти",
          small: true,
          active: true,
          onClick: () => this._focusOn(hint.focus)
        })
      );
    }

    if (hint.action) {
      this.elements.actions.appendChild(
        UIManager.createButton({
          label: hint.action.label,
          small: true,
          onClick: hint.action.onClick
        })
      );
    }

    this.elements.actions.appendChild(
      UIManager.createButton({
        label: "Больше не показывать",
        small: true,
        onClick: () => this._dismissPermanently(hint.id)
      })
    );

    this.element.hidden = false;

    this._cooldowns.set(hint.id, COOLDOWN_SECONDS);

    this._history.push({
      id: hint.id,
      title: hint.title,
      time: Date.now()
    });

    while (this._history.length > MAX_HISTORY) {
      this._history.shift();
    }

    UIManager.markDirty("hints");
  }

  _dismissCurrent() {
    if (!this._currentHint) {
      this.element.hidden = true;
      return;
    }

    this._currentHint = null;

    this.element.hidden = true;

    UIManager.markDirty("hints");
  }

  _dismissPermanently(hintId) {
    this._dismissed.add(hintId);
    this._persistDismissed();

    this._dismissCurrent();

    UIManager.notify("Подсказка отключена", NOTIFICATION_TYPE.INFO, 2);
  }

  _focusOn(focus) {
    if (!focus) {
      return;
    }

    UIManager.setSelection(focus);
    this._dismissCurrent();
  }

  _enterBuild(itemId, label) {
    const BuildSystem = this._getBuildSystem();

    if (!BuildSystem) {
      return;
    }

    BuildSystem.enterBuildMode(itemId);

    this._dismissCurrent();

    UIManager.notify(
      `${label}: выберите место на карте. ESC — выход, пробел — поворот.`,
      NOTIFICATION_TYPE.INFO,
      4
    );
  }

  _getBuildSystem() {
    // Динамический импорт, чтобы избежать циклических зависимостей.
    return globalThis.BuildSystem || null;
  }

  // ==========================================================
  // Управление
  // ==========================================================

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);

    if (!this.enabled) {
      this._dismissCurrent();
    }
  }

  resetDismissed() {
    this._dismissed.clear();
    this._persistDismissed();
    this._cooldowns.clear();
    this._currentHint = null;
  }

  render() {
    if (!this.initialized) {
      return;
    }

    this.element.hidden = !this._currentHint || !this.enabled;
  }
}

/**
 * Единый экземпляр системы подсказок.
 */
export const HintsSystem = new HintsSystemClass();

export default HintsSystem;