// ============================================================
// БУКВОГРАД
// Модуль 36: панель информации о выбранном объекте
// Файл: js/ui/InfoPanel.js
// ============================================================

import CONFIG, { getTypographySize } from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL
} from "./UIManager.js";

import BuildingRegistry, {
  BUILDING_STATE
} from "../buildings/BuildingRegistry.js";

import { EntityManager } from "../entities/EntityManager.js";
import { LETTER_STATE, LETTER_LIFE_STAGE } from "../letters/Letter.js";
import FamilySystem from "../families/FamilySystem.js";
import TransportSystem from "../transport/TransportSystem.js";
import { VEHICLE_TYPE } from "../transport/Vehicle.js";
import EconomySystem from "../economy/EconomySystem.js";
import PrintingSystem from "../printing/PrintingSystem.js";
import CameraController from "../render/CameraController.js";
import MapGrid, { TILE_BASE } from "../world/MapGrid.js";

/**
 * Подписи стадий жизни буквы.
 */
const LIFE_STAGE_LABEL = Object.freeze({
  [LETTER_LIFE_STAGE.NEWBORN]: "Младенец",
  [LETTER_LIFE_STAGE.KINDERGARTEN]: "Детский сад",
  [LETTER_LIFE_STAGE.SCHOOL]: "Школа",
  [LETTER_LIFE_STAGE.ADULT]: "Взрослая",
  [LETTER_LIFE_STAGE.STAR]: "Звёздочка"
});

/**
 * Подписи состояний буквы.
 */
const LETTER_STATE_LABEL = Object.freeze({
  [LETTER_STATE.NEWBORN]: "Малыш",
  [LETTER_STATE.IDLE]: "Без дела",
  [LETTER_STATE.SLEEPING]: "Спит",
  [LETTER_STATE.MOVING]: "Идёт",
  [LETTER_STATE.WORKING]: "Работает",
  [LETTER_STATE.STUDYING]: "Учится",
  [LETTER_STATE.SHOPPING]: "Покупки",
  [LETTER_STATE.LEISURE]: "Отдыхает",
  [LETTER_STATE.VISITING_ZAGS]: "В ЗАГС",
  [LETTER_STATE.PATIENT]: "Пациент",
  [LETTER_STATE.DEAD]: "Ушла",
  [LETTER_STATE.STAR]: "Звёздочка"
});

/**
 * Подписи состояний транспорта.
 */
const VEHICLE_STATE_LABEL = Object.freeze({
  idle: "Стоит",
  moving: "Едет",
  waiting: "Ждёт проезд",
  boarding: "Посадка",
  turning: "Поворот",
  stopped: "На остановке",
  accident: "ДТП"
});

/**
 * Подписи состояний зданий.
 */
const BUILDING_STATE_LABEL = Object.freeze({
  [BUILDING_STATE.NORMAL]: "Работает",
  [BUILDING_STATE.DAMAGED]: "Повреждено",
  [BUILDING_STATE.DESTROYED]: "Уничтожено"
});

/**
 * InfoPanel — панель информации о выбранном объекте.
 */
class InfoPanelClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Контейнер панели.
     *
     * @type {HTMLElement|null}
     */
    this.container = null;

    /**
     * Подпись последнего отрисованного состояния.
     *
     * @private
     * @type {string}
     */
    this._signature = "";

    /**
     * Id сущности, за которой следит камера.
     *
     * @private
     * @type {string|null}
     */
    this._followedId = null;

    /**
     * Id сущности в режиме первого лица.
     *
     * @private
     * @type {string|null}
     */
    this._firstPersonId = null;

    /**
     * Словарь названий черт характера.
     *
     * @private
     * @type {Map<string, string>}
     */
    this._traitLabels = new Map();

    for (const pair of CONFIG.TRAITS) {
      this._traitLabels.set(pair.positive.id, pair.positive.label);
      this._traitLabels.set(pair.negative.id, pair.negative.label);
    }
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Инициализация панели.
   *
   * @returns {boolean}
   */
  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    this.container = UIManager.getContainer(CONFIG.UI_IDS.infoPanel);

    if (!this.container) {
      console.warn("[InfoPanel] Контейнер информационной панели не найден.");
      return false;
    }

    this._bindEvents();

    UIManager.registerPanel(UI_PANEL.INFO, {
      element: this.container,
      open: false,
      render: () => this.render()
    });

    this.initialized = true;

    return true;
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    const markDirty = () => UIManager.markDirty(UI_PANEL.INFO);

    EventBus.on(EVENTS.UI.SELECTION_CHANGED, () => {
      this._signature = "";
      markDirty();
      this.render();
    });

    EventBus.on(EVENTS.BUILDING.DAMAGED, markDirty);
    EventBus.on(EVENTS.BUILDING.REPAIRED, markDirty);
    EventBus.on(EVENTS.BUILDING.DEMOLISHED, () => {
      UIManager.clearSelection();
      markDirty();
    });

    EventBus.on(EVENTS.ROUTE.CREATED, markDirty);
    EventBus.on(EVENTS.ROUTE.REMOVED, markDirty);
    EventBus.on(EVENTS.ROUTE.UPDATED, markDirty);
    EventBus.on(EVENTS.ROUTE.STOP_ADDED, markDirty);
    EventBus.on(EVENTS.ROUTE.STOP_REMOVED, markDirty);
    EventBus.on(EVENTS.ROUTE.STOP_ORDER_CHANGED, markDirty);

    EventBus.on(EVENTS.TRANSPORT.PASSENGER_BOARDED, markDirty);
    EventBus.on(EVENTS.TRANSPORT.PASSENGER_EXITED, markDirty);
    EventBus.on(EVENTS.TRANSPORT.VEHICLE_SPAWNED, markDirty);
    EventBus.on(EVENTS.TRANSPORT.VEHICLE_REMOVED, markDirty);

    EventBus.on(EVENTS.LETTER.MOOD_CHANGED, markDirty);
    EventBus.on(EVENTS.LETTER.HOSPITALIZED, markDirty);
    EventBus.on(EVENTS.LETTER.RECOVERED, markDirty);
    EventBus.on(EVENTS.LETTER.DIED, () => {
      const selection = UIManager.getSelection();

      if (selection && selection.type === "letter") {
        UIManager.clearSelection();
      }

      markDirty();
    });

    EventBus.on(EVENTS.CAMERA.MODE_CHANGED, markDirty);
    EventBus.on(EVENTS.CAMERA.FOLLOW_STARTED, markDirty);
    EventBus.on(EVENTS.CAMERA.FOLLOW_STOPPED, () => {
      this._followedId = null;
      markDirty();
    });

    EventBus.on(EVENTS.CAMERA.FIRST_PERSON_STOPPED, () => {
      this._firstPersonId = null;
      markDirty();
    });

    EventBus.on(EVENTS.ECONOMY.TOKENS_CHANGED, markDirty);
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  /**
   * Обновить панель.
   */
  render() {
    if (!this.initialized) {
      return;
    }

    const selection = UIManager.getSelection();

    if (!selection) {
      UIManager.closePanel(UI_PANEL.INFO);
      clearElement(this.container);
      this._signature = "";
      return;
    }

    const payload = this._resolveSelection(selection);

    if (!payload) {
      UIManager.clearSelection();
      UIManager.closePanel(UI_PANEL.INFO);
      clearElement(this.container);
      this._signature = "";
      return;
    }

    UIManager.openPanel(UI_PANEL.INFO);

    const signature = this._buildSignature(payload);

    if (signature === this._signature) {
      return;
    }

    this._signature = signature;

    clearElement(this.container);

    if (payload.kind === "letter") {
      this._renderLetter(payload.letter);
      return;
    }

    if (payload.kind === "depot") {
      this._renderDepot(payload.building);
      return;
    }

    if (payload.kind === "building") {
      this._renderBuilding(payload.building);
      return;
    }

    if (payload.kind === "vehicle") {
      this._renderVehicle(payload.vehicle);
      return;
    }

    this._renderTile(selection);
  }

  /**
   * Определить, что именно выбрано.
   *
   * @private
   * @param {object} selection
   * @returns {object|null}
   */
  _resolveSelection(selection) {
    if (selection.type === "letter") {
      const letter = EntityManager.getEntity(selection.id);

      if (!letter) {
        return null;
      }

      return { kind: "letter", letter };
    }

    if (selection.type === "vehicle") {
      const vehicle = EntityManager.getEntity(selection.id);

      if (!vehicle) {
        return null;
      }

      return { kind: "vehicle", vehicle };
    }

    if (selection.type === "building" || selection.type === "depot") {
      const building = BuildingRegistry.getBuilding(selection.id);

      if (!building) {
        return null;
      }

      const isDepot =
        building.type === "busDepot" || building.type === "seaDepot";

      return {
        kind: isDepot ? "depot" : "building",
        building
      };
    }

    return { kind: "tile" };
  }

  /**
   * Собрать подпись состояния для отслеживания изменений.
   *
   * @private
   * @param {object} payload
   * @returns {string}
   */
  _buildSignature(payload) {
    const cameraPart =
      `${CameraController.mode}:${this._followedId}:${this._firstPersonId}`;

    if (payload.kind === "letter") {
      const letter = payload.letter;

      const effects = (letter.moodEffects || [])
        .map((effect) =>
          `${effect.id}:${Math.ceil((effect.remainingGameSeconds || 0) / 600)}`
        )
        .join(",");

      return [
        "letter",
        letter.id,
        letter.state,
        letter.ageDays,
        letter.tokens,
        letter.getMood ? letter.getMood() : 0,
        letter.familyId,
        letter.homeId,
        letter.workId,
        letter.hasCar ? 1 : 0,
        letter.childrenCount,
        letter.patientDaysLeft,
        effects,
        cameraPart
      ].join("|");
    }

    if (payload.kind === "vehicle") {
      const vehicle = payload.vehicle;
      const route = TransportSystem.getRouteByVehicle(vehicle.id);

      return [
        "vehicle",
        vehicle.id,
        vehicle.state,
        vehicle.getPassengerCount ? vehicle.getPassengerCount() : 0,
        route ? route.id : "-",
        route ? route.passengersToday : 0,
        route ? Math.round(route.avgWaitSeconds) : 0,
        route ? route.stopIds.join(",") : "",
        BuildingRegistry.getStops().length,
        cameraPart
      ].join("|");
    }

    if (payload.kind === "depot") {
      const building = payload.building;
      const routes = TransportSystem.getRoutesByDepot(building.id);

      return [
        "depot",
        building.id,
        building.state,
        EconomySystem.getNextBusPrice(),
        EconomySystem.getNextRiverTramPrice(),
        routes.map((route) =>
          `${route.id}:${route.stopIds.length}:${route.passengersToday}`
        ).join(","),
        Math.floor(EconomySystem.getPlayerTokens())
      ].join("|");
    }

    if (payload.kind === "building") {
      const building = payload.building;
      const slots = BuildingRegistry.getHousingSlots(building.id);

      const occupied = slots.filter((slot) => slot.occupiedBy).length;
      const reserved = slots.filter((slot) => slot.reservedBy).length;

      return [
        "building",
        building.id,
        building.state,
        building.level,
        slots.length,
        occupied,
        reserved,
        building.routeIds.join(","),
        this._doorConnected(building) ? 1 : 0,
        this._garageConnected(building) ? 1 : 0,
        Math.floor(EconomySystem.getPlayerTokens())
      ].join("|");
    }

    const tileState = MapGrid.getTileState(
      UIManager.getSelection().data && UIManager.getSelection().data.x,
      UIManager.getSelection().data && UIManager.getSelection().data.z
    );

    return `tile|${JSON.stringify(tileState)}`;
  }

  // ==========================================================
  // Досье буквы
  // ==========================================================

  /**
   * Отрисовать досье буквы.
   *
   * @private
   * @param {object} letter
   */
  _renderLetter(letter) {
    const mood = typeof letter.getMood === "function" ? letter.getMood() : 0;

    const header = createElement("div", { className: "row" }, [
      createElement("div", { className: "info-portrait", text: letter.char }),
      createElement("div", { className: "col" }, [
        createElement("div", {
          className: "info-title",
          text: `Буква ${letter.char}`
        }),
        createElement("div", {
          className: "info-subtitle",
          text:
            `${LIFE_STAGE_LABEL[letter.getLifeStage()] || "—"} · ` +
            `${letter.ageDays} сут · ` +
            `${LETTER_STATE_LABEL[letter.state] || letter.state}`
        })
      ])
    ]);

    this.container.appendChild(header);

    // Настроение и смайлик.
    const moodRow = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("span", { text: `Настроение: ${mood}/10` }),
        UIManager.createButton({
          icon: "😄",
          label: "Рассмешить",
          small: true,
          active: true,
          title: "+1 настроение на 6 часов",
          onClick: () => {
            if (typeof letter.laugh === "function") {
              letter.laugh();

              UIManager.notify(
                `Буква ${letter.char} рассмеялась: +1 на 6 часов`,
                "success",
                3
              );

              this._signature = "";
              this.render();
            }
          }
        })
      ]
    );

    this.container.appendChild(moodRow);

    // Основные данные.
    const family = letter.familyId
      ? FamilySystem.getFamily(letter.familyId)
      : null;

    const rows = [
      { label: "Токены", value: `${UIManager.formatTokens(letter.tokens)}₮` },
      {
        label: "Семья",
        value: family
          ? `${family.syllable} (${family.memberIds.length})`
          : "нет"
      },
      { label: "Дети", value: letter.childrenCount || 0 },
      { label: "Автомобиль", value: letter.hasCar ? "есть" : "нет" },
      { label: "Дом", value: letter.homeId || "нет" },
      { label: "Работа", value: letter.workId || "нет" }
    ];

    if (letter.state === LETTER_STATE.PATIENT) {
      rows.push({
        label: "Лечение",
        value: `${letter.patientDaysLeft} сут`
      });
    }

    this.container.appendChild(
      UIManager.createInfoSection("Данные", [
        UIManager.createDataBlock(rows)
      ])
    );

    // Характер.
    const traits =
      typeof letter.getTraitList === "function" ? letter.getTraitList() : [];

    const traitNodes = traits.length
      ? traits.map((traitId) =>
          UIManager.createBadge(this._traitLabels.get(traitId) || traitId)
        )
      : [
          createElement("span", {
            className: "muted small",
            text: "Особых черт нет"
          })
        ];

    this.container.appendChild(
      UIManager.createInfoSection("Характер", [
        createElement(
          "div",
          { className: "row", style: { flexWrap: "wrap", gap: "4px" } },
          traitNodes
        )
      ])
    );

    // Активные бонусы настроения.
    const effects = letter.moodEffects || [];

    const effectNodes = effects.length
      ? effects.map((effect) =>
          UIManager.createListItem({
            text:
              `${this._effectLabel(effect.id)} ` +
              `${effect.bonus > 0 ? "+" : ""}${effect.bonus} · ` +
              (effect.permanent
                ? "постоянно"
                : this._formatGameDuration(effect.remainingGameSeconds))
          })
        )
      : [
          createElement("span", {
            className: "muted small",
            text: "Временных бонусов нет"
          })
        ];

    this.container.appendChild(
      UIManager.createInfoSection("Бонусы настроения", [
        createElement("div", { className: "list" }, effectNodes)
      ])
    );

    // Действия.
    this.container.appendChild(
      this._createCameraActions(letter, "letter")
    );
  }

  // ==========================================================
  // Панель здания
  // ==========================================================

  /**
   * Отрисовать панель здания.
   *
   * @private
   * @param {object} building
   */
  _renderBuilding(building) {
    this.container.appendChild(
      createElement("div", {
        className: "info-title",
        text: building.label || building.type
      })
    );

    this.container.appendChild(
      createElement("div", {
        className: "info-subtitle",
        text:
          `${BUILDING_STATE_LABEL[building.state] || building.state} · ` +
          `${building.width}×${building.depth} · ` +
          `клетка (${building.x}, ${building.z})`
      })
    );

    const rows = [
      { label: "Тип", value: building.type },
      { label: "Поворот", value: `${building.rotation}°` }
    ];

    if (building.floors > 0) {
      rows.push({ label: "Этажей", value: building.floors });
    }

    if (building.type === "typography") {
      const size = getTypographySize(building.level);

      const stations = (PrintingSystem.getPanelState().stations || [])
        .filter((station) => station.typographyId === building.id);

      rows.push({ label: "Уровень", value: `${building.level}/9` });
      rows.push({ label: "Длина слова", value: size.length });
      rows.push({ label: "Станков", value: stations.length });
    }

    this.container.appendChild(
      UIManager.createInfoSection("Параметры", [
        UIManager.createDataBlock(rows)
      ])
    );

    // Жильё.
    if (building.residential) {
      const slots = BuildingRegistry.getHousingSlots(building.id);

      const occupied = slots.filter((slot) => slot.occupiedBy).length;
      const reserved = slots.filter((slot) => slot.reservedBy).length;
      const free = slots.length - occupied - reserved;

      this.container.appendChild(
        UIManager.createInfoSection("Жилплощадь", [
          UIManager.createDataBlock([
            { label: "Всего клеток", value: slots.length },
            { label: "Занято", value: occupied },
            { label: "Зарезервировано", value: reserved },
            { label: "Свободно", value: free }
          ])
        ])
      );
    }

    // Входы и выезды.
    if (building.door || building.garage) {
      const entranceRows = [];

      if (building.door) {
        entranceRows.push({
          label: "Дверь → тротуар",
          value: this._doorConnected(building) ? "соединена" : "нет связи"
        });
      }

      if (building.garage) {
        entranceRows.push({
          label: "Гараж → дорога",
          value: this._garageConnected(building) ? "соединён" : "нет связи"
        });
      }

      this.container.appendChild(
        UIManager.createInfoSection("Входы и выезды", [
          UIManager.createDataBlock(entranceRows)
        ])
      );
    }

    // Маршруты остановки.
    if (building.isStop) {
      const routes = TransportSystem.getAllRoutes().filter((route) =>
        route.stopIds.includes(building.id)
      );

      const routeNodes = routes.length
        ? routes.map((route) =>
            UIManager.createListItem({
              text: `Маршрут ${route.id} · остановок: ${route.stopIds.length}`,
              onClick: () => {
                if (route.vehicleId) {
                  UIManager.setSelection({
                    type: "vehicle",
                    id: route.vehicleId
                  });
                }
              }
            })
          )
        : [
            createElement("span", {
              className: "muted small",
              text: "Остановка не входит ни в один маршрут"
            })
          ];

      this.container.appendChild(
        UIManager.createInfoSection("Маршруты", [
          createElement("div", { className: "list" }, routeNodes)
        ])
      );
    }

    // Управление.
    const actions = createElement("div", { className: "info-actions" });

    if (building.state !== BUILDING_STATE.NORMAL) {
      actions.appendChild(
        UIManager.createButton({
          label: "Починить",
          active: true,
          small: true,
          onClick: () => {
            const repaired = BuildingRegistry.repairBuilding(building.id);

            UIManager.notify(
              repaired
                ? building.isStop
                  ? "Остановка восстановлена и возвращена в маршруты"
                  : "Здание восстановлено"
                : "Не удалось восстановить здание",
              repaired ? "success" : "danger",
              4
            );

            this._signature = "";
            this.render();
          }
        })
      );
    }

    actions.appendChild(
      UIManager.createButton({
        label: "Снести",
        danger: true,
        small: true,
        onClick: () => this._confirmDemolish(building)
      })
    );

    actions.appendChild(
      UIManager.createButton({
        label: "Закрыть",
        small: true,
        onClick: () => UIManager.clearSelection()
      })
    );

    this.container.appendChild(actions);
  }

  /**
   * Подтверждение сноса здания.
   *
   * @private
   * @param {object} building
   */
  _confirmDemolish(building) {
    const price = CONFIG.BUILDINGS.landscape.demolish.price;

    UIManager.confirm({
      title: "Снос здания",
      message:
        `Снести «${building.label || building.type}»? ` +
        `Стоимость сноса: ${price}₮.`,
      confirmLabel: "Снести",
      danger: true,
      onConfirm: () => {
        if (!EconomySystem.spendPlayerTokens(price, { type: "demolish" })) {
          UIManager.notify("Недостаточно токенов для сноса", "warning", 3);
          return;
        }

        BuildingRegistry.demolishBuilding(building.id);

        UIManager.notify("Здание снесено", "info", 3);
        UIManager.clearSelection();
      }
    });
  }

  // ==========================================================
  // Панель депо
  // ==========================================================

  /**
   * Отрисовать панель депо.
   *
   * @private
   * @param {object} building
   */
  _renderDepot(building) {
    const isSea = building.type === "seaDepot";

    this.container.appendChild(
      createElement("div", {
        className: "info-title",
        text: building.label || "Депо"
      })
    );

    this.container.appendChild(
      createElement("div", {
        className: "info-subtitle",
        text:
          `${BUILDING_STATE_LABEL[building.state] || building.state} · ` +
          (isSea ? "речные трамваи" : "автобусы")
      })
    );

    const price = isSea
      ? EconomySystem.getNextRiverTramPrice()
      : EconomySystem.getNextBusPrice();

    const buyRow = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("span", {
          text: `${UIManager.formatTokens(price)}₮`
        }),
        UIManager.createButton({
          label: isSea ? "Купить трамвай" : "Купить автобус",
          active: true,
          small: true,
          disabled:
            building.state !== BUILDING_STATE.NORMAL ||
            !EconomySystem.canPlayerAfford(price),
          onClick: () => {
            const result = isSea
              ? TransportSystem.buyRiverTram(building.id)
              : TransportSystem.buyBus(building.id);

            if (!result) {
              UIManager.notify(
                "Покупка не удалась: проверьте токены и подъезд к депо",
                "danger",
                4
              );

              return;
            }

            UIManager.notify(
              isSea ? "Речной трамвай куплен" : "Автобус куплен",
              "success",
              3
            );

            UIManager.setSelection({
              type: "vehicle",
              id: result.vehicleId
            });
          }
        })
      ]
    );

    this.container.appendChild(
      UIManager.createInfoSection("Покупка транспорта", [buyRow])
    );

    // Маршруты депо.
    const routes = TransportSystem.getRoutesByDepot(building.id);

    const list = createElement("div", { className: "list" });

    if (!routes.length) {
      list.appendChild(
        createElement("div", {
          className: "muted small",
          text: "В этом депо пока нет маршрутов."
        })
      );
    }

    for (const route of routes) {
      const stats = TransportSystem.getRouteStats(route.id);

      const info = createElement("div", { className: "col" }, [
        createElement("span", {
          text:
            `Остановок: ${route.stopIds.length} · ` +
            `пассажиров сегодня: ${stats ? stats.passengersToday : 0}`
        }),
        createElement("span", {
          className: "muted small",
          text: route.id
        })
      ]);

      const controls = createElement("div", { className: "row" }, [
        UIManager.createButton({
          label: "О",
          iconOnly: true,
          small: true,
          active: true,
          title: "Выбрать и перейти к транспорту",
          onClick: () => {
            if (!route.vehicleId) {
              return;
            }

            UIManager.setSelection({
              type: "vehicle",
              id: route.vehicleId
            });
          }
        }),
        UIManager.createButton({
          label: "Х",
          iconOnly: true,
          small: true,
          danger: true,
          title: "Продать транспорт этого маршрута",
          onClick: () => {
            UIManager.confirm({
              title: "Продажа транспорта",
              message: "Продать транспорт этого маршрута? Маршрут будет удалён.",
              confirmLabel: "Продать",
              danger: true,
              onConfirm: () => {
                const sold = TransportSystem.sellVehicle(route.vehicleId);

                UIManager.notify(
                  sold ? "Транспорт продан" : "Продажа не удалась",
                  sold ? "info" : "danger",
                  3
                );

                this._signature = "";
                this.render();
              }
            });
          }
        })
      ]);

      list.appendChild(
        createElement(
          "div",
          {
            className: "list-item row",
            style: { justifyContent: "space-between", width: "100%" }
          },
          [info, controls]
        )
      );
    }

    this.container.appendChild(
      UIManager.createInfoSection("Маршруты", [list])
    );

    this.container.appendChild(
      createElement("div", { className: "info-actions" }, [
        UIManager.createButton({
          label: "Закрыть",
          small: true,
          onClick: () => UIManager.clearSelection()
        })
      ])
    );
  }

  // ==========================================================
  // Панель транспорта
  // ==========================================================

  /**
   * Отрисовать панель транспорта.
   *
   * @private
   * @param {object} vehicle
   */
  _renderVehicle(vehicle) {
    const route = TransportSystem.getRouteByVehicle(vehicle.id);
    const stats = route ? TransportSystem.getRouteStats(route.id) : null;

    this.container.appendChild(
      createElement("div", {
        className: "info-title",
        text: vehicle.label || "Транспорт"
      })
    );

    this.container.appendChild(
      createElement("div", {
        className: "info-subtitle",
        text:
          `${VEHICLE_STATE_LABEL[vehicle.state] || vehicle.state} · ` +
          `${vehicle.size[0]}×${vehicle.size[1]} · ` +
          `клетка (${vehicle.tileX}, ${vehicle.tileZ})`
      })
    );

    this.container.appendChild(
      UIManager.createInfoSection("Показатели", [
        UIManager.createDataBlock([
          {
            label: "Пассажиров сейчас",
            value:
              `${vehicle.getPassengerCount ? vehicle.getPassengerCount() : 0}` +
              `/${vehicle.capacity}`
          },
          {
            label: "Пассажиров за день",
            value: stats ? stats.passengersToday : 0
          },
          {
            label: "Среднее ожидание",
            value: stats
              ? UIManager.formatDuration(stats.avgWaitSeconds)
              : "—"
          },
          { label: "Маршрут", value: route ? route.id : "нет" }
        ])
      ])
    );

    // Остановки маршрута.
    if (route) {
      const stopList = createElement("div", { className: "list" });

      if (!route.stopIds.length) {
        stopList.appendChild(
          createElement("div", {
            className: "muted small",
            text: "Остановок нет. Добавьте первую остановку ниже."
          })
        );
      }

      route.stopIds.forEach((stopId, index) => {
        const stop = BuildingRegistry.getBuilding(stopId);

        const label = createElement("span", {
          text:
            `${index + 1}. ${stop ? stop.label : stopId} ` +
            (stop ? `(${stop.x}, ${stop.z})` : "")
        });

        const controls = createElement("div", { className: "row" }, [
          UIManager.createButton({
            label: "↑",
            iconOnly: true,
            small: true,
            disabled: index === 0,
            title: "Выше в порядке",
            onClick: () => this._moveStop(route, index, -1)
          }),
          UIManager.createButton({
            label: "↓",
            iconOnly: true,
            small: true,
            disabled: index === route.stopIds.length - 1,
            title: "Ниже в порядке",
            onClick: () => this._moveStop(route, index, 1)
          }),
          UIManager.createButton({
            label: "✕",
            iconOnly: true,
            small: true,
            danger: true,
            title: "Убрать остановку",
            onClick: () => {
              TransportSystem.removeStopFromRoute(route.id, stopId);

              this._signature = "";
              this.render();
            }
          })
        ]);

        stopList.appendChild(
          createElement(
            "div",
            {
              className: "list-item row",
              style: { justifyContent: "space-between", width: "100%" }
            },
            [label, controls]
          )
        );
      });

      // Добавление остановки.
      const requiredType =
        vehicle.type === VEHICLE_TYPE.RIVER_TRAM ? "dock" : "busStop";

      const candidates = BuildingRegistry.getStops().filter((stop) => {
        return (
          stop.type === requiredType &&
          stop.state === BUILDING_STATE.NORMAL &&
          !route.stopIds.includes(stop.id)
        );
      });

      const select = createElement("select");

      if (!candidates.length) {
        const option = createElement("option", {
          text: "Нет свободных остановок"
        });
        option.value = "";
        select.appendChild(option);
        select.disabled = true;
      } else {
        for (const stop of candidates) {
          const option = createElement("option", {
            text: `${stop.label} (${stop.x}, ${stop.z})`
          });
          option.value = stop.id;
          select.appendChild(option);
        }
      }

      const addRow = createElement("div", { className: "row" }, [
        select,
        UIManager.createButton({
          label: "Добавить",
          small: true,
          active: true,
          disabled: !candidates.length,
          onClick: () => {
            const stopId = select.value;

            if (!stopId) {
              return;
            }

            const added = TransportSystem.addStopToRoute(route.id, stopId);

            UIManager.notify(
              added ? "Остановка добавлена" : "Не удалось добавить остановку",
              added ? "success" : "danger",
              3
            );

            this._signature = "";
            this.render();
          }
        })
      ]);

      this.container.appendChild(
        UIManager.createInfoSection("Остановки маршрута", [
          stopList,
          addRow
        ])
      );
    }

    this.container.appendChild(
      this._createCameraActions(vehicle, "vehicle")
    );
  }

  /**
   * Переместить остановку в порядке маршрута.
   *
   * @private
   * @param {object} route
   * @param {number} index
   * @param {number} delta
   */
  _moveStop(route, index, delta) {
    const target = index + delta;

    if (target < 0 || target >= route.stopIds.length) {
      return;
    }

    const order = [...route.stopIds];

    const temp = order[index];
    order[index] = order[target];
    order[target] = temp;

    TransportSystem.setStopOrder(route.id, order);

    this._signature = "";
    this.render();
  }

  // ==========================================================
  // Клетка
  // ==========================================================

  /**
   * Отрисовать сводку по клетке.
   *
   * @private
   * @param {object} selection
   */
  _renderTile(selection) {
    const data = selection.data || {};

    const state = MapGrid.getTileState(data.x, data.z);

    this.container.appendChild(
      createElement("div", { className: "info-title", text: "Клетка" })
    );

    if (!state) {
      this.container.appendChild(
        createElement("div", {
          className: "info-subtitle",
          text: "Клетка вне карты"
        })
      );

      return;
    }

    this.container.appendChild(
      createElement("div", {
        className: "info-subtitle",
        text: `(${state.x}, ${state.z})`
      })
    );

    this.container.appendChild(
      UIManager.createInfoSection("Покрытие", [
        UIManager.createDataBlock([
          { label: "Основа", value: state.base },
          { label: "Объект", value: state.overlay },
          { label: "Пешком", value: state.walkable ? "да" : "нет" },
          { label: "Транспорт", value: state.driveable ? "да" : "нет" },
          { label: "Букв в клетке", value: state.letterCount },
          { label: "Транспорт в клетке", value: state.vehicleId || "нет" }
        ])
      ])
    );

    this.container.appendChild(
      createElement("div", { className: "info-actions" }, [
        UIManager.createButton({
          label: "Закрыть",
          small: true,
          onClick: () => UIManager.clearSelection()
        })
      ])
    );
  }

  // ==========================================================
  // Камера: следить и вид от первого лица
  // ==========================================================

  /**
   * Создать кнопки управления камерой.
   *
   * @private
   * @param {object} entity
   * @param {string} kind
   * @returns {HTMLElement}
   */
  _createCameraActions(entity, kind) {
    const following =
      CameraController.mode === "follow" && this._followedId === entity.id;

    const firstPerson =
      CameraController.mode === "firstPerson" &&
      this._firstPersonId === entity.id;

    return createElement("div", { className: "info-actions" }, [
      UIManager.createButton({
        label: "Следить",
        small: true,
        active: following,
        title: "Держать объект в центре экрана",
        onClick: () => {
          if (following) {
            CameraController.stopFollow();
            this._followedId = null;
          } else {
            CameraController.exitFirstPerson();
            this._firstPersonId = null;

            CameraController.follow(this._createCameraTarget(entity));
            this._followedId = entity.id;
          }

          this._signature = "";
          this.render();
        }
      }),
      UIManager.createButton({
        label: "Вид",
        small: true,
        active: firstPerson,
        title: "Вид от первого лица",
        onClick: () => {
          if (firstPerson) {
            CameraController.exitFirstPerson();
            this._firstPersonId = null;
          } else {
            CameraController.stopFollow();
            this._followedId = null;

            CameraController.setFirstPerson(this._createCameraTarget(entity));
            this._firstPersonId = entity.id;
          }

          this._signature = "";
          this.render();
        }
      }),
      UIManager.createButton({
        label: "Закрыть",
        small: true,
        onClick: () => UIManager.clearSelection()
      })
    ]);
  }

  /**
   * Создать адаптер цели камеры для игровой сущности.
   *
   * Позиция читается через геттер, поэтому камера
   * следует за движущейся буквой или транспортом.
   *
   * @private
   * @param {object} entity
   * @returns {object}
   */
  _createCameraTarget(entity) {
    return {
      id: entity.id,

      get position() {
        return {
          x: Number.isFinite(entity.worldX) ? entity.worldX : 0,
          y: 0,
          z: Number.isFinite(entity.worldZ) ? entity.worldZ : 0
        };
      },

      getWorldDirection(target) {
        let dx = 0;
        let dz = -1;

        if (entity.direction) {
          dx = entity.direction.x;
          dz = entity.direction.z;
        } else if (
          Array.isArray(entity.path) &&
          entity.pathIndex < entity.path.length
        ) {
          const next = entity.path[entity.pathIndex];
          const world = MapGrid.tileToWorld(next.x, next.z);

          dx = world.x - entity.worldX;
          dz = world.z - entity.worldZ;
        }

        const length = Math.hypot(dx, dz) || 1;

        target.x = dx / length;
        target.y = 0;
        target.z = dz / length;

        return target;
      }
    };
  }

  // ==========================================================
  // Вспомогательные методы
  // ==========================================================

  /**
   * Соединена ли дверь с тротуаром.
   *
   * @private
   * @param {object} building
   * @returns {boolean}
   */
  _doorConnected(building) {
    if (!building.door) {
      return false;
    }

    return MapGrid.isWalkable(building.door.x, building.door.z);
  }

  /**
   * Соединён ли гараж с дорогой.
   *
   * @private
   * @param {object} building
   * @returns {boolean}
   */
  _garageConnected(building) {
    if (!building.garage) {
      return false;
    }

    return MapGrid.isDriveable(building.garage.x, building.garage.z);
  }

  /**
   * Название бонуса настроения.
   *
   * @private
   * @param {string} effectId
   * @returns {string}
   */
  _effectLabel(effectId) {
    const labels = {
      goods: "Товары",
      park: "Парк",
      family: "Семья",
      child: "Дети",
      car: "Автомобиль",
      clearWeather: "Ясная погода",
      riverTramRide: "Речная прогулка",
      rabbit: "Кролик",
      laugh: "Смех"
    };

    return labels[effectId] || effectId;
  }

  /**
   * Отформатировать игровое время бонуса.
   *
   * @private
   * @param {number} gameSeconds
   * @returns {string}
   */
  _formatGameDuration(gameSeconds) {
    if (!Number.isFinite(gameSeconds)) {
      return "постоянно";
    }

    const hours = gameSeconds / 3600;

    if (hours >= 24) {
      return `${Math.floor(hours / 24)} сут`;
    }

    if (hours >= 1) {
      return `${hours.toFixed(1)} ч`;
    }

    return `${Math.max(1, Math.round(gameSeconds / 60))} мин`;
  }
}

/**
 * Единый экземпляр информационной панели.
 */
export const InfoPanel = new InfoPanelClass();

export default InfoPanel;