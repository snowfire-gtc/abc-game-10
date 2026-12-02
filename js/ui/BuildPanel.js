// ============================================================
// БУКВОГРАД
// Модуль 34: панель строительства
// Файл: js/ui/BuildPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL
} from "./UIManager.js";

import BuildSystem from "../buildings/BuildSystem.js";
import EconomySystem from "../economy/EconomySystem.js";

/**
 * BuildPanel — панель строительства.
 *
 * Слева расположена вертикальная полоса категорий,
 * справа от неё — панель пунктов выбранной категории.
 */
class BuildPanelClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Выбранная категория.
     *
     * @type {string|null}
     */
    this.selectedCategoryId = null;

    /**
     * Кнопки категорий.
     *
     * @type {Map<string, HTMLElement>}
     */
    this.categoryButtons = new Map();

    /**
     * Кнопки пунктов строительства.
     *
     * @type {Map<string, object>}
     */
    this.itemEntries = new Map();

    /**
     * Ссылки на элементы панели.
     *
     * @type {object}
     */
    this.elements = {};
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  /**
   * Инициализация панели строительства.
   *
   * @returns {boolean}
   */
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

    this._build(container);
    this._bindEvents();

    UIManager.registerPanel(UI_PANEL.BUILD, {
      element: container,
      open: true,
      render: () => this.render()
    });

    this.initialized = true;

    this.render();

    return true;
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    // Пробел — поворот здания при постройке.
    EventBus.on(INPUT_EVENTS.ROTATE_BUILDING_REQUESTED, () => {
      if (!BuildSystem.active) {
        return;
      }

      BuildSystem.rotate();
      this.render();
    });

    // ESC — выход из режима строительства.
    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (UIManager.isModalOpen()) {
        return;
      }

      if (BuildSystem.active) {
        BuildSystem.exitBuildMode();
      }

      this.selectedCategoryId = null;
      this._rebuildItems();
      this.render();
    });

    EventBus.on(EVENTS.BUILD.MODE_ENTERED, (payload) => {
      if (payload && payload.category) {
        this.selectedCategoryId = payload.category;
        this._rebuildItems();
      }

      this.render();
    });

    EventBus.on(EVENTS.BUILD.MODE_EXITED, () => {
      this.render();
    });

    EventBus.on(EVENTS.BUILD.BUILDING_ROTATED, () => {
      this.render();
    });

    EventBus.on(EVENTS.BUILD.GHOST_UPDATED, () => {
      UIManager.markDirty(UI_PANEL.BUILD);
    });

    EventBus.on(EVENTS.BUILD.ENTRANCE_WARNING, (payload) => {
      if (!payload || !Array.isArray(payload.warnings)) {
        return;
      }

      for (const warning of payload.warnings) {
        UIManager.notify(warning, "warning", 5);
      }
    });

    EventBus.on(EVENTS.BUILD.OBJECT_FAILED, (payload) => {
      const message =
        payload && Array.isArray(payload.errors) && payload.errors.length
          ? payload.errors[0]
          : "Нельзя построить в этом месте";

      UIManager.notify(message, "danger", 3);
    });

    EventBus.on(EVENTS.ECONOMY.TOKENS_CHANGED, () => {
      UIManager.markDirty(UI_PANEL.BUILD);
    });
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  /**
   * Построить структуру панели.
   *
   * @private
   * @param {HTMLElement} container
   */
  _build(container) {
    clearElement(container);

    this.elements.title = createElement("span", {
      className: "build-header",
      text: "Строительство"
    });

    this.elements.hint = createElement("span", {
      className: "muted small",
      text: "Выберите категорию"
    });

    const header = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [this.elements.title, this.elements.hint]
    );

    // Полоса категорий.
    this.elements.categories = createElement("div", {
      className: "build-categories"
    });

    this.categoryButtons.clear();

    for (const category of BuildSystem.getCategories()) {
      const button = createElement(
        "button",
        {
          className: "build-category-btn",
          title: category.label,
          onClick: () => this._onCategoryClick(category.id)
        },
        [
          createElement("span", { className: "cat-icon", text: category.icon }),
          createElement("span", { text: category.label })
        ]
      );

      button.type = "button";

      this.categoryButtons.set(category.id, button);
      this.elements.categories.appendChild(button);
    }

    // Панель пунктов категории.
    this.elements.items = createElement("div", { className: "build-items" });

    const body = createElement("div", { className: "build-body" }, [
      this.elements.categories,
      this.elements.items
    ]);

    // Управление уровнем типографии.
    this.elements.typographyLevelLabel = createElement("span", {
      className: "small",
      text: "Ур. 1"
    });

    const typographyRow = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("span", { className: "small muted", text: "Типография" }),
        createElement("div", { className: "row" }, [
          UIManager.createButton({
            label: "−",
            small: true,
            iconOnly: true,
            title: "Понизить уровень",
            onClick: () => this._changeTypographyLevel(-1)
          }),
          this.elements.typographyLevelLabel,
          UIManager.createButton({
            label: "+",
            small: true,
            iconOnly: true,
            title: "Повысить уровень",
            onClick: () => this._changeTypographyLevel(1)
          })
        ])
      ]
    );

    this.elements.typographyRow = typographyRow;
    typographyRow.hidden = true;

    // Строка состояния.
    this.elements.status = createElement("div", {
      className: "small",
      text: ""
    });

    this.elements.rotation = createElement("div", {
      className: "small muted",
      text: ""
    });

    container.appendChild(header);
    container.appendChild(body);
    container.appendChild(typographyRow);
    container.appendChild(this.elements.rotation);
    container.appendChild(this.elements.status);

    this._rebuildItems();
  }

  /**
   * Перестроить список пунктов выбранной категории.
   *
   * @private
   */
  _rebuildItems() {
    if (!this.elements.items) {
      return;
    }

    clearElement(this.elements.items);
    this.itemEntries.clear();

    if (!this.selectedCategoryId) {
      this.elements.items.appendChild(
        createElement("div", {
          className: "muted small",
          text: "Выберите категорию слева, чтобы увидеть доступные объекты."
        })
      );

      return;
    }

    const items = BuildSystem.getItemsByCategory(this.selectedCategoryId);

    for (const item of items) {
      const nameNode = createElement("div", {
        className: "build-item-name",
        text: item.label
      });

      const priceNode = createElement("span", { text: "" });
      const sizeNode = createElement("span", { text: "" });

      const meta = createElement("div", { className: "build-item-meta" }, [
        priceNode,
        sizeNode
      ]);

      const desc = createElement("div", {
        className: "build-item-desc",
        text: item.description || ""
      });

      const node = createElement(
        "div",
        {
          className: "build-item",
          onClick: () => this._onItemClick(item.id)
        },
        [nameNode, meta, desc]
      );

      UIManager.attachTooltip(node, item.description || item.label);

      this.itemEntries.set(item.id, {
        item,
        node,
        priceNode,
        sizeNode
      });

      this.elements.items.appendChild(node);
    }
  }

  // ==========================================================
  // Обработчики
  // ==========================================================

  /**
   * Щелчок по категории.
   *
   * Повторный щелчок по выбранной категории
   * выходит из режима строительства.
   *
   * @private
   * @param {string} categoryId
   */
  _onCategoryClick(categoryId) {
    if (this.selectedCategoryId === categoryId) {
      this.selectedCategoryId = null;

      if (BuildSystem.active) {
        BuildSystem.exitBuildMode();
      }

      this._rebuildItems();
      this.render();

      return;
    }

    this.selectedCategoryId = categoryId;

    this._rebuildItems();
    this.render();
  }

  /**
   * Щелчок по пункту строительства.
   *
   * @private
   * @param {string} itemId
   */
  _onItemClick(itemId) {
    const item = BuildSystem.getItem(itemId);

    if (!item) {
      return;
    }

    const price = BuildSystem.getItemPrice(item);

    if (!EconomySystem.canPlayerAfford(price)) {
      UIManager.notify(
        `Недостаточно токенов: нужно ${UIManager.formatTokens(price)}₮`,
        "warning",
        3
      );

      return;
    }

    BuildSystem.toggleBuildMode(itemId);

    this.render();
  }

  /**
   * Изменить уровень типографии.
   *
   * @private
   * @param {number} delta
   */
  _changeTypographyLevel(delta) {
    const maxLevel = CONFIG.BUILDINGS.typography.maxLevel;

    const next = Math.max(
      1,
      Math.min(maxLevel, BuildSystem.typographyLevel + delta)
    );

    BuildSystem.setTypographyLevel(next);

    this.render();
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновить состояние панели.
   */
  render() {
    if (!this.initialized) {
      return;
    }

    const activeItem = BuildSystem.currentItem;
    const buildActive = BuildSystem.active;

    // Подсветка категорий.
    for (const [categoryId, button] of this.categoryButtons.entries()) {
      UIManager.setActive(button, categoryId === this.selectedCategoryId);
    }

    // Подсказка в заголовке.
    if (buildActive && activeItem) {
      this.elements.hint.textContent = "ESC — выход, пробел — поворот";
    } else if (this.selectedCategoryId) {
      this.elements.hint.textContent = "Выберите объект";
    } else {
      this.elements.hint.textContent = "Выберите категорию";
    }

    // Пункты категории.
    for (const entry of this.itemEntries.values()) {
      const price = BuildSystem.getItemPrice(entry.item);
      const footprint = this._getItemFootprintSafe(entry.item);

      entry.priceNode.textContent = `${UIManager.formatTokens(price)}₮`;
      entry.sizeNode.textContent = `${footprint.width}×${footprint.depth}`;

      const affordable = EconomySystem.canPlayerAfford(price);

      entry.node.style.opacity = affordable ? "1" : "0.45";

      const isActive =
        buildActive && activeItem && activeItem.id === entry.item.id;

      UIManager.setActive(entry.node, isActive);
    }

    // Управление уровнем типографии.
    const showTypography =
      this.selectedCategoryId === "building";

    this.elements.typographyRow.hidden = !showTypography;

    if (showTypography) {
      const level = BuildSystem.typographyLevel;
      const size = BuildSystem.getItemFootprint({
        id: "typography",
        buildingType: "typography",
        dynamicSize: true,
        size: [3, 2]
      });

      this.elements.typographyLevelLabel.textContent =
        `Ур. ${level} · ${size.width}×${size.depth}`;
    }

    // Поворот.
    if (buildActive) {
      this.elements.rotation.textContent =
        `Поворот: ${BuildSystem.rotation}°`;
    } else {
      this.elements.rotation.textContent = "";
    }

    this._renderStatus();
  }

  /**
   * Обновить строку состояния.
   *
   * @private
   */
  _renderStatus() {
    const statusNode = this.elements.status;

    if (!BuildSystem.active || !BuildSystem.currentItem) {
      statusNode.textContent = "";
      statusNode.style.color = "";
      return;
    }

    const ghost = BuildSystem.lastGhost;

    if (!ghost) {
      statusNode.textContent = "Наведите курсор на карту";
      statusNode.style.color = CONFIG.COLORS.muted;
      return;
    }

    if (!ghost.canAfford) {
      statusNode.textContent =
        `Недостаточно токенов: ${UIManager.formatTokens(ghost.price)}₮`;
      statusNode.style.color = CONFIG.COLORS.danger;
      return;
    }

    if (!ghost.valid) {
      statusNode.textContent = ghost.errors.length
        ? ghost.errors[0]
        : "Нельзя построить в этом месте";

      statusNode.style.color = CONFIG.COLORS.danger;
      return;
    }

    if (ghost.warnings.length > 0) {
      statusNode.textContent = ghost.warnings[0];
      statusNode.style.color = CONFIG.COLORS.warning;
      return;
    }

    statusNode.textContent =
      `Можно строить · ${UIManager.formatTokens(ghost.price)}₮`;

    statusNode.style.color = CONFIG.COLORS.success;
  }

  /**
   * Безопасно получить размер пункта.
   *
   * @private
   * @param {object} item
   * @returns {{width:number, depth:number}}
   */
  _getItemFootprintSafe(item) {
    // Для пунктов вне текущего режима строительства
    // размер считаем без поворота.
    if (
      BuildSystem.currentItem &&
      BuildSystem.currentItem.id === item.id
    ) {
      return BuildSystem.getItemFootprint(item);
    }

    if (item.dynamicSize && item.buildingType === "typography") {
      const previousRotation = BuildSystem.rotation;

      BuildSystem.rotation = 0;
      const footprint = BuildSystem.getItemFootprint(item);
      BuildSystem.rotation = previousRotation;

      return footprint;
    }

    if (Array.isArray(item.size)) {
      return {
        width: item.size[0],
        depth: item.size[1]
      };
    }

    return { width: 1, depth: 1 };
  }
}

/**
 * Единый экземпляр панели строительства.
 */
export const BuildPanel = new BuildPanelClass();

export default BuildPanel;