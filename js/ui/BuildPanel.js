// ============================================================
// БУКВОГРАД
// Панель строительства
// Файл: js/ui/BuildPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import BuildSystem, { BUILD_CATEGORY } from "../buildings/BuildSystem.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL
} from "./UIManager.js";

const DEMOLISH_ITEM_ID = "demolish";

class BuildPanelClass {
  constructor() {
    this.initialized = false;

    this.category = BUILD_CATEGORY.ROAD;

    this.elements = {};
    this.categoryButtons = new Map();
    this.itemButtons = new Map();

    this._itemsSignature = "";
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const container = UIManager.getContainer(CONFIG.UI_IDS.buildPanel);

    if (!container) {
      console.warn("[BuildPanel] Контейнер панели строительства не найден.");
      return false;
    }

    this.container = container;

    this._build();
    this._bindEvents();

    UIManager.registerPanel(UI_PANEL.BUILD, {
      container: CONFIG.UI_IDS.buildPanel,
      open: true,
      render: () => this.render()
    });

    this.initialized = true;

    this.selectCategory(this.category);

    return true;
  }

  _bindEvents() {
    const refresh = () => {
      this._itemsSignature = "";
      UIManager.markDirty(UI_PANEL.BUILD);
    };

    EventBus.on(EVENTS.BUILD.MODE_ENTERED, refresh);
    EventBus.on(EVENTS.BUILD.MODE_EXITED, refresh);
    EventBus.on(EVENTS.BUILD.ITEM_SELECTED, refresh);
    EventBus.on(EVENTS.BUILD.BUILDING_ROTATED, refresh);
    EventBus.on(EVENTS.ECONOMY.TOKENS_CHANGED, refresh);
  }

  // ==========================================================
  // Построение
  // ==========================================================

  _build() {
    clearElement(this.container);

    const title = createElement("div", {
      className: "info-title",
      text: "🏗 Строительство"
    });

    this.elements.categoryRow = createElement("div", {
      className: "row",
      style: { flexWrap: "wrap", gap: "6px" }
    });

    this.categoryButtons.clear();

    for (const category of BuildSystem.getCategories()) {
      const button = UIManager.createButton({
        icon: category.icon,
        iconOnly: true,
        small: true,
        title: category.label,
        onClick: () => this._onCategoryClick(category.id)
      });

      UIManager.attachTooltip(button, category.label);

      this.categoryButtons.set(category.id, button);
      this.elements.categoryRow.appendChild(button);
    }

    this.elements.typoRow = createElement("div", {
      className: "row",
      style: { gap: "6px" }
    });

    this.elements.itemList = createElement("div", {
      className: "col",
      style: { gap: "6px" }
    });

    this.elements.hint = createElement("div", {
      className: "muted small",
      text: ""
    });

    this.container.appendChild(title);
    this.container.appendChild(this.elements.categoryRow);
    this.container.appendChild(UIManager.createDivider());
    this.container.appendChild(this.elements.typoRow);
    this.container.appendChild(this.elements.itemList);
    this.container.appendChild(this.elements.hint);
  }

  // ==========================================================
  // Категории
  // ==========================================================

  /**
   * Пиктограмма «Снос» работает напрямую:
   * одно нажатие включает или выключает режим сноса.
   */
  _onCategoryClick(categoryId) {
    if (categoryId === BUILD_CATEGORY.DEMOLISH) {
      BuildSystem.toggleBuildMode(DEMOLISH_ITEM_ID);

      this._itemsSignature = "";
      UIManager.markDirty(UI_PANEL.BUILD);

      return;
    }

    if (
      BuildSystem.active &&
      BuildSystem.currentItem &&
      BuildSystem.currentItem.id === DEMOLISH_ITEM_ID
    ) {
      BuildSystem.exitBuildMode();
    }

    this.selectCategory(categoryId);
  }

  selectCategory(categoryId) {
    this.category = categoryId;

    this._itemsSignature = "";

    this.render();
  }

  // ==========================================================
  // Отрисовка
  // ==========================================================

  render() {
    if (!this.initialized) {
      return;
    }

    const inDemolish =
      BuildSystem.active &&
      BuildSystem.currentItem &&
      BuildSystem.currentItem.id === DEMOLISH_ITEM_ID;

    for (const [id, button] of this.categoryButtons.entries()) {
      if (id === BUILD_CATEGORY.DEMOLISH) {
        UIManager.setActive(button, inDemolish);
      } else {
        UIManager.setActive(button, id === this.category && !inDemolish);
      }
    }

    this._renderTypographyRow();
    this._renderItems(inDemolish);
    this._renderHint(inDemolish);
  }

  _renderHint(inDemolish) {
    if (inDemolish) {
      this.elements.hint.textContent = "";
      return;
    }

    if (!BuildSystem.active || !BuildSystem.currentItem) {
      this.elements.hint.textContent = "Выберите предмет из списка.";
      return;
    }

    if (this._currentRotatable()) {
      this.elements.hint.textContent =
        `Пробел — поворот (${BuildSystem.rotation}°), ESC — выход, ЛКМ — поставить.`;
    } else {
      this.elements.hint.textContent =
        "Поворот для этого объекта недоступен. ESC — выход, ЛКМ — поставить.";
    }
  }

  _renderTypographyRow() {
    clearElement(this.elements.typoRow);

    if (this.category !== BUILD_CATEGORY.BUILDING) {
      return;
    }

    const level = BuildSystem.typographyLevel;

    const maxLevel =
      (CONFIG.BUILDINGS.typography && CONFIG.BUILDINGS.typography.maxLevel) || 9;

    const item = BuildSystem.getItem("typography");
    const price = item ? BuildSystem.getItemPrice(item) : 0;

    this.elements.typoRow.appendChild(
      UIManager.createButton({
        label: "−",
        iconOnly: true,
        small: true,
        disabled: level <= 1,
        onClick: () => {
          BuildSystem.setTypographyLevel(level - 1);
          this._itemsSignature = "";
          UIManager.markDirty(UI_PANEL.BUILD);
        }
      })
    );

    this.elements.typoRow.appendChild(
      createElement("span", {
        className: "small",
        text: `Типография ур. ${level} · ${UIManager.formatTokens(price)}₮`
      })
    );

    this.elements.typoRow.appendChild(
      UIManager.createButton({
        label: "+",
        iconOnly: true,
        small: true,
        disabled: level >= maxLevel,
        onClick: () => {
          BuildSystem.setTypographyLevel(level + 1);
          this._itemsSignature = "";
          UIManager.markDirty(UI_PANEL.BUILD);
        }
      })
    );
  }

  _renderItems(inDemolish) {
    const signature = `${this.category}|${BuildSystem.typographyLevel}|${inDemolish}`;

    if (signature !== this._itemsSignature) {
      this._itemsSignature = signature;

      clearElement(this.elements.itemList);
      this.itemButtons.clear();

      if (inDemolish) {
        this.elements.itemList.appendChild(
          createElement("div", {
            className: "muted small",
            text:
              "Режим сноса активен. Нажмите на объект или покрытие на карте, " +
              "чтобы удалить его. ESC или повторное нажатие ⛏ — выход."
          })
        );
      } else {
        const items = BuildSystem.getItemsByCategory(this.category);

        for (const item of items) {
          const footprint = BuildSystem.getItemFootprint(item);
          const price = BuildSystem.getItemPrice(item);

          const button = UIManager.createButton({
            label: item.label,
            small: true,
            onClick: () => {
              BuildSystem.toggleBuildMode(item.id);
              this._itemsSignature = "";
              UIManager.markDirty(UI_PANEL.BUILD);
            }
          });

          UIManager.attachTooltip(
            button,
            `${item.description} Размер ${footprint.width}×${footprint.depth}, цена ${price}₮.`
          );

          button.appendChild(
            UIManager.createBadge(`${UIManager.formatTokens(price)}₮`)
          );

          this.itemButtons.set(item.id, button);
          this.elements.itemList.appendChild(button);
        }
      }
    }

    const activeId =
      BuildSystem.active && BuildSystem.currentItem
        ? BuildSystem.currentItem.id
        : null;

    for (const [id, button] of this.itemButtons.entries()) {
      UIManager.setActive(button, id === activeId);
    }
  }

  /**
   * Можно ли выбранный предмет повернуть.
   */
  _currentRotatable() {
    if (!BuildSystem.active || !BuildSystem.currentItem) {
      return false;
    }

    const item = BuildSystem.currentItem;

    if (item.dynamicSize && item.buildingType === "typography") {
      return false;
    }

    const size = Array.isArray(item.size) ? item.size : [1, 1];

    return size[0] !== size[1];
  }
}

export const BuildPanel = new BuildPanelClass();

export default BuildPanel;