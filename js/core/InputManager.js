// ============================================================
// БУКВОГРАД
// Модуль 9: менеджер пользовательского ввода
// Файл: js/core/InputManager.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "./EventBus.js";
import { EVENTS } from "./EventNames.js";

/**
 * Низкоуровневые события ввода.
 *
 * Часть событий дублируется в высокоуровневые события CAMERA,
 * чтобы подписчики могли использовать удобные доменные события.
 */
export const INPUT_EVENTS = Object.freeze({
  POINTER_DOWN: "input:pointerDown",
  POINTER_MOVE: "input:pointerMove",
  POINTER_UP: "input:pointerUp",

  CLICK: "input:click",

  DRAG_START: "input:dragStart",
  DRAG_MOVE: "input:dragMove",
  DRAG_END: "input:dragEnd",

  WHEEL: "input:wheel",

  KEY_DOWN: "input:keyDown",
  KEY_UP: "input:keyUp",

  PAUSE_TOGGLE_REQUESTED: "input:pauseToggleRequested",
  ROTATE_BUILDING_REQUESTED: "input:rotateBuildingRequested",
  EXIT_BUILD_MODE_REQUESTED: "input:exitBuildModeRequested",
  ROTATE_CAMERA_REQUESTED: "input:rotateCameraRequested"
});

/**
 * InputManager обрабатывает мышь и клавиатуру.
 *
 * Он различает клик и перетаскивание по порогу расстояния,
 * чтобы клик по объекту не превращался в панорамирование карты.
 */
class InputManagerClass {
  constructor(options = {}) {
    /**
     * Канвас, на котором происходит игровое действие.
     *
     * @type {HTMLCanvasElement|null}
     */
    this.canvas = null;

    /**
     * Включён ли ввод.
     *
     * @type {boolean}
     */
    this.enabled = true;

    /**
     * Активен ли режим строительства.
     * Влияет на поведение пробела.
     *
     * @type {boolean}
     */
    this.buildMode = false;

    /**
     * Порог в пикселях, после которого движение считается
     * перетаскиванием, а не кликом.
     *
     * @type {number}
     */
    this.clickThreshold = options.clickThreshold ?? 6;

    /**
     * Текущее состояние указателя.
     *
     * @type {object}
     */
    this.pointer = {
      x: 0,
      y: 0,
      normalizedX: 0,
      normalizedY: 0,
      isDown: false,
      button: null
    };

    /**
     * Состояние перетаскивания.
     *
     * @type {object}
     */
    this.drag = {
      active: false,
      button: null,
      pointerId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      deltaX: 0,
      deltaY: 0,
      totalDistance: 0
    };

    /**
     * Активно ли панорамирование левой кнопкой.
     *
     * @type {boolean}
     */
    this.panActive = false;

    /**
     * Активен ли орбитальный поворот средней кнопкой.
     *
     * @type {boolean}
     */
    this.orbitActive = false;

    /**
     * Привязанные обработчики, чтобы их можно было снять.
     *
     * @private
     */
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerCancel = this._handlePointerCancel.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);

    /**
     * Флаг, что обработчики уже подключены.
     *
     * @private
     * @type {boolean}
     */
    this._attached = false;
  }

  /**
   * Подключить обработчики к канвасу и документу.
   *
   * @param {HTMLCanvasElement} canvas
   */
  attach(canvas) {
    if (this._attached) {
      this.detach();
    }

    this.canvas = canvas;

    if (!this.canvas) {
      console.warn("[InputManager] Канвас не найден.");
      return;
    }

    this.canvas.addEventListener("pointerdown", this._onPointerDown);
    this.canvas.addEventListener("contextmenu", this._onContextMenu);

    // Колесо должно иметь возможность блокировать прокрутку страницы.
    this.canvas.addEventListener("wheel", this._onWheel, {
      passive: false
    });

    // Движение и отпускание ловим на окне,
    // чтобы перетаскивание не срывалось за границей канваса.
    window.addEventListener("pointermove", this._onPointerMove);
    window.addEventListener("pointerup", this._onPointerUp);
    window.addEventListener("pointercancel", this._onPointerCancel);

    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);

    this._attached = true;
  }

  /**
   * Отключить все обработчики.
   */
  detach() {
    if (!this._attached) {
      return;
    }

    if (this.canvas) {
      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      this.canvas.removeEventListener("contextmenu", this._onContextMenu);
      this.canvas.removeEventListener("wheel", this._onWheel);
    }

    window.removeEventListener("pointermove", this._onPointerMove);
    window.removeEventListener("pointerup", this._onPointerUp);
    window.removeEventListener("pointercancel", this._onPointerCancel);
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);

    this._attached = false;
    this.canvas = null;
  }

  /**
   * Полное освобождение модуля.
   */
  dispose() {
    this.detach();
    this.enabled = false;
    this.buildMode = false;
  }

  /**
   * Включить режим строительства.
   */
  enterBuildMode() {
    this.buildMode = true;
  }

  /**
   * Выключить режим строительства.
   */
  exitBuildMode() {
    this.buildMode = false;
  }

  /**
   * Установить режим строительства вручную.
   *
   * @param {boolean} active
   */
  setBuildMode(active) {
    this.buildMode = Boolean(active);
  }

  /**
   * Получить текущее состояние указателя.
   *
   * @returns {object}
   */
  getPointerState() {
    return { ...this.pointer };
  }

  /**
   * Получить текущее состояние перетаскивания.
   *
   * @returns {object}
   */
  getDragState() {
    return { ...this.drag };
  }

  /**
   * Проверка, является ли цель редактируемым элементом.
   *
   * @private
   * @param {EventTarget|null} target
   * @returns {boolean}
   */
  _isEditableTarget(target) {
    if (!target) {
      return false;
    }

    const tag = target.tagName;

    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      Boolean(target.isContentEditable)
    );
  }

  /**
   * Обновить координаты указателя.
   *
   * @private
   * @param {PointerEvent} event
   */
  _updatePointerPosition(event) {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;

    const width = window.innerWidth || 1;
    const height = window.innerHeight || 1;

    // Нормализованные координаты удобно использовать
    // для перевода экранных координат в мировые.
    this.pointer.normalizedX = (event.clientX / width) * 2 - 1;
    this.pointer.normalizedY = -(event.clientY / height) * 2 + 1;
  }

  /**
   * Начало нажатия кнопки мыши.
   *
   * @private
   * @param {PointerEvent} event
   */
  _handlePointerDown(event) {
    if (!this.enabled) {
      return;
    }

    this._updatePointerPosition(event);

    this.pointer.isDown = true;
    this.pointer.button = event.button;

    this.drag.active = false;
    this.drag.button = event.button;
    this.drag.pointerId = event.pointerId;
    this.drag.startX = event.clientX;
    this.drag.startY = event.clientY;
    this.drag.lastX = event.clientX;
    this.drag.lastY = event.clientY;
    this.drag.deltaX = 0;
    this.drag.deltaY = 0;
    this.drag.totalDistance = 0;

    EventBus.emit(INPUT_EVENTS.POINTER_DOWN, {
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      pointerId: event.pointerId,
      normalizedX: this.pointer.normalizedX,
      normalizedY: this.pointer.normalizedY
    });
  }

  /**
   * Движение указателя.
   *
   * @private
   * @param {PointerEvent} event
   */
  _handlePointerMove(event) {
    if (!this.enabled) {
      return;
    }

    this._updatePointerPosition(event);

    EventBus.emit(INPUT_EVENTS.POINTER_MOVE, {
      x: event.clientX,
      y: event.clientY,
      normalizedX: this.pointer.normalizedX,
      normalizedY: this.pointer.normalizedY,
      isDown: this.pointer.isDown,
      button: this.pointer.button
    });

    if (!this.pointer.isDown) {
      return;
    }

    if (this.drag.pointerId !== event.pointerId) {
      return;
    }

    const dx = event.clientX - this.drag.lastX;
    const dy = event.clientY - this.drag.lastY;

    const totalX = event.clientX - this.drag.startX;
    const totalY = event.clientY - this.drag.startY;
    const distance = Math.hypot(totalX, totalY);

    this.drag.deltaX = dx;
    this.drag.deltaY = dy;
    this.drag.totalDistance = distance;
    this.drag.lastX = event.clientX;
    this.drag.lastY = event.clientY;

    // Если движение превысило порог, считаем это перетаскиванием.
    if (!this.drag.active && distance > this.clickThreshold) {
      this.drag.active = true;

      EventBus.emit(INPUT_EVENTS.DRAG_START, {
        button: this.drag.button,
        x: event.clientX,
        y: event.clientY,
        startX: this.drag.startX,
        startY: this.drag.startY
      });

      if (this.drag.button === 0) {
        this.panActive = true;
        EventBus.emit(EVENTS.CAMERA.PAN_STARTED, {
          x: event.clientX,
          y: event.clientY
        });
      }

      if (this.drag.button === 1) {
        this.orbitActive = true;
        EventBus.emit(EVENTS.CAMERA.ORBIT_STARTED, {
          x: event.clientX,
          y: event.clientY
        });
      }
    }

    if (this.drag.active) {
      EventBus.emit(INPUT_EVENTS.DRAG_MOVE, {
        button: this.drag.button,
        deltaX: dx,
        deltaY: dy,
        x: event.clientX,
        y: event.clientY,
        totalDistance: distance,
        panActive: this.panActive,
        orbitActive: this.orbitActive
      });
    }
  }

  /**
   * Отпускание кнопки мыши.
   *
   * @private
   * @param {PointerEvent} event
   */
  _handlePointerUp(event) {
    if (!this.enabled) {
      return;
    }

    if (!this.pointer.isDown) {
      return;
    }

    if (this.drag.pointerId !== event.pointerId) {
      return;
    }

    this._updatePointerPosition(event);

    const wasDrag = this.drag.active;
    const wasPan = this.panActive;
    const wasOrbit = this.orbitActive;
    const button = this.drag.button;

    // Если перетаскивания не было, считаем действие кликом.
    if (!wasDrag && button === 0) {
      EventBus.emit(INPUT_EVENTS.CLICK, {
        x: event.clientX,
        y: event.clientY,
        normalizedX: this.pointer.normalizedX,
        normalizedY: this.pointer.normalizedY
      });
    }

    if (wasDrag) {
      EventBus.emit(INPUT_EVENTS.DRAG_END, {
        button,
        x: event.clientX,
        y: event.clientY,
        totalDistance: this.drag.totalDistance
      });
    }

    if (wasPan) {
      EventBus.emit(EVENTS.CAMERA.PAN_STOPPED, {
        x: event.clientX,
        y: event.clientY
      });
    }

    if (wasOrbit) {
      EventBus.emit(EVENTS.CAMERA.ORBIT_STOPPED, {
        x: event.clientX,
        y: event.clientY
      });
    }

    this.pointer.isDown = false;
    this.pointer.button = null;

    this.drag.active = false;
    this.drag.button = null;
    this.drag.pointerId = null;
    this.drag.deltaX = 0;
    this.drag.deltaY = 0;
    this.drag.totalDistance = 0;

    this.panActive = false;
    this.orbitActive = false;
  }

  /**
   * Отмена указателя, например, при потере фокуса.
   *
   * @private
   * @param {PointerEvent} event
   */
  _handlePointerCancel(event) {
    if (!this.enabled) {
      return;
    }

    if (this.drag.pointerId !== event.pointerId) {
      return;
    }

    if (this.panActive) {
      EventBus.emit(EVENTS.CAMERA.PAN_STOPPED, {
        cancelled: true
      });
    }

    if (this.orbitActive) {
      EventBus.emit(EVENTS.CAMERA.ORBIT_STOPPED, {
        cancelled: true
      });
    }

    this.pointer.isDown = false;
    this.pointer.button = null;

    this.drag.active = false;
    this.drag.button = null;
    this.drag.pointerId = null;
    this.drag.deltaX = 0;
    this.drag.deltaY = 0;
    this.drag.totalDistance = 0;

    this.panActive = false;
    this.orbitActive = false;
  }

  /**
   * Колесо мыши: зум.
   *
   * @private
   * @param {WheelEvent} event
   */
  _handleWheel(event) {
    if (!this.enabled) {
      return;
    }

    // Запрещаем прокрутку страницы в области игрового канваса.
    event.preventDefault();

    const payload = {
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      x: event.clientX,
      y: event.clientY
    };

    EventBus.emit(INPUT_EVENTS.WHEEL, payload);

    // Дублируем как событие изменения зума камеры.
    // Камера сама решит, как интерпретировать дельту.
    EventBus.emit(EVENTS.CAMERA.ZOOM_CHANGED, payload);
  }

  /**
   * Нажатие клавиши.
   *
   * @private
   * @param {KeyboardEvent} event
   */
  _handleKeyDown(event) {
    if (!this.enabled) {
      return;
    }

    if (this._isEditableTarget(event.target)) {
      return;
    }

    EventBus.emit(INPUT_EVENTS.KEY_DOWN, {
      code: event.code,
      key: event.key,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey
    });

    // Пауза / продолжить.
    if (event.code === CONFIG.INPUT.pauseKey) {
      event.preventDefault();

      EventBus.emit(INPUT_EVENTS.PAUSE_TOGGLE_REQUESTED, {
        code: event.code
      });

      return;
    }

    // Поворот здания при постройке.
    if (event.code === CONFIG.INPUT.rotateBuildingKey) {
      event.preventDefault();

      if (this.buildMode) {
        EventBus.emit(INPUT_EVENTS.ROTATE_BUILDING_REQUESTED, {
          code: event.code
        });
      }

      return;
    }

    // Выход из режима строительства.
    if (event.code === CONFIG.INPUT.exitBuildModeKey) {
      event.preventDefault();

      EventBus.emit(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, {
        code: event.code
      });

      return;
    }

    // Поворот камеры на 90 градусов.
    if (CONFIG.INPUT.rotateKeys.includes(event.code)) {
      event.preventDefault();

      const direction = event.code === "KeyE" ? 1 : -1;

      EventBus.emit(INPUT_EVENTS.ROTATE_CAMERA_REQUESTED, {
        direction,
        degrees: CONFIG.INPUT.rotateStepDegrees,
        code: event.code
      });

      EventBus.emit(EVENTS.CAMERA.ROTATED, {
        direction,
        degrees: CONFIG.INPUT.rotateStepDegrees,
        source: "keyboard"
      });
    }
  }

  /**
   * Отпускание клавиши.
   *
   * @private
   * @param {KeyboardEvent} event
   */
  _handleKeyUp(event) {
    if (!this.enabled) {
      return;
    }

    if (this._isEditableTarget(event.target)) {
      return;
    }

    EventBus.emit(INPUT_EVENTS.KEY_UP, {
      code: event.code,
      key: event.key,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey
    });
  }

  /**
   * Запрет контекстного меню на игровом канвасе.
   *
   * @private
   * @param {MouseEvent} event
   */
  _handleContextMenu(event) {
    if (!this.enabled) {
      return;
    }

    event.preventDefault();
  }
}

/**
 * Единый экземпляр менеджера ввода.
 */
export const InputManager = new InputManagerClass();

export default InputManager;