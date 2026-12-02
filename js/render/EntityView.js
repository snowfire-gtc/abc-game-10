// ============================================================
// БУКВОГРАД
// Модуль 41: визуализация жителей и транспорта
// Файл: js/render/EntityView.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import Renderer from "./Renderer.js";
import WorldView from "./WorldView.js";
import MapGrid from "../world/MapGrid.js";

import {
  EntityManager,
  ENTITY_CATEGORY,
  ENTITY_EVENTS
} from "../entities/EntityManager.js";

import { LETTER_STATE, LETTER_LIFE_STAGE } from "../letters/Letter.js";
import { VEHICLE_TYPE, VEHICLE_STATE } from "../transport/Vehicle.js";
import UIManager from "../ui/UIManager.js";

/**
 * Палитра букв: насыщенные, различимые цвета.
 */
const LETTER_PALETTE = Object.freeze([
  0xff5d5d, 0xffa23a, 0xffd34d, 0x7dff9b,
  0x4fd6ff, 0x6f8bff, 0xc77dff, 0xff7ad9
]);

/**
 * Буквы, у которых ноги выходят из основания левой палки.
 */
const LEFT_STEM_CHARS = new Set(["Г", "Р", "Т", "Ч", "Ь", "Ъ", "Ы", "Б", "В", "Д", "Е", "Ё", "Ж", "З", "И", "Й", "К", "Л", "М", "Н", "О", "П", "Ф", "Ц", "Ш", "Щ", "Э", "Ю", "Я"]);

/**
 * Буквы с опорой строго под левой палкой.
 */
const STRICT_LEFT_STEM = new Set(["Г", "Р", "Т", "Ч", "Ь", "Ъ", "Ы"]);

/**
 * Масштаб буквы по стадии жизни.
 */
const LIFE_SCALE = Object.freeze({
  [LETTER_LIFE_STAGE.NEWBORN]: 0.46,
  [LETTER_LIFE_STAGE.KINDERGARTEN]: 0.66,
  [LETTER_LIFE_STAGE.SCHOOL]: 0.84,
  [LETTER_LIFE_STAGE.ADULT]: 1,
  [LETTER_LIFE_STAGE.STAR]: 1
});

/**
 * Дистанция, дальше которой мелкая анимация не обновляется.
 */
const DETAIL_DISTANCE = 62;

/**
 * EntityView рисует буквы, транспорт и кроликов.
 */
class EntityViewClass {
  constructor() {
    this.initialized = false;

    this.THREE = null;
    this.scene = null;

    this.groups = {};

    this.letterViews = new Map();
    this.vehicleViews = new Map();
    this.rabbitViews = new Map();

    this.glyphTextures = new Map();

    this._geometries = {};
    this._materials = {};

    this._time = 0;
    this._highlight = null;

    this._cameraPosition = null;
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    if (!Renderer.initialized || !WorldView.initialized) {
      console.warn("[EntityView] Рендер или мир ещё не готовы.");
      return false;
    }

    this.THREE = window.THREE;
    this.scene = Renderer.getScene();

    const T = this.THREE;

    this._cameraPosition = new T.Vector3();

    this.groups.letters = new T.Group();
    this.groups.vehicles = new T.Group();
    this.groups.rabbits = new T.Group();
    this.groups.overlay = new T.Group();

    this.scene.add(this.groups.letters);
    this.scene.add(this.groups.vehicles);
    this.scene.add(this.groups.rabbits);
    this.scene.add(this.groups.overlay);

    this._createSharedResources();
    this._createHighlight();

    EventBus.on(ENTITY_EVENTS.REMOVED, (payload) => {
      if (payload && payload.id) {
        this._removeView(payload.id);
      }
    });

    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this.clear();
    });

    this.initialized = true;

    return true;
  }

  _createSharedResources() {
    const T = this.THREE;

    this._geometries.glyph = new T.PlaneGeometry(0.78, 0.92);
    this._geometries.leg = new T.CylinderGeometry(0.045, 0.035, 0.3, 6);
    this._geometries.foot = new T.BoxGeometry(0.11, 0.05, 0.16);
    this._geometries.eye = new T.SphereGeometry(0.085, 10, 8);
    this._geometries.pupil = new T.SphereGeometry(0.042, 8, 6);
    this._geometries.cane = new T.CylinderGeometry(0.022, 0.022, 0.62, 6);
    this._geometries.caneHandle = new T.TorusGeometry(0.055, 0.02, 6, 10, Math.PI);

    this._geometries.wheel = new T.CylinderGeometry(0.11, 0.11, 0.08, 10);
    this._geometries.headlight = new T.SphereGeometry(0.055, 8, 6);
    this._geometries.body = new T.BoxGeometry(1, 1, 1);
    this._geometries.window = new T.PlaneGeometry(0.26, 0.2);
    this._geometries.beacon = new T.SphereGeometry(0.07, 8, 6);
    this._geometries.cross = new T.BoxGeometry(0.2, 0.06, 0.02);
    this._geometries.wake = new T.PlaneGeometry(1, 1);

    this._geometries.rabbitBody = new T.SphereGeometry(0.15, 10, 8);
    this._geometries.rabbitHead = new T.SphereGeometry(0.1, 10, 8);
    this._geometries.rabbitEar = new T.CylinderGeometry(0.022, 0.03, 0.2, 5);
    this._geometries.rabbitTail = new T.SphereGeometry(0.05, 6, 5);

    this._materials.leg = new T.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.7 });
    this._materials.foot = new T.MeshStandardMaterial({ color: 0x14161d, roughness: 0.8 });
    this._materials.eye = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    this._materials.pupil = new T.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.4 });
    this._materials.cane = new T.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.6 });

    this._materials.wheel = new T.MeshStandardMaterial({ color: 0x15171e, roughness: 0.85 });
    this._materials.headlight = new T.MeshStandardMaterial({
      color: 0xfff4cf,
      emissive: 0xffe9a8,
      emissiveIntensity: 1.1
    });
    this._materials.brake = new T.MeshStandardMaterial({
      color: 0xff6d6d,
      emissive: 0xff2a2a,
      emissiveIntensity: 0.35
    });
    this._materials.glass = new T.MeshStandardMaterial({
      color: 0x9fd8ff,
      roughness: 0.15,
      metalness: 0.35,
      transparent: true,
      opacity: 0.82
    });
    this._materials.cross = new T.MeshStandardMaterial({
      color: 0xff3b3b,
      emissive: 0x5a0000,
      emissiveIntensity: 0.4
    });
    this._materials.wake = new T.MeshBasicMaterial({
      color: 0xdff1ff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    });

    this._materials.rabbitFur = new T.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.8 });
    this._materials.rabbitEar = new T.MeshStandardMaterial({ color: 0xe6c3c3, roughness: 0.8 });
  }

  _createHighlight() {
    const T = this.THREE;

    this._highlight = new T.Mesh(
      new T.RingGeometry(0.4, 0.55, 26),
      new T.MeshBasicMaterial({
        color: CONFIG.COLORS.activeBg,
        transparent: true,
        opacity: 0.95,
        side: T.DoubleSide,
        depthWrite: false
      })
    );

    this._highlight.rotation.x = -Math.PI / 2;
    this._highlight.visible = false;

    this.groups.overlay.add(this._highlight);
  }

  // ==========================================================
  // Текстуры глифов
  // ==========================================================

  _getGlyphTexture(char) {
    if (this.glyphTextures.has(char)) {
      return this.glyphTextures.get(char);
    }

    const T = this.THREE;

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;

    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, 256, 256);

    ctx.font = 'bold 196px "Arial Black", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.lineWidth = 16;
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(char, 128, 136);

    ctx.fillStyle = "#ffffff";
    ctx.fillText(char, 128, 136);

    const texture = new T.CanvasTexture(canvas);
    texture.anisotropy = 2;

    this.glyphTextures.set(char, texture);

    return texture;
  }

  _letterColor(char) {
    const code = String(char).charCodeAt(0) || 0;
    return LETTER_PALETTE[code % LETTER_PALETTE.length];
  }

  // ==========================================================
  // Буквы
  // ==========================================================

  _createLetterView(letter) {
    const T = this.THREE;

    const group = new T.Group();

    const color = this._letterColor(letter.char);
    const texture = this._getGlyphTexture(letter.char);

    const glyphMaterial = new T.MeshStandardMaterial({
      map: texture,
      color,
      alphaTest: 0.45,
      roughness: 0.55,
      metalness: 0.05
    });

    const backMaterial = new T.MeshStandardMaterial({
      map: texture,
      color: new T.Color(color).multiplyScalar(0.7),
      alphaTest: 0.45,
      roughness: 0.6
    });

    const body = new T.Group();

    const front = new T.Mesh(this._geometries.glyph, glyphMaterial);
    front.position.z = 0.055;
    front.castShadow = true;

    const back = new T.Mesh(this._geometries.glyph, backMaterial);
    back.position.z = -0.055;
    back.rotation.y = Math.PI;

    body.add(front);
    body.add(back);

    body.position.y = 0.78;

    group.add(body);

    // Ноги: у Г, Р, Т, Ч, Ь, Ъ, Ы выходят из основания палки.
    const strictLeft = STRICT_LEFT_STEM.has(letter.char);

    const legOffsets = strictLeft
      ? [-0.24, -0.08]
      : [-0.14, 0.14];

    const legs = [];

    for (const offset of legOffsets) {
      const legPivot = new T.Group();
      legPivot.position.set(offset, 0.34, 0);

      const leg = new T.Mesh(this._geometries.leg, this._materials.leg);
      leg.position.y = -0.15;
      leg.castShadow = true;

      const foot = new T.Mesh(this._geometries.foot, this._materials.foot);
      foot.position.set(0, -0.3, 0.04);

      legPivot.add(leg);
      legPivot.add(foot);

      group.add(legPivot);
      legs.push(legPivot);
    }

    // Глаза.
    const eyes = new T.Group();
    eyes.position.set(strictLeft ? -0.14 : 0, 1.02, 0.09);

    const pupils = [];

    for (const dx of [-0.1, 0.1]) {
      const eye = new T.Mesh(this._geometries.eye, this._materials.eye);
      eye.position.x = dx;

      const pupil = new T.Mesh(this._geometries.pupil, this._materials.pupil);
      pupil.position.set(dx, 0, 0.06);

      eyes.add(eye);
      eyes.add(pupil);

      pupils.push(pupil);
    }

    group.add(eyes);

    // Тросточка для Ы.
    let cane = null;

    if (letter.char === "Ы") {
      cane = new T.Group();

      const stick = new T.Mesh(this._geometries.cane, this._materials.cane);
      stick.position.y = -0.3;

      const handle = new T.Mesh(this._geometries.caneHandle, this._materials.cane);
      handle.rotation.z = Math.PI / 2;
      handle.position.y = 0.01;

      cane.add(stick);
      cane.add(handle);

      cane.position.set(0.3, 0.62, 0.06);
      cane.rotation.z = -0.12;

      group.add(cane);
    }

    group.userData.pickMeta = { type: "letter", id: letter.id };

    this.groups.letters.add(group);
    WorldView.registerPickable(group, { type: "letter", id: letter.id });

    return {
      group,
      body,
      legs,
      eyes,
      pupils,
      cane,
      glyphMaterial,
      backMaterial,
      blinkTimer: 1 + Math.random() * 4,
      blinkPhase: 0,
      walkPhase: Math.random() * Math.PI * 2,
      lastX: letter.worldX,
      lastZ: letter.worldZ,
      facing: 0
    };
  }

  _updateLetterView(view, letter, delta) {
    const stage = letter.getLifeStage();

    const hidden =
      !letter.active ||
      letter.isStar ||
      letter.state === LETTER_STATE.PATIENT ||
      letter.state === LETTER_STATE.SLEEPING ||
      letter.state === LETTER_STATE.DEAD;

    view.group.visible = !hidden;

    if (hidden) {
      return;
    }

    const scale = LIFE_SCALE[stage] || 1;

    view.group.scale.setScalar(scale);
    view.group.position.set(letter.worldX, 0.06, letter.worldZ);

    const dx = letter.worldX - view.lastX;
    const dz = letter.worldZ - view.lastZ;

    const moved = Math.hypot(dx, dz);

    const camera = Renderer.getCamera();

    let detailed = true;

    if (camera) {
      this._cameraPosition.copy(camera.position);

      const distance = Math.hypot(
        this._cameraPosition.x - letter.worldX,
        this._cameraPosition.z - letter.worldZ
      );

      detailed = distance < DETAIL_DISTANCE;
    }

    const moving = letter.state === LETTER_STATE.MOVING && moved > 0.0005;

    if (moved > 0.0005) {
      const target = Math.atan2(dx, dz);

      let diff = target - view.facing;

      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      view.facing += diff * Math.min(1, delta * 10);
    }

    view.group.rotation.y = view.facing;

    view.lastX = letter.worldX;
    view.lastZ = letter.worldZ;

    if (!detailed) {
      view.body.position.y = 0.78;
      view.legs[0].rotation.x = 0;
      view.legs[1].rotation.x = 0;
      return;
    }

    // Ходьба и покачивание.
    if (moving) {
      view.walkPhase += delta * 11;

      const swing = Math.sin(view.walkPhase) * 0.55;

      view.legs[0].rotation.x = swing;
      view.legs[1].rotation.x = -swing;

      view.body.position.y = 0.78 + Math.abs(Math.sin(view.walkPhase)) * 0.045;
      view.body.rotation.z = Math.sin(view.walkPhase) * 0.04;
    } else if (letter.state === LETTER_STATE.WORKING) {
      view.walkPhase += delta * 16;

      view.legs[0].rotation.x = 0;
      view.legs[1].rotation.x = 0;

      view.body.position.y = 0.78 + Math.sin(view.walkPhase) * 0.014;
      view.body.rotation.z = Math.sin(view.walkPhase * 0.5) * 0.02;
    } else {
      view.walkPhase += delta * 2.2;

      view.legs[0].rotation.x *= 0.85;
      view.legs[1].rotation.x *= 0.85;

      view.body.position.y = 0.78 + Math.sin(view.walkPhase) * 0.012;
      view.body.rotation.z *= 0.9;
    }

    // Взгляд.
    const lookX = moving ? Math.sin(view.facing) * 0.02 : 0;
    const lookY = letter.state === LETTER_STATE.LEISURE ? 0.012 : 0;

    for (const pupil of view.pupils) {
      pupil.position.y = lookY;
      pupil.position.z = 0.06 + Math.abs(lookX) * 0.2;
    }

    // Моргание.
    view.blinkTimer -= delta;

    if (view.blinkTimer <= 0) {
      view.blinkPhase = 0.13;
      view.blinkTimer = 2.4 + Math.random() * 4.5;
    }

    if (view.blinkPhase > 0) {
      view.blinkPhase -= delta;
      view.eyes.scale.y = 0.12;
    } else {
      view.eyes.scale.y = 1;
    }

    // Тросточка покачивается при ходьбе.
    if (view.cane) {
      view.cane.rotation.z = -0.12 + (moving ? Math.sin(view.walkPhase) * 0.12 : 0);
    }
  }

  // ==========================================================
  // Транспорт
  // ==========================================================

  _createVehicleView(vehicle) {
    const T = this.THREE;

    const group = new T.Group();
    const body = new T.Group();

    group.add(body);

    const isBus = vehicle.type === VEHICLE_TYPE.BUS;
    const isTram = vehicle.type === VEHICLE_TYPE.RIVER_TRAM;
    const isAmbulance = vehicle.type === VEHICLE_TYPE.AMBULANCE;

    const length = isBus || isTram ? 1.86 : 0.86;
    const width = isBus || isTram ? 0.78 : 0.68;
    const height = isBus ? 0.72 : isTram ? 0.5 : 0.46;

    const color = isBus
      ? 0xffd34d
      : isTram
        ? 0x8fd3ff
        : isAmbulance
          ? 0xf6f8fc
          : this._letterColor(vehicle.id.slice(-1));

    const bodyMaterial = new T.MeshStandardMaterial({
      color,
      roughness: isTram ? 0.35 : 0.5,
      metalness: 0.2
    });

    const hull = new T.Mesh(this._geometries.body, bodyMaterial);
    hull.scale.set(width, height, length);
    hull.position.y = isTram ? 0.2 : 0.34;
    hull.castShadow = true;
    hull.receiveShadow = true;

    body.add(hull);

    // Кабина / рубка.
    const cabin = new T.Mesh(this._geometries.body, bodyMaterial);
    cabin.scale.set(width * 0.9, height * 0.62, length * (isBus ? 0.28 : 0.5));
    cabin.position.set(0, isTram ? 0.5 : 0.72, isBus ? length * 0.3 : 0);
    cabin.castShadow = true;

    body.add(cabin);

    // Окна.
    const windowCount = isBus ? 4 : isTram ? 3 : 1;

    for (let i = 0; i < windowCount; i += 1) {
      for (const side of [-1, 1]) {
        const win = new T.Mesh(this._geometries.window, this._materials.glass);

        const step = length / (windowCount + 1);

        win.position.set(
          side * (width / 2 + 0.005),
          isTram ? 0.32 : 0.48,
          -length / 2 + step * (i + 1)
        );

        win.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;

        body.add(win);
      }
    }

    // Фары.
    const headlights = [];

    for (const dx of [-width * 0.3, width * 0.3]) {
      const light = new T.Mesh(this._geometries.headlight, this._materials.headlight);
      light.position.set(dx, isTram ? 0.26 : 0.3, length / 2 + 0.02);

      body.add(light);
      headlights.push(light);
    }

    // Стоп-сигналы.
    const brakes = [];

    for (const dx of [-width * 0.3, width * 0.3]) {
      const brake = new T.Mesh(this._geometries.headlight, this._materials.brake.clone());
      brake.position.set(dx, isTram ? 0.26 : 0.32, -length / 2 - 0.02);

      body.add(brake);
      brakes.push(brake);
    }

    // Колёса.
    const wheels = [];

    if (!isTram) {
      const positions = isBus
        ? [[-width / 2, length * 0.3], [width / 2, length * 0.3], [-width / 2, -length * 0.3], [width / 2, -length * 0.3]]
        : [[-width / 2, length * 0.28], [width / 2, length * 0.28], [-width / 2, -length * 0.28], [width / 2, -length * 0.28]];

      for (const [dx, dz] of positions) {
        const wheel = new T.Mesh(this._geometries.wheel, this._materials.wheel);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(dx, 0.12, dz);
        wheel.castShadow = true;

        body.add(wheel);
        wheels.push(wheel);
      }
    }

    // Дверь автобуса.
    let door = null;

    if (isBus) {
      door = new T.Mesh(this._geometries.body, this._materials.glass);
      door.scale.set(0.03, 0.5, 0.34);
      door.position.set(width / 2 + 0.01, 0.42, length * 0.12);

      body.add(door);
    }

    // Мигалка и крест скорой.
    let beacon = null;

    if (isAmbulance) {
      beacon = new T.Mesh(
        this._geometries.beacon,
        new T.MeshStandardMaterial({
          color: 0x6f8bff,
          emissive: 0x3355ff,
          emissiveIntensity: 1
        })
      );

      beacon.position.set(0, 0.98, 0.05);
      body.add(beacon);

      for (const side of [-1, 1]) {
        const horizontal = new T.Mesh(this._geometries.cross, this._materials.cross);
        horizontal.position.set(side * (width / 2 + 0.01), 0.42, -0.05);
        horizontal.rotation.y = Math.PI / 2;

        const vertical = new T.Mesh(this._geometries.cross, this._materials.cross);
        vertical.scale.set(0.3, 3.2, 1);
        vertical.position.copy(horizontal.position);
        vertical.rotation.y = Math.PI / 2;

        body.add(horizontal);
        body.add(vertical);
      }
    }

    // Кильватерный след.
    let wake = null;

    if (isTram) {
      wake = new T.Mesh(this._geometries.wake, this._materials.wake.clone());
      wake.rotation.x = -Math.PI / 2;
      wake.scale.set(0.8, 1.6, 1);
      wake.position.set(0, 0.03, -length * 0.75);

      body.add(wake);
    }

    group.userData.pickMeta = { type: "vehicle", id: vehicle.id };

    this.groups.vehicles.add(group);
    WorldView.registerPickable(group, { type: "vehicle", id: vehicle.id });

    return {
      group,
      body,
      hull,
      wheels,
      brakes,
      door,
      beacon,
      wake,
      bodyMaterial,
      facing: 0,
      wheelSpin: 0,
      lastX: vehicle.worldX,
      lastZ: vehicle.worldZ
    };
  }

  _updateVehicleView(view, vehicle, delta) {
    view.group.visible = vehicle.active !== false;

    if (!view.group.visible) {
      return;
    }

    const isTram = vehicle.type === VEHICLE_TYPE.RIVER_TRAM;

    const baseY = isTram ? -0.04 : 0.02;

    view.group.position.set(vehicle.worldX, baseY, vehicle.worldZ);

    const dx = vehicle.worldX - view.lastX;
    const dz = vehicle.worldZ - view.lastZ;

    const moved = Math.hypot(dx, dz);

    if (moved > 0.0004) {
      const target = Math.atan2(dx, dz);

      let diff = target - view.facing;

      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      // Плавный поворот на перекрёстках и на воде.
      view.facing += diff * Math.min(1, delta * 5.5);
    }

    view.group.rotation.y = view.facing;

    view.lastX = vehicle.worldX;
    view.lastZ = vehicle.worldZ;

    // Колёса.
    if (view.wheels.length) {
      view.wheelSpin += moved * 9;

      for (const wheel of view.wheels) {
        wheel.rotation.x = view.wheelSpin;
      }
    }

    // Стоп-сигналы.
    const braking =
      vehicle.state === VEHICLE_STATE.WAITING ||
      vehicle.state === VEHICLE_STATE.BOARDING ||
      vehicle.state === VEHICLE_STATE.STOPPED ||
      vehicle.state === VEHICLE_STATE.ACCIDENT;

    for (const brake of view.brakes) {
      brake.material.emissiveIntensity = braking ? 1.5 : 0.25;
    }

    // Двери.
    if (view.door) {
      const open = vehicle.state === VEHICLE_STATE.BOARDING;

      view.door.position.z += ((open ? 0.3 : 0.12) * 1.86 - view.door.position.z) *
        Math.min(1, delta * 8);

      view.door.scale.x = open ? 0.015 : 0.03;
    }

    // Мигалка.
    if (view.beacon) {
      const flash = Math.sin(this._time * 12) > 0;

      view.beacon.material.emissive.setHex(flash ? 0x3355ff : 0xff3333);
      view.beacon.material.emissiveIntensity = flash ? 1.8 : 0.9;
    }

    // След на воде и покачивание.
    if (isTram) {
      view.body.position.y = Math.sin(this._time * 2.2 + vehicle.tileX) * 0.025;
      view.body.rotation.z = Math.sin(this._time * 1.7) * 0.02;

      if (view.wake) {
        view.wake.material.opacity = moved > 0.0004 ? 0.42 : 0.14;
        view.wake.scale.y = 1.6 + Math.sin(this._time * 6) * 0.2;
      }
    }

    // ДТП: корпус наклонён и подсвечен.
    if (vehicle.state === VEHICLE_STATE.ACCIDENT) {
      view.body.rotation.z = Math.sin(this._time * 20) * 0.06;
      view.bodyMaterial.emissive = view.bodyMaterial.emissive || new this.THREE.Color();
      view.bodyMaterial.emissive.setHex(0x5a1010);
      view.bodyMaterial.emissiveIntensity = 0.6;
    } else if (view.bodyMaterial.emissive) {
      view.bodyMaterial.emissive.setHex(0x000000);
      view.bodyMaterial.emissiveIntensity = 0;
    }
  }

  // ==========================================================
  // Кролики
  // ==========================================================

  _createRabbitView(rabbit) {
    const T = this.THREE;

    const group = new T.Group();
    const body = new T.Group();

    const torso = new T.Mesh(this._geometries.rabbitBody, this._materials.rabbitFur);
    torso.scale.set(1, 0.85, 1.25);
    torso.position.y = 0.16;
    torso.castShadow = true;

    const head = new T.Mesh(this._geometries.rabbitHead, this._materials.rabbitFur);
    head.position.set(0, 0.26, 0.16);

    const tail = new T.Mesh(this._geometries.rabbitTail, this._materials.rabbitFur);
    tail.position.set(0, 0.18, -0.18);

    body.add(torso);
    body.add(head);
    body.add(tail);

    const ears = [];

    for (const dx of [-0.045, 0.045]) {
      const ear = new T.Mesh(this._geometries.rabbitEar, this._materials.rabbitEar);
      ear.position.set(dx, 0.4, 0.13);
      ear.rotation.x = -0.15;

      body.add(ear);
      ears.push(ear);
    }

    group.add(body);

    group.userData.pickMeta = { type: "rabbit", id: rabbit.id };

    this.groups.rabbits.add(group);
    WorldView.registerPickable(group, { type: "rabbit", id: rabbit.id });

    return {
      group,
      body,
      ears,
      hopPhase: Math.random() * Math.PI * 2,
      lastX: rabbit.worldX,
      lastZ: rabbit.worldZ,
      facing: 0
    };
  }

  _updateRabbitView(view, rabbit, delta) {
    const visible = rabbit.active !== false && rabbit.state !== "patient";

    view.group.visible = visible;

    if (!visible) {
      return;
    }

    const dx = rabbit.worldX - view.lastX;
    const dz = rabbit.worldZ - view.lastZ;

    const moved = Math.hypot(dx, dz);

    if (moved > 0.0004) {
      const target = Math.atan2(dx, dz);

      let diff = target - view.facing;

      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      view.facing += diff * Math.min(1, delta * 12);
    }

    view.group.rotation.y = view.facing;
    view.group.position.set(rabbit.worldX, 0.06, rabbit.worldZ);

    view.lastX = rabbit.worldX;
    view.lastZ = rabbit.worldZ;

    if (moved > 0.0004) {
      view.hopPhase += delta * 13;

      view.body.position.y = Math.abs(Math.sin(view.hopPhase)) * 0.13;
      view.body.rotation.x = Math.sin(view.hopPhase) * 0.12;
    } else {
      view.hopPhase += delta * 3;

      view.body.position.y *= 0.85;
      view.body.rotation.x *= 0.85;
    }

    for (let i = 0; i < view.ears.length; i += 1) {
      view.ears[i].rotation.x = -0.15 + Math.sin(this._time * 4 + i) * 0.12;
    }
  }

  // ==========================================================
  // Синхронизация
  // ==========================================================

  frame(deltaSeconds) {
    if (!this.initialized) {
      return;
    }

    const delta = Math.max(0, Math.min(0.1, deltaSeconds || 0));

    this._time += delta;

    this._syncLetters(delta);
    this._syncVehicles(delta);
    this._syncRabbits(delta);
    this._updateHighlight();
  }

  _syncLetters(delta) {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);
    const alive = new Set();

    for (const letter of letters) {
      if (!letter || typeof letter.getLifeStage !== "function") {
        continue;
      }

      alive.add(letter.id);

      let view = this.letterViews.get(letter.id);

      if (!view) {
        view = this._createLetterView(letter);
        this.letterViews.set(letter.id, view);
      }

      this._updateLetterView(view, letter, delta);
    }

    for (const id of [...this.letterViews.keys()]) {
      if (!alive.has(id)) {
        this._removeView(id);
      }
    }
  }

  _syncVehicles(delta) {
    const vehicles = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.VEHICLE);
    const alive = new Set();

    for (const vehicle of vehicles) {
      if (!vehicle || !vehicle.type) {
        continue;
      }

      alive.add(vehicle.id);

      let view = this.vehicleViews.get(vehicle.id);

      if (!view) {
        view = this._createVehicleView(vehicle);
        this.vehicleViews.set(vehicle.id, view);
      }

      this._updateVehicleView(view, vehicle, delta);
    }

    for (const id of [...this.vehicleViews.keys()]) {
      if (!alive.has(id)) {
        this._removeView(id);
      }
    }
  }

  _syncRabbits(delta) {
    const rabbits = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.RABBIT);
    const alive = new Set();

    for (const rabbit of rabbits) {
      if (!rabbit) {
        continue;
      }

      alive.add(rabbit.id);

      let view = this.rabbitViews.get(rabbit.id);

      if (!view) {
        view = this._createRabbitView(rabbit);
        this.rabbitViews.set(rabbit.id, view);
      }

      this._updateRabbitView(view, rabbit, delta);
    }

    for (const id of [...this.rabbitViews.keys()]) {
      if (!alive.has(id)) {
        this._removeView(id);
      }
    }
  }

  _updateHighlight() {
    const selection = UIManager.getSelection();

    if (!selection) {
      this._highlight.visible = false;
      return;
    }

    let view = null;

    if (selection.type === "letter") {
      view = this.letterViews.get(selection.id);
    } else if (selection.type === "vehicle") {
      view = this.vehicleViews.get(selection.id);
    } else if (selection.type === "rabbit") {
      view = this.rabbitViews.get(selection.id);
    }

    if (!view || !view.group.visible) {
      this._highlight.visible = false;
      return;
    }

    this._highlight.visible = true;
    this._highlight.position.set(
      view.group.position.x,
      0.18,
      view.group.position.z
    );

    const pulse = 1 + Math.sin(this._time * 4) * 0.06;

    this._highlight.scale.setScalar(pulse);
  }

  // ==========================================================
  // Очистка
  // ==========================================================

  _removeView(id) {
    const collections = [
      [this.letterViews, this.groups.letters],
      [this.vehicleViews, this.groups.vehicles],
      [this.rabbitViews, this.groups.rabbits]
    ];

    for (const [map, parent] of collections) {
      const view = map.get(id);

      if (!view) {
        continue;
      }

      WorldView.unregisterPickable(view.group);
      parent.remove(view.group);

      view.group.traverse((object) => {
        if (
          object.material &&
          !Object.values(this._materials).includes(object.material)
        ) {
          object.material.dispose();
        }
      });

      map.delete(id);
    }
  }

  clear() {
    for (const id of [...this.letterViews.keys()]) {
      this._removeView(id);
    }

    for (const id of [...this.vehicleViews.keys()]) {
      this._removeView(id);
    }

    for (const id of [...this.rabbitViews.keys()]) {
      this._removeView(id);
    }

    this._highlight.visible = false;
  }

  getObject3D(id) {
    const view =
      this.letterViews.get(id) ||
      this.vehicleViews.get(id) ||
      this.rabbitViews.get(id);

    return view ? view.group : null;
  }
}

/**
 * Единый экземпляр визуализации сущностей.
 */
export const EntityView = new EntityViewClass();

export default EntityView;