// ============================================================
// БУКВОГРАД
// Печать слов: гарантированные собираемые заказы
// Файл: js/printing/PrintingSystem.js
// ============================================================

import CONFIG, { getTypographySize } from "../config.js";

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import { EntityManager, ENTITY_CATEGORY } from "../entities/EntityManager.js";
import { LETTER_STATE } from "../letters/Letter.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import EconomySystem from "../economy/EconomySystem.js";
import Pathfinding from "../world/Pathfinding.js";

export const ORDER_STATE = Object.freeze({
  AVAILABLE: "available",
  ACCEPTED: "accepted",
  PRINTING: "printing",
  COMPLETED: "completed",
  FAILED: "failed"
});

export const PRINT_JOB_STATE = Object.freeze({
  ASSIGNING: "assigning",
  PRINTING: "printing",
  COMPLETED: "completed",
  FAILED: "failed"
});

const PRINT_SECONDS_PER_LETTER = 4;

const MIN_ORDERS = 2;

/**
 * Короткие настоящие слова русского языка.
 * Из стартового состава Д, Т, Н, А, О собираются:
 * ДА, ДО, НА, НО, ОТ, ТО, ТА, ОН.
 */
const SHORT_WORDS = Object.freeze([
  "ДА", "ДО", "НА", "НО", "ОТ", "ТО", "ТА", "ОН",
  "АХ", "АЙ", "АУ", "БА", "БО", "ВО", "МА", "МО",
  "ПО", "ПА", "ТУ", "ЕЛ", "ИЛ", "ЗА", "ИЗ", "ЛИ",
  "МЫ", "ТЫ", "НЕ", "НУ", "УЖ", "УМ", "УС", "УХ",
  "ОХ", "ЯМ", "СО", "КО", "ГО", "ОБ", "ОМ"
]);

class PrintingSystemClass {
  constructor() {
    this.orders = [];
    this.jobs = [];
    this.stations = [];
    this.typographyId = null;
    this.autoMode = false;

    this._idCounter = 0;

    this._bindEvents();
    this._registerSaveProvider();
  }

  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, (summary) => {
      this._onWorldGenerated(summary);
    });

    EventBus.on(EVENTS.TIME.DAY_CHANGED, () => {
      this.generateDailyOrders();
      this._runAutoModeIfActive();
    });
  }

  _registerSaveProvider() {
    SaveManager.registerProvider(
      "printing",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data)
      },
      { priority: 90 }
    );
  }

  _onWorldGenerated(summary) {
    if (!summary) {
      return;
    }

    this.stations = Array.isArray(summary.printStations)
      ? summary.printStations.map((station) => ({
          ...station,
          state: "free",
          jobId: null
        }))
      : [];

    this.typographyId =
      summary.buildings && summary.buildings.typography
        ? summary.buildings.typography.id
        : null;

    this.jobs = [];
    this.orders = [];

    this.generateDailyOrders();
  }

  // ==========================================================
  // Заказы дня
  // ==========================================================

  generateDailyOrders() {
    const level = this.getTypographyLevel();
    const size = getTypographySize(level);
    const maxWordLength = Math.max(2, size.length);

    const availableChars = this._getAvailableLetterChars();

    const dictionary = Array.isArray(CONFIG.WORDS.starterDictionary)
      ? CONFIG.WORDS.starterDictionary
      : [];

    const pool = [...dictionary, ...SHORT_WORDS];

    let candidates = this._filterAssemblable(pool, maxWordLength, availableChars);

    // Гарантия: минимум два собираемых заказа.
    if (candidates.length < MIN_ORDERS) {
      const extra = this._filterAssemblable(
        SHORT_WORDS,
        maxWordLength,
        availableChars
      );

      candidates = this._unique([...candidates, ...extra]);
    }

    if (candidates.length < MIN_ORDERS) {
      const generated = this._generateSyllables(availableChars, maxWordLength);
      candidates = this._unique([...candidates, ...generated]);
    }

    if (candidates.length === 0) {
      candidates = ["ДА", "ДО"];
    }

    const maxOrders = Math.max(
      MIN_ORDERS,
      CONFIG.PRINTING.maxOrdersPerDay || 5
    );

    const ordersCount = Math.max(
      MIN_ORDERS,
      Math.min(maxOrders, Math.max(candidates.length, MIN_ORDERS))
    );

    const orders = [];
    const used = new Set();

    for (let i = 0; i < ordersCount; i += 1) {
      let word = null;

      for (const candidate of candidates) {
        if (!used.has(candidate)) {
          word = candidate;
          break;
        }
      }

      if (!word) {
        word = candidates[i % candidates.length];
      }

      used.add(word);

      orders.push({
        id: this._createId("order"),
        word,
        isWordOfDay: false,
        status: ORDER_STATE.AVAILABLE,
        requiredLevel: level
      });
    }

    if (orders.length > 0) {
      orders[Math.floor(Math.random() * orders.length)].isWordOfDay = true;
    }

    this.orders = orders;

    EventBus.emit(EVENTS.ORDERS.GENERATED, {
      orders: this.getOrders(),
      day: TimeManager.getState().day
    });
  }

  _filterAssemblable(pool, maxLength, availableChars) {
    const result = [];

    for (const word of pool) {
      if (typeof word !== "string") {
        continue;
      }

      const upper = word.toUpperCase();

      if (upper.length < 2 || upper.length > maxLength) {
        continue;
      }

      if (!this._canSpellWord(upper, availableChars)) {
        continue;
      }

      result.push(upper);
    }

    return this._unique(result);
  }

  _generateSyllables(availableChars, maxLength) {
    const vowels = ["А", "Е", "Ё", "И", "О", "У", "Ы", "Э", "Ю", "Я"];

    const letters = [];

    for (const [char, count] of availableChars.entries()) {
      if (count > 0) {
        letters.push(char);
      }
    }

    const result = [];

    for (const a of letters) {
      for (const b of letters) {
        if (a === b) {
          continue;
        }

        const aVowel = vowels.includes(a);
        const bVowel = vowels.includes(b);

        if (aVowel === bVowel) {
          continue;
        }

        const word = a + b;

        if (word.length <= maxLength && this._canSpellWord(word, availableChars)) {
          result.push(word);
        }
      }
    }

    return this._unique(result).slice(0, 6);
  }

  _unique(list) {
    return [...new Set(list)];
  }

  getOrders() {
    return this.orders.map((order) => ({ ...order }));
  }

  getOrder(orderId) {
    return this.orders.find((order) => order.id === orderId) || null;
  }

  rerollOrders() {
    const level = this.getTypographyLevel();

    if (!EconomySystem.payRerollOrders(level)) {
      return false;
    }

    this.generateDailyOrders();

    EventBus.emit(EVENTS.ORDERS.REROLLED, {
      level,
      orders: this.getOrders()
    });

    return true;
  }

  // ==========================================================
  // Авто-режим
  // ==========================================================

  setAutoMode(enabled) {
    const next = Boolean(enabled);

    if (this.autoMode === next) {
      return;
    }

    this.autoMode = next;

    EventBus.emit(EVENTS.ORDERS.AUTO_MODE_TOGGLED, { autoMode: this.autoMode });

    if (this.autoMode) {
      this._runAutoModeIfActive();
    }
  }

  isAutoMode() {
    return this.autoMode;
  }

  _runAutoModeIfActive() {
    if (!this.autoMode) {
      return;
    }

    const order = this.orders.find(
      (item) => item.status === ORDER_STATE.AVAILABLE
    );

    if (!order) {
      return;
    }

    order.status = ORDER_STATE.COMPLETED;

    EventBus.emit(EVENTS.ORDERS.COMPLETED, {
      orderId: order.id,
      word: order.word,
      auto: true
    });

    EventBus.emit(EVENTS.ORDERS.AUTO_MODE_COMPLETED, {
      orderId: order.id,
      word: order.word,
      income: CONFIG.ECONOMY.autoModeBaseIncome
    });
  }

  // ==========================================================
  // Печать
  // ==========================================================

  acceptOrder(orderId) {
    const order = this.getOrder(orderId);

    if (!order || order.status !== ORDER_STATE.AVAILABLE) {
      return false;
    }

    if (this._hasActiveJob()) {
      return false;
    }

    const assignments = this._findAssignmentsForWord(order.word);

    if (!assignments) {
      EventBus.emit(EVENTS.ORDERS.FAILED, {
        orderId: order.id,
        word: order.word,
        reason: "noLettersOrStations"
      });

      return false;
    }

    const job = this._createJob(order, assignments);

    order.status = ORDER_STATE.ACCEPTED;

    EventBus.emit(EVENTS.ORDERS.ACCEPTED, {
      orderId: order.id,
      word: order.word,
      jobId: job.id
    });

    return true;
  }

  update(deltaSeconds) {
    if (!this.jobs.length) {
      return;
    }

    const speed = TimeManager.getEffectiveSpeed();

    if (speed <= 0) {
      return;
    }

    const simDelta = Math.max(0, deltaSeconds || 0) * speed;

    for (const job of [...this.jobs]) {
      if (
        job.status === PRINT_JOB_STATE.COMPLETED ||
        job.status === PRINT_JOB_STATE.FAILED
      ) {
        continue;
      }

      if (job.status === PRINT_JOB_STATE.ASSIGNING) {
        this._processAssigningJob(job);
      } else if (job.status === PRINT_JOB_STATE.PRINTING) {
        this._processPrintingJob(job, simDelta);
      }
    }

    this.jobs = this.jobs.filter(
      (job) =>
        job.status !== PRINT_JOB_STATE.COMPLETED &&
        job.status !== PRINT_JOB_STATE.FAILED
    );
  }

  _processAssigningJob(job) {
    let allArrived = true;

    for (const assignment of job.assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);
      const station = this._getStation(assignment.stationId);

      if (!letter || !station) {
        this._failJob(job, "letterOrStationLost");
        return;
      }

      if (letter.isStar || letter.state === LETTER_STATE.PATIENT) {
        this._failJob(job, "letterUnavailable");
        return;
      }

      if (!assignment.arrived) {
        if (this._isLetterAtStation(letter, station)) {
          assignment.arrived = true;

          station.state = "occupied";
          station.jobId = job.id;

          letter.setState(LETTER_STATE.WORKING);

          EventBus.emit(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, {
            stationId: station.id,
            letterId: letter.id,
            jobId: job.id
          });
        } else {
          allArrived = false;
        }
      }
    }

    if (allArrived) {
      job.status = PRINT_JOB_STATE.PRINTING;
      job.progress = 0;

      const order = this.getOrder(job.orderId);

      if (order) {
        order.status = ORDER_STATE.PRINTING;
      }

      EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_STARTED, {
        jobId: job.id,
        orderId: job.orderId,
        word: job.word,
        isWordOfDay: job.isWordOfDay
      });
    }
  }

  _processPrintingJob(job, simDelta) {
    for (const assignment of job.assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);

      if (!letter || letter.isStar || letter.state === LETTER_STATE.PATIENT) {
        this._failJob(job, "letterUnavailableDuringPrint");
        return;
      }
    }

    job.progress += simDelta;

    EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_PROGRESS, {
      jobId: job.id,
      orderId: job.orderId,
      word: job.word,
      progress: job.progress,
      duration: job.duration
    });

    if (job.progress >= job.duration) {
      this._completeJob(job);
    }
  }

  _completeJob(job) {
    job.status = PRINT_JOB_STATE.COMPLETED;

    const order = this.getOrder(job.orderId);

    if (order) {
      order.status = ORDER_STATE.COMPLETED;
    }

    const moods = [];

    for (const assignment of job.assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);

      if (letter && typeof letter.getMood === "function") {
        moods.push(letter.getMood());
      }

      this._releaseLetter(letter);
      this._freeStation(assignment.stationId, job.id);
    }

    EventBus.emit(EVENTS.WORD.COMPLETED, {
      word: job.word,
      moods,
      isWordOfDay: job.isWordOfDay,
      jobId: job.id,
      orderId: job.orderId
    });

    EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_COMPLETED, {
      jobId: job.id,
      orderId: job.orderId,
      word: job.word,
      isWordOfDay: job.isWordOfDay
    });
  }

  _failJob(job, reason) {
    job.status = PRINT_JOB_STATE.FAILED;

    const order = this.getOrder(job.orderId);

    if (order) {
      order.status = ORDER_STATE.FAILED;
    }

    for (const assignment of job.assignments) {
      this._releaseLetter(EntityManager.getEntity(assignment.letterId));
      this._freeStation(assignment.stationId, job.id);
    }

    EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_FAILED, {
      jobId: job.id,
      orderId: job.orderId,
      word: job.word,
      reason
    });

    EventBus.emit(EVENTS.ORDERS.FAILED, {
      orderId: job.orderId,
      word: job.word,
      reason
    });
  }

  _findAssignmentsForWord(word) {
    const stations = this._getFreeStations(word.length);

    if (stations.length < word.length) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    const used = new Set();
    const assignments = [];

    for (let i = 0; i < word.length; i += 1) {
      const char = word[i];

      const letter = letters.find((candidate) => {
        if (!candidate || used.has(candidate.id)) {
          return false;
        }

        if (candidate.isStar || candidate.state === LETTER_STATE.PATIENT) {
          return false;
        }

        if (candidate.printJobId) {
          return false;
        }

        if (typeof candidate.canWork === "function" && !candidate.canWork()) {
          return false;
        }

        return candidate.char === char;
      });

      if (!letter) {
        return null;
      }

      used.add(letter.id);

      assignments.push({
        char,
        letterId: letter.id,
        stationId: stations[i].id,
        arrived: false
      });
    }

    return assignments;
  }

  _createJob(order, assignments) {
    const job = {
      id: this._createId("job"),
      orderId: order.id,
      word: order.word,
      isWordOfDay: Boolean(order.isWordOfDay),
      typographyId: this.typographyId,
      status: PRINT_JOB_STATE.ASSIGNING,
      assignments,
      progress: 0,
      duration: order.word.length * PRINT_SECONDS_PER_LETTER
    };

    this.jobs.push(job);

    for (const assignment of assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);
      const station = this._getStation(assignment.stationId);

      if (!letter || !station) {
        continue;
      }

      letter.printJobId = job.id;
      letter.workId = this.typographyId;
      letter.workSlotId = station.id;
      letter.workTarget = { x: station.x, z: station.z };

      if (this._isLetterAtStation(letter, station)) {
        assignment.arrived = true;

        station.state = "occupied";
        station.jobId = job.id;

        letter.setState(LETTER_STATE.WORKING);

        EventBus.emit(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, {
          stationId: station.id,
          letterId: letter.id,
          jobId: job.id
        });
      } else {
        const allowJaywalk =
          typeof letter.hasTrait === "function" && letter.hasTrait("criminal");

        const path = Pathfinding.findPedestrianPath(
          { x: letter.tileX, z: letter.tileZ },
          { x: station.x, z: station.z },
          { allowJaywalk, allowSwim: false, goalSearchRadius: 2 }
        );

        if (path && path.length > 0) {
          letter.setPath(path);
        }
      }

      EventBus.emit(EVENTS.TYPOGRAPHY.STATION_ASSIGNED, {
        stationId: station.id,
        letterId: letter.id,
        jobId: job.id,
        orderId: order.id,
        char: assignment.char
      });
    }

    return job;
  }

  _releaseLetter(letter) {
    if (!letter) {
      return;
    }

    letter.printJobId = null;

    if (letter.state === LETTER_STATE.WORKING) {
      letter.setState(LETTER_STATE.IDLE);
    }
  }

  _freeStation(stationId, jobId) {
    const station = this._getStation(stationId);

    if (!station) {
      return;
    }

    if (station.jobId && station.jobId !== jobId) {
      return;
    }

    station.state = "free";
    station.jobId = null;

    EventBus.emit(EVENTS.TYPOGRAPHY.STATION_FREED, { stationId });
  }

  _hasActiveJob() {
    return this.jobs.some(
      (job) =>
        job.status === PRINT_JOB_STATE.ASSIGNING ||
        job.status === PRINT_JOB_STATE.PRINTING
    );
  }

  _getFreeStations(count) {
    return this.stations
      .filter(
        (station) =>
          station.state === "free" &&
          !station.jobId &&
          (!this.typographyId || station.typographyId === this.typographyId)
      )
      .slice(0, count);
  }

  _getStation(stationId) {
    return this.stations.find((station) => station.id === stationId) || null;
  }

  _isLetterAtStation(letter, station) {
    if (!letter || !station) {
      return false;
    }

    return (
      Math.abs(letter.tileX - station.x) <= 1 &&
      Math.abs(letter.tileZ - station.z) <= 1
    );
  }

  getTypographyLevel() {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    if (typographies.length > 0 && Number.isFinite(typographies[0].level)) {
      return typographies[0].level;
    }

    return CONFIG.START.typographyLevel;
  }

  _getAvailableLetterChars() {
    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    const counts = new Map();

    for (const letter of letters) {
      if (!letter || letter.isStar) {
        continue;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        continue;
      }

      if (typeof letter.canWork === "function" && !letter.canWork()) {
        continue;
      }

      if (!letter.char) {
        continue;
      }

      counts.set(letter.char, (counts.get(letter.char) || 0) + 1);
    }

    return counts;
  }

  _canSpellWord(word, availableChars) {
    const local = new Map(availableChars);

    for (const char of word) {
      const count = local.get(char) || 0;

      if (count <= 0) {
        return false;
      }

      local.set(char, count - 1);
    }

    return true;
  }

  /**
   * Состояние панели печати.
   * Используется интерфейсом и визуализацией мира.
   */
  getPanelState() {
    const jobs = Array.isArray(this.jobs) ? this.jobs : [];
    const stations = Array.isArray(this.stations) ? this.stations : [];
    const orders = Array.isArray(this.orders) ? this.orders : [];

    const activeJob =
      jobs.find(
        (job) =>
          job &&
          (job.status === PRINT_JOB_STATE.ASSIGNING ||
            job.status === PRINT_JOB_STATE.PRINTING)
      ) || null;

    return {
      typographyId: this.typographyId,
      typographyLevel: this.getTypographyLevel(),
      autoMode: Boolean(this.autoMode),

      orders: orders.map((order) => ({ ...order })),

      stations: stations.map((station) => ({ ...station })),

      activeJob: activeJob
        ? {
            id: activeJob.id,
            orderId: activeJob.orderId,
            word: activeJob.word,
            isWordOfDay: Boolean(activeJob.isWordOfDay),
            status: activeJob.status,
            progress: Number(activeJob.progress) || 0,
            duration: Number(activeJob.duration) || 1
          }
        : null
    };
  }

  serialize() {
    return {
      autoMode: this.autoMode,
      typographyId: this.typographyId,
      orders: this.orders,
      stations: this.stations
    };
  }

  deserialize(data) {
    if (!data) {
      return;
    }

    this.autoMode = Boolean(data.autoMode);
    this.typographyId = data.typographyId || null;

    this.orders = Array.isArray(data.orders) ? data.orders : [];

    this.stations = Array.isArray(data.stations)
      ? data.stations.map((station) => ({
          ...station,
          state: station.state || "free",
          jobId: null
        }))
      : [];

    this.jobs = [];
  }

  _createId(prefix = "id") {
    this._idCounter += 1;
    return `${prefix}_${Date.now().toString(36)}_${this._idCounter}`;
  }
}

export const PrintingSystem = new PrintingSystemClass();

globalThis.PrintingSystem = PrintingSystem;

export default PrintingSystem;