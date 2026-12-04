// ============================================================
// БУКВОГРАД
// Модуль 5: централизованные имена событий
// Файл: js/core/EventNames.js
// ============================================================

/**
 * Все игровые события сгруппированы по доменам.
 *
 * Рекомендуется всегда использовать эти константы вместо строк напрямую:
 *
 * import { EVENTS } from "./core/EventNames.js";
 * EventBus.emit(EVENTS.ECONOMY.TOKENS_CHANGED, { amount: 250 });
 */

const EVENT_NAMES = {
  // ==========================================================
  // Приложение и загрузка
  // ==========================================================

  APP: {
    INIT: "app:init",
    READY: "app:ready",
    ERROR: "app:error",
    LOADING_PROGRESS: "app:loadingProgress",
    BEFORE_UNLOAD: "app:beforeUnload"
  },

  // ==========================================================
  // Сохранения и загрузка города
  // ==========================================================

  SAVE: {
    REQUESTED: "save:requested",
    STARTED: "save:started",
    COMPLETED: "save:completed",
    FAILED: "save:failed",
    LOAD_REQUESTED: "save:loadRequested",
    LOAD_STARTED: "save:loadStarted",
    LOAD_COMPLETED: "save:loadCompleted",
    LOAD_FAILED: "save:loadFailed",
    AUTOSAVE_COMPLETED: "save:autoSaveCompleted"
  },

  // ==========================================================
  // Игра, сброс, стартовое меню, сложности
  // ==========================================================

  GAME: {
    STARTED: "game:started",
    RESET_REQUESTED: "game:resetRequested",
    RESET_COMPLETED: "game:resetCompleted",
    NEW_CITY_FOUNDED: "game:newCityFounded",
    CITY_RESTORED: "game:cityRestored",
    DIFFICULTY_SELECTED: "game:difficultySelected",
    SANDBOX_MODE_ENABLED: "game:sandboxModeEnabled",
    HARDCORE_MODE_ENABLED: "game:hardcoreModeEnabled"
  },

  // ==========================================================
  // Время, пауза, скорость симуляции
  // ==========================================================

  TIME: {
    TICK: "time:tick",
    HOUR_CHANGED: "time:hourChanged",
    DAY_CHANGED: "time:dayChanged",
    PHASE_CHANGED: "time:phaseChanged",
    MORNING_STARTED: "time:morningStarted",
    DAY_STARTED: "time:dayStarted",
    EVENING_STARTED: "time:eveningStarted",
    NIGHT_STARTED: "time:nightStarted",
    GAME_PAUSED: "time:gamePaused",
    GAME_RESUMED: "time:gameResumed",
    SPEED_CHANGED: "time:speedChanged"
  },

  // ==========================================================
  // Мир, погода, облака, солнце, река
  // ==========================================================

  WORLD: {
    TICK: "world:tick",
    GENERATED: "world:generated",
    WEATHER_CHANGED: "world:weatherChanged",
    CLEAR_WEATHER_STARTED: "world:clearWeatherStarted",
    RAIN_STARTED: "world:rainStarted",
    RAIN_STOPPED: "world:rainStopped",
    CLOUD_SPAWNED: "world:cloudSpawned",
    CLOUD_REMOVED: "world:cloudRemoved",
    CLOUD_SHADOW_UPDATED: "world:cloudShadowUpdated",
    SUN_POSITION_CHANGED: "world:sunPositionChanged",
    MOON_VISIBLE: "world:moonVisible",
    STARS_VISIBLE: "world:starsVisible",
    RIVER_GENERATED: "world:riverGenerated",
    RABBIT_SPAWNED: "world:rabbitSpawned"
  },

  // ==========================================================
  // Карта, тайлы, ландшафт
  // ==========================================================

  MAP: {
    TILE_CHANGED: "map:tileChanged",
    TILE_BLOCKED: "map:tileBlocked",
    TILE_FREED: "map:tileFreed",
    TERRAIN_CHANGED: "map:terrainChanged",
    GRASS_PLACED: "map:grassPlaced",
    WATER_PLACED: "map:waterPlaced",
    FIR_PLACED: "map:firPlaced",
    FIR_REMOVED: "map:firRemoved",
    CELL_OCCUPIED: "map:cellOccupied",
    CELL_RELEASED: "map:cellReleased",
    CELL_FREED: "map:cellFreed",
    ROAD_NETWORK_CHANGED: "map:roadNetworkChanged",
    SIDEWALK_NETWORK_CHANGED: "map:sidewalkNetworkChanged",
    WATER_NETWORK_CHANGED: "map:waterNetworkChanged"
  },

  // ==========================================================
  // Строительство и снос
  // ==========================================================

  BUILD: {
    MODE_ENTERED: "build:modeEntered",
    MODE_EXITED: "build:modeExited",
    CATEGORY_SELECTED: "build:categorySelected",
    ITEM_SELECTED: "build:itemSelected",
    ITEM_DESELECTED: "build:itemDeselected",
    GHOST_UPDATED: "build:ghostUpdated",
    PLACEMENT_VALID: "build:placementValid",
    PLACEMENT_INVALID: "build:placementInvalid",
    PLACEMENT_WARNING: "build:placementWarning",
    OBJECT_PLACED: "build:objectPlaced",
    OBJECT_FAILED: "build:objectFailed",
    OBJECT_DEMOLISHED: "build:objectDemolished",
    BUILDING_ROTATED: "build:buildingRotated",
    ENTRANCE_WARNING: "build:entranceWarning",
    GARAGE_WARNING: "build:garageWarning"
  },

  // ==========================================================
  // Буквы: общие события
  // ==========================================================

  LETTER: {
    SPAWNED: "letter:spawned",
    BORN: "letter:born",
    DIED: "letter:died",
    TRANSFORMED_TO_STAR: "letter:transformedToStar",

    STATE_CHANGED: "letter:stateChanged",
    GOAL_CHANGED: "letter:goalChanged",
    POSITION_CHANGED: "letter:positionChanged",
    ARRIVED_AT_TARGET: "letter:arrivedAtTarget",

    AGE_CHANGED: "letter:ageChanged",
    AGE_STAGE_CHANGED: "letter:ageStageChanged",

    TRAITS_ASSIGNED: "letter:traitsAssigned",

    MOOD_CHANGED: "letter:moodChanged",
    MOOD_BONUS_ADDED: "letter:moodBonusAdded",
    MOOD_BONUS_EXPIRED: "letter:moodBonusExpired",

    TOKENS_CHANGED: "letter:tokensChanged",

    HOME_ASSIGNED: "letter:homeAssigned",
    HOME_CHANGED: "letter:homeChanged",
    HOME_LEFT: "letter:homeLeft",

    JOB_ASSIGNED: "letter:jobAssigned",
    JOB_CHANGED: "letter:jobChanged",
    JOB_LOST: "letter:jobLost",
    WORK_STARTED: "letter:workStarted",
    WORK_FINISHED: "letter:workFinished",
    LATE_FOR_WORK: "letter:lateForWork",

    SCHOOL_ASSIGNED: "letter:schoolAssigned",
    KINDERGARTEN_ASSIGNED: "letter:kindergartenAssigned",

    SHOPPING_STARTED: "letter:shoppingStarted",
    SHOPPING_FINISHED: "letter:shoppingFinished",

    LEISURE_STARTED: "letter:leisureStarted",
    PARK_VISITED: "letter:parkVisited",
    FOUNTAIN_VISITED: "letter:fountainVisited",
    STATUE_VISITED: "letter:statueVisited",

    CAR_PURCHASED: "letter:carPurchased",
    CAR_ENTERED: "letter:carEntered",
    CAR_LEFT: "letter:carLeft",
    CAR_PARKED: "letter:carParked",

    JAYWALKED: "letter:jaywalked",
    SWAM: "letter:swam",

    RABBIT_MET: "letter:rabbitMet",
    LAUGHED: "letter:laughed",

    SICK: "letter:sick",
    IN_ACCIDENT: "letter:inAccident",
    HOSPITALIZED: "letter:hospitalized",
    RECOVERED: "letter:recovered",

    FAMILY_JOINED: "letter:familyJoined",
    FAMILY_LEFT: "letter:familyLeft"
  },

  // ==========================================================
  // Семьи, ЗАГС, дети, жильё
  // ==========================================================

  FAMILY: {
    CREATED: "family:created",
    REJECTED: "family:rejected",
    REGISTERED_IN_ZAGS: "family:registeredInZags",
    MOVED_TOGETHER: "family:movedTogether",
    BUDGET_CHANGED: "family:budgetChanged",

    HOUSING_RESERVED: "family:housingReserved",
    HOUSING_RELEASED: "family:housingReleased",
    HOUSING_NOT_ENOUGH: "family:housingNotEnough",

    CHILD_BORN: "family:childBorn",
    CHILD_GREW_UP: "letter:childGrewUp",
    CHILD_LEFT_FAMILY: "family:childLeftFamily",

    INHERITANCE_TRANSFERRED: "family:inheritanceTransferred"
  },

  // ==========================================================
  // Здания
  // ==========================================================

  BUILDING: {
    PLACED: "building:placed",
    SELECTED: "building:selected",
    OPENED: "building:opened",
    CLOSED: "building:closed",

    STATE_CHANGED: "building:stateChanged",
    DAMAGED: "building:damaged",
    DESTROYED: "building:destroyed",
    REPAIRED: "building:repaired",
    DEMOLISHED: "building:demolished",

    DOOR_USED: "building:doorUsed",
    GARAGE_USED: "building:garageUsed",

    WINDOW_STATE_CHANGED: "building:windowStateChanged",
    WINDOWS_GLOW_STARTED: "building:windowsGlowStarted",
    WINDOWS_GLOW_STOPPED: "building:windowsGlowStopped"
  },

  // ==========================================================
  // Типографии и печатные станки
  // ==========================================================

  TYPOGRAPHY: {
    PLACED: "typography:placed",
    LEVEL_CHANGED: "typography:levelChanged",
    STATION_ADDED: "typography:stationAdded",
    STATION_REMOVED: "typography:stationRemoved",
    STATION_ASSIGNED: "typography:stationAssigned",
    STATION_FREED: "typography:stationFreed",
    STATION_OCCUPIED: "typography:stationOccupied",
    PRINT_STARTED: "typography:printStarted",
    PRINT_PROGRESS: "typography:printProgress",
    PRINT_COMPLETED: "typography:printCompleted",
    PRINT_FAILED: "typography:printFailed",
    IDLE_STARTED: "typography:idleStarted"
  },

  // ==========================================================
  // Заказы дня и слова
  // ==========================================================

  ORDERS: {
    GENERATED: "orders:generated",
    ACCEPTED: "orders:accepted",
    REJECTED: "orders:rejected",
    COMPLETED: "orders:completed",
    FAILED: "orders:failed",
    REROLLED: "orders:rerolled",
    AUTO_MODE_TOGGLED: "orders:autoModeToggled",
    AUTO_MODE_STARTED: "orders:autoModeStarted",
    AUTO_MODE_COMPLETED: "orders:autoModeCompleted"
  },

  WORD: {
    STARTED: "word:started",
    COMPLETED: "word:completed",
    FAILED: "word:failed",
    WORD_OF_DAY_COMPLETED: "word:wordOfDayCompleted",
    REWARD_GRANTED: "word:rewardGranted",
    ADDED_TO_CITY_DICTIONARY: "word:addedToCityDictionary"
  },

  // ==========================================================
  // Экономика и токены
  // ==========================================================

  ECONOMY: {
    TOKENS_CHANGED: "economy:tokensChanged",
    PLAYER_TOKENS_CHANGED: "economy:playerTokensChanged",
    LETTER_TOKENS_CHANGED: "economy:letterTokensChanged",
    FAMILY_TOKENS_CHANGED: "economy:familyTokensChanged",

    TRANSACTION_RECORDED: "economy:transactionRecorded",

    WORD_REWARD_RECEIVED: "economy:wordRewardReceived",
    AUTO_MODE_INCOME_RECEIVED: "economy:autoModeIncomeReceived",

    WAGE_PAID: "economy:wagePaid",
    NO_WORDS_PENALTY_APPLIED: "economy:noWordsPenaltyApplied",

    PURCHASE_MADE: "economy:purchaseMade",
    GOODS_PURCHASED: "economy:goodsPurchased",
    TICKET_PURCHASED: "economy:ticketPurchased",
    CAR_PURCHASED: "economy:carPurchased",
    HOUSING_PURCHASED: "economy:housingPurchased",

    BUILDING_PURCHASED: "economy:buildingPurchased",
    TRANSPORT_PURCHASED: "economy:transportPurchased",
    TRANSPORT_SOLD: "economy:transportSold",

    FAMILY_GIFT_GRANTED: "economy:familyGiftGranted",
    CHILD_GIFT_GRANTED: "economy:childGiftGranted",

    PATIENT_COST_APPLIED: "economy:patientCostApplied",
    INSUFFICIENT_FUNDS: "economy:insufficientFunds"
  },

  // ==========================================================
  // Транспорт: дороги, движение, остановки
  // ==========================================================

  TRANSPORT: {
    VEHICLE_SPAWNED: "transport:vehicleSpawned",
    VEHICLE_REMOVED: "transport:vehicleRemoved",
    VEHICLE_SELECTED: "transport:vehicleSelected",

    VEHICLE_MOVED: "transport:vehicleMoved",
    VEHICLE_TURNED: "transport:vehicleTurned",
    VEHICLE_STOPPED: "transport:vehicleStopped",
    VEHICLE_WAITING: "transport:vehicleWaiting",

    VEHICLE_BLOCKED: "transport:vehicleBlocked",
    VEHICLE_UNBLOCKED: "transport:vehicleUnblocked",

    BUS_PURCHASED: "transport:busPurchased",
    RIVER_TRAM_PURCHASED: "transport:riverTramPurchased",
    CAR_SPAWNED: "transport:carSpawned",
    AMBULANCE_SPAWNED: "transport:ambulanceSpawned",

    STOP_ARRIVED: "transport:stopArrived",
    STOP_LEFT: "transport:stopLeft",
    BOARDING_STARTED: "transport:boardingStarted",
    BOARDING_FINISHED: "transport:boardingFinished",

    PASSENGER_BOARDED: "transport:passengerBoarded",
    PASSENGER_EXITED: "transport:passengerExited",

    DOCK_ARRIVED: "transport:dockArrived",
    DOCK_LEFT: "transport:dockLeft",

    TRAFFIC_LIGHT_CHANGED: "transport:trafficLightChanged",
    INTERSECTION_CLEARED: "transport:intersectionCleared",

    ACCIDENT_OCCURRED: "transport:accidentOccurred",
    ACCIDENT_RESOLVED: "transport:accidentResolved",

    SPEED_LIMIT_CHANGED: "transport:speedLimitChanged",
    STREET_LAMP_EFFECT_APPLIED: "transport:streetLampEffectApplied"
  },

  // ==========================================================
  // Маршруты транспорта
  // ==========================================================

  ROUTE: {
    CREATED: "route:created",
    REMOVED: "route:removed",
    SELECTED: "route:selected",
    UPDATED: "route:updated",

    STOP_ADDED: "route:stopAdded",
    STOP_REMOVED: "route:stopRemoved",
    STOP_ORDER_CHANGED: "route:stopOrderChanged",

    LOOP_COMPLETED: "route:loopCompleted",

    SUSPENDED: "route:suspended",
    RESUMED: "route:resumed",

    STOP_DAMAGED: "route:stopDamaged",
    STOP_REPAIRED: "route:stopRepaired",
    STOP_RETURNED_TO_ROUTES: "route:stopReturnedToRoutes"
  },

  // ==========================================================
  // Здоровье, скорая помощь, больница
  // ==========================================================

  HEALTH: {
    SICK_LETTER_FOUND: "health:sickLetterFound",
    ACCIDENT_VICTIM_FOUND: "health:accidentVictimFound",

    AMBULANCE_CALLED: "health:ambulanceCalled",
    AMBULANCE_ARRIVED: "health:ambulanceArrived",
    PATIENT_DELIVERED: "health:patientDelivered",

    PATIENT_ADMITTED: "health:patientAdmitted",
    PATIENT_TREATED: "health:patientTreated",
    PATIENT_RELEASED: "health:patientReleased",

    HOSPITAL_OVERLOADED: "health:hospitalOverloaded"
  },

  // ==========================================================
  // Катастрофы
  // ==========================================================

  DISASTER: {
    STARTED: "disaster:started",
    ENDED: "disaster:ended",

    FIRE_STARTED: "disaster:fireStarted",
    FIRE_EXTINGUISHED: "disaster:fireExtinguished",

    EPIDEMIC_STARTED: "disaster:epidemicStarted",
    EPIDEMIC_ENDED: "disaster:epidemicEnded",

    METEOR_WARNING: "disaster:meteorWarning",
    METEOR_IMPACT: "disaster:meteorImpact",

    AREA_DESTROYED: "disaster:areaDestroyed",
    BUILDING_DAMAGED: "disaster:buildingDamaged",
    ROAD_DAMAGED: "disaster:roadDamaged",
    STOP_DAMAGED: "disaster:stopDamaged",

    REPAIR_STARTED: "disaster:repairStarted",
    REPAIR_COMPLETED: "disaster:repairCompleted"
  },

  // ==========================================================
  // Пользовательский интерфейс
  // ==========================================================

  UI: {
    PANEL_OPENED: "ui:panelOpened",
    PANEL_CLOSED: "ui:panelClosed",
    PANEL_TOGGLED: "ui:panelToggled",

    TOP_PANEL_UPDATED: "ui:topPanelUpdated",
    RESOURCE_PANEL_UPDATED: "ui:resourcePanelUpdated",
    TIME_PANEL_UPDATED: "ui:timePanelUpdated",

    BUILD_PANEL_OPENED: "ui:buildPanelOpened",
    BUILD_PANEL_CLOSED: "ui:buildPanelClosed",

    INFO_PANEL_OPENED: "ui:infoPanelOpened",
    INFO_PANEL_CLOSED: "ui:infoPanelClosed",
    INFO_PANEL_UPDATED: "ui:infoPanelUpdated",

    WORD_PANEL_UPDATED: "ui:wordPanelUpdated",

    NEWSPAPER_PANEL_OPENED: "ui:newspaperPanelOpened",
    NEWSPAPER_PANEL_CLOSED: "ui:newspaperPanelClosed",
    NEWSPAPER_UPDATED: "ui:newspaperUpdated",

    COMPASS_UPDATED: "ui:compassUpdated",

    SELECTION_CHANGED: "ui:selectionChanged",
    OBJECT_SELECTED: "ui:objectSelected",
    OBJECT_DESELECTED: "ui:objectDeselected",

    TOOLTIP_SHOWN: "ui:tooltipShown",
    TOOLTIP_HIDDEN: "ui:tooltipHidden",

    MODAL_OPENED: "ui:modalOpened",
    MODAL_CLOSED: "ui:modalClosed",

    NOTIFICATION_ADDED: "ui:notificationAdded",
    ERROR_MESSAGE_SHOWN: "ui:errorMessageShown",

    SETTINGS_OPENED: "ui:settingsOpened",
    SETTINGS_CLOSED: "ui:settingsClosed",
    SETTINGS_CHANGED: "ui:settingsChanged",

    SOUND_TOGGLE_CHANGED: "ui:soundToggleChanged",

    RESET_CONFIRMATION_OPENED: "ui:resetConfirmationOpened",
    RESET_CONFIRMED: "ui:resetConfirmed",
    RESET_CANCELLED: "ui:resetCancelled"
  },

  // ==========================================================
  // Камера, слежение, вид от первого лица
  // ==========================================================

  CAMERA: {
    MODE_CHANGED: "camera:modeChanged",
    PAN_STARTED: "camera:panStarted",
    PAN_STOPPED: "camera:panStopped",
    ZOOM_CHANGED: "camera:zoomChanged",
    ROTATED: "camera:rotated",
    ORBIT_STARTED: "camera:orbitStarted",
    ORBIT_STOPPED: "camera:orbitStopped",

    FOLLOW_STARTED: "camera:followStarted",
    FOLLOW_STOPPED: "camera:followStopped",

    FIRST_PERSON_STARTED: "camera:firstPersonStarted",
    FIRST_PERSON_STOPPED: "camera:firstPersonStopped"
  },

  // ==========================================================
  // Стартовый экран
  // ==========================================================

  START_MENU: {
    OPENED: "startMenu:opened",
    CLOSED: "startMenu:closed",
    PROGRESS_UPDATED: "startMenu:progressUpdated",
    FOUND_CITY_CLICKED: "startMenu:foundCityClicked",
    RESTORE_CITY_CLICKED: "startMenu:restoreCityClicked",
    DIFFICULTY_CHANGED: "startMenu:difficultyChanged"
  },

  // ==========================================================
  // Вестник Буквограда и нарратор
  // ==========================================================

  NARRATOR: {
    MESSAGE_ADDED: "narrator:messageAdded",
    NEWS_ADDED: "narrator:newsAdded",
    TUTORIAL_SHOWN: "narrator:tutorialShown",
    STORY_INSERT_SHOWN: "narrator:storyInsertShown",

    CITY_AWAKENING: "narrator:cityAwakening",
    MARRIAGE_NEWS: "narrator:marriageNews",
    CHILD_BIRTH_NEWS: "narrator:childBirthNews",
    ACCIDENT_NEWS: "narrator:accidentNews",
    RABBIT_MEETING_NEWS: "narrator:rabbitMeetingNews",
    SWIMMING_NEWS: "narrator:swimmingNews",
    DISASTER_NEWS: "narrator:disasterNews"
  },

  // ==========================================================
  // Словарь города
  // ==========================================================

  DICTIONARY: {
    WORD_ADDED: "dictionary:wordAdded",
    WORD_REPEATED: "dictionary:wordRepeated",
    STATISTICS_UPDATED: "dictionary:statisticsUpdated",
    PANEL_OPENED: "dictionary:panelOpened",
    PANEL_CLOSED: "dictionary:panelClosed"
  },

  // ==========================================================
  // Звук
  // ==========================================================

  AUDIO: {
    ENABLED: "audio:enabled",
    DISABLED: "audio:disabled",
    VOLUME_CHANGED: "audio:volumeChanged",
    SOUND_PLAYED: "audio:soundPlayed",
    MUSIC_TRACK_CHANGED: "audio:musicTrackChanged"
  },

  // ==========================================================
  // Отладка
  // ==========================================================

  DEBUG: {
    LOG: "debug:log",
    WARNING: "debug:warning",
    ERROR: "debug:error",
    PANEL_TOGGLED: "debug:panelToggled",
    CHEAT_USED: "debug:cheatUsed",
    PERFORMANCE_REPORT: "debug:performanceReport"
  }
};

/**
 * Глубокая заморозка объекта.
 * Защищает конфигурацию событий от случайных изменений.
 *
 * @param {object} obj
 * @returns {object}
 */
function deepFreeze(obj) {
  Object.getOwnPropertyNames(obj).forEach((name) => {
    const value = obj[name];

    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  });

  return Object.freeze(obj);
}

/**
 * Плоский список всех событий.
 *
 * Пример:
 * EVENTS.LETTER.MOOD_CHANGED === "letter:moodChanged"
 */
export const EVENTS = deepFreeze(EVENT_NAMES);

/**
 * Плоский словарь всех событий вида:
 * {
 *   "APP_INIT": "app:init",
 *   "LETTER_BORN": "letter:born",
 *   ...
 * }
 *
 * Может быть полезен для отладки и автоматической проверки.
 */
export const FLAT_EVENTS = Object.freeze(
  Object.entries(EVENT_NAMES).reduce((acc, [groupName, group]) => {
    Object.entries(group).forEach(([eventName, eventPath]) => {
      acc[`${groupName}_${eventName}`] = eventPath;
    });

    return acc;
  }, {})
);

export default EVENTS;