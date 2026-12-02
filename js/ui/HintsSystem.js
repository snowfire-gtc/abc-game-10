// ============================================================
// БУКВОГРАД
// Модуль 47: система подсказок
// Файл: js/ui/HintsSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import { EntityManager, ENTITY_CATEGORY } from "../entities/EntityManager.js";
import { LETTER_STATE, LETTER_LIFE_STAGE } from "../letters/Letter.js";
import BuildingRegistry, { BUILDING_STATE } from "../buildings/BuildingRegistry.js";
import PrintingSystem from "../printing/PrintingSystem.js";
import TransportSystem from "../transport/TransportSystem.js";
import Pathfinding from "../world/Pathfinding.js";
import MapGrid from "../world/MapGrid.js";

import UIManager, {
  createElement,
  clearElement,
  NOTIFICATION_TYPE
} from "./UIManager.js";

/**
 * Ключ хранения отключённых подсказок.
 */
const STORAGE_KEY = "bukvograd_hints_v1";

/**
 * Кулдаун между подсказками одного типа в секундах.
 */
const COOLDOWN_SECONDS = 45;

/**
 * Максимальное число подсказок в истории за сессию.
 */
const MAX_HISTORY = 40;

/**
 * Приоритеты подсказок.
 */
const PRIORITY = Object.freeze({
  CRITICAL: 100,
  HIGH: 80,
  MEDIUM: 60,
  LOW: 40,
  INFO: 20
});

/**
 * HintsSystem — ненавязчивые подсказки игроку.
 */
class HintsSystemClass {
  constructor() {
    this.initialized = false;
    this.enabled = true;

    this.element = null;
    this.elements = {};

    this._cooldowns = new Map();
    this._history = [];
    this._dismissed = new Set();
    this._currentHint = null;

    this._scanTimer = 0;
    this._scanInterval =