// ============================================================
// БУКВОГРАД
// Навигация мышью, тачем и клавиатурой
// Файл: js/render/NavigationController.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import InputManager, { INPUT_EVENTS } from "../core/InputManager.js";

import Renderer from "./Renderer.js";
import CameraController from "./CameraController.js";
import MapGrid from "../world/MapGrid.js";

const STYLE_ID = "bukvograd-navigation-style";

const MIN_VIEW = (CONFIG.CAMERA && CONFIG.CAMERA.minZoom) || 6;
const MAX_VIEW = (CONFIG.CAMERA && CONFIG.CAMERA.maxZoom) || 60;

const CLICK_SLOP_PX = 6;
const CLICK_MAX_MS = 450;

const PAN_DAMP = 15;
const YAW_DAMP = 11;
const ZOOM_DAMP = 12;
const INERTIA_DECAY = 6.5;

function injectStyle() {
  if (document.getElementById(STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");
  style.id = STYLE_ID;

  style.textContent = `
#uiRoot { pointer-events: none; }
#uiRoot > .panel,
#uiRoot .panel,
#uiRoot .modal-root.open,
#uiRoot .modal { pointer-events: auto; }
#uiRoot .tooltip-root { pointer-events: none; }

#gameCanvas {
  pointer-events: auto;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  cursor: grab;
  outline: none;
}

#gameCanvas.nav-panning { cursor: grabbing; }
#gameCanvas.nav-orbiting { cursor: move; }
#gameCanvas.nav-building { cursor: crosshair; }
`;

  document.head.appendChild(style);
}

function shortestAngle(from, to) {
  let diff = to - from;

  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  return diff;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

class NavigationControllerClass {
  constructor() {
    this.initialized = false;

    this.canvas = null;
    this.camera = null;
    this.T = null;

    this.goal = null;
    this.center = null;

    this.yaw = 0;
    this.targetYaw = 0;

    this.pitch = (50 * Math.PI) / 180;
    this.targetPitch = this.pitch;

    this.viewSize = (CONFIG.CAMERA && CONFIG.CAMERA.initialZoom) || 22;
    this.targetViewSize = this.viewSize;

    this.velocity = null;

    this._pointers = new Map();
    this._mode = null;
    this._downAt = 0;
    this._downX = 0;
    this._downY = 0;
    this._moved = 0;
    this._lastX = 0;
    this._lastY = 0;
    this._pinchDistance = 0;
    this._pinchAngle = 0;
    this._keys = new Set();
    this._delegating = false;

    this._bound = {};
    this._originals = {};
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    if (!Renderer.initialized) {
      console.warn("[Navigation] Рендер не готов.");
      return false;
    }

    this.T = window.THREE;
    this.canvas = Renderer.getCanvas();
    this.camera = Renderer.getCamera();

    if (!this.T || !this.canvas || !this.camera) {
      console.warn("[Navigation] Канвас или камера недоступны.");
      return false;
    }

    injectStyle();

    // Забираем ввод у InputManager, чтобы не было двойной обработки.
    if (typeof InputManager.detach === "function") {
      InputManager.detach();
    }

    this._adoptCameraState();
    this._patchCameraController();
    this._bindPointer();
    this._bindKeyboard();

    this.canvas.setAttribute("tabindex", "0");

    EventBus.on(EVENTS.BUILD.MODE_ENTERED, () => {
      this.canvas.classList.add("nav-building");
    });

    EventBus.on(EVENTS.BUILD.MODE_EXITED, () => {
      this.canvas.classList.remove("nav-building");
    });

    this.initialized = true;

    this.frame(0);

    window.setTimeout(() => {
      EventBus.emit(EVENTS.UI.NOTIFICATION_ADDED, {});

      if (typeof window !== "undefined" && this.canvas) {
        this.canvas.focus({ preventScroll: true });
      }
    }, 300);

    return true;
  }

  _adoptCameraState() {
    const T = this.T;
    const cc = CameraController;

    if (cc && cc.targetGoal && typeof cc.targetGoal.set === "function") {
      this.goal = cc.targetGoal;
    } else {
      this.goal = new T.Vector3(0, 0, 0);

      if (cc) {
        cc.targetGoal = this.goal;
      }
    }

    this.center = this.goal.clone();
    this.velocity = new T.Vector3(0, 0, 0);

    if (cc) {
      if (Number.isFinite(cc.yaw)) this.yaw = cc.yaw;
      if (Number.isFinite(cc.targetYaw)) this.targetYaw = cc.targetYaw;
      else this.targetYaw = this.yaw;

      if (Number.isFinite(cc.pitch)) {
        this.pitch = clamp(cc.pitch, 0.28, 1.42);
      }

      if (Number.isFinite(cc.targetPitch)) {
        this.targetPitch = clamp(cc.targetPitch, 0.28, 1.42);
      } else {
        this.targetPitch = this.pitch;
      }

      if (Number.isFinite(cc.viewSize) && cc.viewSize > 0) {
        this.viewSize = clamp(cc.viewSize, MIN_VIEW, MAX_VIEW);
      }

      if (Number.isFinite(cc.targetViewSize) && cc.targetViewSize > 0) {
        this.targetViewSize = clamp(cc.targetViewSize, MIN_VIEW, MAX_VIEW);
      } else {
        this.targetViewSize = this.viewSize;
      }

      cc.initialized = true;
    }

    if (this.camera.isOrthographicCamera) {
      this.camera.near = 0.1;
      this.camera.far = 800;
    }

    this.camera.updateProjectionMatrix();
  }

  /**
   * Публичные методы CameraController остаются рабочими:
   * компас, панель информации и остальные модули продолжают
   * вызывать их, но управление приходит сюда.
   */
  _patchCameraController() {
    const cc = CameraController;

    if (!cc) {
      return;
    }

    this._originals.frame = typeof cc.frame === "function" ? cc.frame.bind(cc) : null;
    this._originals.follow = typeof cc.follow === "function" ? cc.follow.bind(cc) : null;
    this._originals.stopFollow =
      typeof cc.stopFollow === "function" ? cc.stopFollow.bind(cc) : null;
    this._originals.setFirstPerson =
      typeof cc.setFirstPerson === "function" ? cc.setFirstPerson.bind(cc) : null;
    this._originals.exitFirstPerson =
      typeof cc.exitFirstPerson === "function" ? cc.exitFirstPerson.bind(cc) : null;

    cc.frame = (delta) => this.frame(delta);

    cc.pan = (dx, dy) => this.panPixels(dx, dy);
    cc.zoom = (deltaY) => this.zoomWheel(deltaY);
    cc.orbit = (dx, dy) => this.orbitPixels(dx, dy);
    cc.rotateByDegrees = (degrees) => this.rotateDegrees(degrees);

    cc.follow = (object) => {
      if (this._originals.follow) {
        this._originals.follow(object);
      } else {
        cc.followTarget = object;
        cc.mode = "follow";
      }

      this.velocity.set(0, 0, 0);
    };

    cc.stopFollow = () => {
      if (this._originals.stopFollow) {
        this._originals.stopFollow();
      }

      cc.mode = "free";
      cc.followTarget = null;

      this._resyncFromCamera();
    };

    cc.setFirstPerson = (object) => {
      if (this._originals.setFirstPerson) {
        this._originals.setFirstPerson(object);
      } else {
        cc.firstPersonTarget = object;
        cc.mode = "firstPerson";
      }

      this.velocity.set(0, 0, 0);
    };

    cc.exitFirstPerson = () => {
      if (this._originals.exitFirstPerson) {
        this._originals.exitFirstPerson();
      }

      cc.mode = "free";
      cc.firstPersonTarget = null;

      this._resyncFromCamera();
    };

    cc.resetView = () => this.resetView();
  }

  _resyncFromCamera() {
    if (!this.camera) {
      return;
    }

    const dx = this.camera.position.x - this.goal.x;
    const dy = this.camera.position.y - this.goal.y;
    const dz = this.camera.position.z - this.goal.z;

    const horizontal = Math.hypot(dx, dz);

    if (horizontal > 0.001 || Math.abs(dy) > 0.001) {
      this.yaw = Math.atan2(dx, dz);
      this.targetYaw = this.yaw;

      this.pitch = clamp(Math.atan2(dy, horizontal), 0.28, 1.42);
      this.targetPitch = this.pitch;
    }

    this.center.copy(this.goal);
    this.velocity.set(0, 0, 0);
  }

  // ==========================================================
  // Ввод: указатель
  // ==========================================================

  _bindPointer() {
    const canvas = this.canvas;

    this._bound.down = (event) => this._onPointerDown(event);
    this._bound.move = (event) => this._onPointerMove(event);
    this._bound.up = (event) => this._onPointerUp(event);
    this._bound.wheel = (event) => this._onWheel(event);
    this._bound.context = (event) => event.preventDefault();
    this._bound.dblclick = (event) => this._onDoubleClick(event);
    this._bound.leave = () => {
      if (!this._mode) {
        EventBus.emit(INPUT_EVENTS.POINTER_LEAVE, {});
      }
    };

    canvas.addEventListener("pointerdown", this._bound.down, { passive: false });
    canvas.addEventListener("pointermove", this._bound.move, { passive: false });
    canvas.addEventListener("pointerup", this._bound.up);
    canvas.addEventListener("pointercancel", this._bound.up);
    canvas.addEventListener("wheel", this._bound.wheel, { passive: false });
    canvas.addEventListener("contextmenu", this._bound.context);
    canvas.addEventListener("dblclick", this._bound.dblclick);
    canvas.addEventListener("pointerleave", this._bound.leave);
  }

  _onPointerDown(event) {
    if (event.pointerType === "mouse" && event.button === 1) {
      event.preventDefault();
    }

    this.canvas.focus({ preventScroll: true });

    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // Некоторые браузеры не поддерживают захват для отдельных указателей.
    }

    this._pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    this.velocity.set(0, 0, 0);

    if (this._pointers.size === 2) {
      const points = [...this._pointers.values()];

      this._pinchDistance = Math.hypot(
        points[1].x - points[0].x,
        points[1].y - points[0].y
      );

      this._pinchAngle = Math.atan2(
        points[1].y - points[0].y,
        points[1].x - points[0].x
      );

      this._mode = "pinch";
      this._moved = 999;

      return;
    }

    this._downAt = performance.now();
    this._downX = event.clientX;
    this._downY = event.clientY;
    this._lastX = event.clientX;
    this._lastY = event.clientY;
    this._moved = 0;

    const orbitButton =
      event.button === 1 ||
      event.button === 2 ||
      event.altKey ||
      event.shiftKey;

    this._mode = orbitButton ? "orbit" : "pan";

    this.canvas.classList.toggle("nav-panning", this._mode === "pan");
    this.canvas.classList.toggle("nav-orbiting", this._mode === "orbit");
  }

  _onPointerMove(event) {
    EventBus.emit(INPUT_EVENTS.POINTER_MOVE, {
      x: event.clientX,
      y: event.clientY,
      buttons: event.buttons
    });

    if (!this._pointers.has(event.pointerId)) {
      return;
    }

    this._pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (this._mode === "pinch" && this._pointers.size >= 2) {
      event.preventDefault();

      const points = [...this._pointers.values()];

      const distance = Math.hypot(
        points[1].x - points[0].x,
        points[1].y - points[0].y
      );

      const angle = Math.atan2(
        points[1].y - points[0].y,
        points[1].x - points[0].x
      );

      if (this._pinchDistance > 0 && distance > 0) {
        const ratio = this._pinchDistance / distance;

        this.targetViewSize = clamp(
          this.targetViewSize * ratio,
          MIN_VIEW,
          MAX_VIEW
        );
      }

      this.targetYaw += shortestAngle(this._pinchAngle, angle);

      this._pinchDistance = distance;
      this._pinchAngle = angle;

      return;
    }

    const dx = event.clientX - this._lastX;
    const dy = event.clientY - this._lastY;

    this._lastX = event.clientX;
    this._lastY = event.clientY;

    this._moved += Math.abs(dx) + Math.abs(dy);

    if (this._mode === "orbit") {
      event.preventDefault();
      this.orbitPixels(dx, dy);
      return;
    }

    if (this._mode === "pan") {
      event.preventDefault();
      this.panPixels(dx, dy);
    }
  }

  _onPointerUp(event) {
    const wasMode = this._mode;
    const wasSingle = this._pointers.size === 1;

    this._pointers.delete(event.pointerId);

    try {
      this.canvas.releasePointerCapture(event.pointerId);
    } catch (error) {
      // Захват мог быть уже снят браузером.
    }

    if (this._pointers.size === 1) {
      const remaining = [...this._pointers.values()][0];

      this._lastX = remaining.x;
      this._lastY = remaining.y;
      this._mode = "pan";
      this._moved = 999;

      return;
    }

    if (this._pointers.size > 0) {
      return;
    }

    this._mode = null;

    this.canvas.classList.remove("nav-panning", "nav-orbiting");

    const elapsed = performance.now() - this._downAt;

    const isClick =
      wasSingle &&
      wasMode === "pan" &&
      event.button !== 2 &&
      this._moved <= CLICK_SLOP_PX &&
      elapsed <= CLICK_MAX_MS;

    if (isClick) {
      this.velocity.set(0, 0, 0);

      EventBus.emit(INPUT_EVENTS.CLICK, {
        x: event.clientX,
        y: event.clientY,
        button: event.button
      });
    }
  }

  _onWheel(event) {
    event.preventDefault();

    let delta = event.deltaY;

    if (event.deltaMode === 1) {
      delta *= 16;
    } else if (event.deltaMode === 2) {
      delta *= this.canvas.clientHeight || 600;
    }

    this.zoomWheel(delta);
  }

  _onDoubleClick(event) {
    const point = this._groundPoint(event.clientX, event.clientY);

    if (!point) {
      return;
    }

    this.goal.set(point.x, 0, point.z);
    this._clampGoal();

    this.velocity.set(0, 0, 0);

    this.targetViewSize = clamp(this.targetViewSize * 0.72, MIN_VIEW, MAX_VIEW);
  }

  // ==========================================================
  // Ввод: клавиатура
  // ==========================================================

  _bindKeyboard() {
    this._bound.keydown = (event) => this._onKeyDown(event);
    this._bound.keyup = (event) => this._keys.delete(event.code);
    this._bound.blur = () => this._keys.clear();

    window.addEventListener("keydown", this._bound.keydown);
    window.addEventListener("keyup", this._bound.keyup);
    window.addEventListener("blur", this._bound.blur);
  }

  _isTypingTarget(target) {
    if (!target) {
      return false;
    }

    const tag = target.tagName;

    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target.isContentEditable
    );
  }

  _onKeyDown(event) {
    if (this._isTypingTarget(event.target)) {
      return;
    }

    switch (event.code) {
      case "Escape":
        EventBus.emit(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, {});
        break;

      case "Space":
        event.preventDefault();
        EventBus.emit(INPUT_EVENTS.ROTATE_BUILDING_REQUESTED, {});
        break;

      case "Enter":
      case "NumpadEnter":
        event.preventDefault();
        EventBus.emit(INPUT_EVENTS.PAUSE_TOGGLE_REQUESTED, {});
        break;

      case "KeyQ":
        this.rotateDegrees(-90);
        break;

      case "KeyE":
        this.rotateDegrees(90);
        break;

      case "Equal":
      case "NumpadAdd":
        this.zoomWheel(-240);
        break;

      case "Minus":
      case "NumpadSubtract":
        this.zoomWheel(240);
        break;

      case "Home":
        this.resetView();
        break;

      default:
        break;
    }

    const moveKeys = [
      "KeyW", "KeyA", "KeyS", "KeyD",
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"
    ];

    if (moveKeys.includes(event.code)) {
      event.preventDefault();
      this._keys.add(event.code);
    }
  }

  // ==========================================================
  // Публичное управление
  // ==========================================================

  panPixels(dx, dy) {
    const basis = this._groundBasis();
    const scale = this._worldPerPixel();

    const verticalScale = 1 / Math.max(0.35, Math.sin(this.pitch));

    const moveX = -dx * scale;
    const moveZ = dy * scale * verticalScale;

    this.goal.x += basis.right.x * moveX + basis.forward.x * moveZ;
    this.goal.z += basis.right.z * moveX + basis.forward.z * moveZ;

    this._clampGoal();

    this.velocity.set(
      (basis.right.x * moveX + basis.forward.x * moveZ) * 12,
      0,
      (basis.right.z * moveX + basis.forward.z * moveZ) * 12
    );

    EventBus.emit(EVENTS.CAMERA.PANNED, {
      x: this.goal.x,
      z: this.goal.z
    });
  }

  orbitPixels(dx, dy) {
    this.targetYaw -= dx * 0.0062;
    this.targetPitch = clamp(this.targetPitch + dy * 0.004, 0.28, 1.42);

    EventBus.emit(EVENTS.CAMERA.ROTATED, { yaw: this.targetYaw });
  }

  rotateDegrees(degrees) {
    this.targetYaw += (degrees * Math.PI) / 180;

    EventBus.emit(EVENTS.CAMERA.ROTATED, { yaw: this.targetYaw });
  }

  zoomWheel(deltaY) {
    const factor = Math.exp(clamp(deltaY, -600, 600) * 0.0013);

    this.targetViewSize = clamp(this.targetViewSize * factor, MIN_VIEW, MAX_VIEW);

    EventBus.emit(EVENTS.CAMERA.ZOOM_CHANGED, {
      viewSize: this.targetViewSize
    });
  }

  resetView() {
    this.goal.set(0, 0, 0);
    this.velocity.set(0, 0, 0);

    this.targetYaw = 0;
    this.targetPitch = (50 * Math.PI) / 180;
    this.targetViewSize = clamp(
      (CONFIG.CAMERA && CONFIG.CAMERA.initialZoom) || 22,
      MIN_VIEW,
      MAX_VIEW
    );

    EventBus.emit(EVENTS.CAMERA.ZOOM_CHANGED, {
      viewSize: this.targetViewSize
    });

    EventBus.emit(EVENTS.CAMERA.ROTATED, { yaw: this.targetYaw });
  }

  // ==========================================================
  // Покадровое обновление
  // ==========================================================

  frame(deltaSeconds) {
    if (!this.initialized || !this.camera) {
      return;
    }

    const cc = CameraController;

    // Режимы слежения и первого лица обслуживает CameraController.
    if (cc && cc.mode && cc.mode !== "free") {
      if (this._originals.frame) {
        this._delegating = true;
        this._originals.frame(deltaSeconds);
        this._delegating = false;
      }

      this._mirrorToController();

      return;
    }

    const dt = clamp(deltaSeconds || 0, 0, 0.05);

    this._applyKeyboardPan(dt);
    this._applyInertia(dt);

    const panK = 1 - Math.exp(-dt * PAN_DAMP);
    const yawK = 1 - Math.exp(-dt * YAW_DAMP);
    const zoomK = 1 - Math.exp(-dt * ZOOM_DAMP);

    this.center.x += (this.goal.x - this.center.x) * panK;
    this.center.z += (this.goal.z - this.center.z) * panK;

    this.yaw += shortestAngle(this.yaw, this.targetYaw) * yawK;
    this.pitch += (this.targetPitch - this.pitch) * yawK;
    this.viewSize += (this.targetViewSize - this.viewSize) * zoomK;

    this._applyToCamera();
    this._mirrorToController();
  }

  _applyKeyboardPan(dt) {
    if (this._keys.size === 0) {
      return;
    }

    let dx = 0;
    let dy = 0;

    if (this._keys.has("KeyA") || this._keys.has("ArrowLeft")) dx += 1;
    if (this._keys.has("KeyD") || this._keys.has("ArrowRight")) dx -= 1;
    if (this._keys.has("KeyW") || this._keys.has("ArrowUp")) dy += 1;
    if (this._keys.has("KeyS") || this._keys.has("ArrowDown")) dy -= 1;

    if (dx === 0 && dy === 0) {
      return;
    }

    const speed = this.viewSize * 34 * dt;

    this.panPixels(dx * speed * 0.05, dy * speed * 0.05);
    this.velocity.set(0, 0, 0);
  }

  _applyInertia(dt) {
    if (this._mode || this.velocity.lengthSq() < 0.0004) {
      return;
    }

    this.goal.x += this.velocity.x * dt;
    this.goal.z += this.velocity.z * dt;

    this._clampGoal();

    const decay = Math.exp(-dt * INERTIA_DECAY);

    this.velocity.multiplyScalar(decay);
  }

  _applyToCamera() {
    const camera = this.camera;

    const cosPitch = Math.cos(this.pitch);
    const sinPitch = Math.sin(this.pitch);

    let distance = 62;

    if (!camera.isOrthographicCamera) {
      const fov = ((camera.fov || 45) * Math.PI) / 180;
      distance = this.viewSize / Math.max(0.05, Math.tan(fov / 2));
    }

    camera.position.set(
      this.center.x + Math.sin(this.yaw) * cosPitch * distance,
      this.center.y + sinPitch * distance,
      this.center.z + Math.cos(this.yaw) * cosPitch * distance
    );

    camera.up.set(0, 1, 0);
    camera.lookAt(this.center);

    if (camera.isOrthographicCamera) {
      const height = this.canvas.clientHeight || 1;
      const width = this.canvas.clientWidth || 1;
      const aspect = width / height;

      camera.left = -this.viewSize * aspect;
      camera.right = this.viewSize * aspect;
      camera.top = this.viewSize;
      camera.bottom = -this.viewSize;
    }

    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  _mirrorToController() {
    const cc = CameraController;

    if (!cc) {
      return;
    }

    cc.yaw = this.yaw;
    cc.targetYaw = this.targetYaw;
    cc.pitch = this.pitch;
    cc.targetPitch = this.targetPitch;
    cc.viewSize = this.viewSize;
    cc.targetViewSize = this.targetViewSize;
    cc.targetGoal = this.goal;

    if (!cc.mode) {
      cc.mode = "free";
    }

    if (Number.isFinite(Renderer.viewSize)) {
      Renderer.viewSize = this.viewSize;
    }
  }

  // ==========================================================
  // Геометрия
  // ==========================================================

  _groundBasis() {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);

    return {
      right: { x: cos, z: -sin },
      forward: { x: -sin, z: -cos }
    };
  }

  _worldPerPixel() {
    const height = this.canvas.clientHeight || 1;

    return (this.viewSize * 2) / height;
  }

  _clampGoal() {
    const halfWidth = MapGrid.width / 2;
    const halfHeight = MapGrid.height / 2;

    const marginX = Math.min(halfWidth, this.viewSize * 1.2);
    const marginZ = Math.min(halfHeight, this.viewSize * 1.2);

    this.goal.x = clamp(this.goal.x, -halfWidth - marginX, halfWidth + marginX);
    this.goal.z = clamp(this.goal.z, -halfHeight - marginZ, halfHeight + marginZ);
    this.goal.y = 0;
  }

  _groundPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();

    if (!rect.width || !rect.height) {
      return null;
    }

    const ndc = new this.T.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    const raycaster = new this.T.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);

    const plane = new this.T.Plane(new this.T.Vector3(0, 1, 0), 0);
    const hit = new this.T.Vector3();

    return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
  }

  // ==========================================================
  // Освобождение ресурсов
  // ==========================================================

  dispose() {
    if (!this.initialized) {
      return;
    }

    const canvas = this.canvas;

    if (canvas) {
      canvas.removeEventListener("pointerdown", this._bound.down);
      canvas.removeEventListener("pointermove", this._bound.move);
      canvas.removeEventListener("pointerup", this._bound.up);
      canvas.removeEventListener("pointercancel", this._bound.up);
      canvas.removeEventListener("wheel", this._bound.wheel);
      canvas.removeEventListener("contextmenu", this._bound.context);
      canvas.removeEventListener("dblclick", this._bound.dblclick);
      canvas.removeEventListener("pointerleave", this._bound.leave);

      canvas.classList.remove("nav-panning", "nav-orbiting", "nav-building");
    }

    window.removeEventListener("keydown", this._bound.keydown);
    window.removeEventListener("keyup", this._bound.keyup);
    window.removeEventListener("blur", this._bound.blur);

    const cc = CameraController;

    if (cc) {
      for (const [name, fn] of Object.entries(this._originals)) {
        if (typeof fn === "function") {
          cc[name] = fn;
        }
      }
    }

    this._pointers.clear();
    this._keys.clear();

    this.initialized = false;
  }
}

export const NavigationController = new NavigationControllerClass();

export default NavigationController;