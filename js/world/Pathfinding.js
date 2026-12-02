// ============================================================
// БУКВОГРАД
// Модуль 14: поиск пути
// Файл: js/world/Pathfinding.js
// ============================================================

import CONFIG from "../config.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "./MapGrid.js";

/**
 * Режимы поиска пути.
 */
export const PATH_MODE = Object.freeze({
  PEDESTRIAN: "pedestrian",
  VEHICLE: "vehicle",
  WATER: "water"
});

/**
 * Простая бинарная куча для A*.
 */
class MinHeap {
  constructor() {
    this.items = [];
  }

  /**
   * Количество элементов.
   *
   * @returns {number}
   */
  get size() {
    return this.items.length;
  }

  /**
   * Добавить элемент.
   *
   * @param {object} item
   */
  push(item) {
    this.items.push(item);
    this._bubbleUp(this.items.length - 1);
  }

  /**
   * Достать элемент с наименьшим приоритетом.
   *
   * @returns {object|null}
   */
  pop() {
    if (this.items.length === 0) {
      return null;
    }

    const top = this.items[0];
    const last = this.items.pop();

    if (this.items.length > 0) {
      this.items[0] = last;
      this._sinkDown(0);
    }

    return top;
  }

  /**
   * Поднять элемент вверх.
   *
   * @private
   * @param {number} index
   */
  _bubbleUp(index) {
    while (index > 0) {
      const parentIndex = Math.floor((index - 1) / 2);

      if (this.items[index].f < this.items[parentIndex].f) {
        [this.items[index], this.items[parentIndex]] =
          [this.items[parentIndex], this.items[index]];

        index = parentIndex;
      } else {
        break;
      }
    }
  }

  /**
   * Опустить элемент вниз.
   *
   * @private
   * @param {number} index
   */
  _sinkDown(index) {
    const length = this.items.length;

    while (true) {
      const left = index * 2 + 1;
      const right = index * 2 + 2;

      let smallest = index;

      if (left < length && this.items[left].f < this.items[smallest].f) {
        smallest = left;
      }

      if (right < length && this.items[right].f < this.items[smallest].f) {
        smallest = right;
      }

      if (smallest !== index) {
        [this.items[index], this.items[smallest]] =
          [this.items[smallest], this.items[index]];

        index = smallest;
      } else {
        break;
      }
    }
  }
}

/**
 * Pathfinding ищет маршруты по логической карте.
 *
 * Пример:
 *
 * const path = Pathfinding.findPath(
 *   { x: 58, z: 60 },
 *   { x: 66, z: 60 },
 *   { mode: PATH_MODE.PEDESTRIAN }
 * );
 */
class PathfindingClass {
  constructor() {
    /**
     * Максимальное число проверяемых узлов по умолчанию.
     *
     * @type {number}
     */
    this.defaultMaxIterations = 12000;
  }

  /**
   * Найти путь и вернуть массив точек.
   *
   * @param {{x:number, z:number}} start
   * @param {{x:number, z:number}} goal
   * @param {object} options
   * @returns {Array<{x:number, z:number}>}
   */
  findPath(start, goal, options = {}) {
    const result = this.findPathDetailed(start, goal, options);
    return result.path;
  }

  /**
   * Найти путь и вернуть подробный результат.
   *
   * @param {{x:number, z:number}} start
   * @param {{x:number, z:number}} goal
   * @param {object} options
   * @returns {{
   *   found:boolean,
   *   path:Array<{x:number, z:number}>,
   *   cost:number,
   *   iterations:number,
   *   start:object|null,
   *   goal:object|null
   * }}
   */
  findPathDetailed(start, goal, options = {}) {
    const emptyResult = {
      found: false,
      path: [],
      cost: 0,
      iterations: 0,
      start: null,
      goal: null
    };

    if (!start || !goal) {
      return emptyResult;
    }

    const mode = options.mode || PATH_MODE.PEDESTRIAN;

    // Если старт или цель находятся на непроходимой клетке,
    // пытаемся найти ближайшую проходимую клетку.
    const resolvedStart = this._resolveEndpoint(start, mode, options, {
      searchRadius: options.startSearchRadius ?? 2,
      label: "start"
    });

    const resolvedGoal = this._resolveEndpoint(goal, mode, options, {
      searchRadius: options.goalSearchRadius ?? 4,
      label: "goal"
    });

    if (!resolvedStart || !resolvedGoal) {
      return emptyResult;
    }

    const startKey = this._key(resolvedStart.x, resolvedStart.z);
    const goalKey = this._key(resolvedGoal.x, resolvedGoal.z);

    if (startKey === goalKey) {
      return {
        found: true,
        path: [
          { x: resolvedStart.x, z: resolvedStart.z }
        ],
        cost: 0,
        iterations: 0,
        start: resolvedStart,
        goal: resolvedGoal
      };
    }

    const heap = new MinHeap();
    const cameFrom = new Map();
    const gScore = new Map();

    const maxIterations =
      options.maxIterations ?? this.defaultMaxIterations;

    let iterations = 0;

    gScore.set(startKey, 0);

    heap.push({
      key: startKey,
      x: resolvedStart.x,
      z: resolvedStart.z,
      f: this._heuristic(resolvedStart, resolvedGoal)
    });

    let bestKey = startKey;
    let bestHeuristic = this._heuristic(resolvedStart, resolvedGoal);

    while (heap.size > 0 && iterations < maxIterations) {
      iterations += 1;

      const current = heap.pop();

      if (current.key === goalKey) {
        const path = this._reconstructPath(cameFrom, current.key);

        return {
          found: true,
          path,
          cost: gScore.get(goalKey) || 0,
          iterations,
          start: resolvedStart,
          goal: resolvedGoal
        };
      }

      // Запоминаем ближайшую к цели точку на случай,
      // если полный путь найти не удастся.
      const currentHeuristic = this._heuristic(current, resolvedGoal);

      if (currentHeuristic < bestHeuristic) {
        bestHeuristic = currentHeuristic;
        bestKey = current.key;
      }

      const neighbors = this._getNeighbors(current.x, current.z);

      for (const neighbor of neighbors) {
        if (
          !this._isPassable(neighbor.x, neighbor.z, mode, options)
        ) {
          continue;
        }

        const neighborKey = this._key(neighbor.x, neighbor.z);

        const stepCost = this._getCost(
          current,
          neighbor,
          mode,
          options
        );

        const tentativeG =
          (gScore.get(current.key) || 0) + stepCost;

        if (tentativeG < (gScore.get(neighborKey) ?? Infinity)) {
          cameFrom.set(neighborKey, current.key);
          gScore.set(neighborKey, tentativeG);

          const f =
            tentativeG +
            this._heuristic(neighbor, resolvedGoal);

          heap.push({
            key: neighborKey,
            x: neighbor.x,
            z: neighbor.z,
            f
          });
        }
      }
    }

    // Если не нашли точный путь, но разрешено вернуть ближайший,
    // возвращаем путь к самой близкой достигнутой точке.
    if (options.allowNearestGoal && bestKey !== startKey) {
      const bestPoint = this._fromKey(bestKey);

      const path = this._reconstructPath(cameFrom, bestKey);

      return {
        found: false,
        path,
        cost: gScore.get(bestKey) || 0,
        iterations,
        start: resolvedStart,
        goal: bestPoint
      };
    }

    return {
      ...emptyResult,
      iterations,
      start: resolvedStart,
      goal: resolvedGoal
    };
  }

  /**
   * Найти путь для пешехода.
   *
   * @param {{x:number, z:number}} start
   * @param {{x:number, z:number}} goal
   * @param {{
   *   allowJaywalk?:boolean,
   *   allowSwim?:boolean
   * }} options
   * @returns {Array<{x:number, z:number}>}
   */
  findPedestrianPath(start, goal, options = {}) {
    return this.findPath(start, goal, {
      ...options,
      mode: PATH_MODE.PEDESTRIAN
    });
  }

  /**
   * Найти путь для наземного транспорта.
   *
   * @param {{x:number, z:number}} start
   * @param {{x:number, z:number}} goal
   * @param {{vehicleId?:string, avoidVehicles?:boolean}} options
   * @returns {Array<{x:number, z:number}>}
   */
  findVehiclePath(start, goal, options = {}) {
    return this.findPath(start, goal, {
      avoidVehicles: true,
      ...options,
      mode: PATH_MODE.VEHICLE
    });
  }

  /**
   * Найти путь для речного трамвая.
   *
   * @param {{x:number, z:number}} start
   * @param {{x:number, z:number}} goal
   * @param {object} options
   * @returns {Array<{x:number, z:number}>}
   */
  findWaterPath(start, goal, options = {}) {
    return this.findPath(start, goal, {
      ...options,
      mode: PATH_MODE.WATER
    });
  }

  /**
   * Найти ближайшую проходимую клетку.
   *
   * @param {{x:number, z:number}} origin
   * @param {string} mode
   * @param {object} options
   * @param {number} maxRadius
   * @returns {{x:number, z:number}|null}
   */
  findNearestPassable(origin, mode, options = {}, maxRadius = 8) {
    if (!origin || !MapGrid.isInBounds(origin.x, origin.z)) {
      return null;
    }

    if (this._isPassable(origin.x, origin.z, mode, options)) {
      return { x: origin.x, z: origin.z };
    }

    const startKey = this._key(origin.x, origin.z);
    const visited = new Set([startKey]);
    const queue = [
      { x: origin.x, z: origin.z, radius: 0 }
    ];

    let iterations = 0;
    const maxIterations = 2000;

    while (queue.length > 0 && iterations < maxIterations) {
      iterations += 1;

      const current = queue.shift();

      if (current.radius >= maxRadius) {
        continue;
      }

      const neighbors = this._getNeighbors(current.x, current.z);

      for (const neighbor of neighbors) {
        const key = this._key(neighbor.x, neighbor.z);

        if (visited.has(key)) {
          continue;
        }

        visited.add(key);

        if (this._isPassable(neighbor.x, neighbor.z, mode, options)) {
          return { x: neighbor.x, z: neighbor.z };
        }

        queue.push({
          x: neighbor.x,
          z: neighbor.z,
          radius: current.radius + 1
        });
      }
    }

    return null;
  }

  /**
   * Проверить, проходима ли клетка для выбранного режима.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @param {string} mode
   * @param {object} options
   * @returns {boolean}
   */
  _isPassable(x, z, mode, options = {}) {
    if (!MapGrid.isInBounds(x, z)) {
      return false;
    }

    const tile = MapGrid.getTile(x, z);

    if (!tile) {
      return false;
    }

    if (mode === PATH_MODE.PEDESTRIAN) {
      // Пешеходный переход безопасен и всегда приоритетен.
      if (MapGrid.isCrosswalk(x, z)) {
        return true;
      }

      // Обычные разрешённые пешеходные зоны:
      // тротуары, пешеходные мосты, парк.
      if (MapGrid.isWalkable(x, z)) {
        return true;
      }

      // Нарушение правил: перебегать дорогу.
      // Разрешено буквам с преступной чертой
      // или если это допускается опциями.
      if (options.allowJaywalk && tile.base === TILE_BASE.ROAD) {
        return true;
      }

      // Отчаянные буквы могут переплывать воду.
      if (options.allowSwim && tile.base === TILE_BASE.WATER) {
        return true;
      }

      return false;
    }

    if (mode === PATH_MODE.VEHICLE) {
      if (!MapGrid.isDriveable(x, z)) {
        return false;
      }

      // Две единицы транспорта не могут находиться в одной клетке.
      if (
        options.avoidVehicles &&
        tile.vehicleId &&
        tile.vehicleId !== options.vehicleId
      ) {
        return false;
      }

      return true;
    }

    if (mode === PATH_MODE.WATER) {
      return MapGrid.isWaterNavigable(x, z);
    }

    return false;
  }

  /**
   * Получить стоимость перехода между соседними клетками.
   *
   * @private
   * @param {{x:number, z:number}} from
   * @param {{x:number, z:number}} to
   * @param {string} mode
   * @param {object} options
   * @returns {number}
   */
  _getCost(from, to, mode, options = {}) {
    const tile = MapGrid.getTile(to.x, to.z);

    if (!tile) {
      return Infinity;
    }

    if (mode === PATH_MODE.PEDESTRIAN) {
      // Переплывание воды - дорого и медленно.
      if (tile.base === TILE_BASE.WATER) {
        return 8;
      }

      // Перебегание дороги - быстрее, чем обход,
      // но рискованнее, поэтому штраф.
      if (tile.base === TILE_BASE.ROAD) {
        return 3;
      }

      // Пешеходный переход немного приоритетнее обычной дороги.
      if (tile.overlay === TILE_OVERLAY.CROSSWALK) {
        return 0.9;
      }

      // Фонарь сам по себе ускоряет движение,
      // но в поиске пути можно слегка предпочесть освещённые зоны.
      if (tile.overlay === TILE_OVERLAY.STREET_LAMP) {
        return 0.85;
      }

      return 1;
    }

    if (mode === PATH_MODE.VEHICLE) {
      return 1;
    }

    if (mode === PATH_MODE.WATER) {
      return 1;
    }

    return 1;
  }

  /**
   * Соседние клетки по 4 направлениям.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {Array<{x:number, z:number}>}
   */
  _getNeighbors(x, z) {
    return MapGrid.getNeighbors4(x, z);
  }

  /**
   * Манхэттенская эвристика для 4-направленного движения.
   *
   * @private
   * @param {{x:number, z:number}} a
   * @param {{x:number, z:number}} b
   * @returns {number}
   */
  _heuristic(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
  }

  /**
   * Восстановить путь по карте предыдущих узлов.
   *
   * @private
   * @param {Map<number, number>} cameFrom
   * @param {number} endKey
   * @returns {Array<{x:number, z:number}>}
   */
  _reconstructPath(cameFrom, endKey) {
    const path = [];

    let currentKey = endKey;

    while (currentKey !== undefined) {
      const point = this._fromKey(currentKey);
      path.push(point);

      currentKey = cameFrom.get(currentKey);
    }

    path.reverse();

    return path;
  }

  /**
   * Преобразовать координаты в числовой ключ.
   *
   * @private
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  _key(x, z) {
    return z * MapGrid.width + x;
  }

  /**
   * Преобразовать числовой ключ обратно в координаты.
   *
   * @private
   * @param {number} key
   * @returns {{x:number, z:number}}
   */
  _fromKey(key) {
    return {
      x: key % MapGrid.width,
      z: Math.floor(key / MapGrid.width)
    };
  }

  /**
   * Проверить или исправить конечную точку маршрута.
   *
   * Если точка непроходима, ищем ближайшую проходимую.
   *
   * @private
   * @param {{x:number, z:number}} point
   * @param {string} mode
   * @param {object} options
   * @param {{searchRadius:number, label:string}} meta
   * @returns {{x:number, z:number}|null}
   */
  _resolveEndpoint(point, mode, options, meta) {
    if (!point || !MapGrid.isInBounds(point.x, point.z)) {
      return null;
    }

    if (this._isPassable(point.x, point.z, mode, options)) {
      return { x: point.x, z: point.z };
    }

    const nearest = this.findNearestPassable(
      point,
      mode,
      options,
      meta.searchRadius
    );

    if (!nearest && CONFIG.DEBUG) {
      console.warn(
        `[Pathfinding] Не найдена проходимая точка для ${meta.label}:`,
        point
      );
    }

    return nearest;
  }
}

/**
 * Единый экземпляр поиска пути.
 */
export const Pathfinding = new PathfindingClass();

export default Pathfinding;