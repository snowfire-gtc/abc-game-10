// ============================================================
// БУКВОГРАД
// Модуль 3: конфигурация игры
// Файл: js/config.js
// ============================================================

// ============================================================
// 1. Общие настройки
// ============================================================

export const CONFIG = {
  // Версия стартового меню по дизайн-документу
  VERSION: "10.0",

  // Ключ локального сохранения
  SAVE_KEY: "bukvograd_save_v10",

  // Отладочный режим
  DEBUG: false,

  // Основной холст
  CANVAS_ID: "gameCanvas",

  // Идентификаторы UI-контейнеров из index.html
  UI_IDS: {
    app: "app",
    loadingScreen: "loadingScreen",
    loadingText: "loadingText",
    loadingFill: "loadingFill",
    loadingError: "loadingError",
    uiRoot: "uiRoot",
    topPanel: "topPanel",
    buildPanel: "buildPanel",
    newspaperPanel: "newspaperPanel",
    compassPanel: "compassPanel",
    wordPanel: "wordPanel",
    infoPanel: "infoPanel",
    modalRoot: "modalRoot",
    tooltipRoot: "tooltipRoot"
  },

  // Цвета интерфейса по дизайн-документу
  COLORS: {
    // Активный/выделенный объект
    activeBg: "#ffd34d",
    activeFg: "#000000",

    // Неактивный объект
    inactiveBg: "#080c20",
    inactiveBgRgba: "rgba(8, 12, 32, 0.92)",
    inactiveFg: "#ffffff",

    // Кайма панелей чуть светлее фона неактивного объекта
    panelBorder: "#2c3a66",
    panelBorderLight: "#3d4f88",

    // Служебные цвета
    danger: "#ff6d6d",
    success: "#7dff9b",
    warning: "#ffd34d",
    muted: "#aab4d8",

    // Печатные станки
    printStationFree: "#ffd34d",
    printStationOccupied: "#39d353",

    // Повреждённые здания
    damagedBuilding: "#000000"
  },

  // ==========================================================
  // 2. Карта и мир
  // ==========================================================

  MAP: {
    width: 128,
    height: 128,

    // Размер одной клетки в условных 3D-единицах
    tileSize: 1,

    // Клетки одного типа рисуются без изменения яркости/тона.
    // Разграничение только еле заметной сеткой.
    sameTileBrightness: true,
    subtleGridLines: true,
    gridLineColor: "rgba(255,255,255,0.05)"
  },

  WORLD: {
    // Вокруг города протекает изгибающаяся река шириной 3 клетки
    riverWidth: 3,

    // Ели на свободных клетках травы
    firDensity: 0.02,

    // Кролики
    rabbitsCount: 5
  },

  RABBITS: {
    count: 5,

    // Не заходят на клетки воды и клетки зданий
    avoidWater: true,
    avoidBuildings: true,

    // Можно по дороге и мостам
    canUseRoads: true,
    canUseBridges: true,

    // Бонус настроения, если буква встретила кролика
    // на расстоянии не более 3 клеток
    moodBonusRadius: 3,
    moodBonus: 1
  },

  // ==========================================================
  // 3. Время суток
  // ==========================================================

  TIME: {
    // 1 игровой день в реальных секундах при скорости 1×
    realSecondsPerGameDay: 600,

    // Доступные скорости симуляции
    speeds: [0, 1, 2, 4],

    // Фазы суток
    phases: {
      morning: {
        id: "morning",
        label: "Утро",
        icon: "🌅",
        startHour: 6,
        endHour: 10
      },
      day: {
        id: "day",
        label: "День",
        icon: "☀",
        startHour: 10,
        endHour: 17
      },
      evening: {
        id: "evening",
        label: "Вечер",
        icon: "🌇",
        startHour: 17,
        endHour: 21
      },
      night: {
        id: "night",
        label: "Ночь",
        icon: "🌙",
        startHour: 21,
        endHour: 6
      }
    },

    // Поведение букв по времени суток:
    // утром буквы отправляются на работу,
    // днём работают,
    // вечером отправляются за покупками,
    // ночью отдыхают.
    behaviorByPhase: {
      morning: "goToWorkOrStudy",
      day: "workOrStudy",
      evening: "shoppingOrLeisure",
      night: "restAtHome"
    }
  },

  // ==========================================================
  // 4. Солнце и тени
  // ==========================================================

  SUN: {
    // Солнце встаёт на востоке, проходит через юг, садится на западе
    riseDirection: "east",
    noonDirection: "south",
    setDirection: "west",

    // Максимальная длина теней не более 6 клеток
    maxShadowLengthCells: 6
  },

  // ==========================================================
  // 5. Погода, облака и дождь
  // ==========================================================

  WEATHER: {
    // Облака отрисовываются только как мягкие тёмные тени
    drawCloudMeshes: false,
    drawCloudShadows: true,
    cloudShadowOpacity: 0.28,

    maxClouds: 14,
    cloudMinSize: 3,
    cloudMaxSize: 10,

    // Дождь снижает скорость движения и настроение
    rainEnabled: true,
    rainSpeedMultiplier: 0.75,
    rainMoodPenaltyEnabled: true,

    // Ясная погода даёт бонус настроения, если нет дождя
    clearWeatherMoodBonus: 1,

    // Базовые вероятности
    rainChancePerDay: 0.25,
    stormChance: 0.02
  },
  
  // ==========================================================
  // 5а. Птицы
  // ==========================================================
  
  BIRDS: {
    maxSmall: 6,
    smallSpawnInterval: 7,
    flockChance: 0.004,
    flockSizeMin: 5,
    flockSizeMax: 9,
    duckInterval: 30,
    duckChance: 0.4,
    duckFlockSizeMin: 3,
    duckFlockSizeMax: 6
  },

  // ==========================================================
  // 6. Буквы: возраст, жизнь, смерть
  // ==========================================================

  LETTERS: {
    // Минимальное и максимальное количество букв на карте
    // для стартовой позиции
    startCount: 7,

    // Возрастные стадии
    ageStages: {
      newbornDays: 1,
      kindergartenDays: 5,
      schoolDays: 10,

      // После школы выходит из семьи и может работать
      adultWorkMinDays: 44,
      adultWorkMaxDays: 64
    },

    // При выходе из семьи буква получает:
    // - 1 автомобиль, если у каждого живого родителя уже есть автомобиль;
    // - 1 клетку жилплощади;
    // - равную долю токенов семьи.
    leaveFamilyRules: {
      carIfAllParentsHaveCar: true,
      housingCell: 1,
      equalFamilyBudgetShare: true
    },

    // Смерть буквы:
    // буквы не умирают, а превращаются в звёздочки
    // и отправляются на небеса.
    death: {
      transformIntoStar: true,
      transferAssetsToFamily: true
    }
  },

  // ==========================================================
  // 7. Настроение букв
  // ==========================================================

  MOOD: {
    min: 0,
    max: 10,

    effects: {
      // Купленные товары: +1 бонус, действует 1 сутки
      goods: {
        bonus: 1,
        durationDays: 1
      },

      // Посещённый парк: +1 бонус, действует 3 суток
      park: {
        bonus: 1,
        durationDays: 3
      },

      // Семья: +1 постоянный бонус
      family: {
        bonus: 1,
        permanent: true
      },

      // Дети: +1 постоянный бонус за каждого ребёнка
      child: {
        bonusPerChild: 1,
        permanent: true
      },

      // Наличие автомобиля: +1 постоянный бонус
      car: {
        bonus: 1,
        permanent: true
      },

      // Ясная погода: +1 если нет дождя
      clearWeather: {
        bonus: 1,
        condition: "noRain"
      },

      // Морская прогулка: +1 бонус, действует 1 сутки,
      // если буква пользовалась речным трамваем
      riverTramRide: {
        bonus: 1,
        durationDays: 1
      },

      // Кролик: +1 бонус, если буква встретила кролика
      // на расстоянии не более 3 клеток
      rabbit: {
        bonus: 1,
        radius: 3
      },

      // Смех: игрок нажимает на смайлик в досье буквы:
      // +1 бонус в течение следующих 6 часов
      laugh: {
        bonus: 1,
        durationHours: 6
      }
    }
  },

  // ==========================================================
  // 8. Характеры букв
  // ==========================================================

  // У каждой буквы при рождении задаются случайные черты характера.
  // Черты могут быть, а могут и не быть.
  TRAITS: [
    {
      id: "calm_temperamental",
      positive: {
        id: "calm",
        label: "Спокойная",
        description:
          "Ходит на одну и ту же работу, не стремится ходить на типографию более высокого уровня."
      },
      negative: {
        id: "temperamental",
        label: "Темпераментная",
        description:
          "Часто меняет место работы и место жилья, покупает жильё в разных концах города."
      }
    },
    {
      id: "decent_criminal",
      positive: {
        id: "decent",
        label: "Приличная",
        description:
          "Всегда переходит дорогу строго по правилам, не переплывает воду."
      },
      negative: {
        id: "criminal",
        label: "Преступная",
        description:
          "Часто перебегает через дорогу вне пешеходных переходов."
      }
    },
    {
      id: "family_lone",
      positive: {
        id: "family",
        label: "Семейная",
        description: "Быстро создаёт семью."
      },
      negative: {
        id: "lone",
        label: "Одинокая",
        description: "Редко создаёт семьи."
      }
    },
    {
      id: "hardworking_lazy",
      positive: {
        id: "hardworking",
        label: "Работящая",
        description: "Бежит с утра на работу."
      },
      negative: {
        id: "lazy",
        label: "Ленивая",
        description:
          "Любит посидеть в парке не только вечером, но и утром, и даже днём."
      }
    },
    {
      id: "punctual_sloppy",
      positive: {
        id: "punctual",
        label: "Пунктуальная",
        description: "Бежит с утра на работу вовремя."
      },
      negative: {
        id: "sloppy",
        label: "Раздолбайская",
        description: "Частенько опаздывает."
      }
    },
    {
      id: "genius_dull",
      positive: {
        id: "genius",
        label: "Гениальная",
        description: "Быстро покупает автомобиль."
      },
      negative: {
        id: "dull",
        label: "Глупая",
        description: "Ходит кругами."
      }
    },
    {
      id: "greedy_generous",
      positive: {
        id: "greedy",
        label: "Алчная",
        description:
          "Часто копит токены и ничего не покупает, первой занимает места на типографии высокого уровня."
      },
      negative: {
        id: "generous",
        label: "Щедрая",
        description:
          "Часто покупает товары, обычно покупает в два раза больше."
      }
    }
  ],

  // ==========================================================
  // 9. Семьи, ЗАГС, дети
  // ==========================================================

  FAMILIES: {
    // Если холостая буква на прогулке встречает холостую пару
    // (другая буква некоторого слога), то с вероятностью 5%,
    // при условии свободной жилплощади, они могут пойти в ЗАГС.
    meetingChance: 0.05,

    // ЗАГС разрешает брак только буквам, образующим слоги
    zagsOnlySyllables: true,

    // Место для переезжающей буквы резервируется
    reserveHousingOnRegistration: true,

    // Если на момент регистрации места нет - отказ
    denyIfNoHousing: true,

    // Рождение детей: раз в 7-37 суток
    childIntervalMinDays: 7,
    childIntervalMaxDays: 37,

    // Подарки игрока
    familyCreationGift: 5,
    childBirthGift: 3
  },

  // ==========================================================
  // 10. Болезни, травмы, больница
  // ==========================================================

  HEALTH: {
    sickHospitalDays: 2,
    accidentHospitalDays: 7,

    // Пациент содержится в больнице и не функционирует
    patientInactive: true,

    // Стоимость содержания пациента для игрока
    patientCostPerDay: 1,

    ambulanceEnabled: true
  },

  // ==========================================================
  // 11. Катастрофы
  // ==========================================================

  DISASTERS: {
    enabled: true,

    // Очень редко
    baseChancePerDay: 0.005,

    types: {
      fire: {
        id: "fire",
        label: "Пожар",
        description: "Сгорает здание."
      },
      epidemic: {
        id: "epidemic",
        label: "Эпидемия",
        description: "Много больных."
      },
      meteor: {
        id: "meteor",
        label: "Падение метеорита",
        description: "Уничтожает область в радиусе 6 клеток.",
        radius: 6
      }
    },

    // Пострадавшие здания рисуются чёрным
    damagedColor: "#000000",

    // При восстановлении остановки она возвращается во все маршруты,
    // в которых она была до происшествия
    repairRestoresRoutes: true
  },

  // ==========================================================
  // 12. Дорожная система
  // ==========================================================

  ROAD: {
    // Дорога: цена 8 токенов, размер 2×1.
    // 1 клетка - 1 полоса.
    // Между полосами - пунктирная линия разметки.
    price: 8,
    size: [2, 1],
    laneCount: 2,
    dashedMarking: true,

    // На перекрёстках разметка отсутствует
    noMarkingAtIntersections: true,

    // Две единицы транспорта не могут находиться в одной клетке
    vehiclesCannotShareCell: true,

    // Если транспорт впереди мешает, задний ждёт,
    // пока передний не отъедет минимум на 2 клетки
    // или не повернёт в тупике или на перекрёстке.
    waitAheadMinCells: 2
  },

  SIDEWALK: {
    // Тротуар: цена 4 токена, размер 1×1
    price: 4,
    size: [1, 1],
    pedestrianOnly: true
  },

  // ==========================================================
  // 13. Здания и строительные объекты
  // ==========================================================

  BUILDINGS: {
    // Дверь каждого здания должна быть соединена с тротуаром,
    // а гараж - с асфальтовой дорогой.
    // При генерации карты это обязательно.
    // При строительстве игроком - только предупреждение.
    entranceRules: {
      doorRequiresSidewalk: true,
      garageRequiresRoad: true,
      enforceOnWorldGeneration: true,
      warnOnlyOnPlayerBuild: true
    },

    sidewalk: {
      id: "sidewalk",
      label: "Тротуар",
      price: 4,
      size: [1, 1],
      category: "road"
    },

    road: {
      id: "road",
      label: "Дорога",
      price: 8,
      size: [2, 1],
      category: "road"
    },

    pedestrianBridge: {
      id: "pedestrianBridge",
      label: "Пешеходный мост",
      price: 50,
      size: [1, 1],
      category: "road",
      onlyForPedestrians: true,
      buildsOverWater: true
    },

    roadBridge: {
      id: "roadBridge",
      label: "Дорожный мост",
      price: 50,
      size: [2, 1],
      category: "road",
      forGroundTransport: true,
      buildsOverWater: true,

      // Примечание:
      // В дизайн-документе есть также упоминание автомобильного моста 2×1.
      // Для совместимости можно считать, что полноценный двухполосный
      // автомобильный мост состоит из двух смежных клеток 2×1.
      fullCarBridgeSize: [2, 1]
    },

    crosswalk: {
      id: "crosswalk",
      label: "Пешеходный переход",
      price: 20,
      size: [1, 1],
      category: "road",
      demolishedWithRoad: true,
      builtOnlyAcrossRoad: true,
      vehicleMustYield: true
    },

    trafficLight: {
      id: "trafficLight",
      label: "Светофор",
      price: 40,
      category: "road",
      placement: "intersectionCorners",
      demolishedWithRoad: true,

      // При отсутствии светофора машины проезжают перекрёсток
      // по одной в случайном порядке.
      // Пока машина не проехала перекрёсток - остальные машины стоят.
      noLightMode: "oneByOneRandom"
    },

    streetLamp: {
      id: "streetLamp",
      label: "Уличный фонарь",
      price: 300,
      size: [1, 1],
      category: "road",
      buildOnlyOnSidewalk: true,
      demolishedWithSidewalk: true,
      speedBoostRadius: 3,
      speedBoostMultiplier: 1.2
    },

    parking: {
      id: "parking",
      label: "Парковка",
      price: 100,
      size: [1, 3],
      category: "road",
      carParking: true
    },

    house: {
      id: "house",
      label: "Жилой дом",
      price: 300,
      size: [2, 3],
      floors: 2,
      category: "building",

      // 1 клетка дома на каждом этаже живёт 1 буква
      oneLetterPerCellPerFloor: true,

      // У каждого дома своя текстура:
      // 1 окно на клетку на этаж, входная дверь,
      // оформление гаража, крыша с трубой.
      windowPerCellPerFloor: true,
      hasDoor: true,
      hasGarage: true,
      roofWithPipe: true
    },

    apartment: {
      id: "apartment",
      label: "Многоэтажка",
      price: 2000,
      size: [2, 4],
      floors: 5,
      category: "building",
      oneLetterPerCellPerFloor: true,
      windowPerCellPerFloor: true,
      hasDoor: true,
      hasGarage: true,
      roofWithPipe: true
    },

    typography: {
      id: "typography",
      label: "Типография",
      category: "building",

      // Цена типографии определяется уровнем:
      // 256 токенов за первый уровень,
      // в 2 раза дороже за каждый следующий.
      basePrice: 256,
      priceMultiplierPerLevel: 2,

      // Всего 9 уровней
      maxLevel: 9,

      // Ширина типографии - 3 клетки
      width: 3,

      // Длина типографии в клетках равна максимальной длине слова
      lengthEqualsMaxWordLength: true,

      // Рабочее место буквы - это клетка тротуара с меткой в виде жёлтого диска.
      // Когда буква встаёт на него, диск меняет цвет на зелёный.
      station: {
        baseTile: "sidewalk",
        freeColor: "#ffd34d",
        occupiedColor: "#39d353"
      },

      // Во время печатания слова окна типографии светятся,
      // при простое окна не светятся.
      windowsGlowWhilePrinting: true
    },

    mall: {
      id: "mall",
      label: "Торговый центр",
      price: 300,
      size: [4, 4],
      category: "building",
      purpose: "goods"
    },

    zags: {
      id: "zags",
      label: "ЗАГС",
      price: 300,
      category: "building",
      purpose: "familyRegistration"
    },

    hospital: {
      id: "hospital",
      label: "Больница",
      price: 300,
      category: "building",
      purpose: "patients"
    },

    kindergarten: {
      id: "kindergarten",
      label: "Детский сад",
      price: 300,
      category: "building",
      purpose: "childcare"
    },

    school: {
      id: "school",
      label: "Школа",
      price: 300,
      category: "building",
      purpose: "education"
    },

    carDealer: {
      id: "carDealer",
      label: "Автосалон",
      price: 300,
      size: [4, 4],
      category: "transport",
      purpose: "personalCarSale"
    },

    busDepot: {
      id: "busDepot",
      label: "Автомобильное депо",
      price: 300,
      size: [4, 4],
      category: "transport",
      purpose: "busSale"
    },

    seaDepot: {
      id: "seaDepot",
      label: "Морское депо",
      price: 300,
      size: [4, 4],
      category: "transport",
      purpose: "riverTramSale"
    },

    busStop: {
      id: "busStop",
      label: "Автобусная остановка",
      price: 20,
      size: [1, 1],
      category: "transport",
      buildOnSidewalk: true,
      hasRoofOnFourPillars: true,
      hasBusSign: true
    },

    dock: {
      id: "dock",
      label: "Причал",
      price: 50,
      size: [2, 1],
      category: "transport",

      // Клетка тротуара со знаком речного трамвая
      // и клетка на воде для пришвартовывания.
      composition: ["sidewalk", "water"],
      hasRiverTramSign: true
    },

    park: {
      id: "park",
      label: "Парк",
      price: 512,
      size: [3, 3],
      category: "environment",

      // Внутри парка - тротуар крест-накрест,
      // трёхмерные скамейки и ели по углам.
      crossSidewalk: true,
      benches3D: true,
      firsAtCorners: true
    },

    fountain: {
      id: "fountain",
      label: "Фонтан",
      price: 1024,
      size: [2, 2],
      category: "environment"
    },

    mayorStatue: {
      id: "mayorStatue",
      label: "Статуя мэра",
      price: 2048,
      size: [2, 2],
      category: "environment"
    },

    landscape: {
      demolish: {
        id: "demolish",
        label: "Снос",
        price: 1,
        category: "landscape"
      },
      grass: {
        id: "grass",
        label: "Клетка травы",
        price: 5,
        size: [1, 1],
        category: "landscape"
      },
      water: {
        id: "water",
        label: "Клетка воды",
        price: 5,
        size: [1, 1],
        category: "landscape"
      },
      fir: {
        id: "fir",
        label: "Клетка ели",
        price: 5,
        size: [1, 1],
        category: "landscape"
      }
    }
  },

  // ==========================================================
  // 14. Транспорт
  // ==========================================================

  TRANSPORT: {
    // Размеры и классы транспорта
    vehicles: {
      bus: {
        id: "bus",
        label: "Автобус",
        size: [2, 1],
        color: "#ffd34d",
        capacity: 12
      },

      car: {
        id: "car",
        label: "Автомобиль",
        size: [1, 1],
        capacity: 1
      },

      riverTram: {
        id: "riverTram",
        label: "Речной трамвай",
        size: [2, 1],
        capacity: 12
      },

      ambulance: {
        id: "ambulance",
        label: "Скорая помощь",
        size: [1, 1],
        capacity: 1
      }
    },

    // Транспорт курсирует по оптимальному зацикленному маршруту
    // между остановками.
    routeLooped: true,

    // Игрок выбирает порядок остановок для каждого транспорта
    playerControlsStopOrder: true,

    // Речные трамваи проплывают под мостами
    riverTramsPassUnderBridges: true,

    // Поведение транспорта при заторе
    waitRules: {
      vehiclesCannotShareCell: true,
      waitUntilAheadMovesCells: 2,
      waitUntilAheadTurnsAtDeadEnd: true,
      waitUntilAheadTurnsAtIntersection: true
    },

    // Пешеходы
    pedestrianRules: {
      useSidewalks: true,
      useCrosswalks: true,
      usePedestrianBridges: true,
      lettersCanShareCell: true,
      jaywalkAllowed: true,
      desperateLettersCanSwim: true
    },

    // Светофоры
    trafficLightRules: {
      noLightOneByOneRandom: true,
      blockIntersectionUntilCleared: true
    }
  },

  // ==========================================================
  // 15. Экономика
  // ==========================================================

  ECONOMY: {
    // Игрок получает токены от собранного слова
    wordRewardMode: "sumOfMoods",

    // Награда игрока за собранное слово:
    // сумма настроений рабочих букв в слове.
    // В два раза больше токенов, если собрано слово дня.
    wordOfDayMultiplier: 2,

    // Авто-режим даёт базовый доход 10₮
    autoModeBaseIncome: 10,

    // Смена заказов дня базово стоит 10 токенов.
    // Цена может зависеть от уровня типографии.
    rerollOrdersBasePrice: 10,
    rerollPriceDependsOnTypographyLevel: true,

    // Если за день не собрано ни одного слова ни в одной типографии,
    // то игрок теряет 10% своих токенов.
    noWordsDailyPenaltyPercent: 10,

    // Игрок платит каждой рабочей букве за каждые сутки работы
    // в соответствии с уровнем типографии.
    // За работу на типографии буква получает +1 токен в сутки
    // за каждый уровень типографии.
    wagePerTypographyLevel: 1,

    // Личные покупки букв/семей
    carPrice: 40,
    housingCellPrice: 10,

    // Общественный транспорт
    ticketPrice: 1,
    firstBusPrice: 40,
    busPriceMultiplier: 1.5,
    firstRiverTramPrice: 100,
    riverTramPriceMultiplier: 2,

    // Пациенты
    patientCostPerDay: 1,

    // Подарки игрока
    familyCreationGift: 5,
    childBirthGift: 3,

    // Товары в торговом центре:
    // случайное количество токенов:
    // сумма от 0 до N слагаемых, каждое от 0 до 3,
    // где N - размер семьи буквы.
    goodsPrice: {
      termMin: 0,
      termMax: 3
    }
  },

  // ==========================================================
  // 16. Печать слов и заказы
  // ==========================================================

  PRINTING: {
    // Ежедневные квесты на печать определённых слов
    dailyOrdersEnabled: true,

    // Одно из слов является "Словом дня"
    wordOfDayEnabled: true,

    // Игрок не может сам придумывать слова
    playerCannotInventWords: true,

    // Количество заказов дня
    minOrdersPerDay: 2,
    maxOrdersPerDay: 5,

    // Авто-режим
    autoModeEnabled: true,
    autoModeCheckboxLabel: "Авто ✓",

    // Возможное взаимодействие с клавиатурой
    keyboardLayoutModeLabel: "⌨ Вёрстка",

    // Печатный станок
    stationFreeColor: "#ffd34d",
    stationOccupiedColor: "#39d353"
  },

  // ==========================================================
  // 17. Слова и словарь
  // ==========================================================

  WORDS: {
    // Слова берутся из словаря города.
    // Полноценный словарь будет вынесен в отдельный модуль.
    // Здесь можно хранить временный минимальный набор для прототипа.
    starterDictionary: [
      "АБ",
      "БА",
      "БУКВА",
      "ГРАД",
      "ГОРОД",
      "ДОМ",
      "МИР",
      "ТРУД",
      "СЛОВО",
      "ПАРК",
      "РЕКА",
      "СОЛНЦЕ",
      "ЗВЕЗДА",
      "СЕМЬЯ"
    ],

    // Рекомендуемая формула максимальной длины слова:
    // уровень типографии + 1, чтобы избежать однобуквенных слов.
    // При необходимости можно переключить на строгую формулу:
    // максимальная длина = уровень.
    useRecommendedWordLength: true
  },

  // ==========================================================
  // 18. Стартовая позиция
  // ==========================================================

  START: {
    tokens: 200,
    letters: 7,

    busCount: 1,
    typographyLevel: 1,
    housesCount: 2,
    parksCount: 1,
    busStopsCount: 2,

    // Одна из остановок - у типографии
    oneStopNearTypography: true,

    // 4 квартала размерами 6×6 без учёта дорог,
    // окружённых дорогой, с перекрёстком в центре
    blocks: {
      count: 4,
      blockSize: [6, 6],
      surroundedByRoad: true,
      centralIntersection: true
    }
  },

  // ==========================================================
  // 19. Стартовое меню и сложности
  // ==========================================================

  START_MENU: {
    version: "10.0",

    showSavedCityState: true,
    showProgressBar: true,

    buttons: {
      foundCity: "Основать город",
      restoreCity: "Восстановить город"
    },

    difficulties: {
      sandbox: {
        id: "sandbox",
        label: "Песочница",
        description: "Бесконечное число токенов.",
        infiniteTokens: true,
        disasterRateMultiplier: 0.5
      },

      normal: {
        id: "normal",
        label: "Обычно",
        description: "Стандартный баланс.",
        infiniteTokens: false,
        disasterRateMultiplier: 1
      },

      hardcore: {
        id: "hardcore",
        label: "Хардкор",
        description: "Частые происшествия.",
        infiniteTokens: false,
        disasterRateMultiplier: 4
      }
    }
  },

  // ==========================================================
  // 20. Управление
  // ==========================================================

  INPUT: {
    // Движение мыши с зажатой левой кнопкой мыши: панорамирование карты
    leftMouseDragPan: true,

    // Колесо мыши: приближение/отдаление
    wheelZoom: true,

    // Средняя кнопка мыши: поворот камеры по орбите
    middleMouseOrbit: true,

    // Q / E или пиктограмма ⟳ - поворот камеры на 90 градусов
    rotateKeys: ["KeyQ", "KeyE"],
    rotateStepDegrees: 90,

    // Ввод: быстрая пауза/продолжить
    pauseKey: "Enter",

    // Пробел: поворот здания при постройке
    rotateBuildingKey: "Space",

    // ESC: выход из режима строительства
    exitBuildModeKey: "Escape",

    // Вход в режим строительства - выбор пункта в меню строительства.
    // Выход - ESC или щелчок на выбранной категории строительства.
    buildModeEnterByMenuItem: true,
    buildModeExitByActiveCategoryClick: true,

    // Щелчок левой кнопкой мыши на объекте вне режима строительства
    // отображает информацию об объекте и позволяет включить слежение.
    selectObjectByLeftClick: true
  },

  // ==========================================================
  // 21. Камера и графика
  // ==========================================================

  CAMERA: {
    type: "isometric",
    minZoom: 6,
    maxZoom: 60,
    initialZoom: 22,
    initialRotationDegrees: 45
  },

  GRAPHICS: {
    // У каждого объекта есть тени
    shadowsEnabled: true,

    // Максимальная длина теней не более 6 клеток
    maxShadowLengthCells: 6,

    // Размытие далёких объектов
    blurFarObjects: true,

    // Оптимизация отображения при больших удалениях
    distantOptimization: true,

    // Клетки одного типа рисуются без изменения яркости/тона
    sameTileBrightness: true,

    // Разграничение клеток обеспечивается еле заметными линиями сетки
    subtleGrid: true
  },

  // ==========================================================
  // 22. Нарратор: Вестник Буквограда
  // ==========================================================

  NARRATOR: {
    enabled: true,

    panelTitle: "Вестник Буквограда",

    topics: [
      "marriages",
      "childBirths",
      "trafficAccidents",
      "rabbitMeetings",
      "swimmingLetters",
      "disasters",
      "cityAwakening",
      "tutorials",
      "storyInserts"
    ],

    examples: [
      "Город просыпается…",
      "Буквы спешат на работу.",
      "В городе зарегистрирована новая семья.",
      "Осторожно: на дороге замечен кролик."
    ]
  },

  // ==========================================================
  // 23. Цели и прогрессия
  // ==========================================================

  GOALS: {
    shortTerm: [
      "Выполнение «Заказов дня» для получения стартового капитала."
    ],

    midTerm: [
      "Оптимизация логистики: настройка путей сообщений, чтобы буквы успевали на работу и по своим делам."
    ],

    longTerm: [
      "Рост населения букв.",
      "Увеличение количества собранных слов.",
      "Превращение деревни в мегаполис живого алфавита."
    ]
  }
};

// ============================================================
// 24. Вспомогательные функции конфигурации
// ============================================================

/**
 * Максимальная длина слова для уровня типографии.
 * Уровень 1 → 2 буквы, уровень 9 → 10 букв.
 *
 * @param {number} level
 * @returns {number}
 */
export function getMaxWordLength(level) {
  const safeLevel = Math.max(1, Math.min(CONFIG.BUILDINGS.typography.maxLevel, level));
  return safeLevel + 1;
}

/**
 * Геометрия типографии.
 *
 * Корпус: N × 2, где N — максимальная длина слова.
 * Площадь перед корпусом: 1 × N вдоль длинной стороны.
 * Полный след здания: N × 3 (корпус + площадь).
 *
 * @param {number} level
 * @returns {{
 *   width:number,
 *   length:number,
 *   bodyDepth:number,
 *   apronDepth:number,
 *   totalDepth:number,
 *   stationCount:number
 * }}
 */
export function getTypographySize(level) {
  const wordLength = getMaxWordLength(level);

  return {
    width: wordLength,
    length: wordLength,
    bodyDepth: 2,
    apronDepth: 1,
    totalDepth: 3,
    stationCount: wordLength
  };
}

/**
 * Длительность печати слова в секундах симуляции.
 *
 * 100 / (среднее настроение букв × уровень типографии)
 *
 * @param {number} averageMood
 * @param {number} level
 * @returns {number}
 */
export function getPrintDuration(averageMood, level) {
  const mood = Math.max(0.5, Number(averageMood) || 0.5);
  const safeLevel = Math.max(1, Number(level) || 1);

  return Math.max(0.4, 100 / (mood * safeLevel));
}

/**
 * Цена типографии выбранного уровня.
 *
 * @param {number} level
 * @returns {number}
 */
export function getTypographyPrice(level) {
  const safeLevel = Math.max(1, Math.min(CONFIG.BUILDINGS.typography.maxLevel, level));
  return Math.round(CONFIG.BUILDINGS.typography.basePrice * Math.pow(2, safeLevel - 1));
}

/**
 * Возвращает цену автобуса.
 *
 * Первый купленный автобус стоит 40 токенов,
 * каждый следующий - в 1.5 раза дороже предыдущего.
 *
 * @param {number} ownedBuses - сколько автобусов уже куплено
 * @returns {number} цена следующего автобуса
 */
export function getBusPrice(ownedBuses = 0) {
  const base = CONFIG.ECONOMY.firstBusPrice;
  const multiplier = CONFIG.ECONOMY.busPriceMultiplier;

  return Math.round(base * Math.pow(multiplier, ownedBuses));
}

/**
 * Возвращает цену речного трамвая.
 *
 * Первый речной трамвай стоит 100 токенов,
 * каждый следующий - в 2 раза дороже предыдущего.
 *
 * @param {number} ownedTrams - сколько трамваев уже куплено
 * @returns {number} цена следующего трамвая
 */
export function getRiverTramPrice(ownedTrams = 0) {
  const base = CONFIG.ECONOMY.firstRiverTramPrice;
  const multiplier = CONFIG.ECONOMY.riverTramPriceMultiplier;

  return Math.round(base * Math.pow(multiplier, ownedTrams));
}

/**
 * Возвращает ежедневную зарплату одной рабочей буквы
 * в типографии указанного уровня.
 *
 * За работу на типографии буква получает +1 токен в сутки
 * за каждый уровень типографии.
 *
 * @param {number} typographyLevel
 * @returns {number}
 */
export function getDailyWagePerLetter(typographyLevel) {
  return CONFIG.ECONOMY.wagePerTypographyLevel * Math.max(1, typographyLevel);
}

/**
 * Возвращает награду за собранное слово.
 *
 * Награда игрока за собранное слово:
 * сумма настроений рабочих букв в слове.
 *
 * Если собрано слово дня - в два раза больше токенов.
 *
 * @param {number[]} moods - массив настроений рабочих букв
 * @param {boolean} isWordOfDay - является ли слово словом дня
 * @returns {number}
 */
export function getWordReward(moods, isWordOfDay = false) {
  const base = moods.reduce((sum, mood) => sum + mood, 0);

  if (isWordOfDay) {
    return Math.round(base * CONFIG.ECONOMY.wordOfDayMultiplier);
  }

  return base;
}

/**
 * Возвращает цену смены заказов дня.
 *
 * Базово 10 токенов.
 * Цена может зависеть от уровня типографии.
 *
 * @param {number} typographyLevel
 * @returns {number}
 */
export function getRerollOrdersPrice(typographyLevel = 1) {
  const base = CONFIG.PRINTING.rerollOrdersBasePrice;

  if (!CONFIG.PRINTING.rerollPriceDependsOnTypographyLevel) {
    return base;
  }

  // Мягкая зависимость от уровня типографии.
  // При необходимости формулу можно изменить в одном месте.
  return base + Math.max(0, typographyLevel - 1) * 2;
}

/**
 * Случайная цена товаров в торговом центре.
 *
 * Товары обходятся букве в случайное количество токенов:
 * сумма от 0 до N слагаемых, каждое из которых разыгрывается от 0 до 3,
 * где N - размер семьи буквы.
 *
 * @param {number} familySize
 * @returns {number}
 */
export function rollGoodsPrice(familySize) {
  const termsCount = Math.max(1, familySize);
  const min = CONFIG.ECONOMY.goodsPrice.termMin;
  const max = CONFIG.ECONOMY.goodsPrice.termMax;

  let total = 0;

  for (let i = 0; i < termsCount; i += 1) {
    const value = Math.floor(Math.random() * (max - min + 1)) + min;
    total += value;
  }

  return total;
}

/**
 * Возвращает параметры сложности по идентификатору.
 *
 * @param {"sandbox"|"normal"|"hardcore"} difficultyId
 * @returns {object}
 */
export function getDifficulty(difficultyId) {
  return CONFIG.START_MENU.difficulties[difficultyId] || CONFIG.START_MENU.difficulties.normal;
}

/**
 * Возвращает стартовые токены с учётом сложности.
 *
 * @param {string} difficultyId
 * @returns {number|Infinity}
 */
export function getStartTokens(difficultyId) {
  const difficulty = getDifficulty(difficultyId);

  if (difficulty.infiniteTokens) {
    return Infinity;
  }

  return CONFIG.START.tokens;
}

export default CONFIG;