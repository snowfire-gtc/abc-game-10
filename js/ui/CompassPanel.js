// ============================================================
// БУКВОГРАД
// Модуль 38: компас и управление видом
// Файл: js/ui/CompassPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL
} from "./UIManager.js";

import CameraController from "../render/CameraController.js";

/**
 * Шаг зума при нажатии пиктограмм.
 *
 * CameraController.zoom использует экспоненциальный множитель,
 * поэтому значение подбирается так, чтобы шаг был около 20%.
 *
 * @type {number}
 */
const ZOOM_BUTTON_DELTA = 220;

/**
 * Подписи сторон света и их положение на розе компаса.
 *
 * Система координат мира:
 * +X — восток, +Z — юг, −X — запад, −Z — север.
 */
const DIRECTIONS = Object.freeze([
  { id: "north", label: "С", left: "50%", top: "13%", className: "north" },
  { id: "south", label: "Ю", left: "50%", top: "87%", className: "south" },
  { id: "west", label: "З", left: "13%", top: "50%", className: "west" },
  { id: "east", label: "В", left: "87%", top: "50%", className: "east" }
]);

/**
 * CompassPanel — компас и управление видом.
 */
class CompassPanelClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Ссылки на элементы панели.
     *
     * @type {object}
     */
    this.elements = {};

    /**
     * Подписи сторон света.
     *
     * @type {Array<HTMLElement>}
     */
    this.directionLabels = [];

    /**
     * Последнее отрисованное приближение.
     *
     * @private
     * @type {number}
     */
    this._lastZoomPercent = -1;

    /**
     * Последний отрисованный режим камеры.
     *
     * @private
     * @type {string}
     */
    this._lastMode = "";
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

    const container = UIManager.getContainer(CONFIG.UI_IDS.compassPanel);

    if (!container) {
      console.warn("[CompassPanel] Контейнер компаса не найден.");
      return false;
    }

    this._build(container);
    this._bindEvents();

    UIManager.registerPanel(UI_PANEL.COMPASS, {
      element: container,
      open: true,
      render: () => this.render()
    });

    this.initialized = true;

    this.frame(0);
    this.render();

    return true;
  }

  /**
   * Подписка на события камеры.
   *
   * @private
   */
  _bindEvents() {
    const markDirty = () => UIManager.markDirty(UI_PANEL.COMPASS);

    EventBus.on(EVENTS.CAMERA.ROTATED, markDirty);
    EventBus.on(EVENTS.CAMERA.ZOOM_CHANGED, markDirty);
    EventBus.on(EVENTS.CAMERA.MODE_CHANGED, markDirty);
    EventBus.on(EVENTS.CAMERA.FOLLOW_STARTED, markDirty);
    EventBus.on(EVENTS.CAMERA.FOLLOW_STOPPED, markDirty);
    EventBus.on(EVENTS.CAMERA.FIRST_PERSON_STARTED, markDirty);
    EventBus.on(EVENTS.CAMERA.FIRST_PERSON_STOPPED, markDirty);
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

    // --------------------------------------------------------
    // Компас
    // --------------------------------------------------------

    const compass = createElement("div", {
      className: "compass",
      title: "Компас: стороны света относительно камеры"
    });

    // Убираем статичные линии из CSS,
    // чтобы линии поворачивались вместе с розой.
    compass.style.background =
      "radial-gradient(circle at center, rgba(255,255,255,0.12) 0 2px, transparent 2px)";

    this.elements.rose = createElement("div", {
      style: {
        position: "absolute",
        inset: "0",
        transformOrigin: "50% 50%",
        willChange: "transform"
      }
    });

    // Белые линии компаса.
    const verticalLine = createElement("div", {
      style: {
        position: "absolute",
        left: "50%",
        top: "8%",
        width: "1px",
        height: "84%",
        marginLeft: "-0.5px",
        background: "rgba(255,255,255,0.55)"
      }
    });

    const horizontalLine = createElement("div", {
      style: {
        position: "absolute",
        top: "50%",
        left: "8%",
        height: "1px",
        width: "84%",
        marginTop: "-0.5px",
        background: "rgba(255,255,255,0.35)"
      }
    });

    this.elements.rose.appendChild(verticalLine);
    this.elements.rose.appendChild(horizontalLine);
    this.elements.rose.appendChild(this._createNeedle());

    // Подписи сторон света.
    this.directionLabels = [];

    for (const direction of DIRECTIONS) {
      const label = createElement("span", {
        className: `compass-label ${direction.className}`,
        text: direction.label,
        style: {
          left: direction.left,
          top: direction.top,
          right: "auto",
          bottom: "auto",
          transform: "translate(-50%, -50%)"
        }
      });

      this.directionLabels.push(label);
      this.elements.rose.appendChild(label);
    }

    compass.appendChild(this.elements.rose);

    // --------------------------------------------------------
    // Индикатор приближения
    // --------------------------------------------------------

    this.elements.zoomLabel = createElement("div", {
      className: "small muted center",
      text: "100%"
    });

    // --------------------------------------------------------
    // Пиктограммы навигации
    // --------------------------------------------------------

    this.elements.zoomInButton = UIManager.createButton({
      label: "+",
      iconOnly: true,
      small: true,
      title: "Приблизить (колесо мыши вверх)",
      onClick: () => CameraController.zoom(-ZOOM_BUTTON_DELTA)
    });

    this.elements.zoomOutButton = UIManager.createButton({
      label: "−",
      iconOnly: true,
      small: true,
      title: "Отдалить (колесо мыши вниз)",
      onClick: () => CameraController.zoom(ZOOM_BUTTON_DELTA)
    });

    this.elements.rotateButton = UIManager.createButton({
      icon: "⟳",
      iconOnly: true,
      small: true,
      title: `Повернуть камеру на ${CONFIG.INPUT.rotateStepDegrees}° (Q / E)`,
      onClick: () => {
        CameraController.rotateByDegrees(CONFIG.INPUT.rotateStepDegrees);
        this.frame(0);
      }
    });

    const controls = createElement("div", { className: "view-controls" }, [
      this.elements.zoomInButton,
      this.elements.zoomOutButton,
      this.elements.rotateButton
    ]);

    // --------------------------------------------------------
    // Индикатор режима камеры
    // --------------------------------------------------------

    this.elements.modeChip = UIManager.createButton({
      label: "Слежение",
      small: true,
      active: true,
      title: "Выйти из режима камеры",
      onClick: () => this._exitCameraMode()
    });

    this.elements.modeChip.hidden = true;

    container.appendChild(compass);
    container.appendChild(this.elements.zoomLabel);
    container.appendChild(controls);
    container.appendChild(this.elements.modeChip);
  }

  /**
   * Создать стрелку компаса.
   *
   * Северная половина — жёлтая, южная — белая.
   *
   * @private
   * @returns {SVGElement}
   */
  _createNeedle() {
    const ns = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 84 84");
    svg.setAttribute("width", "84");
    svg.setAttribute("height", "84");

    svg.style.position = "absolute";
    svg.style.left = "0";
    svg.style.top = "0";
    svg.style.pointerEvents = "none";

    const north = document.createElementNS(ns, "polygon");
    north.setAttribute("points", "42,22 46,42 42,46 38,42");
    north.setAttribute("fill", CONFIG.COLORS.activeBg);
    north.setAttribute("stroke", "rgba(0,0,0,0.35)");
    north.setAttribute("stroke-width", "0.8");

    const south = document.createElementNS(ns, "polygon");
    south.setAttribute("points", "42,62 38,42 42,38 46,42");
    south.setAttribute("fill", "rgba(255,255,255,0.65)");

    svg.appendChild(south);
    svg.appendChild(north);

    return svg;
  }

  // ==========================================================
  // Покадровое обновление
  // ==========================================================

  /**
   * Плавное обновление розы компаса.
   * Регистрируется в игровом цикле как кадровая система.
   *
   * @param {number} deltaSeconds
   */
  frame(deltaSeconds) {
    if (!this.initialized) {
      return;
    }

    if (!CameraController.initialized) {
      return;
    }

    const yawDegrees = (CameraController.yaw * 180) / Math.PI;

    // Роза поворачивается вместе с камерой.
    this.elements.rose.style.transform = `rotate(${yawDegrees.toFixed(2)}deg)`;

    // Подписи остаются вертикальными и читаемыми.
    for (const label of this.directionLabels) {
      label.style.transform =
        `translate(-50%, -50%) rotate(${(-yawDegrees).toFixed(2)}deg)`;
    }

    this._updateZoomLabel();
  }

  /**
   * Обновить индикатор приближения.
   *
   * @private
   */
  _updateZoomLabel() {
    const initial = CONFIG.CAMERA.initialZoom || 22;
    const viewSize = CameraController.viewSize || initial;

    const percent = Math.round((initial / viewSize) * 100);

    if (percent === this._lastZoomPercent) {
      return;
    }

    this._lastZoomPercent = percent;

    this.elements.zoomLabel.textContent = `${percent}%`;
  }

  // ==========================================================
  // Обновление состояния
  // ==========================================================

  /**
   * Обновить кнопки и индикатор режима.
   */
  render() {
    if (!this.initialized) {
      return;
    }

    this.frame(0);

    const minZoom = CONFIG.CAMERA.minZoom || 6;
    const maxZoom = CONFIG.CAMERA.maxZoom || 60;

    const target = CameraController.targetViewSize || CameraController.viewSize;

    this.elements.zoomInButton.disabled = target <= minZoom + 0.01;
    this.elements.zoomOutButton.disabled = target >= maxZoom - 0.01;

    const mode = CameraController.mode || "free";

    if (mode === this._lastMode) {
      return;
    }

    this._lastMode = mode;

    if (mode === "follow") {
      this.elements.modeChip.hidden = false;
      this.elements.modeChip.textContent = "Слежение ✕";
      this.elements.modeChip.title = "Прекратить слежение за объектом";
      return;
    }

    if (mode === "firstPerson") {
      this.elements.modeChip.hidden = false;
      this.elements.modeChip.textContent = "Первое лицо ✕";
      this.elements.modeChip.title = "Выйти из вида от первого лица";
      return;
    }

    this.elements.modeChip.hidden = true;
  }

  /**
   * Выйти из режима слежения или первого лица.
   *
   * @private
   */
  _exitCameraMode() {
    if (CameraController.mode === "follow") {
      CameraController.stopFollow();

      UIManager.notify("Слежение прекращено", "info", 2);
    } else if (CameraController.mode === "firstPerson") {
      CameraController.exitFirstPerson();

      UIManager.notify("Вид от первого лица выключен", "info", 2);
    }

    this._lastMode = "";

    this.render();
  }
}

/**
 * Единый экземпляр панели компаса.
 */
export const CompassPanel = new CompassPanelClass();

export default CompassPanel;