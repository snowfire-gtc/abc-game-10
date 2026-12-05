// ============================================================
// БУКВОГРАД
// Печать слов на площади типографии
// Файл: js/printing/PrintingSystem.js
// ============================================================

import CONFIG, {
  getTypographySize,
  getPrintDuration
} from "../config.js";

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import { EntityManager, ENTITY_CATEGORY } from "../entities/EntityManager.js";
import { LETTER_STATE } from "../letters/Letter.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import EconomySystem from "../economy/EconomySystem.js";
import Pathfinding from "../world/Pathfinding.js";
import MapGrid from "../world/MapGrid.js";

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

const MIN_ORDERS = 2;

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

    EventBus.on(EVENTS.BUILDING.PLACED, (payload) => {
      if (payload && payload.type === "typography") {
        this._refreshStations();
        this.generateDailyOrders();
      }
    });

    EventBus.on(EVENTS.BUILDING.DEMOLISHED, () => {
      this._refreshStations();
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
          jobId: null,
          letterId: null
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

  /**
   * Станки берутся из площадей всех построенных типографий.
   */
  _refreshStations() {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    const stations = [];

    for (const typography of typographies) {
      const size = getTypographySize(typography.level || 1);

      const apronZ =
        typography.apron && Number.isFinite(typography.apron.z)
          ? typography.apron.z
          : typography.z + (typography.depth || 2);

      for (let i = 0; i < size.stationCount; i += 1) {
        const existing = this.stations.find(
          (station) =>
            station.typographyId === typography.id && station.slotIndex === i
        );

        stations.push({
          id: `${typography.id}_station_${i}`,
          typographyId: typography.id,
          slotIndex: i,
          x: typography.x + i,
          z: apronZ,
          state: existing ? existing.state : "free",
          jobId: existing ? existing.jobId : null,
          letterId: existing ? existing.letterId : null
        });
      }
    }

    this.stations = stations;

    if (!this.typographyId && typographies.length > 0) {
      this.typographyId = typographies[0].id;
    }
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

    let candidates = this._filterAssemblable(
      [...dictionary, ...SHORT_WORDS],
      maxWordLength,
      availableChars
    );

    if (candidates.length < MIN_ORDERS) {
      candidates = this._unique([
        ...candidates,
        ...this._generateSyllables(availableChars, maxWordLength)
      ]);
    }

    if (candidates.length === 0) {
      candidates = ["ДА", "ДО"];
    }

    const maxOrders = Math.max(MIN_ORDERS, CONFIG.PRINTING.maxOrdersPerDay || 5);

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

        if (vowels.includes(a) === vowels.includes(b)) {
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

    EventBus.emit(EVENTS.ORDERS.REROLLED, { level, orders: this.getOrders() });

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

    const typography = this._findTypographyForWord(order.word);

    if (!typography) {
      EventBus.emit(EVENTS.ORDERS.FAILED, {
        orderId: order.id,
        word: order.word,
        reason: "noTypography"
      });

      return false;
    }

    const assignments = this._findAssignmentsForWord(order.word, typography);

    if (!assignments) {
      EventBus.emit(EVENTS.ORDERS.FAILED, {
        orderId: order.id,
        word: order.word,
        reason: "noLettersOrStations"
      });

      return false;
    }

    const job = this._createJob(order, assignments, typography);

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
        this._processAssigningJob(job, simDelta);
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

  /**
   * Фаза назначения: буквы идут к своим станкам.
   *
   * Печать начинается ТОЛЬКО когда все буквы слова
   * физически встали на свои отметки. Пока хотя бы одна
   * буква в пути — задание остаётся в состоянии назначения.
   */
  _processAssigningJob(job, simDelta) {
    if (!Number.isFinite(job.assignTimer)) {
      job.assignTimer = 0;
    }

    job.assignTimer += simDelta || 0;

    const ASSIGN_TIMEOUT_SECONDS = 45;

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

      if (assignment.arrived) {
        continue;
      }

      if (this._isLetterOnStation(letter, station)) {
        assignment.arrived = true;

        station.state = "occupied";
        station.jobId = job.id;
        station.letterId = letter.id;

        letter.setState(LETTER_STATE.WORKING);

        EventBus.emit(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, {
          stationId: station.id,
          letterId: letter.id,
          jobId: job.id,
          slotIndex: station.slotIndex
        });
      } else {
        // Буква ещё не на месте: удерживаем её маршрут к станку.
        this._ensureLetterPathToStation(letter, station);
        allArrived = false;
      }
    }

    // Хотя бы одна буква в пути — печать не начинается.
    if (!allArrived) {
      if (job.assignTimer > ASSIGN_TIMEOUT_SECONDS) {
        this._failJob(job, "lettersDidNotArrive");
      }

      return;
    }

    // Все буквы встали на свои места — слово начинает печататься.
    const moods = [];

    for (const assignment of job.assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);

      moods.push(
        letter && typeof letter.getMood === "function" ? letter.getMood() : 5
      );
    }

    const averageMood = moods.length
      ? moods.reduce((sum, value) => sum + value, 0) / moods.length
      : 5;

    job.averageMood = averageMood;
    job.duration = getPrintDuration(averageMood, job.level);
    job.progress = 0;
    job.status = PRINT_JOB_STATE.PRINTING;

    const order = this.getOrder(job.orderId);

    if (order) {
      order.status = ORDER_STATE.PRINTING;
    }

    EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_STARTED, {
      jobId: job.id,
      orderId: job.orderId,
      word: job.word,
      isWordOfDay: job.isWordOfDay,
      averageMood,
      level: job.level,
      duration: job.duration
    });
  }

  _processPrintingJob(job, simDelta) {
    for (const assignment of job.assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);
      const station = this._getStation(assignment.stationId);

      if (!letter || letter.isStar || letter.state === LETTER_STATE.PATIENT) {
        this._failJob(job, "letterLeftStation");
        return;
      }

      if (!station || !this._isLetterOnStation(letter, station)) {
        this._failJob(job, "letterLeftStation");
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
      isWordOfDay: job.isWordOfDay,
      averageMood: job.averageMood,
      duration: job.duration
    });
  }

  _failJob(job, reason) {
    job.status = PRINT_JOB_STATE.FAILED;

    const order = this.getOrder(job.orderId);

    if (order) {
      order.status = ORDER_STATE.AVAILABLE;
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

  // ==========================================================
  // Площадь и станки
  // ==========================================================

  _findTypographyForWord(word) {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    let best = null;

    for (const typography of typographies) {
      if (typography.state && typography.state !== "normal") {
        continue;
      }

      const size = getTypographySize(typography.level || 1);

      if (word.length > size.stationCount) {
        continue;
      }

      const free = this._getFreeStations(typography.id).length;

      if (free < word.length) {
        continue;
      }

      if (!best || (typography.level || 1) < (best.level || 1)) {
        best = typography;
      }
    }

    return best;
  }

  _findAssignmentsForWord(word, typography) {
    const stations = this._getFreeStations(typography.id).slice(0, word.length);

    if (stations.length < word.length) {
      return null;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    const used = new Set();
    const assignments = [];

    for (let i = 0; i < word.length; i += 1) {
      const char = word[i];
      const station = stations[i];

      const isAvailable = (candidate) => {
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
      };

      // Сначала предпочитаем букву, которая уже стоит на этом станке:
      // так подходящая буква не гоняется через всю карту зря.
      let letter = letters.find(
        (candidate) =>
          isAvailable(candidate) &&
          candidate.tileX === station.x &&
          candidate.tileZ === station.z
      );

      if (!letter) {
        letter = letters.find(isAvailable);
      }

      if (!letter) {
        return null;
      }

      used.add(letter.id);

      assignments.push({
        char,
        letterId: letter.id,
        stationId: station.id,
        arrived: false
      });
    }

    return assignments;
  }

  _createJob(order, assignments, typography) {
    const level = typography.level || 1;

    const job = {
      id: this._createId("job"),
      orderId: order.id,
      word: order.word,
      isWordOfDay: Boolean(order.isWordOfDay),
      typographyId: typography.id,
      level,
      status: PRINT_JOB_STATE.ASSIGNING,
      assignments,
      progress: 0,
      averageMood: 5,
      duration: getPrintDuration(5, level)
    };

    this.jobs.push(job);

    for (const assignment of assignments) {
      const letter = EntityManager.getEntity(assignment.letterId);
      const station = this._getStation(assignment.stationId);

      if (!letter || !station) {
        continue;
      }

      // Неподходящая буква обязана покинуть станок:
      // освобождаем место для назначенной буквы.
      this._evictFromStation(station, letter.id);

      letter.printJobId = job.id;
      letter.workId = typography.id;
      letter.workSlotId = station.id;
      letter.workTarget = { x: station.x, z: station.z };

      if (this._isLetterOnStation(letter, station)) {
        assignment.arrived = true;

        station.state = "occupied";
        station.jobId = job.id;
        station.letterId = letter.id;

        letter.setState(LETTER_STATE.WORKING);

        EventBus.emit(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, {
          stationId: station.id,
          letterId: letter.id,
          jobId: job.id,
          slotIndex: station.slotIndex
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

  /**
   * После печати буква освобождает станок и уходит с него.
   */
  _releaseLetter(letter) {
    if (!letter) {
      return;
    }

    const station = letter.workSlotId ? this._getStation(letter.workSlotId) : null;

    letter.printJobId = null;

    // Снимаем назначение на станок, иначе буква вернётся на него снова.
    letter.workId = null;
    letter.workSlotId = null;
    letter.workTarget = null;

    letter.brainThinkCooldown = 0;

    if (letter.state === LETTER_STATE.WORKING) {
      letter.setState(LETTER_STATE.IDLE);
    }

    this._sendLetterAway(letter, station);
  }
  
  /**
   * Отправляем букву на соседнюю свободную клетку тротуара,
   * чтобы она физически сошла с печатного станка.
   */
  _sendLetterAway(letter, station) {
    if (!letter || typeof letter.setPath !== "function") {
      return;
    }

    const candidates = [];

    for (let dz = -3; dz <= 3; dz += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        if (Math.abs(dx) + Math.abs(dz) < 2) {
          continue;
        }

        const x = letter.tileX + dx;
        const z = letter.tileZ + dz;

        if (!MapGrid.isInBounds(x, z)) {
          continue;
        }

        if (!MapGrid.isWalkable(x, z)) {
          continue;
        }

        if (MapGrid.isPrintStation(x, z)) {
          continue;
        }

        if (station && x === station.x && z === station.z) {
          continue;
        }

        candidates.push({ x, z });
      }
    }

    if (!candidates.length) {
      return;
    }

    const target = candidates[Math.floor(Math.random() * candidates.length)];

    const path = Pathfinding.findPedestrianPath(
      { x: letter.tileX, z: letter.tileZ },
      target,
      { allowJaywalk: false, allowSwim: false, goalSearchRadius: 2 }
    );

    if (path && path.length > 0) {
      letter.setPath(path);
    }
  }
  
  /**
   * Высылает со станка всех посторонних букв.
   *
   * Буква считается посторонней, если она стоит на клетке станка
   * или закреплена за ним (workSlotId), но не является назначенной
   * на этот станок в текущем задании.
   *
   * @param {object} station
   * @param {string} keepLetterId - id буквы, которую нужно оставить
   */
  _evictFromStation(station, keepLetterId) {
    if (!station) {
      return;
    }

    const letters = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.LETTER);

    for (const letter of letters) {
      if (!letter || letter.id === keepLetterId || letter.isStar) {
        continue;
      }

      // Буква уже занята другим заданием — не трогаем.
      if (letter.printJobId) {
        continue;
      }

      const standsHere =
        letter.tileX === station.x && letter.tileZ === station.z;

      const assignedHere = letter.workSlotId === station.id;

      if (!standsHere && !assignedHere) {
        continue;
      }

      letter.workId = null;
      letter.workSlotId = null;
      letter.workTarget = null;
      letter.printJobId = null;

      letter.brainThinkCooldown = 0;

      if (letter.state === LETTER_STATE.WORKING) {
        letter.setState(LETTER_STATE.IDLE);
      }

      this._sendLetterAway(letter, station);

      EventBus.emit(EVENTS.TYPOGRAPHY.STATION_FREED, {
        stationId: station.id,
        reason: "evicted",
        letterId: letter.id
      });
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
    station.letterId = null;

    EventBus.emit(EVENTS.TYPOGRAPHY.STATION_FREED, { stationId });
  }

  _hasActiveJob() {
    return this.jobs.some(
      (job) =>
        job.status === PRINT_JOB_STATE.ASSIGNING ||
        job.status === PRINT_JOB_STATE.PRINTING
    );
  }

  _getFreeStations(typographyId) {
    return this.stations
      .filter(
        (station) =>
          station.typographyId === typographyId &&
          station.state === "free" &&
          !station.jobId
      )
      .sort((a, b) => a.slotIndex - b.slotIndex);
  }

  _getStation(stationId) {
    return this.stations.find((station) => station.id === stationId) || null;
  }

  /**
   * Буква должна стоять точно на клетке своей отметки.
   */
  _isLetterOnStation(letter, station) {
    if (!letter || !station) {
      return false;
    }

    return letter.tileX === station.x && letter.tileZ === station.z;
  }
  
  /**
   * Гарантирует, что буква действительно идёт к своему станку.
   *
   * Если путь пуст, закончился или ведёт не на тот станок,
   * маршрут перестраивается. Это защищает фазу назначения
   * от перехвата буквы другими целями городского ИИ.
   */
  _ensureLetterPathToStation(letter, station) {
    if (!letter || !station) {
      return;
    }

    const hasPath =
      Array.isArray(letter.path) &&
      Number.isInteger(letter.pathIndex) &&
      letter.pathIndex < letter.path.length;

    if (hasPath) {
      const last = letter.path[letter.path.length - 1];

      // Путь уже ведёт на нужный станок — не мешаем букве идти.
      if (last && last.x === station.x && last.z === station.z) {
        return;
      }
    }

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

    letter.workTarget = { x: station.x, z: station.z };

    if (Number.isFinite(letter.brainThinkCooldown)) {
      letter.brainThinkCooldown = Math.max(letter.brainThinkCooldown, 0.8);
    }
  }

  getTypographyLevel() {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    let best = CONFIG.START.typographyLevel;

    for (const typography of typographies) {
      if (Number.isFinite(typography.level) && typography.level > best) {
        best = typography.level;
      }
    }

    return best;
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
            duration: Number(activeJob.duration) || 1,
            averageMood: Number(activeJob.averageMood) || 5,
            level: activeJob.level || 1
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
          state: "free",
          jobId: null,
          letterId: null
        }))
      : [];

    this.jobs = [];

    this._refreshStations();
  }

  _createId(prefix = "id") {
    this._idCounter += 1;
    return `${prefix}_${Date.now().toString(36)}_${this._idCounter}`;
  }
}

export const PrintingSystem = new PrintingSystemClass();

globalThis.PrintingSystem = PrintingSystem;

export default PrintingSystem;