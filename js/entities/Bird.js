// ============================================================
// БУКВОГРАД
// Птица: маленькая певчая или утка
// Файл: js/entities/Bird.js
// ============================================================

import MapGrid from "../world/MapGrid.js";

/**
 * Виды птиц.
 */
export const BIRD_KIND = Object.freeze({
  SMALL: "small",
  DUCK: "duck"
});

/**
 * Режимы поведения.
 */
export const BIRD_MODE = Object.freeze({
  FLY: "fly",
  TAKEOFF: "takeoff",
  DEPART: "depart",
  PERCH: "perch",
  SWIM: "swim"
});

export const CRUISE_ALT = 2.6;
export const PERCH_ALT = 1.1;
export const SWIM_ALT = -0.08;

let birdCounter = 0;

class Bird {
  constructor(options = {}) {
    birdCounter += 1;

    this.id = options.id || `bird_${Date.now()}_${birdCounter}`;
    this.type = "bird";
    this.category = "bird";

    this.kind = options.kind || BIRD_KIND.SMALL;
    this.active = true;

    this.worldX = options.worldX || 0;
    this.worldZ = options.worldZ || 0;
    this.altitude = Number.isFinite(options.altitude)
      ? options.altitude
      : CRUISE_ALT;

    const tile = MapGrid.worldToTile(this.worldX, this.worldZ);
    this.tileX = tile.x;
    this.tileZ = tile.z;

    this.waypoints = [];
    this.wpIndex = 0;
    this.arriveMode = "despawn";

    this.mode = options.mode || BIRD_MODE.FLY;

    this.speed =
      options.speed || (this.kind === BIRD_KIND.DUCK ? 2.4 : 3.6);

    this.heading = options.heading || 0;

    this.wingPhase = Math.random() * Math.PI * 2;
    this.flapSpeed = this.kind === BIRD_KIND.DUCK ? 7 : 13;

    this.stateTimer = 0;

    this.perchTime = 2 + Math.random() * 4;
    this.swimTime = 9 + Math.random() * 9;

    this.hopT = 0;
    this._hopTimer = 1 + Math.random() * 3;

    this.flockId = options.flockId || null;
  }

  /**
   * Задать маршрут полёта.
   */
  setFlight(waypoints, arriveMode) {
    this.waypoints = waypoints || [];
    this.wpIndex = 0;
    this.arriveMode = arriveMode || "despawn";
    this.mode = BIRD_MODE.FLY;
    this.stateTimer = 0;

    const first = this.waypoints[0];

    if (first) {
      this.heading = Math.atan2(first.x - this.worldX, first.z - this.worldZ);
    }
  }

  update(deltaSeconds) {
    if (!this.active) {
      return;
    }

    const dt = Math.max(0, deltaSeconds || 0);

    this.stateTimer += dt;

    const flying =
      this.mode === BIRD_MODE.FLY ||
      this.mode === BIRD_MODE.TAKEOFF ||
      this.mode === BIRD_MODE.DEPART;

    this.wingPhase += dt * this.flapSpeed * (flying ? 1 : 0.2);

    if (flying) {
      this._fly(dt);
      return;
    }

    if (this.mode === BIRD_MODE.PERCH) {
      this._hopTimer -= dt;

      if (this._hopTimer <= 0) {
        this._hopTimer = 2 + Math.random() * 4;
        this.hopT = 1;
      }

      if (this.hopT > 0) {
        this.hopT = Math.max(0, this.hopT - dt * 2.2);
      }
    }
  }

  _fly(dt) {
    const wp = this.waypoints[this.wpIndex];

    if (!wp) {
      this._arrive();
      return;
    }

    const dx = wp.x - this.worldX;
    const dz = wp.z - this.worldZ;

    const dist = Math.hypot(dx, dz);

    if (dist < 0.18) {
      this.wpIndex += 1;

      if (this.wpIndex >= this.waypoints.length) {
        this._arrive();
      }

      return;
    }

    const step = Math.min(this.speed * dt, dist);

    this.worldX += (dx / dist) * step;
    this.worldZ += (dz / dist) * step;

    const targetAlt = Number.isFinite(wp.y) ? wp.y : this.altitude;

    this.altitude += (targetAlt - this.altitude) * Math.min(1, dt * 2.5);

    const targetHeading = Math.atan2(dx, dz);

    let diff = targetHeading - this.heading;

    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    this.heading += diff * Math.min(1, dt * 6);

    this._syncTile();
  }

  _arrive() {
    if (this.arriveMode === "perch") {
      this.mode = BIRD_MODE.PERCH;
      this.stateTimer = 0;
      this.altitude = PERCH_ALT;
      this.hopT = 0;
      this._hopTimer = 1 + Math.random() * 3;

      this.perchTime = 2 + Math.random() * 4;

      return;
    }

    if (this.arriveMode === "swim") {
      this.mode = BIRD_MODE.SWIM;
      this.stateTimer = 0;
      this.altitude = SWIM_ALT;

      this.swimTime = 9 + Math.random() * 9;

      return;
    }

    this.active = false;
  }

  _syncTile() {
    const tile = MapGrid.worldToTile(this.worldX, this.worldZ);

    this.tileX = tile.x;
    this.tileZ = tile.z;
  }
}

export default Bird;