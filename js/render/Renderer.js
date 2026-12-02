// ============================================================
// БУКВОГРАД
// Модуль 10: базовый рендер
// Файл: js/render/Renderer.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

/**
 * Renderer создаёт базовую графическую инфраструктуру:
 * - WebGLRenderer;
 * - Scene;
 * - OrthographicCamera;
 * - источники света;
 * - обработку ресайза.
 *
 * Камера по умолчанию делается изометрической,
 * как указано в дизайн-документе:
 * "Игра использует классическую изометрическую камеру
 * с интуитивным управлением".
 */
class RendererClass {
  constructor() {
    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    /**
     * DOM-элемент канваса.
     *
     * @type {HTMLCanvasElement|null}
     */
    this.canvas = null;

    /**
     * THREE.WebGLRenderer.
     *
     * @type {object|null}
     */
    this.renderer = null;

    /**
     * THREE.Scene.
     *
     * @type {object|null}
     */
    this.scene = null;

    /**
     * Основная камера.
     *
     * @type {object|null}
     */
    this.camera = null;

    /**
     * Основной направленный свет, позже будет связан с солнцем.
     *
     * @type {object|null}
     */
    this.sunLight = null;

    /**
     * Мягкий общий свет.
     *
     * @type {object|null}
     */
    this.ambientLight = null;

    /**
     * Текущий размер вида для ортографической камеры.
     * Фактически аналог уровня отдаления/приближения.
     *
     * @type {number}
     */
    this.viewSize = CONFIG.CAMERA.initialZoom;

    /**
     * Привязанный обработчик ресайза.
     *
     * @private
     */
    this._onWindowResize = this._handleWindowResize.bind(this);
  }

  /**
   * Инициализация рендера.
   *
   * @param {string|HTMLCanvasElement} [canvasOrId]
   * @returns {boolean}
   */
  init(canvasOrId) {
    if (this.initialized) {
      return true;
    }

    if (typeof window === "undefined") {
      console.error("[Renderer] Рендер доступен только в браузере.");
      return false;
    }

    if (!window.THREE) {
      console.error("[Renderer] three.min.js не загружен.");

      EventBus.emit(EVENTS.APP.ERROR, {
        module: "Renderer",
        error: "three.min.js не загружен"
      });

      return false;
    }

    const THREE = window.THREE;

    // Если передан id, ищем канвас в DOM.
    let canvas = null;

    if (typeof canvasOrId === "string") {
      canvas = document.getElementById(canvasOrId);
    } else if (canvasOrId instanceof HTMLCanvasElement) {
      canvas = canvasOrId;
    } else {
      canvas = document.getElementById(CONFIG.CANVAS_ID);
    }

    if (!canvas) {
      console.error("[Renderer] Канвас не найден.");

      EventBus.emit(EVENTS.APP.ERROR, {
        module: "Renderer",
        error: "Canvas не найден"
      });

      return false;
    }

    this.canvas = canvas;

    // ========================================================
    // WebGLRenderer
    // ========================================================

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance"
      });
    } catch (error) {
      console.error("[Renderer] Не удалось создать WebGL-контекст:", error);

      EventBus.emit(EVENTS.APP.ERROR, {
        module: "Renderer",
        error: String(error)
      });

      return false;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputEncoding = THREE.sRGBEncoding;

    // Тени по дизайн-документу:
    // "У каждого объекта есть тени.
    // Направление и длина теней меняются с ходом солнца".
    this.renderer.shadowMap.enabled = CONFIG.GRAPHICS.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // ========================================================
    // Сцена
    // ========================================================

    this.scene = new THREE.Scene();

    // Стартовый цвет неба/фона.
    const backgroundColor = new THREE.Color(0x071022);

    this.scene.background = backgroundColor;

    // Лёгкий туман для будущей визуализации глубины.
    // Позже может быть заменён или дополнен полноценным
    // размытием далёких объектов.
    if (CONFIG.GRAPHICS.blurFarObjects) {
      this.scene.fog = new THREE.Fog(backgroundColor, 90, 240);
    } else {
      this.scene.fog = null;
    }

    // ========================================================
    // Камера
    // ========================================================

    this._createCamera(THREE);

    // ========================================================
    // Свет
    // ========================================================

    this._createLights(THREE);

    // ========================================================
    // События
    // ========================================================

    window.addEventListener("resize", this._onWindowResize);

    // Первичный размер.
    this.resize();

    this.initialized = true;

    if (CONFIG.DEBUG) {
      console.log("[Renderer] Рендер инициализирован.");
    }

    return true;
  }

  /**
   * Создание изометрической ортографической камеры.
   *
   * @private
   * @param {object} THREE
   */
  _createCamera(THREE) {
    const width = window.innerWidth || 1;
    const height = window.innerHeight || 1;
    const aspect = width / height;

    // viewSize определяет видимую область по вертикали.
    // Чем меньше значение, тем сильнее приближение.
    const viewSize = this.viewSize;

    this.camera = new THREE.OrthographicCamera(
      (-viewSize * aspect) / 2,
      (viewSize * aspect) / 2,
      viewSize / 2,
      -viewSize / 2,
      0.1,
      1000
    );

    // Базовая изометрическая позиция.
    // Позже CameraController будет управлять поворотом и зумом.
    this.camera.position.set(30, 30, 30);
    this.camera.lookAt(0, 0, 0);

    this.camera.updateProjectionMatrix();
  }

  /**
   * Создание базовых источников света.
   *
   * @private
   * @param {object} THREE
   */
  _createLights(THREE) {
    // Общий мягкий свет, чтобы сцена не была полностью чёрной.
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(this.ambientLight);

    // Направленный свет, который позже будет представлять солнце.
    this.sunLight = new THREE.DirectionalLight(0xfff2cc, 0.95);

    this.sunLight.position.set(24, 36, 18);

    this.sunLight.castShadow = CONFIG.GRAPHICS.shadowsEnabled;

    // Настройки области теней.
    // Позже они могут быть адаптированы под размер карты.
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;

    const shadowSize = 64;

    this.sunLight.shadow.camera.left = -shadowSize;
    this.sunLight.shadow.camera.right = shadowSize;
    this.sunLight.shadow.camera.top = shadowSize;
    this.sunLight.shadow.camera.bottom = -shadowSize;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 200;

    this.sunLight.shadow.bias = -0.0005;

    this.scene.add(this.sunLight);
  }

  /**
   * Установить размер видимой области.
   * Используется будущим модулем камеры для зума.
   *
   * @param {number} newViewSize
   */
  setViewSize(newViewSize) {
    if (!Number.isFinite(newViewSize) || newViewSize <= 0) {
      return;
    }

    this.viewSize = newViewSize;
    this._updateCameraAspect();
  }

  /**
   * Изменить размер рендера под текущий экран.
   */
  resize() {
    if (!this.initialized || !this.canvas || !this.renderer) {
      return;
    }

    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    this.renderer.setSize(width, height, false);

    this._updateCameraAspect();
  }

  /**
   * Обновить соотношение сторон камеры.
   *
   * @private
   */
  _updateCameraAspect() {
    if (!this.camera) {
      return;
    }

    const width = this.canvas
      ? this.canvas.clientWidth || window.innerWidth
      : window.innerWidth;

    const height = this.canvas
      ? this.canvas.clientHeight || window.innerHeight
      : window.innerHeight;

    const aspect = width / Math.max(1, height);
    const viewSize = this.viewSize;

    this.camera.left = (-viewSize * aspect) / 2;
    this.camera.right = (viewSize * aspect) / 2;
    this.camera.top = viewSize / 2;
    this.camera.bottom = -viewSize / 2;

    this.camera.updateProjectionMatrix();
  }

  /**
   * Кадровое обновление.
   * Здесь можно проверять изменение размера канваса.
   */
  frame() {
    if (!this.initialized) {
      return;
    }

    if (!this.canvas) {
      return;
    }

    const expectedWidth = this.canvas.clientWidth;
    const expectedHeight = this.canvas.clientHeight;

    const currentWidth = this.renderer.domElement.width;
    const currentHeight = this.renderer.domElement.height;

    const pixelRatio = this.renderer.getPixelRatio();

    if (
      Math.floor(expectedWidth * pixelRatio) !== currentWidth ||
      Math.floor(expectedHeight * pixelRatio) !== currentHeight
    ) {
      this.resize();
    }
  }

  /**
   * Отрисовка кадра.
   */
  render() {
    if (!this.initialized || !this.renderer || !this.scene || !this.camera) {
      return;
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch (error) {
      console.error("[Renderer] Ошибка отрисовки:", error);

      EventBus.emit(EVENTS.DEBUG.ERROR, {
        module: "Renderer",
        error: String(error)
      });
    }
  }

  /**
   * Включить или выключить тени.
   *
   * @param {boolean} enabled
   */
  setShadowsEnabled(enabled) {
    if (!this.renderer || !this.sunLight) {
      return;
    }

    this.renderer.shadowMap.enabled = Boolean(enabled);
    this.sunLight.castShadow = Boolean(enabled);

    // Если тени меняются во время выполнения,
    // материалам может потребоваться обновление.
    this.scene.traverse((object) => {
      if (object.material) {
        object.material.needsUpdate = true;
      }
    });
  }

  /**
   * Получить текущую камеру.
   *
   * @returns {object|null}
   */
  getCamera() {
    return this.camera;
  }

  /**
   * Получить текущую сцену.
   *
   * @returns {object|null}
   */
  getScene() {
    return this.scene;
  }

  /**
   * Получить канвас.
   *
   * @returns {HTMLCanvasElement|null}
   */
  getCanvas() {
    return this.canvas;
  }

  /**
   * Обработчик изменения размера окна.
   *
   * @private
   */
  _handleWindowResize() {
    this.resize();
  }

  /**
   * Освобождение ресурсов.
   */
  dispose() {
    window.removeEventListener("resize", this._onWindowResize);

    if (this.renderer) {
      this.renderer.dispose();
    }

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.canvas = null;
    this.initialized = false;
  }
}

/**
 * Единый экземпляр рендера.
 */
export const Renderer = new RendererClass();

export default Renderer;