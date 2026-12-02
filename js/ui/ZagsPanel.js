// ============================================================
// БУКВОГРАД
// Модуль 45: панель ЗАГСа
// Файл: js/ui/ZagsPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

import FamilySystem, { canFormSyllable } from "../families/FamilySystem.js";
import BuildingRegistry, { BUILDING_STATE } from "../buildings/BuildingRegistry.js";
import BuildSystem from "../buildings/BuildSystem.js";
import { EntityManager } from "../entities/EntityManager.js";

import UIManager, {
  createElement,
  clearElement,
  NOTIFICATION_TYPE
} from "./UIManager.js";

/**
 * Вкладки панели ЗАГСа.
 */
const TABS = Object.freeze([
  { id: "families", label: "Семьи", icon: "♥" },
  { id: "singles", label: "Одинокие", icon: "🔤" },
  { id: "pending", label: "Пары", icon: "💞" },
  { id: "housing", label: "Жильё", icon: "🏠" }
]);

/**
 * Сколько записей показывать в списке за один раз.
 */
const LIST_LIMIT = 40;

/**
 * ZagsPanel — семьи-слоги, знакомства и жилплощадь.
 */
class ZagsPanelClass {
  constructor() {
    this.initialized = false;

    this.tab = "families";

    this.elements = {};
    this.tabButtons = new Map();

    this._signature = "";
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
      console.warn("[ZagsPanel] Корень интерфейса не найден.");
      return false;
    }

    const element = createElement("div", {
      className: "panel",
      style: {
        left: "50%",
        transform: "translateX(-50%)",
        top: "76px",
        width: "min(640px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 210px)",
        overflow: "auto",
        zIndex: "34",
        display: "flex",
        flexDirection: "column",
        gap: "10px"
      }
    });

    uiRoot.appendChild(element);
    this.element = element;

    this._build();
    this._bindEvents();

    UIManager.registerPanel("zags", {
      element,
      open: false,
      render: () => this.render(),
      onOpen: () => {
        // Системные панели не должны накладываться друг на друга.
        if (UIManager.isPanelOpen("settings")) {
          UIManager.closePanel("settings");
        }

        if (UIManager.isPanelOpen("dictionary")) {
          UIManager.closePanel("dictionary");
        }

        this._signature = "";
      }
    });

    this.initialized = true;

    return true;
  }

  _bindEvents() {
    const invalidate = () => {
      this._signature = "";
      UIManager.markDirty("zags");
    };

    EventBus.on(EVENTS.FAMILY.CREATED, invalidate);
    EventBus.on(EVENTS.FAMILY.REJECTED, invalidate);
    EventBus.on(EVENTS.FAMILY.CHILD_BORN, invalidate);
    EventBus.on(EVENTS.FAMILY.CHILD_LEFT_FAMILY, invalidate);
    EventBus.on(EVENTS.FAMILY.BUDGET_CHANGED, invalidate);
    EventBus.on(EVENTS.FAMILY.HOUSING_RESERVED, invalidate);
    EventBus.on(EVENTS.FAMILY.HOUSING_RELEASED, invalidate);
    EventBus.on(EVENTS.FAMILY.HOUSING_NOT_ENOUGH, invalidate);
    EventBus.on(EVENTS.FAMILY.INHERITANCE_TRANSFERRED, invalidate);

    EventBus.on(EVENTS.BUILDING.PLACED, invalidate);
    EventBus.on(EVENTS.BUILDING.DAMAGED, invalidate);
    EventBus.on(EVENTS.BUILDING.REPAIRED, invalidate);
    EventBus.on(EVENTS.BUILDING.DEMOLISHED, invalidate);

    EventBus.on(EVENTS.LETTER.SPAWNED, invalidate);
    EventBus.on(EVENTS.LETTER.DIED, invalidate);
    EventBus.on(EVENTS.TIME.DAY_CHANGED, invalidate);

    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (UIManager.isPanelOpen("zags") && !UIManager.isModalOpen()) {
        UIManager.closePanel("zags");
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
        createElement("span", { className: "info-title", text: "♥ ЗАГС" }),
        UIManager.createButton({
          icon: "✕",
          iconOnly: true,
          small: true,
          title: "Закрыть панель ЗАГСа",
          onClick: () => UIManager.closePanel("zags")
        })
      ]
    );

    this.elements.summary = createElement("div", { className: "col" });
    this.elements.requirements = createElement("div", { className: "col" });
    this.elements.actions = createElement("div", {
      className: "row",
      style: { flexWrap: "wrap", gap: "6px" }
    });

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
    this.element.appendChild(this.elements.summary);
    this.element.appendChild(this.elements.requirements);
    this.element.appendChild(this.elements.actions);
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
  // Данные
  // ==========================================================

  _collect() {
    const state = FamilySystem.getZagsPanelState();
    const housing = BuildingRegistry.getHousingStats();

    const zagsBuildings = BuildingRegistry.getBuildingsByType("zags");

    const workingZags = zagsBuildings.filter(
      (building) => building.state === BUILDING_STATE.NORMAL
    );

    const pairs = this._findCompatiblePairs(state.singles);

    let children = 0;

    for (const family of state.families) {
      children += family.childIds.length;
    }

    return {
      state,
      housing,
      zagsCount: zagsBuildings.length,
      workingZagsCount: workingZags.length,
      pairs,
      children
    };
  }

  _findCompatiblePairs(singles) {
    const pairs = [];

    for (let i = 0; i < singles.length; i += 1) {
      for (let j = i + 1; j < singles.length; j += 1) {
        const a = singles[i];
        const b = singles[j];

        if (!canFormSyllable(a.char, b.char)) {
          continue;
        }

        pairs.push({
          a,
          b,
          syllable: `${a.char}${b.char}`,
          hasHousing: Boolean(
            (a.homeId && BuildingRegistry.getFreeHousingSlot(a.homeId)) ||
              (b.homeId && BuildingRegistry.getFreeHousingSlot(b.homeId))
          )
        });
      }
    }

    return pairs;
  }

  _buildSignature(data) {
    const families = data.state.families
      .map(
        (family) =>
          `${family.id}:${family.memberIds.length}:${family.childIds.length}:` +
          `${family.sharedTokens}:${family.childCooldownDays}:${family.homeId}`
      )
      .join(",");

    const singles = data.state.singles
      .map((letter) => `${letter.id}:${letter.tokens}:${letter.homeId}`)
      .join(",");

    const pending = data.state.pendingMarriages
      .map((item) => `${item.id}:${item.state}:${Math.round(item.timer)}`)
      .join(",");

    const housing =
      `${data.housing.capacity}:${data.housing.occupied}:` +
      `${data.housing.reserved}:${data.housing.free}`;

    return (
      `${this.tab}|${families}|${singles}|${pending}|${housing}|` +
      `${data.workingZagsCount}|${data.pairs.length}`
    );
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  render() {
    if (!this.initialized || !UIManager.isPanelOpen("zags")) {
      return;
    }

    const data = this._collect();
    const signature = this._buildSignature(data);

    if (signature === this._signature) {
      return;
    }

    this._signature = signature;

    this._renderSummary(data);
    this._renderRequirements(data);
    this._renderActions(data);
    this._renderContent(data);
  }

  _renderSummary(data) {
    clearElement(this.elements.summary);

    this.elements.summary.appendChild(
      UIManager.createDataBlock([
        { label: "Семей-слогов", value: data.state.families.length },
        { label: "Детей в семьях", value: data.children },
        { label: "Одиноких букв", value: data.state.singles.length },
        { label: "Пар в регистрации", value: data.state.pendingMarriages.length },
        {
          label: "Жилплощадь свободна",
          value: `${data.housing.free} из ${data.housing.capacity}`
        }
      ])
    );
  }

  _renderRequirements(data) {
    clearElement(this.elements.requirements);

    const items = [
      {
        ok: data.workingZagsCount > 0,
        text:
          data.workingZagsCount > 0
            ? `ЗАГС работает (${data.workingZagsCount})`
            : data.zagsCount > 0
              ? "ЗАГС повреждён — почините здание"
              : "ЗАГС не построен"
      },
      {
        ok: data.housing.free > 0,
        text:
          data.housing.free > 0
            ? `Свободных клеток жилья: ${data.housing.free}`
            : "Нет свободной жилплощади для переезда"
      },
      {
        ok: data.state.singles.length >= 2,
        text: `Одиноких взрослых букв: ${data.state.singles.length}`
      },
      {
        ok: data.pairs.length > 0,
        text:
          data.pairs.length > 0
            ? `Возможных слогов: ${data.pairs.length}`
            : "Среди одиноких нет совместимых слогов"
      }
    ];

    const list = createElement("div", { className: "col" });

    for (const item of items) {
      list.appendChild(
        createElement(
          "div",
          {
            className: "row",
            style: { gap: "8px" }
          },
          [
            createElement("span", {
              text: item.ok ? "✓" : "✕",
              style: {
                color: item.ok ? CONFIG.COLORS.success : CONFIG.COLORS.danger,
                fontWeight: "800"
              }
            }),
            createElement("span", { className: "small", text: item.text })
          ]
        )
      );
    }

    const rules = createElement("div", {
      className: "muted small",
      text:
        `Шанс знакомства при встрече: ${Math.round(CONFIG.FAMILIES.meetingChance * 100)}%. ` +
        `Дети раз в ${CONFIG.FAMILIES.childIntervalMinDays}–${CONFIG.FAMILIES.childIntervalMaxDays} суток. ` +
        `Подарок города: ${CONFIG.FAMILIES.familyCreationGift}₮ за семью и ` +
        `${CONFIG.FAMILIES.childBirthGift}₮ за рождение.`
    });

    this.elements.requirements.appendChild(
      UIManager.createInfoSection("Условия брака", [list, rules])
    );
  }

  _renderActions(data) {
    clearElement(this.elements.actions);

    if (data.workingZagsCount === 0) {
      this.elements.actions.appendChild(
        UIManager.createButton({
          label: "Построить ЗАГС",
          small: true,
          active: true,
          onClick: () => this._enterBuild("zags", "ЗАГС")
        })
      );
    }

    if (data.housing.free === 0) {
      this.elements.actions.appendChild(
        UIManager.createButton({
          label: "Построить жильё",
          small: true,
          active: true,
          onClick: () => this._enterBuild("house", "Жилой дом")
        })
      );
    }

    if (data.workingZagsCount > 0 && data.housing.free > 0) {
      this.elements.actions.appendChild(
        createElement("span", {
          className: "muted small",
          text:
            "Условия выполнены: буквы будут знакомиться на прогулках " +
            "и сами пойдут в ЗАГС."
        })
      );
    }
  }

  _renderContent(data) {
    clearElement(this.elements.content);

    if (this.tab === "families") {
      this._renderFamilies(data);
      return;
    }

    if (this.tab === "singles") {
      this._renderSingles(data);
      return;
    }

    if (this.tab === "pending") {
      this._renderPending(data);
      return;
    }

    this._renderHousing(data);
  }

  // ----------------------------------------------------------
  // Семьи
  // ----------------------------------------------------------

  _renderFamilies(data) {
    const families = data.state.families;

    if (!families.length) {
      this.elements.content.appendChild(
        createElement("div", {
          className: "muted small",
          text:
            "Семей пока нет. Буквы знакомятся на прогулках: им нужны ЗАГС " +
            "и свободная клетка жилья."
        })
      );

      return;
    }

    const list = createElement("div", { className: "list" });

    for (const family of families.slice(0, LIST_LIMIT)) {
      const members = createElement("div", {
        className: "row",
        style: { flexWrap: "wrap", gap: "4px" }
      });

      for (const memberId of family.memberIds) {
        const member = EntityManager.getEntity(memberId);

        if (!member) {
          continue;
        }

        const isChild = family.childIds.includes(memberId);

        members.appendChild(
          UIManager.createButton({
            label: member.char,
            small: true,
            iconOnly: true,
            active: !isChild,
            title: isChild
              ? `Ребёнок ${member.char}, ${member.ageDays} сут`
              : `Родитель ${member.char}`,
            onClick: () => this._selectLetter(memberId)
          })
        );
      }

      const home = family.homeId
        ? BuildingRegistry.getBuilding(family.homeId)
        : null;

      const info = createElement("div", { className: "col" }, [
        createElement(
          "div",
          { className: "row", style: { gap: "8px" } },
          [
            createElement("strong", { text: family.syllable || "—" }),
            UIManager.createBadge(`${family.memberIds.length} чел.`),
            UIManager.createBadge(`детей ${family.childIds.length}`)
          ]
        ),
        members,
        createElement("span", {
          className: "muted small",
          text:
            `Бюджет: ${UIManager.formatTokens(family.sharedTokens)}₮ · ` +
            `следующий ребёнок через ${Math.max(0, family.childCooldownDays)} сут`
        })
      ]);

      const controls = createElement("div", { className: "row" }, [
        UIManager.createButton({
          label: "Дом",
          small: true,
          disabled: !home,
          title: home ? "Показать дом семьи" : "У семьи нет дома",
          onClick: () => this._selectBuilding(family.homeId)
        })
      ]);

      list.appendChild(
        createElement(
          "div",
          {
            className: "list-item row",
            style: { justifyContent: "space-between", width: "100%", gap: "10px" }
          },
          [info, controls]
        )
      );
    }

    this.elements.content.appendChild(list);

    if (families.length > LIST_LIMIT) {
      this.elements.content.appendChild(
        createElement("div", {
          className: "muted small",
          text: `Показаны первые ${LIST_LIMIT} из ${families.length} семей.`
        })
      );
    }
  }

  // ----------------------------------------------------------
  // Одинокие
  // ----------------------------------------------------------

  _renderSingles(data) {
    const singles = data.state.singles;

    if (!singles.length) {
      this.elements.content.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Одиноких взрослых букв нет."
        })
      );
    } else {
      const list = createElement("div", { className: "list" });

      for (const letter of singles.slice(0, LIST_LIMIT)) {
        const home = letter.homeId
          ? BuildingRegistry.getBuilding(letter.homeId)
          : null;

        const freeHere = letter.homeId
          ? Boolean(BuildingRegistry.getFreeHousingSlot(letter.homeId))
          : false;

        const info = createElement("div", { className: "col" }, [
          createElement(
            "div",
            { className: "row", style: { gap: "8px" } },
            [
              createElement("strong", { text: letter.char }),
              UIManager.createBadge(`${letter.ageDays} сут`),
              UIManager.createBadge(
                `${UIManager.formatTokens(letter.tokens)}₮`
              ),
              freeHere
                ? UIManager.createBadge("жильё свободно", true)
                : UIManager.createBadge("нет места")
            ]
          ),
          createElement("span", {
            className: "muted small",
            text: home
              ? `Дом: ${home.label} (${home.x}, ${home.z})`
              : "Своего дома нет"
          })
        ]);

        list.appendChild(
          createElement(
            "div",
            {
              className: "list-item row",
              style: { justifyContent: "space-between", width: "100%" }
            },
            [
              info,
              UIManager.createButton({
                label: "Открыть",
                small: true,
                onClick: () => this._selectLetter(letter.id)
              })
            ]
          )
        );
      }

      this.elements.content.appendChild(list);
    }

    // Возможные слоги.
    const pairsBlock = createElement("div", { className: "col" });

    if (!data.pairs.length) {
      pairsBlock.appendChild(
        createElement("div", {
          className: "muted small",
          text:
            "Совместимых слогов нет: для брака нужна пара, где есть гласная " +
            "и буквы различаются."
        })
      );
    } else {
      const pairList = createElement("div", {
        className: "row",
        style: { flexWrap: "wrap", gap: "6px" }
      });

      for (const pair of data.pairs.slice(0, 24)) {
        pairList.appendChild(
          UIManager.createButton({
            label: `${pair.syllable}${pair.hasHousing ? " ✓" : ""}`,
            small: true,
            active: pair.hasHousing,
            title: pair.hasHousing
              ? `${pair.a.char} + ${pair.b.char}: есть свободное жильё`
              : `${pair.a.char} + ${pair.b.char}: нет свободного жилья`,
            onClick: () => this._selectLetter(pair.a.id)
          })
        );
      }

      pairsBlock.appendChild(pairList);
    }

    this.elements.content.appendChild(
      UIManager.createInfoSection("Возможные слоги", [pairsBlock])
    );
  }

  // ----------------------------------------------------------
  // Пары в процессе
  // ----------------------------------------------------------

  _renderPending(data) {
    const pending = data.state.pendingMarriages;

    if (!pending.length) {
      this.elements.content.appendChild(
        createElement("div", {
          className: "muted small",
          text:
            "Сейчас никто не идёт в ЗАГС. Пары отправляются туда после встречи " +
            "на прогулке."
        })
      );

      return;
    }

    const list = createElement("div", { className: "list" });

    for (const item of pending) {
      const a = EntityManager.getEntity(item.letterAId);
      const b = EntityManager.getEntity(item.letterBId);

      const labelA = a ? a.char : "?";
      const labelB = b ? b.char : "?";

      const progress = Math.max(
        0,
        Math.min(1, item.timeout > 0 ? item.timer / item.timeout : 0)
      );

      const fill = createElement("div", {
        className: "word-progress-fill",
        style: { width: `${Math.round(progress * 100)}%` }
      });

      const bar = createElement("div", { className: "word-progress" }, [fill]);

      const statusText =
        item.state === "ready"
          ? "Готовы к регистрации"
          : "Идут в ЗАГС, держась за руки";

      list.appendChild(
        createElement("div", { className: "list-item col" }, [
          createElement(
            "div",
            { className: "row", style: { gap: "8px" } },
            [
              createElement("strong", { text: `${labelA} + ${labelB}` }),
              UIManager.createBadge(statusText, item.state === "ready")
            ]
          ),
          bar,
          createElement("span", {
            className: "muted small",
            text:
              `Место для переезда зарезервировано · ` +
              `осталось ${Math.max(0, Math.round(item.timeout - item.timer))} с`
          }),
          createElement("div", { className: "row" }, [
            UIManager.createButton({
              label: labelA,
              small: true,
              iconOnly: true,
              disabled: !a,
              onClick: () => this._selectLetter(item.letterAId)
            }),
            UIManager.createButton({
              label: labelB,
              small: true,
              iconOnly: true,
              disabled: !b,
              onClick: () => this._selectLetter(item.letterBId)
            })
          ])
        ])
      );
    }

    this.elements.content.appendChild(list);
  }

  // ----------------------------------------------------------
  // Жильё
  // ----------------------------------------------------------

  _renderHousing(data) {
    const buildings = BuildingRegistry.getBuildingsByCategory("residential");

    if (!buildings.length) {
      this.elements.content.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Жилых домов нет. Семье некуда будет переехать."
        })
      );

      return;
    }

    const list = createElement("div", { className: "list" });

    for (const building of buildings.slice(0, LIST_LIMIT)) {
      const slots = BuildingRegistry.getHousingSlots(building.id);

      const occupied = slots.filter((slot) => slot.occupiedBy).length;
      const reserved = slots.filter((slot) => slot.reservedBy).length;
      const free = slots.length - occupied - reserved;

      const damaged = building.state !== BUILDING_STATE.NORMAL;

      list.appendChild(
        createElement(
          "div",
          {
            className: "list-item row",
            style: { justifyContent: "space-between", width: "100%" }
          },
          [
            createElement("div", { className: "col" }, [
              createElement(
                "div",
                { className: "row", style: { gap: "8px" } },
                [
                  createElement("strong", { text: building.label }),
                  UIManager.createBadge(
                    damaged ? "повреждён" : `свободно ${free}`,
                    !damaged && free > 0
                  )
                ]
              ),
              createElement("span", {
                className: "muted small",
                text:
                  `(${building.x}, ${building.z}) · этажей ${building.floors} · ` +
                  `клеток ${slots.length} · занято ${occupied} · резерв ${reserved}`
              })
            ]),
            UIManager.createButton({
              label: "Открыть",
              small: true,
              onClick: () => this._selectBuilding(building.id)
            })
          ]
        )
      );
    }

    this.elements.content.appendChild(list);

    this.elements.content.appendChild(
      createElement("div", {
        className: "muted small",
        text:
          `Одна клетка дома на каждом этаже вмещает одну букву. ` +
          `Клетка жилплощади стоит ${CONFIG.ECONOMY.housingCellPrice}₮ для буквы.`
      })
    );
  }

  // ==========================================================
  // Действия
  // ==========================================================

  _selectLetter(letterId) {
    if (!letterId) {
      return;
    }

    UIManager.setSelection({ type: "letter", id: letterId });
    UIManager.closePanel("zags");
  }

  _selectBuilding(buildingId) {
    if (!buildingId) {
      return;
    }

    UIManager.setSelection({ type: "building", id: buildingId });
    UIManager.closePanel("zags");
  }

  _enterBuild(itemId, label) {
    BuildSystem.enterBuildMode(itemId);

    UIManager.closePanel("zags");

    UIManager.notify(
      `${label}: выберите место на карте. ESC — выход, пробел — поворот.`,
      NOTIFICATION_TYPE.INFO,
      4
    );
  }
}

/**
 * Единый экземпляр панели ЗАГСа.
 */
export const ZagsPanel = new ZagsPanelClass();

export default ZagsPanel;