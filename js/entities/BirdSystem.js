// ============================================================
// БУКВОГРАД
// Система птиц: певчие, косяки, утки на реке
// Файл: js/entities/BirdSystem.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "../world/MapGrid.js";
import Bird, {
  BIRD_KIND,
  BIRD_MODE,
  CRUISE_ALT,
  PERCH_ALT,
  SWIM_ALT
} from "./Bird.js";

function cfg() {
  return CONFIG.BIRDS || {};
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

class BirdSystemClass {
  constructor() {
    this.birds = [];

    this.treeTiles = [];
    this.waterTiles = [];

    this._smallTimer = 0;
    this._duckTimer = 0;

    this._bindEvents();
  }

  _bindEvents() {
    EventBus.on(EVENTS.WORLD.GENERATED, () => {
      this.clear();
      this._scan();
    });

    EventBus.on(EVENTS.GAME.RESET_REQUESTED, () => {
      this.clear();
    });

    if (EVENTS.SAVE && EVENTS.SAVE.LOAD_COMPLETED) {
      EventBus.on(EVENTS.SAVE.LOAD_COMPLETED, () => {
        this.clear();
        this._scan();
      });
    }
  }

  _scan() {
    this.treeTiles = [];
    this.waterTiles = [];

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        if (tile.overlay === TILE_OVERLAY.FIR) {
          this.treeTiles.push({ x, z });
        }

        if (tile.base === TILE_BASE.WATER) {
          this.waterTiles.push({ x, z });
        }
      }
    }
  }

  clear() {
    this.birds.length = 0;
  }

  getBirds() {
    return this.birds;
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  update(deltaSeconds) {
    const dt = Math.max(0, deltaSeconds || 0);

    this._spawnTimers(dt);

    for (const bird of this.birds) {
      bird.update(dt);
      this._manage(bird);
    }

    this.birds = this.birds.filter((bird) => bird.active);
  }

  _manage(bird) {
    if (bird.mode === BIRD_MODE.PERCH && bird.stateTimer >= bird.perchTime) {
      this._launchSolo(bird);
      return;
    }

    if (bird.mode === BIRD_MODE.SWIM && bird.stateTimer >= bird.swimTime) {
      this._depart(bird);
    }
  }

  _spawnTimers(dt) {
    const c = cfg();

    // Маленькие птицы между деревьями.
    const smallInterval = c.smallSpawnInterval ?? 7;

    this._smallTimer += dt;

    if (this._smallTimer >= smallInterval) {
      this._smallTimer = 0;

      const maxSmall = c.maxSmall ?? 6;

      const smallCount = this.birds.filter(
        (bird) => bird.kind === BIRD_KIND.SMALL && !bird.flockId
      ).length;

      if (smallCount < maxSmall) {
        this._spawnSolo();
      }

      // Очень редкий косяк с севера на юг.
      if (Math.random() < (c.flockChance ?? 0.004)) {
        this._spawnMigrationFlock();
      }
    }

    // Утки на реке.
    const duckInterval = c.duckInterval ?? 30;

    this._duckTimer += dt;

    if (this._duckTimer >= duckInterval) {
      this._duckTimer = 0;

      if (Math.random() < (c.duckChance ?? 0.4)) {
        this._spawnDuckFlock();
      }
    }
  }

  // ==========================================================
  // Полёты
  // ==========================================================

  _setFlightTo(bird, tx, tz, toAlt, arriveMode) {
    const fx = bird.worldX;
    const fz = bird.worldZ;

    bird.setFlight(
      [
        { x: fx + (tx - fx) * 0.3, y: CRUISE_ALT, z: fz + (tz - fz) * 0.3 },
        { x: fx + (tx - fx) * 0.7, y: CRUISE_ALT, z: fz + (tz - fz) * 0.7 },
        { x: tx, y: toAlt, z: tz }
      ],
      arriveMode
    );
  }

  _spawnSolo() {
    if (!this.treeTiles.length) {
      return;
    }

    const start = pick(this.treeTiles);
    const p = MapGrid.tileToWorld(start.x, start.z);

    const bird = new Bird({
      kind: BIRD_KIND.SMALL,
      worldX: p.x,
      worldZ: p.z,
      altitude: PERCH_ALT
    });

    bird.tileX = start.x;
    bird.tileZ = start.z;

    this._launchSolo(bird);

    this.birds.push(bird);
  }

  _launchSolo(bird) {
    if (!this.treeTiles.length) {
      bird.active = false;
      return;
    }

    let target = pick(this.treeTiles);

    for (let i = 0; i < 5; i += 1) {
      if (target.x !== bird.tileX || target.z !== bird.tileZ) {
        break;
      }

      target = pick(this.treeTiles);
    }

    const t = MapGrid.tileToWorld(target.x, target.z);

    this._setFlightTo(bird, t.x, t.z, PERCH_ALT, "perch");
  }

  _spawnMigrationFlock() {
    const c = cfg();

    const count = randInt(c.flockSizeMin ?? 5, c.flockSizeMax ?? 9);

    const tileSize = MapGrid.tileSize || 1;

    const halfZ = (MapGrid.height / 2) * tileSize;

    const startX =
      (Math.random() - 0.5) * MapGrid.width * tileSize * 0.6;

    const startZ = -halfZ - 5;
    const endZ = halfZ + 5;

    const flockId = `flock_${Date.now()}`;

    for (let i = 0; i < count; i += 1) {
      const row = Math.floor((i + 1) / 2);
      const side = i % 2 === 0 ? 1 : -1;

      const bx = startX + side * row * 0.9;
      const bz = startZ - row * 0.8;

      const bird = new Bird({
        kind: BIRD_KIND.SMALL,
        worldX: bx,
        worldZ: bz,
        altitude: CRUISE_ALT,
        flockId
      });

      bird.setFlight(
        [
          { x: bx, y: CRUISE_ALT, z: (startZ + endZ) / 2 },
          {
            x: bx + (Math.random() - 0.5) * 3,
            y: CRUISE_ALT,
            z: endZ
          }
        ],
        "despawn"
      );

      this.birds.push(bird);
    }
  }

  _spawnDuckFlock() {
    if (!this.waterTiles.length) {
      return;
    }

    const c = cfg();

    const count = randInt(c.duckFlockSizeMin ?? 3, c.duckFlockSizeMax ?? 6);

    const tileSize = MapGrid.tileSize || 1;
    const half = (MapGrid.width / 2) * tileSize;

    const entryDir = Math.random() * Math.PI * 2;

    const ex = Math.cos(entryDir) * (half + 6);
    const ez = Math.sin(entryDir) * (half + 6);

    const flockId = `ducks_${Date.now()}`;

    for (let i = 0; i < count; i += 1) {
      const water = pick(this.waterTiles);
      const w = MapGrid.tileToWorld(water.x, water.z);

      const bird = new Bird({
        kind: BIRD_KIND.DUCK,
        worldX: ex + (Math.random() - 0.5) * 2,
        worldZ: ez + (Math.random() - 0.5) * 2,
        altitude: CRUISE_ALT,
        flockId
      });

      this._setFlightTo(bird, w.x, w.z, SWIM_ALT, "swim");

      this.birds.push(bird);
    }
  }

  _depart(bird) {
    const out = this._offMapPoint(bird.worldX, bird.worldZ);

    bird.setFlight(
      [
        {
          x: bird.worldX + (out.x - bird.worldX) * 0.4,
          y: CRUISE_ALT,
          z: bird.worldZ + (out.z - bird.worldZ) * 0.4
        },
        { x: out.x, y: CRUISE_ALT, z: out.z }
      ],
      "despawn"
    );

    bird.mode = BIRD_MODE.DEPART;
  }

  _offMapPoint(x, z) {
    const tileSize = MapGrid.tileSize || 1;
    const half = (MapGrid.width / 2) * tileSize;

    let dx = x;
    let dz = z;

    const len = Math.hypot(dx, dz);

    if (len < 0.001) {
      const angle = Math.random() * Math.PI * 2;
      dx = Math.cos(angle);
      dz = Math.sin(angle);
    } else {
      dx /= len;
      dz /= len;
    }

    const dist = half + 8;

    return { x: dx * dist, z: dz * dist };
  }
}

export const BirdSystem = new BirdSystemClass();

export default BirdSystem;