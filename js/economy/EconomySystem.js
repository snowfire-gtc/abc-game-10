// ============================================================
// БУКВОГРАД
// Модуль 21: экономика
// Файл: js/economy/EconomySystem.js
// ============================================================

import CONFIG, {
  getWordReward,
  getDailyWagePerLetter,
  getBusPrice,
  getRiverTramPrice,
  rollGoodsPrice,
  getRerollOrdersPrice,
  getDifficulty
} from "../config.js";

import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

import { LETTER_STATE } from "../letters/Letter.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import BuildSystem from "../buildings/BuildSystem.js";

/**
 * EconomySystem управляет всеми денежными потоками города.
 *
 * Игрок получает токены за собранные слова,
 * платит зарплаты рабочим буквам,
 * содержит пациентов,
 * дарит подарки семьям и детям,
 * покупает транспорт и строительство.
 */
class EconomySystemClass {
  constructor() {
    /**
     * Токены игрока.
     *
     * @type {number}
     */
    this.playerTokens = CONFIG.START.tokens;

    /**
     * Режим бесконечных токенов.
     * Используется в сложности "Песочница".
     *
     * @type {boolean}
     */
    this.infiniteTokens = false;

    /**
     * Слова, собранные за текущий день.
     *
     * @type {number}
     */
    this.wordsToday = 0;

    /**
     * Слова, собранные за всю игру.
     *
     * @type {number}
     */
    this.wordsTotal = 0;

    /**
     * Купленные автобусы.
     *
     * @type {number}
     */
    this.ownedBuses = CONFIG.START.busCount;

    /**
     * Купленные речные трамваи.
     *
     * @type {number}
     */
    this.ownedRiverTrams = 0;

    /**
     * Журнал транзакций.
     *
     * @type {Array<object>}
     */
    this.transactions = [];

    /**
     * Максимальный размер журнала транзакций.
     *
     * @type {number}
     */
    this.maxTransactions = 100;

    /**
     * Кошелёк игрока.
     * Передаётся в BuildSystem и другие системы.
     *
     * @type {{getTokens:Function, spend:Function}}
     */
    this.wallet = {
      getTokens: () => this.getPlayerTokens(),
      spend: (amount, meta) => this.spendPlayerTokens(amount, meta)
    };

    this._bindEvents();
    this._registerSaveProvider();

    // Подключаем кошелёк к системе строительства.
    BuildSystem.setWallet(this.wallet);
  }

  /**
   * Подписка на игровые события.
   *
   * @private
   */
  _bindEvents() {
    // Конец игрового дня.
    // Высокий приоритет, чтобы экономика обработала день
    // до автосохранения.
    EventBus.on(
      EVENTS.TIME.DAY_CHANGED,
      () => {
        this._onDayChanged();
      },
      { priority: 100 }
    );

    // Завершение слова.
    EventBus.on(EVENTS.WORD.COMPLETED, (payload) => {
      this._onWordCompleted(payload);
    });

    // Авто-режим печати.
    EventBus.on(EVENTS.ORDERS.AUTO_MODE_COMPLETED, () => {
      this.receiveAutoIncome();
    });

    // Создание семьи.
    EventBus.on(EVENTS.FAMILY.CREATED, (payload) => {
      this._onFamilyCreated(payload);
    });

    // Рождение ребёнка.
    EventBus.on(EVENTS.FAMILY.CHILD_BORN, (payload) => {
      this._onChildBorn(payload);
    });

    // Сброс игры.
    EventBus.on(EVENTS.GAME.RESET_REQUESTED, (payload) => {
      this.resetForNewGame(payload && payload.difficulty);
    });
  }

  /**
   * Регистрация в системе сохранений.
   *
   * @private
   */
  _registerSaveProvider() {
    SaveManager.registerProvider(
      "economy",
      {
        serialize: () => this.serialize(),
        deserialize: (data) => this.deserialize(data),
        getSummary: () => this.getSaveSummary()
      },
      { priority: 100 }
    );
  }

  // ==========================================================
  // Сложность и сброс
  // ==========================================================

  /**
   * Применить сложность.
   *
   * @param {string} difficultyId
   */
  setDifficulty(difficultyId) {
    const difficulty = getDifficulty(difficultyId);

    this.infiniteTokens = Boolean(difficulty.infiniteTokens);
  }

  /**
   * Сброс экономики для новой игры.
   *
   * @param {string} [difficultyId]
   */
  resetForNewGame(difficultyId = "normal") {
    this.setDifficulty(difficultyId);

    this.playerTokens = CONFIG.START.tokens;
    this.wordsToday = 0;
    this.wordsTotal = 0;

    this.ownedBuses = CONFIG.START.busCount;
    this.ownedRiverTrams = 0;

    this.transactions = [];

    EventBus.emit(EVENTS.ECONOMY.TOKENS_CHANGED, {
      tokens: this.getPlayerTokens(),
      infinite: this.infiniteTokens,
      reason: "newGame"
    });
  }

  // ==========================================================
  // Токены игрока
  // ==========================================================

  /**
   * Получить токены игрока.
   *
   * @returns {number}
   */
  getPlayerTokens() {
    if (this.infiniteTokens) {
      return Infinity;
    }

    return this.playerTokens;
  }

  /**
   * Добавить токены игроку.
   *
   * @param {number} amount
   * @param {string|object} reason
   */
  addPlayerTokens(amount, reason) {
    const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));

    if (safeAmount <= 0) {
      return;
    }

    if (!this.infiniteTokens) {
      this.playerTokens += safeAmount;
    }

    this._recordTransaction({
      type: "income",
      amount: safeAmount,
      reason
    });

    this._emitPlayerTokensChanged(safeAmount, reason);
  }

  /**
   * Потратить токены игрока.
   *
   * @param {number} amount
   * @param {string|object} reason
   * @returns {boolean}
   */
  spendPlayerTokens(amount, reason) {
    const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));

    if (safeAmount <= 0) {
      return true;
    }

    if (this.infiniteTokens) {
      this._recordTransaction({
        type: "expense",
        amount: safeAmount,
        reason
      });

      this._emitPlayerTokensChanged(-safeAmount, reason);

      return true;
    }

    if (this.playerTokens < safeAmount) {
      EventBus.emit(EVENTS.ECONOMY.INSUFFICIENT_FUNDS, {
        required: safeAmount,
        available: this.playerTokens,
        reason
      });

      return false;
    }

    this.playerTokens -= safeAmount;

    this._recordTransaction({
      type: "expense",
      amount: safeAmount,
      reason
    });

    this._emitPlayerTokensChanged(-safeAmount, reason);

    return true;
  }

  /**
   * Принудительное списание токенов.
   * Используется для штрафов и обязательных расходов.
   *
   * @param {number} amount
   * @param {string|object} reason
   * @returns {number} фактически списанная сумма
   */
  forcePlayerSpend(amount, reason) {
    const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));

    if (safeAmount <= 0) {
      return 0;
    }

    if (this.infiniteTokens) {
      this._recordTransaction({
        type: "expense",
        amount: safeAmount,
        reason
      });

      this._emitPlayerTokensChanged(-safeAmount, reason);

      return safeAmount;
    }

    const spent = Math.min(this.playerTokens, safeAmount);

    this.playerTokens -= spent;

    this._recordTransaction({
      type: "expense",
      amount: spent,
      reason
    });

    this._emitPlayerTokensChanged(-spent, reason);

    return spent;
  }

  /**
   * Проверить, может ли игрок заплатить.
   *
   * @param {number} amount
   * @returns {boolean}
   */
  canPlayerAfford(amount) {
    if (this.infiniteTokens) {
      return true;
    }

    const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));

    return this.playerTokens >= safeAmount;
  }

  // ==========================================================
  // Слова и награды
  // ==========================================================

  /**
   * Завершить слово и начислить награду.
   *
   * Награда игрока за собранное слово:
   * сумма настроений рабочих букв в слове.
   *
   * В два раза больше токенов, если собрано слово дня.
   *
   * @param {{
   *   moods?:Array<number>,
   *   reward?:number,
   *   isWordOfDay?:boolean,
   *   word?:string
   * }} payload
   */
  completeWord(payload = {}) {
    let reward = Number(payload.reward);

    if (!Number.isFinite(reward)) {
      const moods = Array.isArray(payload.moods) ? payload.moods : [];

      reward = getWordReward(moods, Boolean(payload.isWordOfDay));
    }

    reward = Math.max(0, Math.floor(reward));

    this.addPlayerTokens(reward, {
      type: "wordReward",
      word: payload.word || null,
      isWordOfDay: Boolean(payload.isWordOfDay)
    });

    this.wordsToday += 1;
    this.wordsTotal += 1;

    EventBus.emit(EVENTS.WORD.REWARD_GRANTED, {
      reward,
      word: payload.word || null,
      isWordOfDay: Boolean(payload.isWordOfDay),
      wordsToday: this.wordsToday,
      wordsTotal: this.wordsTotal
    });
  }

  /**
   * Получить доход от авто-режима.
   *
   * Авто-режим даёт базовый доход 10₮.
   */
  receiveAutoIncome() {
    const income = CONFIG.ECONOMY.autoModeBaseIncome;

    this.addPlayerTokens(income, {
      type: "autoModeIncome"
    });

    // Чтобы авто-режим защищал от штрафа "день без слов".
    this.wordsToday += 1;

    EventBus.emit(EVENTS.ECONOMY.AUTO_MODE_INCOME_RECEIVED, {
      income,
      wordsToday: this.wordsToday
    });
  }

  /**
   * Получить цену смены заказов дня.
   *
   * @param {number} typographyLevel
   * @returns {number}
   */
  getRerollPrice(typographyLevel = 1) {
    return getRerollOrdersPrice(typographyLevel);
  }

  /**
   * Оплатить смену заказов дня.
   *
   * @param {number} typographyLevel
   * @returns {boolean}
   */
  payRerollOrders(typographyLevel = 1) {
    const price = this.getRerollPrice(typographyLevel);

    return this.spendPlayerTokens(price, {
      type: "rerollOrders",
      typographyLevel
    });
  }

  // ==========================================================
  // Токены букв
  // ==========================================================

  /**
   * Добавить токены букве.
   *
   * @param {object} letter
   * @param {number} amount
   * @param {string|object} reason
   */
  addLetterTokens(letter, amount, reason) {
    if (!letter || typeof letter !== "object") {
      return;
    }

    const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));

    if (safeAmount <= 0) {
      return;
    }

    letter.tokens = Math.floor(Number(letter.tokens) || 0) + safeAmount;

    this._recordTransaction({
      type: "letterIncome",
      amount: safeAmount,
      entityId: letter.id,
      reason
    });

    EventBus.emit(EVENTS.ECONOMY.LETTER_TOKENS_CHANGED, {
      letterId: letter.id,
      tokens: letter.tokens,
      delta: safeAmount,
      reason
    });
  }

  /**
   * Потратить токены буквы.
   *
   * @param {object} letter
   * @param {number} amount
   * @param {string|object} reason
   * @returns {boolean}
   */
  spendLetterTokens(letter, amount, reason) {
    if (!letter || typeof letter !== "object") {
      return false;
    }

    const safeAmount = Math.max(0, Math.floor(Number(amount) || 0));

    if (safeAmount <= 0) {
      return true;
    }

    const currentTokens = Math.floor(Number(letter.tokens) || 0);

    if (currentTokens < safeAmount) {
      EventBus.emit(EVENTS.ECONOMY.INSUFFICIENT_FUNDS, {
        entityType: "letter",
        entityId: letter.id,
        required: safeAmount,
        available: currentTokens,
        reason
      });

      return false;
    }

    letter.tokens = currentTokens - safeAmount;

    this._recordTransaction({
      type: "letterExpense",
      amount: safeAmount,
      entityId: letter.id,
      reason
    });

    EventBus.emit(EVENTS.ECONOMY.LETTER_TOKENS_CHANGED, {
      letterId: letter.id,
      tokens: letter.tokens,
      delta: -safeAmount,
      reason
    });

    return true;
  }

  // ==========================================================
  // Покупки букв и семей
  // ==========================================================

  /**
   * Покупка товаров в торговом центре.
   *
   * Цена товаров:
   * сумма от 0 до N слагаемых, каждое от 0 до 3,
   * где N - размер семьи буквы.
   *
   * @param {object} letter
   * @param {number} familySize
   * @returns {number} цена покупки
   */
  buyGoods(letter, familySize = 1) {
    const price = rollGoodsPrice(familySize);

    const paid = this.spendLetterTokens(letter, price, {
      type: "goods"
    });

    if (paid) {
      EventBus.emit(EVENTS.ECONOMY.GOODS_PURCHASED, {
        letterId: letter ? letter.id : null,
        familySize,
        price
      });
    }

    return price;
  }

  /**
   * Покупка автомобиля буквой/семьёй.
   *
   * Стоимость автомобиля: 40 токенов.
   *
   * @param {object} letter
   * @returns {boolean}
   */
  buyCar(letter) {
    if (!letter) {
      return false;
    }

    const price = CONFIG.ECONOMY.carPrice;

    const paid = this.spendLetterTokens(letter, price, {
      type: "car"
    });

    if (!paid) {
      return false;
    }

    letter.hasCar = true;

    EventBus.emit(EVENTS.ECONOMY.CAR_PURCHASED, {
      letterId: letter.id,
      price
    });

    return true;
  }

  /**
   * Покупка клетки жилплощади.
   *
   * Стоимость: 10 токенов.
   * Фактическое заселение обрабатывает BuildingRegistry/FamilySystem.
   *
   * @param {object} letter
   * @returns {boolean}
   */
  buyHousingCell(letter) {
    if (!letter) {
      return false;
    }

    const price = CONFIG.ECONOMY.housingCellPrice;

    const paid = this.spendLetterTokens(letter, price, {
      type: "housing"
    });

    if (!paid) {
      return false;
    }

    EventBus.emit(EVENTS.ECONOMY.HOUSING_PURCHASED, {
      letterId: letter.id,
      price
    });

    return true;
  }

  /**
   * Покупка билета на общественный транспорт.
   *
   * Билет стоит 1 токен.
   *
   * @param {object} letter
   * @returns {boolean}
   */
  buyPublicTransportTicket(letter) {
    if (!letter) {
      return false;
    }

    const price = CONFIG.ECONOMY.ticketPrice;

    const paid = this.spendLetterTokens(letter, price, {
      type: "ticket"
    });

    if (!paid) {
      return false;
    }

    // Доход за билет получает игрок.
    this.addPlayerTokens(price, {
      type: "ticketIncome"
    });

    EventBus.emit(EVENTS.ECONOMY.TICKET_PURCHASED, {
      letterId: letter.id,
      price
    });

    return true;
  }

  // ==========================================================
  // Транспорт игрока
  // ==========================================================

  /**
   * Получить цену следующего автобуса.
   *
   * Первый автобус стоит 40 токенов,
   * каждый следующий - в 1.5 раза дороже предыдущего.
   *
   * @returns {number}
   */
  getNextBusPrice() {
    return getBusPrice(this.ownedBuses);
  }

  /**
   * Купить автобус.
   *
   * @returns {boolean}
   */
  buyBus() {
    const price = this.getNextBusPrice();

    const paid = this.spendPlayerTokens(price, {
      type: "bus"
    });

    if (!paid) {
      return false;
    }

    this.ownedBuses += 1;

    EventBus.emit(EVENTS.ECONOMY.TRANSPORT_PURCHASED, {
      vehicleType: "bus",
      price,
      owned: this.ownedBuses
    });

    return true;
  }

  /**
   * Получить цену следующего речного трамвая.
   *
   * Первый речной трамвай стоит 100 токенов,
   * каждый следующий - в 2 раза дороже предыдущего.
   *
   * @returns {number}
   */
  getNextRiverTramPrice() {
    return getRiverTramPrice(this.ownedRiverTrams);
  }

  /**
   * Купить речной трамвай.
   *
   * @returns {boolean}
   */
  buyRiverTram() {
    const price = this.getNextRiverTramPrice();

    const paid = this.spendPlayerTokens(price, {
      type: "riverTram"
    });

    if (!paid) {
      return false;
    }

    this.ownedRiverTrams += 1;

    EventBus.emit(EVENTS.ECONOMY.TRANSPORT_PURCHASED, {
      vehicleType: "riverTram",
      price,
      owned: this.ownedRiverTrams
    });

    return true;
  }

  // ==========================================================
  // Ежедневные расчёты
  // ==========================================================

  /**
   * Обработчик смены дня.
   *
   * @private
   */
  _onDayChanged() {
    // Если за день не собрано ни одного слова,
    // игрок теряет 10% своих токенов.
    if (this.wordsToday === 0) {
      this._applyNoWordsPenalty();
    }

    // Зарплаты рабочим буквам.
    this._payWages();

    // Содержание пациентов.
    this._payPatientCosts();

    // Сброс дневной статистики.
    this.wordsToday = 0;
  }

  /**
   * Штраф за отсутствие слов за день.
   *
   * @private
   */
  _applyNoWordsPenalty() {
    if (this.infiniteTokens) {
      return;
    }

    const penaltyPercent = CONFIG.ECONOMY.noWordsDailyPenaltyPercent;
    const penalty = Math.floor(this.playerTokens * (penaltyPercent / 100));

    if (penalty <= 0) {
      return;
    }

    const spent = this.forcePlayerSpend(penalty, {
      type: "noWordsPenalty"
    });

    EventBus.emit(EVENTS.ECONOMY.NO_WORDS_PENALTY_APPLIED, {
      penalty: spent,
      percent: penaltyPercent
    });
  }

  /**
   * Выплата зарплат рабочим буквам.
   *
   * За работу на типографии буква получает
   * +1 токен в сутки за каждый уровень типографии.
   *
   * @private
   */
  _payWages() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    const wages = [];
    let totalWage = 0;

    for (const letter of letters) {
      if (!letter || letter.isStar) {
        continue;
      }

      if (!letter.workId) {
        continue;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        continue;
      }

      if (typeof letter.canWork === "function" && !letter.canWork()) {
        continue;
      }

      const building = BuildingRegistry.getBuilding(letter.workId);

      const typographyLevel =
        building && Number.isFinite(building.level)
          ? building.level
          : 1;

      const wage = getDailyWagePerLetter(typographyLevel);

      if (wage > 0) {
        wages.push({ letter, wage, typographyLevel });
        totalWage += wage;
      }
    }

    if (totalWage <= 0) {
      return;
    }

    let canPay = true;

    if (!this.infiniteTokens) {
      canPay = this.playerTokens >= totalWage;
    }

    if (!canPay) {
      EventBus.emit(EVENTS.ECONOMY.INSUFFICIENT_FUNDS, {
        required: totalWage,
        available: this.playerTokens,
        reason: "wages"
      });

      return;
    }

    // Списание общей суммы зарплат.
    if (!this.infiniteTokens) {
      this.playerTokens -= totalWage;
    }

    this._recordTransaction({
      type: "expense",
      amount: totalWage,
      reason: "wages"
    });

    this._emitPlayerTokensChanged(-totalWage, "wages");

    // Начисление зарплаты каждой букве.
    for (const entry of wages) {
      this.addLetterTokens(entry.letter, entry.wage, {
        type: "wage",
        typographyLevel: entry.typographyLevel
      });
    }

    EventBus.emit(EVENTS.ECONOMY.WAGE_PAID, {
      totalWage,
      workersCount: wages.length
    });
  }

  /**
   * Оплата содержания пациентов.
   *
   * За содержание пациента в больнице
   * игрок тратит 1 токен в сутки.
   *
   * @private
   */
  _payPatientCosts() {
    const letters = EntityManager.getEntitiesByCategory(
      ENTITY_CATEGORY.LETTER
    );

    let patientsCount = 0;

    for (const letter of letters) {
      if (!letter) {
        continue;
      }

      if (letter.isStar) {
        continue;
      }

      if (letter.state === LETTER_STATE.PATIENT) {
        patientsCount += 1;
      }
    }

    if (patientsCount <= 0) {
      return;
    }

    const cost = patientsCount * CONFIG.ECONOMY.patientCostPerDay;

    const spent = this.forcePlayerSpend(cost, {
      type: "patientCost",
      patientsCount
    });

    EventBus.emit(EVENTS.ECONOMY.PATIENT_COST_APPLIED, {
      patientsCount,
      cost: spent
    });
  }

  // ==========================================================
  // Семья и дети
  // ==========================================================

  /**
   * Подарок за создание семьи.
   *
   * Игрок дарит 5 токенов.
   *
   * @private
   * @param {object} payload
   */
  _onFamilyCreated(payload) {
    const gift = CONFIG.ECONOMY.familyCreationGift;

    this.forcePlayerSpend(gift, {
      type: "familyGift",
      familyId: payload && payload.familyId
    });

    EventBus.emit(EVENTS.ECONOMY.FAMILY_GIFT_GRANTED, {
      familyId: payload && payload.familyId,
      gift
    });
  }

  /**
   * Подарок за рождение ребёнка.
   *
   * Игрок дарит 3 токена.
   *
   * @private
   * @param {object} payload
   */
  _onChildBorn(payload) {
    const gift = CONFIG.ECONOMY.childBirthGift;

    this.forcePlayerSpend(gift, {
      type: "childGift",
      familyId: payload && payload.familyId,
      childId: payload && payload.childId
    });

    EventBus.emit(EVENTS.ECONOMY.CHILD_GIFT_GRANTED, {
      familyId: payload && payload.familyId,
      childId: payload && payload.childId,
      gift
    });
  }

  // ==========================================================
  // Статистика и интерфейс
  // ==========================================================

  /**
   * Получить сводку ресурсов для верхней панели.
   *
   * @returns {object}
   */
  getResourceSummary() {
    const population = EntityManager.getPopulation();
    const housingLimit = BuildingRegistry.getHousingCapacity();

    return {
      tokens: this.getPlayerTokens(),
      infiniteTokens: this.infiniteTokens,
      population,
      housingLimit,
      wordsToday: this.wordsToday,
      wordsTotal: this.wordsTotal
    };
  }

  /**
   * Получить журнал транзакций.
   *
   * @returns {Array<object>}
   */
  getTransactions() {
    return [...this.transactions];
  }

  /**
   * Краткая информация для сохранения/стартового меню.
   *
   * @returns {object}
   */
  getSaveSummary() {
    return {
      tokens: this.infiniteTokens ? null : this.playerTokens,
      tokensInfinite: this.infiniteTokens,
      wordsTotal: this.wordsTotal,
      wordsToday: this.wordsToday
    };
  }

  // ==========================================================
  // Сохранение и загрузка
  // ==========================================================

  /**
   * Сериализация экономики.
   *
   * @returns {object}
   */
  serialize() {
    return {
      playerTokens: this.playerTokens,
      infiniteTokens: this.infiniteTokens,
      wordsToday: this.wordsToday,
      wordsTotal: this.wordsTotal,
      ownedBuses: this.ownedBuses,
      ownedRiverTrams: this.ownedRiverTrams,
      transactions: this.transactions.slice(0, this.maxTransactions)
    };
  }

  /**
   * Восстановление экономики из сохранения.
   *
   * @param {object} data
   */
  deserialize(data) {
    if (!data) {
      return;
    }

    this.playerTokens = Number.isFinite(data.playerTokens)
      ? data.playerTokens
      : CONFIG.START.tokens;

    this.infiniteTokens = Boolean(data.infiniteTokens);

    this.wordsToday = Number.isFinite(data.wordsToday)
      ? data.wordsToday
      : 0;

    this.wordsTotal = Number.isFinite(data.wordsTotal)
      ? data.wordsTotal
      : 0;

    this.ownedBuses = Number.isFinite(data.ownedBuses)
      ? data.ownedBuses
      : CONFIG.START.busCount;

    this.ownedRiverTrams = Number.isFinite(data.ownedRiverTrams)
      ? data.ownedRiverTrams
      : 0;

    this.transactions = Array.isArray(data.transactions)
      ? data.transactions.slice(0, this.maxTransactions)
      : [];

    this._emitPlayerTokensChanged(0, "load");
  }

  // ==========================================================
  // Внутренние помощники
  // ==========================================================

  /**
   * Обработчик завершения слова из событий.
   *
   * @private
   * @param {object} payload
   */
  _onWordCompleted(payload) {
    this.completeWord(payload);
  }

  /**
   * Записать транзакцию в журнал.
   *
   * @private
   * @param {object} entry
   */
  _recordTransaction(entry) {
    const timeState = TimeManager.getState();

    const record = {
      id: `${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      day: timeState.day,
      time: timeState.timeLabel,
      timestamp: Date.now(),
      type: entry.type || "unknown",
      amount: Math.floor(Number(entry.amount) || 0),
      reason: entry.reason || null,
      entityId: entry.entityId || null
    };

    this.transactions.unshift(record);

    while (this.transactions.length > this.maxTransactions) {
      this.transactions.pop();
    }

    EventBus.emit(EVENTS.ECONOMY.TRANSACTION_RECORDED, record);
  }

  /**
   * Отправить событие изменения токенов игрока.
   *
   * @private
   * @param {number} delta
   * @param {string|object} reason
   */
  _emitPlayerTokensChanged(delta, reason) {
    const payload = {
      tokens: this.getPlayerTokens(),
      finiteTokens: this.playerTokens,
      infinite: this.infiniteTokens,
      delta,
      reason
    };

    EventBus.emit(EVENTS.ECONOMY.TOKENS_CHANGED, payload);
    EventBus.emit(EVENTS.ECONOMY.PLAYER_TOKENS_CHANGED, payload);
  }
}

/**
 * Единый экземпляр экономической системы.
 */
export const EconomySystem = new EconomySystemClass();

export default EconomySystem;