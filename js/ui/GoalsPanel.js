// ============================================================
// БУКВОГРАД
// Модуль 46: цели и прогрессия
// Файл: js/ui/GoalsPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import SaveManager from "../core/SaveManager.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

import { EntityManager } from "../entities/EntityManager.js";
import { LETTER_STATE, LETTER_LIFE_STAGE } from "../letters/Letter.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import PrintingSystem from "../printing/PrintingSystem.js";
import TransportSystem from "../transport/TransportSystem.js";
import FamilySystem from "../families/FamilySystem.js";
import EconomySystem from "../economy/EconomySystem.js";
import HealthSystem from "../city/HealthSystem.js";
import DisasterSystem from "../city/DisasterSystem.js";

import UIManager, {
  createElement,
  clearElement,
  NOTIFICATION_TYPE
} from "./UIManager.js";

/**
 * Вкладки панели целей.
 */
const TABS = Object.freeze([
  { id: "short", label: "Краткосрочные", icon: "⚡" },
  { id: "mid", label: "Среднесрочные", icon: "🎯" },
  { id: "long", label: "Долгосрочные", icon: "🏆" }
]);

/**
 * Ключ хранения выполненных целей.
 */
const STORAGE_KEY = "bukvograd_goals_v1";

/**
 * GoalsPanel — цели и прогрессия города.
 */
class GoalsPanelClass {
  constructor() {
    this.initialized = false;

    this.tab = "short";

    this.elements = {};
    this.tabButtons = new Map();

    this._signature = "";
    this._completed = new Set();
    this._notified = new Set();
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const uiRoot = UIManager.getContainer(CONFIG.UI_IDS.uiRoot);

    if (!uiRoot) {
      console.warn("[GoalsPanel] Корень интерфейса не найден.");
      return false;
    }

    this._loadCompleted();

    const element = createElement("div", {
      className: "panel",
      style: {
        left: "50%",
        transform: "translateX(-50%)",
        top: "76px",
        width: "min(640px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 210px)",
        overflow: "auto",
        zIndex: "33",
        display: "flex",
        flexDirection: "column",
        gap: "10px"
      }
    });

    uiRoot.appendChild(element);
    this.element = element;

    this._build();
    this._bindEvents();

    UIManager.registerPanel("goals", {
      element,
      open: false,
      render: () => this.render(),
      onOpen: () => {
        if (UIManager.isPanelOpen("settings")) {
          UIManager.closePanel("settings");
        }

        if (UIManager.isPanelOpen("dictionary")) {
          UIManager.closePanel("dictionary");
        }

        if (UIManager.isPanelOpen("zags")) {
          UIManager.closePanel("zags");
        }

        this._signature = "";
      }
    });

    this.initialized = true;

    return true;
  }

  _loadCompleted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          this._completed.add(id);
        }
      }
    } catch (error) {
      console.warn("[GoalsPanel] Не удалось прочитать цели:", error);
    }
  }

  _persistCompleted() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify([...this._completed])
      );
    } catch (error) {
      // Игнорируем недоступность localStorage.
    }
  }

  _bindEvents() {
    const invalidate = () => {
      this._signature = "";
      UIManager.markDirty("goals");
    };

    EventBus.on(EVENTS.WORD.COMPLETED, invalidate);
    EventBus.on(EVENTS.FAMILY.CREATED, invalidate);
    EventBus.on(EVENTS.FAMILY.CHILD_BORN, invalidate);
    EventBus.on(EVENTS.LETTER.SPAWNED, invalidate);
    EventBus.on(EVENTS.LETTER.DIED, invalidate);
    EventBus.on(EVENTS.LETTER.CAR_PURCHASED, invalidate);
    EventBus.on(EVENTS.BUILDING.PLACED, invalidate);
    EventBus.on(EVENTS.BUILDING.DAMAGED, invalidate);
    EventBus.on(EVENTS.BUILDING.REPAIRED, invalidate);
    EventBus.on(EVENTS.BUILDING.DEMOLISHED, invalidate);
    EventBus.on(EVENTS.ROUTE.CREATED, invalidate);
    EventBus.on(EVENTS.ROUTE.STOP_ADDED, invalidate);
    EventBus.on(EVENTS.ROUTE.STOP_REMOVED, invalidate);
    EventBus.on(EVENTS.TRANSPORT.BUS_PURCHASED, invalidate);
    EventBus.on(EVENTS.TRANSPORT.RIVER_TRAM_PURCHASED, invalidate);
    EventBus.on(EVENTS.TRANSPORT.PASSENGER_BOARDED, invalidate);
    EventBus.on(EVENTS.TRANSPORT.ACCIDENT_OCCURRED, invalidate);
    EventBus.on(EVENTS.HEALTH.SICK_LETTER_FOUND, invalidate);
    EventBus.on(EVENTS.HEALTH.PATIENT_RELEASED, invalidate);
    EventBus.on(EVENTS.DISASTER.STARTED, invalidate);
    EventBus.on(EVENTS.DISASTER.ENDED, invalidate);
    EventBus.on(EVENTS.TIME.DAY_CHANGED, invalidate);
    EventBus.on(EVENTS.WORLD.GENERATED, invalidate);
    EventBus.on(EVENTS.ECONOMY.TOKENS_CHANGED, invalidate);

    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (UIManager.isPanelOpen("goals") && !UIManager.isModalOpen()) {
        UIManager.closePanel("goals");
      }
    });
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  _build() {
    clearElement(this.element);

    const header = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("span", {
          className: "info-title",
          text: "🎯 Цели и прогрессия"
        }),
        UIManager.createButton({
          icon: "✕",
          iconOnly: true,
          small: true,
          title: "Закрыть панель целей",
          onClick: () => UIManager.closePanel("goals")
        })
      ]
    );

    this.elements.progress = createElement("div", { className: "col" });

    this.tabButtons.clear();

    const tabRow = createElement("div", {
      className: "row",
      style: { flexWrap: "wrap", gap: "6px" }
    });

    for (const tab of TABS) {
      const button = UIManager.createButton({
        icon: tab.icon,
        label: tab.label,
        small: true,
        active: this.tab === tab.id,
        onClick: () => this.setTab(tab.id)
      });

      this.tabButtons.set(tab.id, button);
      tabRow.appendChild(button);
    }

    this.elements.content = createElement("div", { className: "col" });

    this.element.appendChild(header);
    this.element.appendChild(this.elements.progress);
    this.element.appendChild(UIManager.createDivider());
    this.element.appendChild(tabRow);
    this.element.appendChild(this.elements.content);
  }

  setTab(tabId) {
    this.tab = tabId;

    for (const [id, button] of this.tabButtons.entries()) {
      UIManager.setActive(button, id === tabId);
    }

    this._signature = "";
    this.render();
  }

  // ==========================================================
  // Сбор данных
  // ==========================================================

  _collect() {
    const population = EntityManager.getPopulation();
    const letters = EntityManager.getEntitiesByCategory("letter");

    let adults = 0;
    let workers = 0;
    let cars = 0;
    let patients = 0;

    for (const letter of letters) {
      if (!letter || letter.isStar) {
        continue;
      }

      if (letter.getLifeStage && letter.getLifeStage() === LETTER_LIFE_STAGE.ADULT) {
        adults += 1;
      }

      if (letter.canWork && letter.canWork()) {
        workers += 1;
      }

      if (letter.hasCar) {
        cars += 1;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        patients += 1;
      }
    }

    const housing = BuildingRegistry.getHousingStats();

    const buildings = BuildingRegistry.getAllBuildings();

    const counts = {
      typography: 0,
      house: 0,
      apartment: 0,
      mall: 0,
      zags: 0,
      hospital: 0,
      kindergarten: 0,
      school: 0,
      park: 0,
      busDepot: 0,
      seaDepot: 0,
      busStop: 0,
      dock: 0
    };

    for (const building of buildings) {
      if (counts[building.type] !== undefined) {
        counts[building.type] += 1;
      }
    }

    const routes = TransportSystem.getAllRoutes();

    let totalPassengers = 0;

    for (const route of routes) {
      totalPassengers += route.passengersToday || 0;
    }

    const families = FamilySystem.getAllFamilies();

    let children = 0;

    for (const family of families) {
      children += family.childIds.length;
    }

    const printing = PrintingSystem.getPanelState();
    const health = HealthSystem.getStats();
    const disasters = DisasterSystem.getStats();

    const dictionary = this._getDictionaryStats();

    const economy = EconomySystem.getResourceSummary();

    return {
      population,
      adults,
      workers,
      cars,
      patients,
      housing,
      counts,
      routes,
      totalPassengers,
      families,
      children,
      printing,
      health,
      disasters,
      dictionary,
      economy,
      wordsToday: economy.wordsToday,
      wordsTotal: economy.wordsTotal
    };
  }

  _getDictionaryStats() {
    // Словарь города хранит свои данные в DictionaryPanel.
    // Если панель ещё не инициализирована, возвращаем нулевые значения.
    const panel = UIManager.getPanel("dictionary");

    if (panel && panel.element && typeof panel.element === "object") {
      // Получаем данные через провайдер сохранения.
      try {
        const provider = SaveManager.providers.get("dictionary");

        if (provider && typeof provider.getSummary === "function") {
          const summary = provider.getSummary();

          return {
            uniqueWords: summary.uniqueWords || 0
          };
        }
      } catch (error) {
        // Игнорируем.
      }
    }

    return { uniqueWords: 0 };
  }

  // ==========================================================
  // Определения целей
  // ==========================================================

  _getGoals(data) {
    const short = [
      {
        id: "firstWord",
        label: "Собрать первое слово",
        description: "Примите заказ и дождитесь, пока буквы встанут на станки.",
        current: data.wordsTotal,
        target: 1,
        focus: "typography"
      },
      {
        id: "firstFamily",
        label: "Зарегистрировать первую семью",
        description: "Постройте ЗАГС и обеспечьте свободную жилплощадь.",
        current: data.families.length,
        target: 1,
        focus: "zags"
      },
      {
        id: "firstRoute",
        label: "Запустить первый маршрут",
        description: "Купите автобус и добавьте хотя бы две остановки.",
        current: data.routes.length,
        target: 1,
        focus: "busDepot"
      },
      {
        id: "firstChild",
        label: "Дождаться первого ребёнка",
        description: "Семья родит ребёнка через 7–37 суток после регистрации.",
        current: data.children,
        target: 1,
        focus: "zags"
      },
      {
        id: "firstCar",
        label: "Первый автомобиль у буквы",
        description: "Постройте автосалон и дождитесь, пока буква купит машину.",
        current: data.cars,
        target: 1,
        focus: "carDealer"
      },
      {
        id: "wordOfDay",
        label: "Собрать слово дня",
        description: "Слово дня даёт двойную награду.",
        current: this._countWordOfDay(),
        target: 1,
        focus: "typography"
      }
    ];

    const mid = [
      {
        id: "tenWords",
        label: "Собрать 10 слов",
        description: "Научитесь планировать заказы и подбирать буквы.",
        current: data.wordsTotal,
        target: 10,
        focus: "typography"
      },
      {
        id: "tenFamilies",
        label: "10 семей-слогов",
        description: "Город растёт: буквы создают семьи и рожают детей.",
        current: data.families.length,
        target: 10,
        focus: "zags"
      },
      {
        id: "threeRoutes",
        label: "Три маршрута",
        description: "Свяжите ключевые районы города автобусами.",
        current: data.routes.length,
        target: 3,
        focus: "busDepot"
      },
      {
        id: "fiftyPassengers",
        label: "50 пассажиров за день",
        description: "Наладьте логистику: остановки у домов, работы и парка.",
        current: data.totalPassengers,
        target: 50,
        focus: "busDepot"
      },
      {
        id: "hospital",
        label: "Построить больницу",
        description: "Без больницы случайные болезни не лечатся.",
        current: data.counts.hospital,
        target: 1,
        focus: "hospital"
      },
      {
        id: "dictionaryTen",
        label: "10 уникальных слов в словаре",
        description: "Город осваивает новые слова.",
        current: data.dictionary.uniqueWords,
        target: 10,
        focus: "typography"
      },
      {
        id: "surviveDisaster",
        label: "Пережить первую катастрофу",
        description: "Почините пострадавшее здание и восстановите маршруты.",
        current:
          data.disasters.fires + data.disasters.epidemics + data.disasters.meteors,
        target: 1,
        focus: null
      }
    ];

    const long = [
      {
        id: "hundredWords",
        label: "100 собранных слов",
        description: "Город уверенно печатает слова каждый день.",
        current: data.wordsTotal,
        target: 100,
        focus: "typography"
      },
      {
        id: "populationFifty",
        label: "Население 50 букв",
        description: "Деревня превращается в город.",
        current: data.population.active,
        target: 50,
        focus: "house"
      },
      {
        id: "dictionaryFifty",
        label: "50 уникальных слов",
        description: "Словарь города растёт.",
        current: data.dictionary.uniqueWords,
        target: 50,
        focus: "typography"
      },
      {
        id: "tenRoutes",
        label: "10 маршрутов",
        description: "Развитая транспортная сеть.",
        current: data.routes.length,
        target: 10,
        focus: "busDepot"
      },
      {
        id: "twentyFamilies",
        label: "20 семей",
        description: "Город живёт полной жизнью.",
        current: data.families.length,
        target: 20,
        focus: "zags"
      },
      {
        id: "megapolis",
        label: "Мегаполис живого алфавита",
        description: "Население 100+, 20+ семей, 15+ маршрутов.",
        current: this._megapolisScore(data),
        target: 3,
        focus: null
      }
    ];

    return { short, mid, long };
  }

  _countWordOfDay() {
    // Считаем через провайдер словаря.
    try {
      const provider = SaveManager.providers.get("dictionary");

      if (provider && provider.provider && provider.provider.entries) {
        let count = 0;

        for (const entry of provider.provider.entries.values()) {
          if (entry && entry.wordOfDayCount > 0) {
            count += entry.wordOfDayCount;
          }
        }

        return count;
      }
    } catch (error) {
      // Игнорируем.
    }

    return 0;
  }

  _megapolisScore(data) {
    let score = 0;

    if (data.population.active >= 100) {
      score += 1;
    }

    if (data.families.length >= 20) {
      score += 1;
    }

    if (data.routes.length >= 15) {
      score += 1;
    }

    return score;
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  render() {
    if (!this.initialized || !UIManager.isPanelOpen("goals")) {
      return;
    }

    const data = this._collect();
    const goals = this._getGoals(data);

    const currentGoals =
      this.tab === "short"
        ? goals.short
        : this.tab === "mid"
          ? goals.mid
          : goals.long;

    const signature = [
      this.tab,
      data.wordsTotal,
      data.families.length,
      data.children,
      data.routes.length,
      data.totalPassengers,
      data.population.active,
      data.cars,
      data.counts.hospital,
      data.dictionary.uniqueWords,
      data.disasters.fires + data.disasters.epidemics + data.disasters.meteors,
      this._megapolisScore(data),
      this._countWordOfDay()
    ].join("|");

    if (signature === this._signature) {
      return;
    }

    this._signature = signature;

    this._renderProgress(goals);
    this._renderContent(currentGoals, data);

    this._checkNewCompletions(currentGoals);
  }

  _renderProgress(goals) {
    clearElement(this.elements.progress);

    const cards = createElement("div", {
      style: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
        gap: "8px",
        width: "100%"
      }
    });

    const groups = [
      {
        label: "Краткосрочные",
        goals: goals.short,
        hue: CONFIG.COLORS.warning
      },
      {
        label: "Среднесрочные",
        goals: goals.mid,
        hue: CONFIG.COLORS.success
      },
      {
        label: "Долгосрочные",
        goals: goals.long,
        hue: "#c77dff"
      }
    ];

    for (const group of groups) {
      const completed = group.goals.filter((goal) =>
        this._isCompleted(goal)
      ).length;

      const total = group.goals.length;

      const percent = total ? Math.round((completed / total) * 100) : 0;

      cards.appendChild(
        createElement(
          "div",
          {
            style: {
              background: "rgba(255,255,255,0.04)",
              border: `1px solid ${group.hue}44`,
              borderLeft: `3px solid ${group.hue}`,
              borderRadius: "10px",
              padding: "8px 10px"
            }
          },
          [
            createElement("div", {
              className: "muted small",
              text: group.label
            }),
            createElement("div", {
              text: `${completed}/${total}`,
              style: { fontWeight: "800", fontSize: "17px", color: group.hue }
            }),
            this._miniBar(percent, group.hue)
          ]
        )
      );
    }

    this.elements.progress.appendChild(cards);
  }

  _miniBar(percent, hue) {
    const fill = createElement("div", {
      style: {
        width: `${percent}%`,
        height: "6px",
        background: hue,
        borderRadius: "999px",
        transition: "width 0.3s ease"
      }
    });

    return createElement("div", {
      style: {
        width: "100%",
        height: "6px",
        background: "rgba(255,255,255,0.08)",
        borderRadius: "999px",
        overflow: "hidden",
        marginTop: "4px"
      }
    }, [fill]);
  }

  _renderContent(goals, data) {
    clearElement(this.elements.content);

    if (!goals.length) {
      this.elements.content.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Целей в этой категории пока нет."
        })
      );

      return;
    }

    const list = createElement("div", { className: "list" });

    for (const goal of goals) {
      list.appendChild(this._renderGoal(goal, data));
    }

    this.elements.content.appendChild(list);

    this.elements.content.appendChild(
      createElement("div", {
        className: "muted small",
        text:
          "Выполненные цели сохраняются между сессиями. " +
          "Нажмите «Перейти», чтобы камера показала нужный объект."
      })
    );
  }

  _renderGoal(goal, data) {
    const completed = this._isCompleted(goal);
    const progress = Math.min(1, goal.current / Math.max(1, goal.target));
    const percent = Math.round(progress * 100);

    const fill = createElement("div", {
      className: "word-progress-fill",
      style: {
        width: `${percent}%`,
        background: completed
          ? CONFIG.COLORS.success
          : CONFIG.COLORS.warning
      }
    });

    const bar = createElement("div", { className: "word-progress" }, [fill]);

    const statusText = completed
      ? "✓ Выполнено"
      : `${UIManager.formatNumber(goal.current)} / ${UIManager.formatNumber(goal.target)}`;

    const info = createElement("div", { className: "col" }, [
      createElement(
        "div",
        { className: "row", style: { gap: "8px" } },
        [
          createElement("strong", { text: goal.label }),
          UIManager.createBadge(statusText, completed)
        ]
      ),
      createElement("span", {
        className: "muted small",
        text: goal.description
      }),
      bar
    ]);

    const controls = createElement("div", { className: "row" }, [
      UIManager.createButton({
        label: "Перейти",
        small: true,
        disabled: !goal.focus,
        title: goal.focus
          ? "Показать объект на карте"
          : "Цель не привязана к объекту",
        onClick: () => this._focusOn(goal.focus, data)
      })
    ]);

    return createElement(
      "div",
      {
        className: "list-item row",
        style: {
          justifyContent: "space-between",
          width: "100%",
          gap: "10px",
          opacity: completed ? "0.7" : "1"
        }
      },
      [info, controls]
    );
  }

  _isCompleted(goal) {
    if (this._completed.has(goal.id)) {
      return true;
    }

    return goal.current >= goal.target;
  }

  _checkNewCompletions(goals) {
    for (const goal of goals) {
      if (goal.current >= goal.target && !this._completed.has(goal.id)) {
        this._completed.add(goal.id);
        this._persistCompleted();

        if (!this._notified.has(goal.id)) {
          this._notified.add(goal.id);

          UIManager.notify(
            `🎯 Цель выполнена: ${goal.label}`,
            NOTIFICATION_TYPE.SUCCESS,
            5
          );
        }
      }
    }
  }

  // ==========================================================
  // Переход к объекту
  // ==========================================================

  _focusOn(focus, data) {
    if (!focus) {
      return;
    }

    let buildingId = null;

    if (focus === "typography") {
      const buildings = BuildingRegistry.getBuildingsByType("typography");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "zags") {
      const buildings = BuildingRegistry.getBuildingsByType("zags");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "hospital") {
      const buildings = BuildingRegistry.getBuildingsByType("hospital");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "busDepot") {
      const buildings = BuildingRegistry.getBuildingsByType("busDepot");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "seaDepot") {
      const buildings = BuildingRegistry.getBuildingsByType("seaDepot");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "carDealer") {
      const buildings = BuildingRegistry.getBuildingsByType("carDealer");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "house") {
      const buildings = BuildingRegistry.getBuildingsByType("house");

      buildingId = buildings.length ? buildings[0].id : null;
    } else if (focus === "park") {
      const buildings = BuildingRegistry.getBuildingsByType("park");

      buildingId = buildings.length ? buildings[0].id : null;
    }

    if (buildingId) {
      UIManager.setSelection({ type: "building", id: buildingId });
      UIManager.closePanel("goals");

      return;
    }

    UIManager.notify(
      "Нужный объект ещё не построен. Постройте его через панель строительства.",
      NOTIFICATION_TYPE.WARNING,
      4
    );
  }

  // ==========================================================
  // Сброс выполненных целей (для разработчика)
  // ==========================================================

  resetCompleted() {
    this._completed.clear();
    this._notified.clear();
    this._persistCompleted();
    this._signature = "";

    this.render();
  }
}

/**
 * Единый экземпляр панели целей.
 */
export const GoalsPanel = new GoalsPanelClass();

export default GoalsPanel;