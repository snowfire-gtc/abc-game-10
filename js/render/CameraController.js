// ============================================================
// БУКВОГРАД
// Модуль 11: управление камерой
// Файл: js/render/CameraController.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import { INPUT_EVENTS } from "../core/InputManager.js";
import Renderer from "./Renderer.js";

/**
 * CameraController управляет изометрической камерой.
 *
 * Режимы:
 * - free: свободное перемещение по карте;
 * - follow: камера следит за объектом;
 * - firstPerson: заготовка под вид от первого лица.
 */
class CameraControllerClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * Текущий режим камеры.
     *
     * @type {"free"|"follow"|"firstPerson"}
     */
    this.mode = "free";

    /**
     * Точка, на которую смотрит камера.
     * Будет создана как THREE.Vector3 после инициализации.
     *
     * @type {object|null}
     */
    this.target = null;

    /**
     * Целевая точка для плавного движения.
     *
     * @type {object|null}
     */
    this.targetGoal = null;

    /**
     * Текущий угол поворота вокруг вертикальной оси.
     *
     * @type {number}
     */
    this.yaw = 0;

    /**
     * Целевой угол поворота для плавного поворота.
     *
     * @type {number}
     */
    this.targetYaw = 0;

    /**
     * Угол наклона камеры.
     *
     * @type {number}
     */
    this.pitch = Math.PI / 3;

    /**
     * Целевой угол наклона.
     *
     * @type {number}
     */
    this.targetPitch = Math.PI / 3;

    /**
     * Расстояние от точки до камеры.
     * Для ортографической камеры влияет только на направление,
     * а не на визуальный масштаб.
     *
     * @type {number}
     */
    this.distance = 100;

    /**
     * Текущий размер видимой области.
     * Фактически это зум ортографической камеры.
     *
     * @type {number}
     */
    this.viewSize = CONFIG.CAMERA.initialZoom;

    /**
     * Целевой зум.
     *
     * @type {number}
     */
    this.targetViewSize = CONFIG.CAMERA.initialZoom;

    /**
     * Объект, за которым следит камера.
     *
     * @type {object|null}
     */
    this.followTarget = null;

    /**
     * Ограничения камеры по карте.
     *
     * @type {{minX:number, maxX:number, minZ:number, maxZ:number}}
     */
    this.bounds = {
      minX: -(CONFIG.MAP.width / 2) * CONFIG.MAP.tileSize,
      maxX: (CONFIG.MAP.width / 2) * CONFIG.MAP.tileSize,
      minZ: -(CONFIG.MAP.height / 2) * CONFIG.MAP.tileSize,
      maxZ: (CONFIG.MAP.height / 2) * CONFIG.MAP.tileSize
    };

    /**
     * Скорость плавного перемещения.
     *
     * @type {number}
     */
    this.smoothing = 10;

    /**
     * Служебные векторы.
     * Создаются после загрузки THREE.
     *
     * @private
     */
    this._right = null;
    this._forward = null;
    this._offset = null;
    this._tmp = null;
  }

  /**
   * Инициализация контроллера камеры.
   * Вызывать после Renderer.init().
   *
   * @returns {boolean}
   */
  init() {
    if (this.initialized) {
      return true;
    }

    if (typeof window === "undefined" || !window.THREE) {
      console.warn("[CameraController] THREE ещё не загружен.");
      return false;
    }

    const THREE = window.THREE;

    const camera = Renderer.getCamera();

    if (!camera) {
      console.warn("[CameraController] Камера ещё не создана.");
      return false;
    }

    this.target = new THREE.Vector3(0, 0, 0);
    this.targetGoal = new THREE.Vector3(0, 0, 0);

    this._right = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._offset = new THREE.Vector3();
    this._tmp = new THREE.Vector3();

    // Стартовый поворот.
    const startDegrees = CONFIG.CAMERA.initialRotationDegrees || 45;
    this.yaw = this._degToRad(startDegrees);
    this.targetYaw = this.yaw;

    // Приятный изометрический наклон.
    this.pitch = this._degToRad(54.7);
    this.targetPitch = this.pitch;

    this.viewSize = CONFIG.CAMERA.initialZoom;
    this.targetViewSize = this.viewSize;

    this._bindEvents();
    this._updateCamera(1);

    this.initialized = true;

    if (CONFIG.DEBUG) {
      console.log("[CameraController] Контроллер камеры инициализирован.");
    }

    return true;
  }

  /**
   * Подписка на события ввода и камеры.
   *
   * @private
   */
  _bindEvents() {
    EventBus.on(INPUT_EVENTS.DRAG_MOVE, (payload) => {
      if (!this.initialized) {
        return;
      }

      if (payload.button === 0 && payload.panActive) {
        this.pan(payload.deltaX, payload.deltaY);
      }

      if (payload.button === 1 && payload.orbitActive) {
        this.orbit(payload.deltaX, payload.deltaY);
      }
    });

    EventBus.on(INPUT_EVENTS.WHEEL, (payload) => {
      if (!this.initialized) {
        return;
      }

      this.zoom(payload.deltaY);
    });

    EventBus.on(INPUT_EVENTS.ROTATE_CAMERA_REQUESTED, (payload) => {
      if (!this.initialized) {
        return;
      }

      const direction = payload.direction || 1;
      const degrees = payload.degrees || CONFIG.INPUT.rotateStepDegrees;

      this.rotateByDegrees(direction * degrees);
    });
  }

  /**
   * Кадровое обновление камеры.
   * Вызывается игровым циклом.
   *
   * @param {number} deltaSeconds - дельта реального времени в секундах
   */
  frame(deltaSeconds) {
    if (!this.initialized) {
      return;
    }

    const dt = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;

    // В режиме слежения целевая точка привязана к объекту.
    if (this.mode === "follow" && this.followTarget) {
      this._followObject(dt);
    }

    if (this.mode === "firstPerson" && this.followTarget) {
      this._updateFirstPerson(dt);
      return;
    }

    // Плавное приближение текущих значений к целевым.
    const k = this._smoothFactor(dt);

    this.target.lerp(this.targetGoal, k);

    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this.viewSize += (this.targetViewSize - this.viewSize) * k;

    // Применяем зум через Renderer.
    if (Math.abs(Renderer.viewSize - this.viewSize) > 0.001) {
      Renderer.setViewSize(this.viewSize);
    }

    this._updateCamera(dt);
  }

  /**
   * Панорамирование камеры.
   *
   * @param {number} dx - движение указателя по X в пикселях
   * @param {number} dy - движение указателя по Y в пикселях
   */
  pan(dx, dy) {
    if (!this.initialized) {
      return;
    }

    if (this.mode === "firstPerson") {
      return;
    }

    // Если пользователь начал панорамировать карту,
    // слежение за объектом обычно отключают.
    if (this.mode === "follow") {
      this.stopFollow();
    }

    const camera = Renderer.getCamera();

    if (!camera) {
      return;
    }

    camera.updateMatrixWorld();

    const height = window.innerHeight || 1;
    const worldPerPixel = Renderer.viewSize / height;

    // Правый вектор камеры.
    this._right.setFromMatrixColumn(camera.matrixWorld, 0);
    this._right.y = 0;
    this._right.normalize();

    // Направление взгляда, спроецированное на землю.
    this._forward.copy(this.targetGoal).sub(camera.position);
    this._forward.y = 0;

    if (this._forward.lengthSq() < 0.0001) {
      this._forward.set(0, 0, -1);
    }

    this._forward.normalize();

    // Двигаем целевую точку в сторону, противоположную перетаскиванию.
    this.targetGoal.addScaledVector(this._right, -dx * worldPerPixel);
    this.targetGoal.addScaledVector(this._forward, dy * worldPerPixel);

    this._clampTargetGoal();
  }

  /**
   * Зум камеры колесом мыши.
   *
   * @param {number} deltaY
   */
  zoom(deltaY) {
    if (!this.initialized) {
      return;
    }

    if (!Number.isFinite(deltaY)) {
      return;
    }

    // Положительный deltaY обычно означает прокрутку вниз,
    // то есть отдаление.
    const factor = Math.exp(deltaY * 0.001);

    this.targetViewSize *= factor;

    const minZoom = CONFIG.CAMERA.minZoom || 6;
    const maxZoom = CONFIG.CAMERA.maxZoom || 60;

    this.targetViewSize = Math.max(
      minZoom,
      Math.min(maxZoom, this.targetViewSize)
    );
  }

  /**
   * Орбитальный поворот камеры средней кнопкой мыши.
   *
   * @param {number} dx
   * @param {number} dy
   */
  orbit(dx, dy) {
    if (!this.initialized) {
      return;
    }

    if (this.mode === "firstPerson") {
      return;
    }

    this.targetYaw -= dx * 0.005;

    this.targetPitch += dy * 0.003;

    const minPitch = this._degToRad(25);
    const maxPitch = this._degToRad(75);

    this.targetPitch = Math.max(
      minPitch,
      Math.min(maxPitch, this.targetPitch)
    );
  }

  /**
   * Повернуть камеру на заданное число градусов.
   *
   * @param {number} degrees
   */
  rotateByDegrees(degrees) {
    if (!this.initialized) {
      return;
    }

    this.targetYaw += this._degToRad(degrees);

    EventBus.emit(EVENTS.CAMERA.ROTATED, {
      degrees,
      yaw: this.targetYaw,
      source: "controller"
    });
  }

  /**
   * Включить слежение за объектом.
   *
   * @param {object} object3D - объект с полем position
   */
  follow(object3D) {
    if (!this.initialized) {
      return;
    }

    if (!object3D || !object3D.position) {
      console.warn("[CameraController] Нет объекта для слежения.");
      return;
    }

    this.followTarget = object3D;
    this.mode = "follow";

    EventBus.emit(EVENTS.CAMERA.FOLLOW_STARTED, {
      object: object3D
    });

    EventBus.emit(EVENTS.CAMERA.MODE_CHANGED, {
      mode: this.mode
    });
  }

  /**
   * Остановить слежение.
   */
  stopFollow() {
    if (this.mode !== "follow") {
      return;
    }

    this.followTarget = null;
    this.mode = "free";

    EventBus.emit(EVENTS.CAMERA.FOLLOW_STOPPED, {});

    EventBus.emit(EVENTS.CAMERA.MODE_CHANGED, {
      mode: this.mode
    });
  }

  /**
   * Включить вид от первого лица.
   *
   * @param {object} object3D
   */
  setFirstPerson(object3D) {
    if (!this.initialized) {
      return;
    }

    if (!object3D || !object3D.position) {
      console.warn("[CameraController] Нет объекта для первого лица.");
      return;
    }

    this.followTarget = object3D;
    this.mode = "firstPerson";

    EventBus.emit(EVENTS.CAMERA.FIRST_PERSON_STARTED, {
      object: object3D
    });

    EventBus.emit(EVENTS.CAMERA.MODE_CHANGED, {
      mode: this.mode
    });
  }

  /**
   * Выключить вид от первого лица.
   */
  exitFirstPerson() {
    if (this.mode !== "firstPerson") {
      return;
    }

    this.mode = "free";
    this.followTarget = null;

    EventBus.emit(EVENTS.CAMERA.FIRST_PERSON_STOPPED, {});

    EventBus.emit(EVENTS.CAMERA.MODE_CHANGED, {
      mode: this.mode
    });
  }

  /**
   * Получить текущую точку интереса камеры.
   *
   * @returns {object|null}
   */
  getTarget() {
    return this.target;
  }

  /**
   * Обновить позицию и ориентацию камеры.
   *
   * @private
   * @param {number} dt
   */
  _updateCamera(dt) {
    const camera = Renderer.getCamera();

    if (!camera || !this.target) {
      return;
    }

    // Направление от цели к камере.
    this._offset.set(
      Math.cos(this.pitch) * Math.sin(this.yaw),
      Math.sin(this.pitch),
      Math.cos(this.pitch) * Math.cos(this.yaw)
    );

    this._offset.multiplyScalar(this.distance);

    camera.position.copy(this.target).add(this._offset);
    camera.lookAt(this.target);

    camera.updateMatrixWorld();
  }

  /**
   * Обновление камеры в режиме слежения.
   *
   * @private
   * @param {number} dt
   */
  _followObject(dt) {
    if (!this.followTarget || !this.followTarget.position) {
      return;
    }

    const k = this._smoothFactor(dt);

    this._tmp.copy(this.followTarget.position);

    // Не даём камере дёргаться, если объект резко телепортировался.
    this.targetGoal.lerp(this._tmp, k * 2);

    this._clampTargetGoal();
  }

  /**
   * Заготовка для вида от первого лица.
   *
   * Пока используется упрощённая низкая камера рядом с объектом.
   * Позже можно заменить на отдельную перспективную камеру.
   *
   * @private
   * @param {number} dt
   */
  _updateFirstPerson(dt) {
    const camera = Renderer.getCamera();
    const object = this.followTarget;

    if (!camera || !object || !object.position) {
      return;
    }

    const eyeHeight = 1.6;

    camera.position.set(
      object.position.x,
      object.position.y + eyeHeight,
      object.position.z
    );

    // Пытаемся получить направление объекта.
    if (typeof object.getWorldDirection === "function") {
      object.getWorldDirection(this._forward);
    } else {
      this._forward.set(0, 0, -1);
    }

    if (this._forward.lengthSq() < 0.0001) {
      this._forward.set(0, 0, -1);
    }

    this._forward.normalize();

    this._tmp
      .copy(camera.position)
      .addScaledVector(this._forward, 4);

    camera.lookAt(this._tmp);
    camera.updateMatrixWorld();
  }

  /**
   * Ограничить целевую точку пределами карты.
   *
   * @private
   */
  _clampTargetGoal() {
    if (!this.targetGoal) {
      return;
    }

    this.targetGoal.x = Math.max(
      this.bounds.minX,
      Math.min(this.bounds.maxX, this.targetGoal.x)
    );

    this.targetGoal.z = Math.max(
      this.bounds.minZ,
      Math.min(this.bounds.maxZ, this.targetGoal.z)
    );
  }

  /**
   * Коэффициент плавности для дельты времени.
   *
   * @private
   * @param {number} dt
   * @returns {number}
   */
  _smoothFactor(dt) {
    const safeDt = Math.max(0, dt || 0);
    return 1 - Math.exp(-this.smoothing * safeDt);
  }

  /**
   * Градусы в радианы.
   *
   * @private
   * @param {number} degrees
   * @returns {number}
   */
  _degToRad(degrees) {
    return (degrees * Math.PI) / 180;
  }

  /**
   * Освобождение ресурсов.
   */
  dispose() {
    this.initialized = false;
    this.followTarget = null;
    this.target = null;
    this.targetGoal = null;
  }
}

/**
 * Единый экземпляр контроллера камеры.
 */
export const CameraController = new CameraControllerClass();

export default CameraController;