// ============================================================
// БУКВОГРАД
// Расписание автобусов: ночь в депо, утро на маршруте
// Файл: js/transport/BusSchedule.js
// ============================================================

import TimeManager from "../core/TimeManager.js";

import {
  EntityManager,
  ENTITY_CATEGORY
} from "../entities/EntityManager.js";

import { VEHICLE_TYPE, VEHICLE_STATE } from "./Vehicle.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import Pathfinding from "../world/Pathfinding.js";
import MapGrid from "../world/MapGrid.js";

const NIGHT_START_HOUR = 22;
const DAY_START_HOUR = 6;

/**
 * Состояние ночной стоянки. Транспортная система его не знает
 * и поэтому не диспетчеризует автобус до утра.
 */
const PARKED_STATE = "parked";

class BusScheduleClass {
  update(deltaSeconds, context) {
    const hour = this._currentHour();

    if (hour === null) {
      return;
    }

    const isNight = hour >= NIGHT_START_HOUR || hour < DAY_START_HOUR;

    const vehicles = EntityManager.getEntitiesByCategory(ENTITY_CATEGORY.VEHICLE);

    for (const vehicle of vehicles) {
      if (!vehicle || vehicle.type !== VEHICLE_TYPE.BUS) {
        continue;
      }

      if (vehicle.state === VEHICLE_STATE.ACCIDENT) {
        continue;
      }

      if (isNight) {
        this._parkAtNight(vehicle);
      } else {
        this._releaseMorning(vehicle);
      }
    }
  }

  _parkAtNight(vehicle) {
    if (vehicle._bsParked) {
      return;
    }

    const depot = this._findDepot();

    if (!depot) {
      return;
    }

    const target = this._depotParkingTile(depot);

    if (!target) {
      return;
    }

    if (vehicle._bsGoing) {
      const done =
        !Array.isArray(vehicle.path) ||
        vehicle.pathIndex >= vehicle.path.length;

      const near =
        Math.abs(vehicle.worldX - target.world.x) < 1.2 &&
        Math.abs(vehicle.worldZ - target.world.z) < 1.2;

      if (done && near) {
        vehicle._bsGoing = false;
        vehicle._bsParked = true;

        this._setState(vehicle, PARKED_STATE);
      } else if (done && !near) {
        vehicle._bsGoing = false;
        this._sendTo(vehicle, target);
      }

      return;
    }

    this._sendTo(vehicle, target);
  }

  _sendTo(vehicle, target) {
    const path = Pathfinding.findVehiclePath(
      { x: vehicle.tileX, z: vehicle.tileZ },
      { x: target.x, z: target.z },
      {}
    );

    if (!path || path.length === 0) {
      return;
    }

    if (typeof vehicle.setPath === "function") {
      vehicle.setPath(path);
    } else {
      vehicle.path = path;
      vehicle.pathIndex = 0;
    }

    this._setState(vehicle, VEHICLE_STATE.MOVING);

    vehicle._bsGoing = true;
  }

  _releaseMorning(vehicle) {
    if (!vehicle._bsParked) {
      return;
    }

    vehicle._bsParked = false;
    vehicle._bsGoing = false;

    this._setState(vehicle, VEHICLE_STATE.IDLE);
  }

  _setState(vehicle, state) {
    if (typeof vehicle.setState === "function") {
      vehicle.setState(state);
    } else {
      vehicle.state = state;
    }
  }

  _findDepot() {
    const list = BuildingRegistry.getBuildingsByType("busDepot");

    return list.length > 0 ? list[0] : null;
  }

  _depotParkingTile(depot) {
    if (
      depot.garage &&
      MapGrid.isDriveable(depot.garage.x, depot.garage.z)
    ) {
      const world = MapGrid.tileToWorld(depot.garage.x, depot.garage.z);

      return { x: depot.garage.x, z: depot.garage.z, world };
    }

    for (let dz = -1; dz <= depot.depth; dz += 1) {
      for (let dx = -1; dx <= depot.width; dx += 1) {
        const x = depot.x + dx;
        const z = depot.z + dz;

        if (MapGrid.isDriveable(x, z)) {
          const world = MapGrid.tileToWorld(x, z);

          return { x, z, world };
        }
      }
    }

    return null;
  }

  _currentHour() {
    try {
      const state = TimeManager.getState();

      if (!state) {
        return null;
      }

      if (Number.isFinite(state.hour)) {
        return state.hour + (Number.isFinite(state.minute) ? state.minute / 60 : 0);
      }

      if (typeof state.timeLabel === "string") {
        const match = state.timeLabel.match(/(\d{1,2}):(\d{2})/);

        if (match) {
          return parseInt(match[1], 10) + parseInt(match[2], 10) / 60;
        }
      }
    } catch (error) {
      // Время недоступно — расписание пропускает кадр.
    }

    return null;
  }
}

export const BusSchedule = new BusScheduleClass();

export default BusSchedule;