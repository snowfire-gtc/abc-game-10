// ============================================================
// БУКВОГРАД
// Модуль 22: печать слов
// Файл: js/printing/PrintingSystem.js
// ============================================================

import CONFIG, {
  getMaxWordLength
} from "../config.js";

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import MapGrid, {
  TILE_BASE,
  TILE_OVERLAY
} from "../world/MapGrid.js";

import Pathfinding from "../world/Pathfinding.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

import { LETTER_STATE } from "../letters/Letter.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import EconomySystem from "../economy/EconomySystem.js";

/**
 * Статусы заказов.
 */
export const ORDER_STATE = Object.freeze({
  AVAILABLE: "available",
  ASSIGNED: "assigned",
  PRINTING: "printing",
  COMPLETED: "completed",
  FAILED: "failed"
});

/**
 * Состояния задания печати.
 */
export const PRINT_JOB_STATE = Object.freeze({
  ASSIGNING: "assigning",
  PRINTING: "printing",
  COMPLETED: "completed",
  FAILED: "failed"
});

/**
 * Состояния печатных станков.
 */
export const STATION_STATE = Object.freeze({
  FREE: "free",
  ASSIGNED: "assigned",
  OCCUPIED: "occupied"
});

/**
 * PrintingSystem управляет заказами дня и процессом печати.
 *
 * Ответственность:
 * - генерировать заказы дня;
 * - выбирать слово дня;
 * - назначать буквы на печатные станки;
 * - отслеживать, что буквы пришли на станции;
 * - запускать печать слова;
 * - завершать печать и передавать награду в EconomySystem.
 */
class PrintingSystemClass {
  constructor() {
    /**
     * Текущие заказы дня.
     *
     * @type {Array<object>}
     */
    this.orders = [];

    /**
     * Печатные станки.
     *
     * @type {Array<object>}
     */
    this.stations = [];

    /**
     * Включён ли авто-режим.
     *
     * Для прототипа включён по умолчанию,
     * чтобы город мог печатать слова без ручного интерфейса.
     * Позже панель сборки слова сможет переключать его.
     *
     * @type {boolean}
     */
    this.autoMode = true;

    /**
     * Сколько игровых секунд нужно на печать одной буквы.
     *
     * @type {number}
     */
    this.printSecondsPerLetter = 4;

    /**
     * Задержка между попытками авто-приёма заказов.
     *
     * @private
     * @type {number}
     */
    this._autoAcceptCooldown = 0;

    /**
     * Флаг инициализации.
     *
     * @type {boolean}
     */
    this.initialized = false;

    this._bindEvents();
    this._registerSaveProvider();
  }

  /**
   * Подписка на события.
   *
   * @private
   */
  _bindEvents() {
    // После генерации мира создаём станки и заказы дня.
    EventBus.on(EVENTS.WORLD.GENERATED, (summary) => {
      this._onWorldGenerated(summary);
    });

    // Каждый день генерируем новые заказы.
    EventBus.on(
      EVENTS.TIME.DAY_CHANGED,
      () => {
        this._onDayChanged();
      },
      { priority: 90 }
    );

    // Если построили новую типографию, создаём для неё станки.
    EventBus.on(EVENTS.BUILDING.PLACED, (payload) => {
      this._onBuildingPlaced(payload);
    });

    // Если типография снесена, удаляем её станки и заказы.
    EventBus.on(EVENTS.BUILDING.DEMOLISHED, (payload) => {
      this._onBuildingDemolished(payload);
    });

    // Буква прибыла к цели.
    EventBus.on(EVENTS.LETTER.ARRIVED_AT_TARGET, (payload) => {
      this._onLetterArrived(payload);
    });
  }

  /**
   * Регистрация в сохранениях.
   *
   * @private
   */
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

  /**
   * Обработчик генерации мира.
   *
   * @private
   * @param {object} summary
   */
  _onWorldGenerated(summary) {
    this.stations = [];
    this.orders = [];

    // Станки из стартовой генерации.
    if (summary && Array.isArray(summary.printStations)) {
      for (const station of summary.printStations) {
        this._addStation({
          id: station.id,
          typographyId: station.typographyId,
          x: station.x,
          z: station.z
        });
      }
    }

    // Если станков нет, создаём их для всех типографий.
    if (this.stations.length === 0) {
      this._recreateStationsFromBuildings();
    }

    this.generateDailyOrders();

    this.initialized = true;
  }

  /**
   * Обработчик смены дня.
   *
   * @private
   */
  _onDayChanged() {
    this.generateDailyOrders();
  }

  /**
   * Обработчик размещения здания.
   *
   * @private
   * @param {object} payload
   */
  _onBuildingPlaced(payload) {
    if (!payload || payload.type !== "typography") {
      return;
    }

    const building = BuildingRegistry.getBuilding(payload.id);

    if (!building) {
      return;
    }

    this._createStationsForTypography(building);
  }

  /**
   * Обработчик сноса здания.
   *
   * @private
   * @param {object} payload
   */
  _onBuildingDemolished(payload) {
    if (!payload || payload.type !== "typography") {
      return;
    }

    const typographyId = payload.id;

    // Удаляем станки типографии.
    this.stations = this.stations.filter(
      (station) => station.typographyId !== typographyId
    );

    // Завершаем или отменяем заказы, назначенные этой типографии.
    for (const order of this.orders) {
      if (
        order.typographyId === typographyId &&
        (
          order.status === ORDER_STATE.ASSIGNED ||
          order.status === ORDER_STATE.PRINTING
        )
      ) {
        this._failOrder(order, "Типография была снесена");
      }
    }
  }

  /**
   * Обработчик прибытия буквы.
   *
   * @private
   * @param {object} payload
   */
  _onLetterArrived(payload) {
    if (!payload || !payload.id) {
      return;
    }

    const letter = EntityManager.getEntity(payload.id);

    if (!letter || !letter.workSlotId) {
      return;
    }

    const station = this.getStation(letter.workSlotId);

    if (!station) {
      return;
    }

    if (station.state === STATION_STATE.ASSIGNED) {
      station.state = STATION_STATE.OCCUPIED;
      station.letterId = letter.id;

      if (typeof letter.setState === "function") {
        letter.setState(LETTER_STATE.WORKING);
      }

      EventBus.emit(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, {
        stationId: station.id,
        typographyId: station.typographyId,
        letterId: letter.id
      });
    }
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  /**
   * Обновление системы печати.
   * Вызывается игровым циклом.
   *
   * @param {number} deltaSeconds
   * @param {object} context
   */
  update(deltaSeconds, context) {
    if (!this.initialized) {
      return;
    }

    if (context && context.paused) {
      return;
    }

    if (TimeManager.isPaused()) {
      return;
    }

    const gameDeltaSeconds = this._getGameDeltaSeconds(deltaSeconds, context);

    // Авто-режим периодически пытается принять заказы.
    if (this.autoMode) {
      this._autoAcceptCooldown -= deltaSeconds;

      if (this._autoAcceptCooldown <= 0) {
        this._autoAcceptCooldown = 2;

        this._tryAutoAcceptOrders();
      }
    }

    this._updateOrders(gameDeltaSeconds);
  }

  /**
   * Обновление активных заказов.
   *
   * @private
   * @param {number} gameDeltaSeconds
   */
  _updateOrders(gameDeltaSeconds) {
    for (const order of this.orders) {
      if (
        order.status !== ORDER_STATE.ASSIGNED &&
        order.status !== ORDER_STATE.PRINTING
      ) {
        continue;
      }

      this._validateOrder(order);

      if (order.status === ORDER_STATE.FAILED) {
        continue;
      }

      if (order.status === ORDER_STATE.ASSIGNED) {
        this._checkOrderArrival(order);

        if (this._isOrderReadyToPrint(order)) {
          order.status = ORDER_STATE.PRINTING;

          EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_STARTED, {
            orderId: order.id,
            word: order.word,
            typographyId: order.typographyId,
            isWordOfDay: order.isWordOfDay
          });
        }
      }

      if (order.status === ORDER_STATE.PRINTING) {
        order.progress += gameDeltaSeconds;

        EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_PROGRESS, {
          orderId: order.id,
          word: order.word,
          progress: order.progress,
          duration: order.duration
        });

        if (order.progress >= order.duration) {
          this._completeOrder(order);
        }
      }
    }
  }

  // ==========================================================
  // Заказы дня
  // ==========================================================

  /**
   * Сгенерировать заказы дня.
   *
   * @param {{keepWordOfDay?:boolean}} options
   */
  generateDailyOrders(options = {}) {
    const typographies = BuildingRegistry
      .getBuildingsByType("typography")
      .filter((building) => building.state === "normal");

    if (typographies.length === 0) {
      this.orders = [];
      return;
    }

    const maxLevel = Math.max(
      ...typographies.map((building) => building.level || 1)
    );

    const maxWordLength = getMaxWordLength(maxLevel);

    const dictionary = CONFIG.WORDS.starterDictionary.filter(
      (word) => word.length <= maxWordLength
    );

    if (dictionary.length === 0) {
      this.orders = [];
      return;
    }

    const minOrders = CONFIG.PRINTING.minOrdersPerDay;
    const maxOrders = CONFIG.PRINTING.maxOrdersPerDay;

    const ordersCount = Math.max(
      minOrders,
      Math.min(maxOrders, dictionary.length)
    );

    const letterPool = this._getAvailableLetterPool();

    const newOrders = [];
    const usedWords = new Set();

    for (let i = 0; i < ordersCount; i += 1) {
      const word = this._chooseOrderWord(dictionary, letterPool, usedWords);

      if (!word) {
        continue;
      }

      usedWords.add(word);

      newOrders.push({
        id: `order_${Date.now()}_${i}`,
        word,
        letters: word.split(""),
        isWordOfDay: false,
        status: ORDER_STATE.AVAILABLE,
        typographyId: null,
        slots: [],
        progress: 0,
        duration: word.length * this.printSecondsPerLetter,
        auto: false
      });
    }

    // Назначаем слово дня.
    if (newOrders.length > 0) {
      const wordOfDayIndex = Math.floor(Math.random() * newOrders.length);
      newOrders[wordOfDayIndex].isWordOfDay = true;
    }

    this.orders = newOrders;

    EventBus.emit(EVENTS.ORDERS.GENERATED, {
      orders: this.orders.map((order) => ({
        id: order.id,
        word: order.word,
        isWordOfDay: order.isWordOfDay,
        status: order.status
      }))
    });
  }

  /**
   * Сменить заказы дня за токены.
   *
   * @returns {boolean}
   */
  rerollOrders() {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    const maxLevel = typographies.length > 0
      ? Math.max(...typographies.map((building) => building.level || 1))
      : 1;

    const paid = EconomySystem.payRerollOrders(maxLevel);

    if (!paid) {
      return false;
    }

    this.generateDailyOrders();

    EventBus.emit(EVENTS.ORDERS.REROLLED, {
      typographyLevel: maxLevel
    });

    return true;
  }

  /**
   * Переключить авто-режим.
   *
   * @param {boolean} [value]
   * @returns {boolean} новое значение
   */
  toggleAutoMode(value) {
    if (typeof value === "boolean") {
      this.autoMode = value;
    } else {
      this.autoMode = !this.autoMode;
    }

    EventBus.emit(EVENTS.ORDERS.AUTO_MODE_TOGGLED, {
      autoMode: this.autoMode
    });

    return this.autoMode;
  }

  /**
   * Принять заказ вручную.
   *
   * @param {string} orderId
   * @returns {boolean}
   */
  acceptOrder(orderId) {
    const order = this.getOrder(orderId);

    if (!order || order.status !== ORDER_STATE.AVAILABLE) {
      return false;
    }

    return this._assignOrder(order, false);
  }

  /**
   * Получить заказ по идентификатору.
   *
   * @param {string} orderId
   * @returns {object|null}
   */
  getOrder(orderId) {
    return this.orders.find((order) => order.id === orderId) || null;
  }

  /**
   * Получить все заказы дня.
   *
   * @returns {Array<object>}
   */
  getOrders() {
    return this.orders.map((order) => ({
      ...order
    }));
  }

  /**
   * Получить активные заказы.
   *
   * @returns {Array<object>}
   */
  getActiveOrders() {
    return this.orders.filter(
      (order) =>
        order.status === ORDER_STATE.ASSIGNED ||
        order.status === ORDER_STATE.PRINTING
    );
  }

  /**
   * Получить доступные заказы.
   *
   * @returns {Array<object>}
   */
  getAvailableOrders() {
    return this.orders.filter(
      (order) => order.status === ORDER_STATE.AVAILABLE
    );
  }

  // ==========================================================
  // Печатные станки
  // ==========================================================

  /**
   * Получить станок по идентификатору.
   *
   * @param {string} stationId
   * @returns {object|null}
   */
  getStation(stationId) {
    return this.stations.find((station) => station.id === stationId) || null;
  }

  /**
   * Получить станки типографии.
   *
   * @param {string} typographyId
   * @returns {Array<object>}
   */
  getStationsByTypography(typographyId) {
    return this.stations.filter(
      (station) => station.typographyId === typographyId
    );
  }

  /**
   * Создать станки для всех типографий.
   *
   * @private
   */
  _recreateStationsFromBuildings() {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    for (const typography of typographies) {
      this._createStationsForTypography(typography);
    }
  }

  /**
   * Создать печатные станки для типографии.
   *
   * @private
   * @param {object} building
   */
  _createStationsForTypography(building) {
    if (!building || building.type !== "typography") {
      return;
    }

    const existing = this.getStationsByTypography(building.id);

    if (existing.length > 0) {
      return;
    }

    const level = building.level || 1;
    const stationCount = getMaxWordLength(level);

    const stationZ = building.z + building.depth;

    for (let i = 0; i < stationCount; i += 1) {
      const stationX = building.x + i;

      if (!MapGrid.isInBounds(stationX, stationZ)) {
        continue;
      }

      // Клетка станка должна быть тротуаром.
      MapGrid.setBase(stationX, stationZ, TILE_BASE.SIDEWALK, {
        silent: true
      });

      MapGrid.setOverlay(stationX, stationZ, TILE_OVERLAY.PRINT_STATION, {
        objectId: `printStation_${building.id}_${i + 1}`,
        silent: true
      });

      this._addStation({
        id: `printStation_${building.id}_${i + 1}`,
        typographyId: building.id,
        x: stationX,
        z: stationZ
      });
    }
  }

  /**
   * Добавить станок в реестр.
   *
   * @private
   * @param {object} station
   * @returns {object|null}
   */
  _addStation(station) {
    if (!station || !station.id) {
      return null;
    }

    if (this.getStation(station.id)) {
      return this.getStation(station.id);
    }

    const record = {
      id: station.id,
      typographyId: station.typographyId,
      x: station.x,
      z: station.z,
      state: STATION_STATE.FREE,
      letterId: null,
      orderId: null
    };

    this.stations.push(record);

    EventBus.emit(EVENTS.TYPOGRAPHY.STATION_ADDED, {
      stationId: record.id,
      typographyId: record.typographyId,
      x: record.x,
      z: record.z
    });

    return record;
  }

  // ==========================================================
  // Назначение заказов
  // ==========================================================

  /**
   * Попытаться автоматически принять доступные заказы.
   *
   * @private
   */
  _tryAutoAcceptOrders() {
    const availableOrders = this.getAvailableOrders();

    for (const order of availableOrders) {
      const assigned = this._assignOrder(order, true);

      if (assigned) {
        // В авто-режиме принимаем по одному заказу за раз.
        break;
      }
    }
  }

  /**
   * Назначить заказ на типографию и буквы.
   *
   * @private
   * @param {object} order
   * @param {boolean} auto
   * @returns {boolean}
   */
  _assignOrder(order, auto) {
    if (!order || order.status !== ORDER_STATE.AVAILABLE) {
      return false;
    }

    const typography = this._findTypographyForOrder(order);

    if (!typography) {
      return false;
    }

    const freeStations = this.getStationsByTypography(typography.id)
      .filter((station) => station.state === STATION_STATE.FREE);

    if (freeStations.length < order.word.length) {
      return false;
    }

    const assignment = this._assignLettersToOrder(order, freeStations);

    if (!assignment.success) {
      return false;
    }

    order.status = ORDER_STATE.ASSIGNED;
    order.typographyId = typography.id;
    order.slots = assignment.slots;
    order.progress = 0;
    order.duration = order.word.length * this.printSecondsPerLetter;
    order.auto = Boolean(auto);

    EventBus.emit(EVENTS.ORDERS.ACCEPTED, {
      orderId: order.id,
      word: order.word,
      typographyId: typography.id,
      isWordOfDay: order.isWordOfDay,
      auto: order.auto
    });

    return true;
  }

  /**
   * Подобрать типографию для заказа.
   *
   * @private
   * @param {object} order
   * @returns {object|null}
   */
  _findTypographyForOrder(order) {
    const typographies = BuildingRegistry
      .getBuildingsByType("typography")
      .filter((building) => building.state === "normal");

    for (const typography of typographies) {
      const maxWordLength = getMaxWordLength(typography.level || 1);

      if (order.word.length > maxWordLength) {
        continue;
      }

      const stations = this.getStationsByTypography(typography.id);
      const freeCount = stations.filter(
        (station) => station.state === STATION_STATE.FREE
      ).length;

      if (freeCount >= order.word.length) {
        return typography;
      }
    }

    return null;
  }

  /**
   * Назначить буквы на слоты заказа.
   *
   * @private
   * @param {object} order
   * @param {Array<object>} freeStations
   * @returns {{success:boolean, slots:Array<object>}}
   */
  _assignLettersToOrder(order, freeStations) {
    const slots = [];
    const usedLetterIds = new Set();
    const usedStationIds = new Set();

    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    for (const char of order.word) {
      // Ищем свободную букву с нужным символом.
      const letter = letters.find((candidate) => {
        if (!candidate) {
          return false;
        }

        if (candidate.char !== char) {
          return false;
        }

        if (candidate.isStar) {
          return false;
        }

        if (candidate.state === LETTER_STATE.PATIENT) {
          return false;
        }

        if (typeof candidate.canWork === "function" && !candidate.canWork()) {
          return false;
        }

        if (candidate.workOrderId) {
          return false;
        }

        if (usedLetterIds.has(candidate.id)) {
          return false;
        }

        return true;
      });

      if (!letter) {
        return { success: false, slots: [] };
      }

      // Ищем свободный станок.
      const station = freeStations.find(
        (candidate) => !usedStationIds.has(candidate.id)
      );

      if (!station) {
        return { success: false, slots: [] };
      }

      usedLetterIds.add(letter.id);
      usedStationIds.add(station.id);

      slots.push({
        char,
        letterId: letter.id,
        stationId: station.id,
        filled: false
      });
    }

    // Применяем назначение.
    for (const slot of slots) {
      const letter = EntityManager.getEntity(slot.letterId);
      const station = this.getStation(slot.stationId);

      if (!letter || !station) {
        continue;
      }

      station.state = STATION_STATE.ASSIGNED;
      station.orderId = order.id;
      station.letterId = letter.id;

      letter.workOrderId = order.id;
      letter.workSlotId = station.id;

      if (!letter.workId) {
        letter.workId = station.typographyId;
      }

      letter.workTarget = {
        x: station.x,
        z: station.z
      };

      this._sendLetterToStation(letter, station);

      EventBus.emit(EVENTS.TYPOGRAPHY.STATION_ASSIGNED, {
        stationId: station.id,
        typographyId: station.typographyId,
        letterId: letter.id,
        orderId: order.id
      });
    }

    return { success: true, slots };
  }

  /**
   * Отправить букву к печатному станку.
   *
   * @private
   * @param {object} letter
   * @param {object} station
   */
  _sendLetterToStation(letter, station) {
    if (!letter || !station) {
      return;
    }

    // Если буква уже стоит на нужной клетке.
    if (letter.tileX === station.x && letter.tileZ === station.z) {
      station.state = STATION_STATE.OCCUPIED;

      if (typeof letter.setState === "function") {
        letter.setState(LETTER_STATE.WORKING);
      }

      return;
    }

    const allowJaywalk =
      typeof letter.hasTrait === "function" &&
      letter.hasTrait("criminal");

    const path = Pathfinding.findPedestrianPath(
      { x: letter.tileX, z: letter.tileZ },
      { x: station.x, z: station.z },
      {
        allowJaywalk,
        allowSwim: false,
        goalSearchRadius: 3
      }
    );

    if (path && path.length > 0) {
      letter.setPath(path);
    } else {
      // Если путь не найден, считаем, что буква не может добраться.
      // Заказ будет проверен и при необходимости отменён.
      console.warn(
        `[PrintingSystem] Буква "${letter.char}" не может пройти к станку "${station.id}".`
      );
    }
  }

  /**
   * Проверить, что все буквы заказа пришли на станции.
   *
   * @private
   * @param {object} order
   */
  _checkOrderArrival(order) {
    for (const slot of order.slots) {
      if (slot.filled) {
        continue;
      }

      const station = this.getStation(slot.stationId);
      const letter = EntityManager.getEntity(slot.letterId);

      if (!station || !letter) {
        continue;
      }

      const atStation =
        letter.tileX === station.x &&
        letter.tileZ === station.z;

      if (atStation || station.state === STATION_STATE.OCCUPIED) {
        slot.filled = true;
        station.state = STATION_STATE.OCCUPIED;
        station.letterId = letter.id;

        if (typeof letter.setState === "function") {
          letter.setState(LETTER_STATE.WORKING);
        }

        EventBus.emit(EVENTS.TYPOGRAPHY.STATION_OCCUPIED, {
          stationId: station.id,
          typographyId: station.typographyId,
          letterId: letter.id
        });
      }
    }
  }

  /**
   * Проверить, готов ли заказ к печати.
   *
   * @private
   * @param {object} order
   * @returns {boolean}
   */
  _isOrderReadyToPrint(order) {
    if (!Array.isArray(order.slots) || order.slots.length === 0) {
      return false;
    }

    return order.slots.every((slot) => slot.filled);
  }

  /**
   * Проверить целостность заказа.
   *
   * @private
   * @param {object} order
   */
  _validateOrder(order) {
    for (const slot of order.slots) {
      const letter = EntityManager.getEntity(slot.letterId);
      const station = this.getStation(slot.stationId);

      if (!station) {
        this._failOrder(order, "Печатный станок исчез");
        return;
      }

      if (!letter || letter.isStar) {
        this._failOrder(order, "Буква больше не доступна");
        return;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        this._failOrder(order, "Буква стала пациентом");
        return;
      }
    }
  }

  /**
   * Завершить заказ.
   *
   * @private
   * @param {object} order
   */
  _completeOrder(order) {
    if (order.auto) {
      // Авто-режим даёт базовый доход 10₮.
      EventBus.emit(EVENTS.ORDERS.AUTO_MODE_COMPLETED, {
        orderId: order.id,
        word: order.word,
        isWordOfDay: order.isWordOfDay
      });
    } else {
      // Ручная печать: награда считается экономикой
      // как сумма настроений рабочих букв.
      const moods = [];

      for (const slot of order.slots) {
        const letter = EntityManager.getEntity(slot.letterId);

        if (letter && typeof letter.getMood === "function") {
          moods.push(letter.getMood());
        } else {
          moods.push(5);
        }
      }

      EventBus.emit(EVENTS.WORD.COMPLETED, {
        word: order.word,
        isWordOfDay: order.isWordOfDay,
        moods,
        orderId: order.id,
        typographyId: order.typographyId
      });
    }

    EventBus.emit(EVENTS.WORD.ADDED_TO_CITY_DICTIONARY, {
      word: order.word,
      isWordOfDay: order.isWordOfDay
    });

    EventBus.emit(EVENTS.TYPOGRAPHY.PRINT_COMPLETED, {
      orderId: order.id,
      word: order.word,
      typographyId: order.typographyId,
      isWordOfDay: order.isWordOfDay,
      auto: order.auto
    });

    order.status = ORDER_STATE.COMPLETED;

    this._releaseOrderResources(order);
  }

  /**
   * Провалить заказ.
   *
   * @private
   * @param {object} order
   * @param {string} reason
   */
  _failOrder(order, reason) {
    if (!order) {
      return;
    }

    order.status = ORDER_STATE.FAILED;

    EventBus.emit(EVENTS.ORDERS.FAILED, {
      orderId: order.id,
      word: order.word,
      reason
    });

    this._releaseOrderResources(order);
  }

  /**
   * Освободить ресурсы заказа: станции и буквы.
   *
   * @private
   * @param {object} order
   */
  _releaseOrderResources(order) {
    if (!Array.isArray(order.slots)) {
      return;
    }

    for (const slot of order.slots) {
      const station = this.getStation(slot.stationId);
      const letter = EntityManager.getEntity(slot.letterId);

      if (station) {
        station.state = STATION_STATE.FREE;
        station.orderId = null;
        station.letterId = null;

        EventBus.emit(EVENTS.TYPOGRAPHY.STATION_FREED, {
          stationId: station.id,
          typographyId: station.typographyId
        });
      }

      if (letter) {
        if (letter.workOrderId === order.id) {
          letter.workOrderId = null;
          letter.workSlotId = null;
        }

        if (
          letter.state === LETTER_STATE.WORKING ||
          letter.state === LETTER_STATE.MOVING
        ) {
          if (typeof letter.setState === "function") {
            letter.setState(LETTER_STATE.IDLE);
          }
        }
      }
    }

    order.slots = [];
  }

  // ==========================================================
  // Вспомогательные методы
  // ==========================================================

  /**
   * Получить доступный пул букв по символам.
   *
   * @private
   * @returns {Map<string, number>}
   */
  _getAvailableLetterPool() {
    const pool = new Map();

    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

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

      const char = letter.char;

      pool.set(char, (pool.get(char) || 0) + 1);
    }

    return pool;
  }

  /**
   * Выбрать слово для заказа.
   *
   * @private
   * @param {Array<string>} dictionary
   * @param {Map<string, number>} letterPool
   * @param {Set<string>} usedWords
   * @returns {string|null}
   */
  _chooseOrderWord(dictionary, letterPool, usedWords) {
    const feasibleWords = dictionary.filter((word) => {
      if (usedWords.has(word)) {
        return false;
      }

      return this._canWordBePrinted(word, letterPool);
    });

    if (feasibleWords.length > 0) {
      return feasibleWords[
        Math.floor(Math.random() * feasibleWords.length)
      ];
    }

    const remainingWords = dictionary.filter(
      (word) => !usedWords.has(word)
    );

    if (remainingWords.length > 0) {
      return remainingWords[
        Math.floor(Math.random() * remainingWords.length)
      ];
    }

    return null;
  }

  /**
   * Проверить, можно ли напечатать слово текущими буквами.
   *
   * @private
   * @param {string} word
   * @param {Map<string, number>} letterPool
   * @returns {boolean}
   */
  _canWordBePrinted(word, letterPool) {
    const required = new Map();

    for (const char of word) {
      required.set(char, (required.get(char) || 0) + 1);
    }

    for (const [char, count] of required.entries()) {
      const available = letterPool.get(char) || 0;

      if (available < count) {
        return false;
      }
    }

    return true;
  }

  /**
   * Получить дельту игрового времени.
   *
   * @private
   * @param {number} deltaSeconds
   * @param {object} context
   * @returns {number}
   */
  _getGameDeltaSeconds(deltaSeconds, context) {
    if (context && Number.isFinite(context.gameDeltaSeconds)) {
      return context.gameDeltaSeconds;
    }

    const speed = TimeManager.getEffectiveSpeed();

    return (
      Math.max(0, deltaSeconds || 0) *
      speed *
      TimeManager.gameSecondsPerRealSecond
    );
  }

  // ==========================================================
  // Сохранение
  // ==========================================================

  /**
   * Сериализация системы печати.
   *
   * @returns {object}
   */
  serialize() {
    return {
      autoMode: this.autoMode,
      printSecondsPerLetter: this.printSecondsPerLetter,
      orders: this.orders.map((order) => ({
        id: order.id,
        word: order.word,
        isWordOfDay: order.isWordOfDay,
        status: order.status,
        typographyId: order.typographyId,
        progress: order.progress,
        duration: order.duration,
        auto: order.auto
      })),
      stations: this.stations.map((station) => ({
        id: station.id,
        typographyId: station.typographyId,
        x: station.x,
        z: station.z,
        state: station.state
      }))
    };
  }

  /**
   * Восстановление системы печати.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.autoMode = Boolean(data.autoMode);

    if (Number.isFinite(data.printSecondsPerLetter)) {
      this.printSecondsPerLetter = data.printSecondsPerLetter;
    }

    if (Array.isArray(data.stations)) {
      this.stations = data.stations.map((station) => ({
        ...station,
        letterId: null,
        orderId: null
      }));
    }

    if (Array.isArray(data.orders)) {
      this.orders = data.orders.map((order) => ({
        ...order,
        slots: [],
        progress: 0,
        status:
          order.status === ORDER_STATE.COMPLETED
            ? ORDER_STATE.COMPLETED
            : ORDER_STATE.AVAILABLE
      }));
    }

    this.initialized = true;
  }
  
  /**
   * Максимальный уровень типографии в городе.
   *
   * Используется интерфейсом для расчёта цены смены заказов
   * и отображения возможностей печати.
   *
   * @returns {number}
   */
  getTypographyLevel() {
    const typographies = BuildingRegistry.getBuildingsByType("typography");

    if (typographies.length === 0) {
      return 1;
    }

    return Math.max(
      ...typographies.map((building) => building.level || 1)
    );
  }

  /**
   * Состояние панели печатного станка.
   *
   * @returns {object}
   */
  getPanelState() {
    const activeJob = (this.jobs || []).find(
      (job) =>
        job.status === PRINT_JOB_STATE.ASSIGNING ||
        job.status === PRINT_JOB_STATE.PRINTING
    ) || null;

    return {
      typographyId: this.typographyId,
      typographyLevel: this.getTypographyLevel(),
      autoMode: this.autoMode,
      orders: this.getOrders(),
      stations: this.stations.map((station) => ({
        ...station
      })),
      activeJob: activeJob
        ? {
            id: activeJob.id,
            orderId: activeJob.orderId,
            word: activeJob.word,
            isWordOfDay: activeJob.isWordOfDay,
            status: activeJob.status,
            progress: activeJob.progress,
            duration: activeJob.duration
          }
        : null
    };
  }
}

/**
 * Единый экземпляр системы печати.
 */
export const PrintingSystem = new PrintingSystemClass();

export default PrintingSystem;