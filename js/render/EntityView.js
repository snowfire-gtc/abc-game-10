// ============================================================
// БУКВОГРАД
// Визуализация жителей и транспорта
// Файл: js/render/EntityView.js
// ============================================================

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import Renderer from "./Renderer.js";
import WorldView from "./WorldView.js";

import {
  EntityManager,
  ENTITY_CATEGORY,
  ENTITY_EVENTS
} from "../entities/EntityManager.js";

import { LETTER_STATE, LETTER_LIFE_STAGE } from "../letters/Letter.js";
import { VEHICLE_TYPE, VEHICLE_STATE } from "../transport/Vehicle.js";
import UIManager from "../ui/UIManager.js";

import BirdSystem from "../entities/BirdSystem.js";
import { BIRD_KIND, BIRD_MODE } from "../entities/Bird.js";

// ============================================================
// 1. Объёмные глифы русского алфавита
// ============================================================

const STROKE = 0.15;

const rad = (deg) => (deg * Math.PI) / 180;

/**
 * Описание глифа в нормализованных координатах 0…1.
 *
 * strokes — палки и дуги тела:
 *   ["v", x, y0, y1]                  вертикальная палка
 *   ["h", y, x0, x1]                  горизонтальная палка
 *   ["d", x0, y0, x1, y1]             наклонная палка
 *   ["a", cx, cy, rx, ry, a0, a1, t]  дуга или кольцо, градусы
 *   ["o", cx, cy, r]                  точка
 *
 * legs — точки крепления ног ВНУТРИ тела буквы.
 * eyes — центры глаз на теле у верхней кромки.
 *        У букв с двумя крайними вертикалями (Н, И, П, М, Ш, Ы…)
 *        каждый глаз стоит на своей палочке.
 */
const GLYPHS = {
  А: {
    strokes: [
      ["d", 0.06, 0, 0.40, 1],
      ["d", 0.94, 0, 0.60, 1],
      ["h", 1, 0.40, 0.60],
      ["h", 0.36, 0.24, 0.76]
    ],
    legs: [{ x: 0.08, y: 0.05 }, { x: 0.92, y: 0.05 }],
    eyes: [{ x: 0.44, y: 0.955 }, { x: 0.56, y: 0.955 }]
  },

  Б: {
    strokes: [
      ["v", 0.14, 0, 1],
      ["h", 1, 0.14, 0.86],
      ["h", 0.60, 0.14, 0.50],
      ["h", 0, 0.14, 0.50],
      ["a", 0.50, 0.30, 0.34, 0.30, -90, 90]
    ],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.50, y: 0.04 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.66, y: 0.955 }]
  },

  В: {
    strokes: [
      ["v", 0.14, 0, 1],
      ["h", 1, 0.14, 0.48],
      ["h", 0.5, 0.14, 0.48],
      ["h", 0, 0.14, 0.48],
      ["a", 0.48, 0.74, 0.32, 0.26, -90, 90],
      ["a", 0.48, 0.26, 0.36, 0.26, -90, 90]
    ],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.48, y: 0.04 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.40, y: 0.955 }]
  },

  Г: {
    strokes: [["v", 0.16, 0, 1], ["h", 1, 0.16, 0.88]],
    legs: [{ x: 0.16, y: 0.05 }],
    eyes: [{ x: 0.16, y: 0.95 }, { x: 0.70, y: 0.955 }]
  },

  Д: {
    strokes: [
      ["d", 0.10, 0.14, 0.26, 1],
      ["d", 0.90, 0.14, 0.74, 1],
      ["h", 1, 0.26, 0.74],
      ["h", 0.14, 0.10, 0.90],
      ["v", 0.10, 0, 0.16],
      ["v", 0.90, 0, 0.16]
    ],
    legs: [{ x: 0.10, y: 0.05 }, { x: 0.90, y: 0.05 }],
    eyes: [{ x: 0.32, y: 0.955 }, { x: 0.68, y: 0.955 }]
  },

  Е: {
    strokes: [
      ["v", 0.16, 0, 1],
      ["h", 1, 0.16, 0.86],
      ["h", 0.5, 0.16, 0.72],
      ["h", 0, 0.16, 0.86]
    ],
    legs: [{ x: 0.16, y: 0.05 }],
    eyes: [{ x: 0.16, y: 0.95 }, { x: 0.70, y: 0.955 }]
  },

  Ё: {
    strokes: [
      ["v", 0.16, 0, 0.86],
      ["h", 0.86, 0.16, 0.86],
      ["h", 0.43, 0.16, 0.72],
      ["h", 0, 0.16, 0.86],
      ["o", 0.34, 0.97, 0.055],
      ["o", 0.62, 0.97, 0.055]
    ],
    legs: [{ x: 0.16, y: 0.05 }],
    eyes: [{ x: 0.16, y: 0.815 }, { x: 0.70, y: 0.815 }]
  },

  Ж: {
    strokes: [
      ["v", 0.50, 0, 1],
      ["d", 0.06, 0, 0.50, 0.5],
      ["d", 0.94, 0, 0.50, 0.5],
      ["d", 0.06, 1, 0.50, 0.5],
      ["d", 0.94, 1, 0.50, 0.5]
    ],
    legs: [{ x: 0.08, y: 0.05 }, { x: 0.92, y: 0.05 }],
    eyes: [{ x: 0.10, y: 0.95 }, { x: 0.90, y: 0.95 }]
  },

  З: {
    strokes: [
      ["h", 1, 0.16, 0.46],
      ["h", 0.5, 0.22, 0.46],
      ["h", 0, 0.16, 0.46],
      ["a", 0.46, 0.74, 0.34, 0.26, -90, 90],
      ["a", 0.46, 0.26, 0.38, 0.26, -90, 90]
    ],
    legs: [{ x: 0.20, y: 0.05 }, { x: 0.42, y: 0.05 }],
    eyes: [{ x: 0.20, y: 0.955 }, { x: 0.42, y: 0.955 }]
  },

  И: {
    strokes: [["v", 0.14, 0, 1], ["v", 0.86, 0, 1], ["d", 0.14, 0, 0.86, 1]],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.86, y: 0.05 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.86, y: 0.95 }]
  },

  Й: {
    strokes: [
      ["v", 0.14, 0, 0.86],
      ["v", 0.86, 0, 0.86],
      ["d", 0.14, 0, 0.86, 0.86],
      ["a", 0.50, 0.90, 0.20, 0.09, 0, 180, 0.07]
    ],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.86, y: 0.05 }],
    eyes: [{ x: 0.14, y: 0.815 }, { x: 0.86, y: 0.815 }]
  },

  К: {
    strokes: [
      ["v", 0.16, 0, 1],
      ["d", 0.16, 0.5, 0.88, 1],
      ["d", 0.16, 0.5, 0.88, 0]
    ],
    legs: [{ x: 0.16, y: 0.05 }, { x: 0.86, y: 0.05 }],
    eyes: [{ x: 0.16, y: 0.95 }, { x: 0.81, y: 0.95 }]
  },

  Л: {
    strokes: [["d", 0.08, 0, 0.28, 1], ["h", 1, 0.28, 0.76], ["v", 0.76, 0, 1]],
    legs: [{ x: 0.10, y: 0.05 }, { x: 0.76, y: 0.05 }],
    eyes: [{ x: 0.34, y: 0.955 }, { x: 0.76, y: 0.95 }]
  },

  М: {
    strokes: [
      ["v", 0.12, 0, 1],
      ["v", 0.88, 0, 1],
      ["d", 0.12, 1, 0.50, 0.42],
      ["d", 0.88, 1, 0.50, 0.42]
    ],
    legs: [{ x: 0.12, y: 0.05 }, { x: 0.88, y: 0.05 }],
    eyes: [{ x: 0.12, y: 0.95 }, { x: 0.88, y: 0.95 }]
  },

  Н: {
    strokes: [["v", 0.14, 0, 1], ["v", 0.86, 0, 1], ["h", 0.5, 0.14, 0.86]],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.86, y: 0.05 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.86, y: 0.95 }]
  },

  О: {
    strokes: [["a", 0.50, 0.50, 0.36, 0.425, 0, 360]],
    legs: [{ x: 0.32, y: 0.10 }, { x: 0.68, y: 0.10 }],
    eyes: [{ x: 0.40, y: 0.94 }, { x: 0.60, y: 0.94 }]
  },

  П: {
    strokes: [["v", 0.14, 0, 1], ["v", 0.86, 0, 1], ["h", 1, 0.14, 0.86]],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.86, y: 0.05 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.86, y: 0.95 }]
  },

  Р: {
    strokes: [
      ["v", 0.16, 0, 1],
      ["h", 1, 0.16, 0.50],
      ["h", 0.44, 0.16, 0.50],
      ["a", 0.50, 0.72, 0.32, 0.28, -90, 90]
    ],
    legs: [{ x: 0.16, y: 0.05 }],
    eyes: [{ x: 0.16, y: 0.95 }, { x: 0.42, y: 0.955 }]
  },

  С: {
    strokes: [["a", 0.52, 0.50, 0.36, 0.425, 55, 305]],
    legs: [{ x: 0.34, y: 0.12 }, { x: 0.66, y: 0.12 }],
    eyes: [{ x: 0.42, y: 0.93 }, { x: 0.60, y: 0.93 }]
  },

  Т: {
    strokes: [["h", 1, 0.06, 0.94], ["v", 0.50, 0, 1]],
    legs: [{ x: 0.50, y: 0.05 }],
    eyes: [{ x: 0.22, y: 0.955 }, { x: 0.78, y: 0.955 }]
  },

  У: {
    strokes: [["d", 0.06, 1, 0.52, 0.44], ["d", 0.94, 1, 0.28, 0]],
    legs: [{ x: 0.28, y: 0.05 }],
    eyes: [{ x: 0.10, y: 0.95 }, { x: 0.90, y: 0.95 }]
  },

  Ф: {
    strokes: [
      ["v", 0.50, 0, 1],
      ["a", 0.30, 0.50, 0.22, 0.30, 0, 360],
      ["a", 0.70, 0.50, 0.22, 0.30, 0, 360]
    ],
    legs: [{ x: 0.50, y: 0.05 }],
    eyes: [{ x: 0.44, y: 0.90 }, { x: 0.56, y: 0.90 }]
  },

  Х: {
    strokes: [["d", 0.08, 0, 0.92, 1], ["d", 0.92, 0, 0.08, 1]],
    legs: [{ x: 0.08, y: 0.05 }, { x: 0.92, y: 0.05 }],
    eyes: [{ x: 0.12, y: 0.95 }, { x: 0.88, y: 0.95 }]
  },

  Ц: {
    strokes: [
      ["v", 0.14, 0.10, 1],
      ["v", 0.80, 0.10, 1],
      ["h", 0.10, 0.14, 0.86],
      ["v", 0.86, 0, 0.12]
    ],
    legs: [{ x: 0.14, y: 0.14 }, { x: 0.86, y: 0.05 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.80, y: 0.95 }]
  },

  Ч: {
    strokes: [["v", 0.16, 0.44, 1], ["v", 0.84, 0, 1], ["h", 0.44, 0.16, 0.84]],
    legs: [{ x: 0.84, y: 0.05 }],
    eyes: [{ x: 0.16, y: 0.95 }, { x: 0.84, y: 0.95 }]
  },

  Ш: {
    strokes: [
      ["v", 0.12, 0, 1],
      ["v", 0.50, 0, 1],
      ["v", 0.88, 0, 1],
      ["h", 0, 0.12, 0.88]
    ],
    legs: [{ x: 0.12, y: 0.05 }, { x: 0.88, y: 0.05 }],
    eyes: [{ x: 0.12, y: 0.95 }, { x: 0.88, y: 0.95 }]
  },

  Щ: {
    strokes: [
      ["v", 0.12, 0.12, 0.88],
      ["v", 0.50, 0.12, 0.88],
      ["v", 0.86, 0.12, 0.88],
      ["h", 0.12, 0.12, 0.92],
      ["v", 0.92, 0, 0.14]
    ],
    legs: [{ x: 0.12, y: 0.16 }, { x: 0.86, y: 0.16 }],
    eyes: [{ x: 0.12, y: 0.835 }, { x: 0.86, y: 0.835 }]
  },

  Ъ: {
    strokes: [
      ["h", 1, 0.04, 0.26],
      ["v", 0.26, 0, 1],
      ["h", 0.56, 0.26, 0.56],
      ["h", 0, 0.26, 0.56],
      ["a", 0.56, 0.28, 0.32, 0.28, -90, 90]
    ],
    legs: [{ x: 0.26, y: 0.05 }, { x: 0.56, y: 0.04 }],
    eyes: [{ x: 0.10, y: 0.955 }, { x: 0.26, y: 0.95 }]
  },

  Ы: {
    strokes: [
      ["v", 0.14, 0, 1],
      ["h", 0.56, 0.14, 0.44],
      ["h", 0, 0.14, 0.44],
      ["a", 0.44, 0.28, 0.28, 0.28, -90, 90],
      ["v", 0.88, 0, 1]
    ],
    legs: [{ x: 0.14, y: 0.05 }, { x: 0.88, y: 0.05 }],
    eyes: [{ x: 0.14, y: 0.95 }, { x: 0.88, y: 0.95 }],
    cane: true
  },

  Ь: {
    strokes: [
      ["v", 0.16, 0, 1],
      ["h", 0.56, 0.16, 0.50],
      ["h", 0, 0.16, 0.50],
      ["a", 0.50, 0.28, 0.34, 0.28, -90, 90]
    ],
    legs: [{ x: 0.16, y: 0.05 }, { x: 0.50, y: 0.04 }],
    eyes: [{ x: 0.16, y: 0.95 }]
  },

  Э: {
    strokes: [
      ["a", 0.48, 0.50, 0.36, 0.425, -125, 125],
      ["h", 0.50, 0.32, 0.86]
    ],
    legs: [{ x: 0.32, y: 0.12 }, { x: 0.64, y: 0.12 }],
    eyes: [{ x: 0.40, y: 0.93 }, { x: 0.58, y: 0.93 }]
  },

  Ю: {
    strokes: [
      ["v", 0.12, 0, 1],
      ["h", 0.50, 0.12, 0.36],
      ["a", 0.64, 0.50, 0.28, 0.425, 0, 360]
    ],
    legs: [{ x: 0.12, y: 0.05 }, { x: 0.50, y: 0.10 }],
    eyes: [{ x: 0.12, y: 0.95 }, { x: 0.64, y: 0.94 }]
  },

  Я: {
    strokes: [
      ["v", 0.86, 0, 1],
      ["h", 1, 0.50, 0.86],
      ["h", 0.44, 0.50, 0.86],
      ["a", 0.50, 0.72, 0.32, 0.28, 90, 270],
      ["d", 0.50, 0.44, 0.14, 0]
    ],
    legs: [{ x: 0.86, y: 0.05 }, { x: 0.16, y: 0.05 }],
    eyes: [{ x: 0.56, y: 0.955 }, { x: 0.86, y: 0.95 }]
  }
};

const LETTER_W = 0.62;
const LETTER_H = 0.78;
const LETTER_DEPTH = 0.20;

/**
 * Тело поднято над землёй на длину ног — ноги полностью видны.
 */
const LEG_LENGTH = 0.26;

const THIGH_RATIO = 0.54;

/**
 * Итоговый масштаб: буквы вдвое меньше исходного размера.
 */
const LETTER_SCALE = 0.5;

const LAUGH_SECONDS = 1.5;

const DETAIL_DISTANCE = 64;

// ============================================================
// 1а. Движение автотранспорта
// ============================================================

/**
 * Смещение транспорта к правому краю полосы.
 */
const LANE_OFFSET = 0.24;

/**
 * Скорости сглаживания движения и поворота транспорта.
 */
const VEHICLE_POS_SMOOTH = 9;
const VEHICLE_TURN_SMOOTH = 6;

// ============================================================
// 2. Построение объёмной геометрии глифа
// ============================================================

function barShape(x0, y0, x1, y1, thickness) {
  const T3 = window.THREE;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = Math.hypot(dx, dy) || 1;

  const nx = (-dy / length) * (thickness / 2);
  const ny = (dx / length) * (thickness / 2);

  const shape = new T3.Shape();

  shape.moveTo(x0 + nx, y0 + ny);
  shape.lineTo(x1 + nx, y1 + ny);
  shape.lineTo(x1 - nx, y1 - ny);
  shape.lineTo(x0 - nx, y0 - ny);
  shape.closePath();

  return shape;
}

function arcShape(cx, cy, rx, ry, a0, a1, thickness) {
  const T3 = window.THREE;

  const outerRx = rx + thickness / 2;
  const outerRy = ry + thickness / 2;
  const innerRx = Math.max(0.012, rx - thickness / 2);
  const innerRy = Math.max(0.012, ry - thickness / 2);

  const shape = new T3.Shape();

  if (Math.abs(a1 - a0) >= 359.9) {
    shape.absellipse(cx, cy, outerRx, outerRy, 0, Math.PI * 2, false, 0);

    const hole = new T3.Path();
    hole.absellipse(cx, cy, innerRx, innerRy, 0, Math.PI * 2, true, 0);

    shape.holes.push(hole);

    return shape;
  }

  shape.absellipse(cx, cy, outerRx, outerRy, rad(a0), rad(a1), false, 0);
  shape.absellipse(cx, cy, innerRx, innerRy, rad(a1), rad(a0), true, 0);
  shape.closePath();

  return shape;
}

function dotShape(cx, cy, r) {
  const shape = new window.THREE.Shape();
  shape.absarc(cx, cy, r, 0, Math.PI * 2, false);

  return shape;
}

function buildGlyphShapes(char) {
  const glyph = GLYPHS[char] || GLYPHS.Т;

  const shapes = [];

  for (const stroke of glyph.strokes) {
    switch (stroke[0]) {
      case "v":
        shapes.push(barShape(stroke[1], stroke[2], stroke[1], stroke[3], STROKE));
        break;

      case "h":
        shapes.push(barShape(stroke[2], stroke[1], stroke[3], stroke[1], STROKE));
        break;

      case "d":
        shapes.push(barShape(stroke[1], stroke[2], stroke[3], stroke[4], STROKE));
        break;

      case "a":
        shapes.push(
          arcShape(
            stroke[1],
            stroke[2],
            stroke[3],
            stroke[4],
            stroke[5],
            stroke[6],
            Number.isFinite(stroke[7]) ? stroke[7] : STROKE
          )
        );
        break;

      case "o":
        shapes.push(dotShape(stroke[1], stroke[2], stroke[3]));
        break;

      default:
        break;
    }
  }

  return shapes;
}

// ============================================================
// 3. Уникальность цвета и характера
// ============================================================

function hashString(value) {
  let hash = 2166136261;

  const text = String(value);

  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

const ACCESSORIES = ["none", "cap", "glasses", "scarf", "bow"];

// ============================================================
// 4. EntityView
// ============================================================

class EntityViewClass {
  constructor() {
    this.initialized = false;

    this.THREE = null;
    this.scene = null;

    this.groups = {};

    this.letterViews = new Map();
    this.vehicleViews = new Map();
    this.rabbitViews = new Map();
	this.birdViews = new Map();

    this.glyphGeometries = new Map();
    this.usedHues = new Set();

    this._geometries = {};
    this._materials = {};

    this._time = 0;
    this._highlight = null;
    this._cameraPosition = null;
    this._cellLayout = new Map();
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

    const T3 = this.THREE;

    this._cameraPosition = new T3.Vector3();

    this.groups.letters = new T3.Group();
    this.groups.vehicles = new T3.Group();
    this.groups.rabbits = new T3.Group();
    this.groups.birds = new T3.Group();
    this.groups.overlay = new T3.Group();

    this.scene.add(this.groups.letters);
    this.scene.add(this.groups.vehicles);
    this.scene.add(this.groups.rabbits);
    this.scene.add(this.groups.birds);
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
    const T3 = this.THREE;

    // Тонкие трубочки ног с коленным шарниром.
    this._geometries.thigh = new T3.CylinderGeometry(0.026, 0.022, 1, 10);
    this._geometries.shin = new T3.CylinderGeometry(0.022, 0.017, 1, 10);
    this._geometries.knee = new T3.SphereGeometry(0.028, 10, 8);
    this._geometries.hip = new T3.SphereGeometry(0.030, 10, 8);
    this._geometries.foot = new T3.BoxGeometry(0.075, 0.030, 0.125);

    this._geometries.eye = new T3.SphereGeometry(0.045, 14, 12);
    this._geometries.pupil = new T3.SphereGeometry(0.022, 10, 8);
    this._geometries.brow = new T3.BoxGeometry(0.070, 0.014, 0.018);

    this._geometries.cane = new T3.CylinderGeometry(0.016, 0.016, 1, 8);
    this._geometries.caneHandle = new T3.TorusGeometry(0.040, 0.014, 8, 12, Math.PI);

    this._geometries.capBrim = new T3.CylinderGeometry(0.125, 0.125, 0.018, 16);
    this._geometries.capTop = new T3.CylinderGeometry(0.082, 0.098, 0.10, 16);
    this._geometries.glassRing = new T3.TorusGeometry(0.050, 0.011, 8, 16);
    this._geometries.scarf = new T3.TorusGeometry(0.24, 0.035, 10, 24);
    this._geometries.bow = new T3.ConeGeometry(0.052, 0.085, 10);

    this._geometries.wheel = new T3.CylinderGeometry(0.11, 0.11, 0.08, 12);
    this._geometries.headlight = new T3.SphereGeometry(0.055, 10, 8);
    this._geometries.body = new T3.BoxGeometry(1, 1, 1);
    this._geometries.window = new T3.PlaneGeometry(0.26, 0.20);
    this._geometries.beacon = new T3.SphereGeometry(0.07, 10, 8);
    this._geometries.cross = new T3.BoxGeometry(0.20, 0.06, 0.02);
    this._geometries.wake = new T3.PlaneGeometry(1, 1);

    this._geometries.rabbitBody = new T3.SphereGeometry(0.15, 12, 10);
    this._geometries.rabbitHead = new T3.SphereGeometry(0.10, 12, 10);
    this._geometries.rabbitEar = new T3.CylinderGeometry(0.022, 0.032, 0.20, 8);
    this._geometries.rabbitTail = new T3.SphereGeometry(0.05, 8, 6);

    this._materials.leg = new T3.MeshStandardMaterial({
      color: 0x353b4a,
      roughness: 0.55,
      metalness: 0.25
    });
    this._materials.joint = new T3.MeshStandardMaterial({
      color: 0x4a5266,
      roughness: 0.4,
      metalness: 0.35
    });
    this._materials.foot = new T3.MeshStandardMaterial({
      color: 0x14161d,
      roughness: 0.75
    });
    this._materials.eye = new T3.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.22,
      emissive: 0x2a2a2a,
      emissiveIntensity: 0.4
    });
    this._materials.pupil = new T3.MeshStandardMaterial({
      color: 0x0a0a0a,
      roughness: 0.3
    });
    this._materials.brow = new T3.MeshStandardMaterial({
      color: 0x1a1d26,
      roughness: 0.6
    });
    this._materials.cane = new T3.MeshStandardMaterial({
      color: 0x8a5a32,
      roughness: 0.6
    });

    this._materials.wheel = new T3.MeshStandardMaterial({
      color: 0x15171e,
      roughness: 0.85
    });
    this._materials.headlight = new T3.MeshStandardMaterial({
      color: 0xfff4cf,
      emissive: 0xffe9a8,
      emissiveIntensity: 1.1
    });
    this._materials.brake = new T3.MeshStandardMaterial({
      color: 0xff6d6d,
      emissive: 0xff2a2a,
      emissiveIntensity: 0.35
    });
    this._materials.glass = new T3.MeshStandardMaterial({
      color: 0x9fd8ff,
      roughness: 0.15,
      metalness: 0.35,
      transparent: true,
      opacity: 0.82
    });
    this._materials.cross = new T3.MeshStandardMaterial({
      color: 0xff3b3b,
      emissive: 0x5a0000,
      emissiveIntensity: 0.4
    });
    this._materials.wake = new T3.MeshBasicMaterial({
      color: 0xdff1ff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    });

    this._materials.rabbitFur = new T3.MeshStandardMaterial({
      color: 0xf3f0ea,
      roughness: 0.8
    });
    this._materials.rabbitEar = new T3.MeshStandardMaterial({
      color: 0xe6c3c3,
      roughness: 0.8
    });
    
    // Птицы.
    this._geometries.birdBody = new T3.SphereGeometry(0.09, 10, 8);
    this._geometries.birdHead = new T3.SphereGeometry(0.055, 8, 6);
    this._geometries.birdWing = new T3.BoxGeometry(0.20, 0.015, 0.09);
    this._geometries.birdTail = new T3.ConeGeometry(0.04, 0.12, 6);
    this._geometries.birdBill = new T3.ConeGeometry(0.03, 0.09, 6);

    this._materials.birdBill = new T3.MeshStandardMaterial({
      color: 0xe8a030,
      roughness: 0.6
    });
  }

  _createHighlight() {
    const T3 = this.THREE;

    this._highlight = new T3.Mesh(
      new T3.RingGeometry(0.40, 0.55, 30),
      new T3.MeshBasicMaterial({
        color: 0xffd34d,
        transparent: true,
        opacity: 0.95,
        side: T3.DoubleSide,
        depthWrite: false
      })
    );

    this._highlight.rotation.x = -Math.PI / 2;
    this._highlight.visible = false;

    this.groups.overlay.add(this._highlight);
  }

  // ==========================================================
  // Геометрия буквы
  // ==========================================================

  _getGlyphGeometry(char) {
    if (this.glyphGeometries.has(char)) {
      return this.glyphGeometries.get(char);
    }

    const T3 = this.THREE;

    const geometry = new T3.ExtrudeGeometry(buildGlyphShapes(char), {
      depth: LETTER_DEPTH / LETTER_H,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.020,
      bevelSegments: 2,
      curveSegments: 14,
      steps: 1
    });

    geometry.scale(LETTER_W, LETTER_H, LETTER_H);
    geometry.translate(-LETTER_W / 2, 0, -LETTER_DEPTH / 2);
    geometry.computeVertexNormals();

    this.glyphGeometries.set(char, geometry);

    return geometry;
  }

  /**
   * Уникальный цвет: оттенки не повторяются среди живущих букв.
   */
  _claimColor(letter) {
    const T3 = this.THREE;

    let hue = hashString(letter.id + letter.char) % 360;

    let guard = 0;

    while (this.usedHues.has(hue) && guard < 360) {
      hue = (hue + 11) % 360;
      guard += 1;
    }

    this.usedHues.add(hue);

    const seed = hashString(letter.id);

    const color = new T3.Color();
    color.setHSL(
      hue / 360,
      0.66 + ((seed >> 8) % 26) / 100,
      0.46 + ((seed >> 16) % 14) / 100
    );

    return { color, hue };
  }

  /**
   * Характер: своя пластика движения и свой аксессуар.
   */
  _buildPersonality(letter) {
    const traits =
      typeof letter.getTraitList === "function" ? letter.getTraitList() : [];

    const seed = hashString(letter.id + traits.join("|"));

    return {
      cadence: 0.82 + ((seed >> 3) % 45) / 100,
      bounce: 0.70 + ((seed >> 9) % 60) / 100,
      sway: 0.50 + ((seed >> 14) % 80) / 100,
      curiosity: 0.30 + ((seed >> 20) % 70) / 100,
      blinkRate: 2.0 + ((seed >> 5) % 40) / 10,
      accessory: ACCESSORIES[seed % ACCESSORIES.length],
      traits
    };
  }

  // ==========================================================
  // Создание буквы
  // ==========================================================

  _createLetterView(letter) {
    const T3 = this.THREE;

    const group = new T3.Group();

    const { color, hue } = this._claimColor(letter);
    const personality = this._buildPersonality(letter);

    const glyph = GLYPHS[letter.char] || GLYPHS.Т;

    const bodyMaterial = new T3.MeshStandardMaterial({
      color,
      roughness: 0.38,
      metalness: 0.16,
      emissive: color.clone().multiplyScalar(0.18),
      emissiveIntensity: 0.35
    });

    const body = new T3.Mesh(this._getGlyphGeometry(letter.char), bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;

    const bodyPivot = new T3.Group();
    bodyPivot.position.y = LEG_LENGTH;
    bodyPivot.add(body);

    group.add(bodyPivot);

    // --------------------------------------------------------
    // Ноги: бедро → колено → голень → стопа.
    // Крепление строго внутри тела буквы.
    // --------------------------------------------------------

    const legs = [];

    for (const anchor of glyph.legs) {
      const hipHeight = LEG_LENGTH + anchor.y * LETTER_H;

      const thighLength = hipHeight * THIGH_RATIO;
      const shinLength = hipHeight - thighLength;

      const hip = new T3.Group();
      hip.position.set((anchor.x - 0.5) * LETTER_W, hipHeight, 0);

      hip.add(new T3.Mesh(this._geometries.hip, this._materials.joint));

      const thigh = new T3.Mesh(this._geometries.thigh, this._materials.leg);
      thigh.scale.y = thighLength;
      thigh.position.y = -thighLength / 2;
      thigh.castShadow = true;

      hip.add(thigh);

      const knee = new T3.Group();
      knee.position.y = -thighLength;

      knee.add(new T3.Mesh(this._geometries.knee, this._materials.joint));

      const shin = new T3.Mesh(this._geometries.shin, this._materials.leg);
      shin.scale.y = shinLength;
      shin.position.y = -shinLength / 2;
      shin.castShadow = true;

      knee.add(shin);

      const ankle = new T3.Group();
      ankle.position.y = -shinLength;

      const foot = new T3.Mesh(this._geometries.foot, this._materials.foot);
      foot.position.set(0, 0.015, 0.030);
      foot.castShadow = true;

      ankle.add(foot);
      knee.add(ankle);
      hip.add(knee);

      group.add(hip);

      legs.push({ hip, knee, ankle, thighLength, shinLength });
    }

    // --------------------------------------------------------
    // Глаза строго на теле у верхней кромки.
    // --------------------------------------------------------

    const eyes = [];

    for (const anchor of glyph.eyes) {
      const eyeGroup = new T3.Group();

      eyeGroup.position.set(
        (anchor.x - 0.5) * LETTER_W,
        LEG_LENGTH + anchor.y * LETTER_H,
        LETTER_DEPTH / 2 + 0.020
      );

      const sclera = new T3.Mesh(this._geometries.eye, this._materials.eye);
      sclera.scale.set(1, 1, 0.70);

      const pupil = new T3.Mesh(this._geometries.pupil, this._materials.pupil);
      pupil.position.z = 0.030;

      const brow = new T3.Mesh(this._geometries.brow, this._materials.brow);
      brow.position.set(0, 0.058, 0.012);

      eyeGroup.add(sclera);
      eyeGroup.add(pupil);
      eyeGroup.add(brow);

      group.add(eyeGroup);

      eyes.push({ group: eyeGroup, pupil, brow, sclera });
    }

    const accessory = this._createAccessory(personality.accessory, glyph, hue);

    if (accessory) {
      group.add(accessory);
    }

    // Тросточка у Ы.
    let cane = null;

    if (glyph.cane) {
      cane = new T3.Group();

      const caneLength = LEG_LENGTH + 0.42 * LETTER_H;

      const stick = new T3.Mesh(this._geometries.cane, this._materials.cane);
      stick.scale.y = caneLength;
      stick.position.y = -caneLength / 2;

      const handle = new T3.Mesh(this._geometries.caneHandle, this._materials.cane);
      handle.rotation.z = Math.PI / 2;

      cane.add(stick);
      cane.add(handle);

      cane.position.set(LETTER_W * 0.52, LEG_LENGTH + 0.42 * LETTER_H, 0.06);

      group.add(cane);
    }

    group.userData.pickMeta = { type: "letter", id: letter.id };

    this.groups.letters.add(group);
    WorldView.registerPickable(group, { type: "letter", id: letter.id });

    return {
      group,
      bodyPivot,
      bodyMaterial,
      legs,
      eyes,
      cane,
      hue,
      personality,
      glyph,
      blinkTimer: 1 + Math.random() * 3,
      blinkPhase: 0,
      walkPhase: Math.random() * Math.PI * 2,
      laughTimer: 0,
      lastLaughRemaining: 0,
      lastX: letter.worldX,
      lastZ: letter.worldZ,
      facing: 0,
      offsetX: 0,
      offsetZ: 0,
      scale: LETTER_SCALE
    };
  }

  _createAccessory(kind, glyph, hue) {
    const T3 = this.THREE;

    if (kind === "none" || !glyph.eyes.length) {
      return null;
    }

    const accent = new T3.Color();
    accent.setHSL(((hue + 168) % 360) / 360, 0.72, 0.52);

    const material = new T3.MeshStandardMaterial({
      color: accent,
      roughness: 0.45,
      metalness: 0.2
    });

    const anchor = glyph.eyes[0];

    const eyeX = (anchor.x - 0.5) * LETTER_W;
    const eyeY = LEG_LENGTH + anchor.y * LETTER_H;

    if (kind === "cap") {
      const cap = new T3.Group();

      const brim = new T3.Mesh(this._geometries.capBrim, material);
      const top = new T3.Mesh(this._geometries.capTop, material);
      top.position.y = 0.055;

      cap.add(brim);
      cap.add(top);

      cap.position.set(eyeX, eyeY + 0.105, 0);
      cap.rotation.z = 0.12;

      return cap;
    }

    if (kind === "glasses") {
      const glasses = new T3.Group();

      for (const eye of glyph.eyes) {
        const ring = new T3.Mesh(this._geometries.glassRing, material);

        ring.position.set(
          (eye.x - 0.5) * LETTER_W,
          LEG_LENGTH + eye.y * LETTER_H,
          LETTER_DEPTH / 2 + 0.040
        );

        glasses.add(ring);
      }

      return glasses;
    }

    if (kind === "scarf") {
      const scarf = new T3.Mesh(this._geometries.scarf, material);
      scarf.rotation.x = Math.PI / 2;
      scarf.scale.set(1, 1, 0.45);
      scarf.position.set(0, LEG_LENGTH + 0.06 * LETTER_H, 0);

      return scarf;
    }

    const bow = new T3.Group();

    for (const side of [-1, 1]) {
      const cone = new T3.Mesh(this._geometries.bow, material);
      cone.rotation.z = (side * Math.PI) / 2;
      cone.position.x = side * 0.05;
      bow.add(cone);
    }

    bow.position.set(eyeX, eyeY + 0.075, LETTER_DEPTH / 2);

    return bow;
  }

  // ==========================================================
  // Размер по возрасту
  // ==========================================================

  _ageScale(letter) {
    const stage =
      typeof letter.getLifeStage === "function" ? letter.getLifeStage() : null;

    if (stage === LETTER_LIFE_STAGE.ADULT || stage === LETTER_LIFE_STAGE.STAR) {
      return 1;
    }

    const age = Number.isFinite(letter.ageDays) ? letter.ageDays : 0;

    if (age <= 1) {
      return 0.44 + age * 0.08;
    }

    if (age <= 6) {
      return 0.52 + ((age - 1) / 5) * 0.16;
    }

    if (age <= 16) {
      return 0.68 + ((age - 6) / 10) * 0.32;
    }

    return 1;
  }

  // ==========================================================
  // Несколько букв в одной клетке
  // ==========================================================

  _layoutCells(letters) {
    this._cellLayout.clear();

    const buckets = new Map();

    for (const letter of letters) {
      if (!letter || letter.isStar) {
        continue;
      }

      const key = `${letter.tileX},${letter.tileZ}`;

      if (!buckets.has(key)) {
        buckets.set(key, []);
      }

      buckets.get(key).push(letter);
    }

    for (const bucket of buckets.values()) {
      bucket.sort((a, b) => String(a.id).localeCompare(String(b.id)));

      bucket.forEach((letter, index) => {
        this._cellLayout.set(letter.id, { index, count: bucket.length });
      });
    }
  }

  _slotOffset(index, count) {
    if (count <= 1 || index === 0) {
      return { x: 0, z: 0 };
    }

    const ring = Math.floor((index - 1) / 6) + 1;
    const slot = (index - 1) % 6;

    const angle = (slot / 6) * Math.PI * 2 + ring * 0.5;
    const radius = Math.min(0.17, 0.075 * ring);

    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }

  // ==========================================================
  // Смех
  // ==========================================================

  /**
   * Запустить анимацию смеха вручную.
   *
   * @param {string} letterId
   */
  playLaugh(letterId) {
    const view = this.letterViews.get(letterId);

    if (view) {
      view.laughTimer = LAUGH_SECONDS;
    }
  }

  // ==========================================================
  // Обновление буквы
  // ==========================================================

  _updateLetterView(view, letter, delta) {
    if (view.laughTimer === undefined) {
      view.laughTimer = 0;
      view.lastLaughRemaining = 0;
    }

    if (view.smoothX === undefined) {
      view.smoothX = letter.worldX;
      view.smoothZ = letter.worldZ;
    }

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

    const scale = this._ageScale(letter) * LETTER_SCALE;

    view.scale = scale;
    view.group.scale.setScalar(scale);

    const slot = this._cellLayout.get(letter.id);
    const offset = slot ? this._slotOffset(slot.index, slot.count) : { x: 0, z: 0 };

    const offsetK = Math.min(1, delta * 7);

    view.offsetX += (offset.x - view.offsetX) * offsetK;
    view.offsetZ += (offset.z - view.offsetZ) * offsetK;

    // Плавное скольжение к логической позиции: убирает «ступенки»
    // при переходе буквы между клетками.
    const smoothK = 1 - Math.exp(-delta * 14);

    view.smoothX += (letter.worldX - view.smoothX) * smoothK;
    view.smoothZ += (letter.worldZ - view.smoothZ) * smoothK;

    view.group.position.set(
      view.smoothX + view.offsetX,
      0.06,
      view.smoothZ + view.offsetZ
    );

    const dx = letter.worldX - view.lastX;
    const dz = letter.worldZ - view.lastZ;

    const moved = Math.hypot(dx, dz);

    const camera = Renderer.getCamera();

    let detailed = true;

    if (camera) {
      this._cameraPosition.copy(camera.position);

      detailed =
        Math.hypot(
          this._cameraPosition.x - letter.worldX,
          this._cameraPosition.z - letter.worldZ
        ) < DETAIL_DISTANCE;
    }

    const moving = letter.state === LETTER_STATE.MOVING && moved > 0.0004;

    if (moved > 0.0004) {
      const target = Math.atan2(dx, dz);

      let diff = target - view.facing;

      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      view.facing += diff * Math.min(1, delta * 11);
    }

    view.group.rotation.y = view.facing;

    view.lastX = letter.worldX;
    view.lastZ = letter.worldZ;

    const p = view.personality;

    const mood = typeof letter.getMood === "function" ? letter.getMood() : 5;
    const moodNorm = Math.max(0, Math.min(1, mood / 10));

    view.bodyMaterial.emissiveIntensity = 0.18 + moodNorm * 0.42;

    let laughRemaining = 0;

    if (Array.isArray(letter.moodEffects)) {
      for (const effect of letter.moodEffects) {
        if (effect && effect.id === "laugh") {
          laughRemaining = Math.max(
            laughRemaining,
            Number(effect.remainingGameSeconds) || 0
          );
        }
      }
    }

    if (laughRemaining > view.lastLaughRemaining + 60) {
      view.laughTimer = LAUGH_SECONDS;
    }

    view.lastLaughRemaining = laughRemaining;

    if (!detailed) {
      view.bodyPivot.position.y = LEG_LENGTH;

      for (const leg of view.legs) {
        leg.hip.rotation.x = 0;
        leg.knee.rotation.x = 0.05;
        leg.ankle.rotation.x = -0.05;
      }

      for (const eye of view.eyes) {
        eye.group.scale.y = 1;
      }

      return;
    }

    // --------------------------------------------------------
    // Анимация смеха
    // --------------------------------------------------------

    if (view.laughTimer > 0) {
      view.laughTimer = Math.max(0, view.laughTimer - delta);

      const t = 1 - view.laughTimer / LAUGH_SECONDS;

      const hop = Math.abs(Math.sin(t * Math.PI * 3)) * 0.17;

      view.bodyPivot.position.y = LEG_LENGTH + hop;
      view.bodyPivot.rotation.z = Math.sin(t * Math.PI * 7) * 0.24;
      view.bodyPivot.rotation.x = -0.16 * Math.abs(Math.sin(t * Math.PI * 3));

      view.group.rotation.y = view.facing + Math.sin(t * Math.PI * 2) * 0.55;

      view.legs.forEach((leg, index) => {
        const phase = t * Math.PI * 6 + index * Math.PI;

        leg.hip.rotation.x = Math.sin(phase) * 0.42;
        leg.knee.rotation.x = Math.max(0, -Math.cos(phase)) * 0.9;
        leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) * 0.6;
      });

      for (const eye of view.eyes) {
        eye.group.scale.y = 0.34;
        eye.pupil.position.x = 0;
        eye.pupil.position.y = 0.012;
        eye.brow.position.y = 0.078;
        eye.brow.rotation.z = 0;
      }

      view.bodyMaterial.emissiveIntensity = 0.95;

      if (view.cane) {
        view.cane.rotation.z = Math.sin(t * Math.PI * 8) * 0.35;
      }

      return;
    }

    // --------------------------------------------------------
    // Обычная пластика: ноги быстрее, шаг живее
    // --------------------------------------------------------

    if (moving) {
      view.walkPhase += delta * 17.5 * p.cadence;

      view.legs.forEach((leg, index) => {
        const phase = view.walkPhase + index * Math.PI;

        const swing = Math.sin(phase) * 0.55 * p.bounce;
        const bend = Math.max(0, -Math.cos(phase)) * 0.95 * p.bounce;

        leg.hip.rotation.x = swing;
        leg.knee.rotation.x = bend;
        leg.ankle.rotation.x = -(swing + bend) * 0.65;
      });

      view.bodyPivot.position.y =
        LEG_LENGTH + Math.abs(Math.sin(view.walkPhase)) * 0.045 * p.bounce;

      view.bodyPivot.rotation.z = Math.sin(view.walkPhase) * 0.05 * p.sway;
      view.bodyPivot.rotation.x = 0.09 * p.bounce;
    } else if (letter.state === LETTER_STATE.WORKING) {
      view.walkPhase += delta * 20 * p.cadence;

      for (const leg of view.legs) {
        leg.hip.rotation.x *= 0.82;
        leg.knee.rotation.x += (0.08 - leg.knee.rotation.x) * 0.2;
        leg.ankle.rotation.x = -leg.knee.rotation.x * 0.6;
      }

      view.bodyPivot.position.y = LEG_LENGTH + Math.sin(view.walkPhase) * 0.016;
      view.bodyPivot.rotation.z = Math.sin(view.walkPhase * 0.5) * 0.022;
      view.bodyPivot.rotation.x = 0.02;
    } else {
      view.walkPhase += delta * 2.6 * p.cadence;

      for (const leg of view.legs) {
        leg.hip.rotation.x *= 0.85;
        leg.knee.rotation.x += (0.07 - leg.knee.rotation.x) * 0.12;
        leg.ankle.rotation.x = -leg.knee.rotation.x * 0.6;
      }

      view.bodyPivot.position.y =
        LEG_LENGTH + Math.sin(view.walkPhase) * 0.012 * p.sway;

      view.bodyPivot.rotation.z = Math.sin(view.walkPhase * 0.7) * 0.028 * p.sway;
      view.bodyPivot.rotation.x *= 0.9;
    }

    const lookX = moving ? 0.014 : Math.sin(this._time * p.curiosity) * 0.010;
    const lookY = (moodNorm - 0.5) * 0.014;

    view.blinkTimer -= delta;

    if (view.blinkTimer <= 0) {
      view.blinkPhase = 0.12;
      view.blinkTimer = p.blinkRate + Math.random() * 2.4;
    }

    if (view.blinkPhase > 0) {
      view.blinkPhase -= delta;
    }

    const lidScale = view.blinkPhase > 0 ? 0.14 : 1;

    for (const eye of view.eyes) {
      eye.group.scale.y = lidScale;

      eye.pupil.position.x = lookX;
      eye.pupil.position.y = lookY;

      eye.brow.position.y = 0.054 + (moodNorm - 0.5) * 0.020;
      eye.brow.rotation.z =
        (0.26 - moodNorm * 0.34) * (eye.group.position.x >= 0 ? 1 : -1);
    }

    if (view.cane) {
      view.cane.rotation.z = moving
        ? Math.sin(view.walkPhase) * 0.16
        : Math.sin(this._time * 1.4) * 0.03;
    }
  }

  // ==========================================================
  // Транспорт
  // ==========================================================

  _createVehicleView(vehicle) {
    const T3 = this.THREE;

    const group = new T3.Group();
    const body = new T3.Group();

    group.add(body);

    const isBus = vehicle.type === VEHICLE_TYPE.BUS;
    const isTram = vehicle.type === VEHICLE_TYPE.RIVER_TRAM;
    const isAmbulance = vehicle.type === VEHICLE_TYPE.AMBULANCE;

    const length = isBus || isTram ? 1.86 : 0.86;
    const width = isBus || isTram ? 0.78 : 0.68;
    const height = isBus ? 0.72 : isTram ? 0.50 : 0.46;

    const color = isBus
      ? 0xffd34d
      : isTram
        ? 0x8fd3ff
        : isAmbulance
          ? 0xf6f8fc
          : new T3.Color().setHSL((hashString(vehicle.id) % 360) / 360, 0.62, 0.55);

    const bodyMaterial = new T3.MeshStandardMaterial({
      color,
      roughness: isTram ? 0.35 : 0.5,
      metalness: 0.2
    });

    const hull = new T3.Mesh(this._geometries.body, bodyMaterial);
    hull.scale.set(width, height, length);
    hull.position.y = isTram ? 0.20 : 0.34;
    hull.castShadow = true;
    hull.receiveShadow = true;

    body.add(hull);

    const cabin = new T3.Mesh(this._geometries.body, bodyMaterial);
    cabin.scale.set(width * 0.9, height * 0.62, length * (isBus ? 0.28 : 0.5));
    cabin.position.set(0, isTram ? 0.50 : 0.72, isBus ? length * 0.3 : 0);
    cabin.castShadow = true;

    body.add(cabin);

    const windowCount = isBus ? 4 : isTram ? 3 : 1;

    for (let i = 0; i < windowCount; i += 1) {
      for (const side of [-1, 1]) {
        const win = new T3.Mesh(this._geometries.window, this._materials.glass);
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

    for (const dx of [-width * 0.3, width * 0.3]) {
      const light = new T3.Mesh(this._geometries.headlight, this._materials.headlight);
      light.position.set(dx, isTram ? 0.26 : 0.30, length / 2 + 0.02);
      body.add(light);
    }

    const brakes = [];

    for (const dx of [-width * 0.3, width * 0.3]) {
      const brake = new T3.Mesh(this._geometries.headlight, this._materials.brake.clone());
      brake.position.set(dx, isTram ? 0.26 : 0.32, -length / 2 - 0.02);
      body.add(brake);
      brakes.push(brake);
    }

    const wheels = [];

    if (!isTram) {
      for (const [dx, dz] of [
        [-width / 2, length * 0.3],
        [width / 2, length * 0.3],
        [-width / 2, -length * 0.3],
        [width / 2, -length * 0.3]
      ]) {
        const wheel = new T3.Mesh(this._geometries.wheel, this._materials.wheel);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(dx, 0.12, dz);
        wheel.castShadow = true;

        body.add(wheel);
        wheels.push(wheel);
      }
    }

    let door = null;

    if (isBus) {
      door = new T3.Mesh(this._geometries.body, this._materials.glass);
      door.scale.set(0.03, 0.50, 0.34);
      door.position.set(width / 2 + 0.01, 0.42, length * 0.12);
      body.add(door);
    }

    let beacon = null;

    if (isAmbulance) {
      beacon = new T3.Mesh(
        this._geometries.beacon,
        new T3.MeshStandardMaterial({
          color: 0x6f8bff,
          emissive: 0x3355ff,
          emissiveIntensity: 1
        })
      );

      beacon.position.set(0, 0.98, 0.05);
      body.add(beacon);

      for (const side of [-1, 1]) {
        const horizontal = new T3.Mesh(this._geometries.cross, this._materials.cross);
        horizontal.position.set(side * (width / 2 + 0.01), 0.42, -0.05);
        horizontal.rotation.y = Math.PI / 2;

        const vertical = new T3.Mesh(this._geometries.cross, this._materials.cross);
        vertical.scale.set(0.3, 3.2, 1);
        vertical.position.copy(horizontal.position);
        vertical.rotation.y = Math.PI / 2;

        body.add(horizontal);
        body.add(vertical);
      }
    }

    let wake = null;

    if (isTram) {
      wake = new T3.Mesh(this._geometries.wake, this._materials.wake.clone());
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
      wheels,
      brakes,
      door,
      beacon,
      wake,
      bodyMaterial,
      facing: 0,
      wheelSpin: 0,
      renderX: vehicle.worldX,
      renderZ: vehicle.worldZ,
      lastX: vehicle.worldX,
      lastZ: vehicle.worldZ,
      scale: 1
    };
  }

  _updateVehicleView(view, vehicle, delta) {
    view.group.visible = vehicle.active !== false;

    if (!view.group.visible) {
      return;
    }

    if (!Number.isFinite(view.renderX)) {
      view.renderX = vehicle.worldX;
      view.renderZ = vehicle.worldZ;
    }

    const isTram = vehicle.type === VEHICLE_TYPE.RIVER_TRAM;
    const baseY = isTram ? -0.04 : 0.02;

    const dx = vehicle.worldX - view.lastX;
    const dz = vehicle.worldZ - view.lastZ;

    const moved = Math.hypot(dx, dz);

    // Плавный поворот: направление меняется постепенно,
    // поэтому транспорт разворачивается только в точке изменения пути —
    // на перекрёстке или в тупике, где маршрут меняет направление.
    if (moved > 0.0004) {
      const targetHeading = Math.atan2(dx, dz);

      let diff = targetHeading - view.facing;

      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      view.facing += diff * Math.min(1, delta * VEHICLE_TURN_SMOOTH);
    }

    view.lastX = vehicle.worldX;
    view.lastZ = vehicle.worldZ;

    // Правая полоса: смещение вправо от направления движения.
    // Вперёд при повороте `facing` указывает (sin, cos),
    // правая сторона — (−cos, sin).
    const laneX = -Math.cos(view.facing) * LANE_OFFSET;
    const laneZ = Math.sin(view.facing) * LANE_OFFSET;

    const targetX = vehicle.worldX + laneX;
    const targetZ = vehicle.worldZ + laneZ;

    // Плавное движение: позиция интерполируется к цели,
    // поэтому автобус скользит, а не прыгает по клеткам.
    const posK = 1 - Math.exp(-delta * VEHICLE_POS_SMOOTH);

    view.renderX += (targetX - view.renderX) * posK;
    view.renderZ += (targetZ - view.renderZ) * posK;

    view.group.position.set(view.renderX, baseY, view.renderZ);
    view.group.rotation.y = view.facing;

    if (view.wheels.length) {
      view.wheelSpin += moved * 9;

      for (const wheel of view.wheels) {
        wheel.rotation.x = view.wheelSpin;
      }
    }

    const braking =
      vehicle.state === VEHICLE_STATE.WAITING ||
      vehicle.state === VEHICLE_STATE.BOARDING ||
      vehicle.state === VEHICLE_STATE.STOPPED ||
      vehicle.state === VEHICLE_STATE.ACCIDENT;

    for (const brake of view.brakes) {
      brake.material.emissiveIntensity = braking ? 1.5 : 0.25;
    }

    if (view.door) {
      const open = vehicle.state === VEHICLE_STATE.BOARDING;

      view.door.position.z +=
        ((open ? 0.30 : 0.12) * 1.86 - view.door.position.z) * Math.min(1, delta * 8);

      view.door.scale.x = open ? 0.015 : 0.03;
    }

    if (view.beacon) {
      const flash = Math.sin(this._time * 12) > 0;

      view.beacon.material.emissive.setHex(flash ? 0x3355ff : 0xff3333);
      view.beacon.material.emissiveIntensity = flash ? 1.8 : 0.9;
    }

    if (isTram) {
      view.body.position.y = Math.sin(this._time * 2.2 + vehicle.tileX) * 0.025;
      view.body.rotation.z = Math.sin(this._time * 1.7) * 0.02;

      if (view.wake) {
        view.wake.material.opacity = moved > 0.0004 ? 0.42 : 0.14;
        view.wake.scale.y = 1.6 + Math.sin(this._time * 6) * 0.2;
      }
    }

    if (vehicle.state === VEHICLE_STATE.ACCIDENT) {
      view.body.rotation.z = Math.sin(this._time * 20) * 0.06;
      view.bodyMaterial.emissive.setHex(0x5a1010);
      view.bodyMaterial.emissiveIntensity = 0.6;
    } else {
      view.bodyMaterial.emissive.setHex(0x000000);
      view.bodyMaterial.emissiveIntensity = 0;
    }
  }

  // ==========================================================
  // Кролики
  // ==========================================================

  _createRabbitView(rabbit) {
    const T3 = this.THREE;

    const group = new T3.Group();
    const body = new T3.Group();

    const torso = new T3.Mesh(this._geometries.rabbitBody, this._materials.rabbitFur);
    torso.scale.set(1, 0.85, 1.25);
    torso.position.y = 0.16;
    torso.castShadow = true;

    const head = new T3.Mesh(this._geometries.rabbitHead, this._materials.rabbitFur);
    head.position.set(0, 0.26, 0.16);

    const tail = new T3.Mesh(this._geometries.rabbitTail, this._materials.rabbitFur);
    tail.position.set(0, 0.18, -0.18);

    body.add(torso);
    body.add(head);
    body.add(tail);

    const ears = [];

    for (const dx of [-0.045, 0.045]) {
      const ear = new T3.Mesh(this._geometries.rabbitEar, this._materials.rabbitEar);
      ear.position.set(dx, 0.40, 0.13);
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
      facing: 0,
      scale: 1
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

    const delta = Math.max(0, Math.min(0.05, deltaSeconds || 0));

    this._time += delta;

    this._syncLetters(delta);
    this._syncVehicles(delta);
    this._syncRabbits(delta);
	this._syncBirds(delta);
    this._updateHighlight();
  }

  _syncLetters(delta) {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    this._layoutCells(letters);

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

    const view =
      this.letterViews.get(selection.id) ||
      this.vehicleViews.get(selection.id) ||
      this.rabbitViews.get(selection.id);

    if (!view || !view.group.visible) {
      this._highlight.visible = false;
      return;
    }

    this._highlight.visible = true;
    this._highlight.position.set(view.group.position.x, 0.18, view.group.position.z);

    this._highlight.scale.setScalar(
      (1 + Math.sin(this._time * 4) * 0.06) * (view.scale || 1)
    );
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

    const sharedMaterials = Object.values(this._materials);

    for (const [map, parent] of collections) {
      const view = map.get(id);

      if (!view) {
        continue;
      }

      WorldView.unregisterPickable(view.group);
      parent.remove(view.group);

      view.group.traverse((object) => {
        if (object.material && !sharedMaterials.includes(object.material)) {
          object.material.dispose();
        }
      });

      if (Number.isFinite(view.hue)) {
        this.usedHues.delete(view.hue);
      }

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
    
    for (const id of [...this.birdViews.keys()]) {
      this._removeBirdView(id);
    }

    this.usedHues.clear();
    this._cellLayout.clear();

    this._highlight.visible = false;
  }

  getObject3D(id) {
    const view =
      this.letterViews.get(id) ||
      this.vehicleViews.get(id) ||
      this.rabbitViews.get(id);

    return view ? view.group : null;
  }
  
  // ==========================================================
  // Птицы
  // ==========================================================

  _syncBirds(delta) {
    const birds = BirdSystem.getBirds();
    const alive = new Set();

    for (const bird of birds) {
      if (!bird.active) {
        continue;
      }

      alive.add(bird.id);

      let view = this.birdViews.get(bird.id);

      if (!view) {
        view = this._createBirdView(bird);
        this.birdViews.set(bird.id, view);
      }

      this._updateBirdView(view, bird, delta);
    }

    for (const id of [...this.birdViews.keys()]) {
      if (!alive.has(id)) {
        this._removeBirdView(id);
      }
    }
  }

  _createBirdView(bird) {
    const T3 = this.THREE;

    const isDuck = bird.kind === BIRD_KIND.DUCK;

    const group = new T3.Group();

    const bodyColor = isDuck
      ? 0x8a5a2b
      : new T3.Color().setHSL(Math.random(), 0.25, 0.55);

    const bodyMat = new T3.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.8
    });

    const headMat = isDuck
      ? new T3.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.7 })
      : bodyMat;

    const body = new T3.Mesh(this._geometries.birdBody, bodyMat);
    body.scale.set(isDuck ? 1.5 : 1, isDuck ? 1.0 : 0.9, isDuck ? 1.7 : 1.4);
    body.castShadow = true;

    group.add(body);

    const head = new T3.Mesh(this._geometries.birdHead, headMat);
    head.position.set(0, isDuck ? 0.06 : 0.07, isDuck ? 0.17 : 0.13);

    group.add(head);

    if (isDuck) {
      const bill = new T3.Mesh(this._geometries.birdBill, this._materials.birdBill);
      bill.position.set(0, 0.05, 0.26);
      bill.rotation.x = Math.PI / 2;

      group.add(bill);
    }

    const tail = new T3.Mesh(this._geometries.birdTail, bodyMat);
    tail.position.set(0, 0.03, isDuck ? -0.22 : -0.16);
    tail.rotation.x = -Math.PI / 2;

    group.add(tail);

    const leftPivot = new T3.Group();
    leftPivot.position.set(-0.05, 0.05, 0);

    const leftWing = new T3.Mesh(this._geometries.birdWing, bodyMat);
    leftWing.position.set(-0.11, 0, 0);

    leftPivot.add(leftWing);
    group.add(leftPivot);

    const rightPivot = new T3.Group();
    rightPivot.position.set(0.05, 0.05, 0);

    const rightWing = new T3.Mesh(this._geometries.birdWing, bodyMat);
    rightWing.position.set(0.11, 0, 0);

    rightPivot.add(rightWing);
    group.add(rightPivot);

    this.groups.birds.add(group);

    return {
      group,
      leftPivot,
      rightPivot,
      materials: headMat === bodyMat ? [bodyMat] : [bodyMat, headMat]
    };
  }

  _updateBirdView(view, bird, delta) {
    view.group.visible = bird.active;

    if (!bird.active) {
      return;
    }

    let y = bird.altitude;

    if (bird.mode === BIRD_MODE.PERCH && bird.hopT > 0) {
      y += Math.sin(bird.hopT * Math.PI) * 0.16;
    }

    if (bird.mode === BIRD_MODE.SWIM) {
      y += Math.sin(this._time * 2.2 + bird.worldX * 1.7) * 0.03;
    }

    view.group.position.set(bird.worldX, y, bird.worldZ);
    view.group.rotation.y = bird.heading;

    const flying =
      bird.mode === BIRD_MODE.FLY ||
      bird.mode === BIRD_MODE.TAKEOFF ||
      bird.mode === BIRD_MODE.DEPART;

    const amp = flying ? 0.95 : 0.18;
    const flap = Math.sin(bird.wingPhase) * amp;

    view.leftPivot.rotation.z = flap;
    view.rightPivot.rotation.z = -flap;

    view.group.rotation.x = flying ? -0.12 : 0;
  }

  _removeBirdView(id) {
    const view = this.birdViews.get(id);

    if (!view) {
      return;
    }

    this.groups.birds.remove(view.group);

    for (const material of view.materials) {
      material.dispose();
    }

    this.birdViews.delete(id);
  }
}

export const EntityView = new EntityViewClass();

export default EntityView;