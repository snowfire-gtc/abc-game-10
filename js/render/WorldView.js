// ============================================================
// БУКВОГРАД
// Модуль 40: визуализация мира
// Файл: js/render/WorldView.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import { EVENTS } from "../core/EventNames.js";

import Renderer from "./Renderer.js";
import MapGrid, { TILE_BASE, TILE_OVERLAY } from "../world/MapGrid.js";
import BuildingRegistry, { BUILDING_STATE } from "../buildings/BuildingRegistry.js";
import WeatherSystem from "../world/WeatherSystem.js";
import CelestialSystem from "../world/CelestialSystem.js";
import TrafficSystem from "../transport/TrafficSystem.js";
import PrintingSystem from "../printing/PrintingSystem.js";
import BuildSystem from "../buildings/BuildSystem.js";
import UIManager from "../ui/UIManager.js";

/**
 * Высота верхней поверхности клеток по типам.
 */
const TILE_TOP = Object.freeze({
  [TILE_BASE.GRASS]: 0,
  [TILE_BASE.WATER]: -0.14,
  [TILE_BASE.ROAD]: 0.02,
  [TILE_BASE.SIDEWALK]: 0.06,
  [TILE_BASE.PEDESTRIAN_BRIDGE]: 0.34,
  [TILE_BASE.ROAD_BRIDGE]: 0.3,
  [TILE_BASE.BUILDING]: 0.05,
  [TILE_BASE.PARK]: 0.03,
  [TILE_BASE.PARKING]: 0.02
});

/**
 * Цвета клеток.
 */
const TILE_COLOR = Object.freeze({
  [TILE_BASE.GRASS]: 0x4f8f4a,
  [TILE_BASE.WATER]: 0x2f6fa8,
  [TILE_BASE.ROAD]: 0x3a3f4b,
  [TILE_BASE.SIDEWALK]: 0x9aa3b2,
  [TILE_BASE.PEDESTRIAN_BRIDGE]: 0xb08a5a,
  [TILE_BASE.ROAD_BRIDGE]: 0x5a5f6b,
  [TILE_BASE.BUILDING]: 0x6b7280,
  [TILE_BASE.PARK]: 0x3f7f45,
  [TILE_BASE.PARKING]: 0x4a4f5c
});

/**
 * Максимальное количество инстансов на тип клетки.
 */
const MAX_TILES = CONFIG.MAP.width * CONFIG.MAP.height;

/**
 * Максимальные количества декоративных объектов.
 */
const MAX_PROPS = 4096;

/**
 * Количество частиц дождя.
 */
const RAIN_PARTICLES = 1400;

/**
 * Интервал перестройки геометрии карты.
 */
const REBUILD_INTERVAL = 0.35;

/**
 * WorldView рисует静态ный мир и атмосферные эффекты.
 */
class WorldViewClass {
  constructor() {
    this.initialized = false;

    this.scene = null;
    this.THREE = null;

    this.groups = {};
    this.terrainMeshes = new Map();
    this.propMeshes = new Map();
    this.buildingViews = new Map();
    this.pickables = [];

    this._dirty = true;
    this._rebuildTimer = 0;

    this._hoverTile = null;
    this._dummy = null;
    this._color = null;
    this._raycaster = null;
    this._groundPlane = null;
    this._pointer = null;
    this._hitPoint = null;

    this._materials = {};
    this._geometries = {};

    this._cloudShadows = [];
    this._rain = null;
    this._stars = null;
    this._sun = null;
    this._moon = null;

    this._windowGlowTimer = 0;
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    if (!Renderer.initialized) {
      console.warn("[WorldView] Рендер ещё не инициализирован.");
      return false;
    }

    this.THREE = window.THREE;
    this.scene = Renderer.getScene();

    const T = this.THREE;

    this._dummy = new T.Object3D();
    this._color = new T.Color();
    this._raycaster = new T.Raycaster();
    this._groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    this._pointer = new T.Vector2();
    this._hitPoint = new T.Vector3();

    this.groups.terrain = new T.Group();
    this.groups.props = new T.Group();
    this.groups.buildings = new T.Group();
    this.groups.sky = new T.Group();
    this.groups.fx = new T.Group();
    this.groups.overlay = new T.Group();

    this.scene.add(this.groups.terrain);
    this.scene.add(this.groups.props);
    this.scene.add(this.groups.buildings);
    this.scene.add(this.groups.sky);
    this.scene.add(this.groups.fx);
    this.scene.add(this.groups.overlay);

    this._createSharedResources();
    this._createTerrainMeshes();
    this._createGrid();
    this._createPropMeshes();
    this._createSky();
    this._createCloudShadows();
    this._createRain();
    this._createGhost();
    this._createSelectionRing();

    this._bindEvents();

    this.initialized = true;

    this.rebuild();

    return true;
  }

  _bindEvents() {
    const markDirty = () => {
      this._dirty = true;
    };

    EventBus.on(EVENTS.WORLD.GENERATED, markDirty);
    EventBus.on(EVENTS.MAP.TILE_CHANGED, markDirty);
    EventBus.on(EVENTS.MAP.TERRAIN_CHANGED, markDirty);
    EventBus.on(EVENTS.MAP.ROAD_NETWORK_CHANGED, markDirty);
    EventBus.on(EVENTS.MAP.SIDEWALK_NETWORK_CHANGED, markDirty);
    EventBus.on(EVENTS.BUILD.OBJECT_PLACED, markDirty);
    EventBus.on(EVENTS.BUILD.OBJECT_DEMOLISHED, markDirty);
    EventBus.on(EVENTS.BUILDING.PLACED, markDirty);
    EventBus.on(EVENTS.BUILDING.DEMOLISHED, markDirty);
    EventBus.on(EVENTS.BUILDING.DAMAGED, markDirty);
    EventBus.on(EVENTS.BUILDING.REPAIRED, markDirty);
    EventBus.on(EVENTS.DISASTER.AREA_DESTROYED, markDirty);
    EventBus.on(EVENTS.SAVE.LOAD_COMPLETED, markDirty);
  }

  // ==========================================================
  // Общие ресурсы
  // ==========================================================

  _createSharedResources() {
    const T = this.THREE;

    this._geometries.tile = new T.BoxGeometry(1, 0.2, 1);
    this._geometries.firTrunk = new T.CylinderGeometry(0.06, 0.08, 0.3, 6);
    this._geometries.firCrown = new T.ConeGeometry(0.32, 0.9, 7);
    this._geometries.stripe = new T.BoxGeometry(0.16, 0.02, 0.8);
    this._geometries.pole = new T.CylinderGeometry(0.045, 0.045, 1, 6);
    this._geometries.head = new T.BoxGeometry(0.16, 0.28, 0.16);
    this._geometries.lampBulb = new T.SphereGeometry(0.11, 8, 6);
    this._geometries.disc = new T.CylinderGeometry(0.34, 0.34, 0.03, 20);
    this._geometries.roofPlate = new T.BoxGeometry(1, 0.06, 1);
    this._geometries.pillar = new T.CylinderGeometry(0.035, 0.035, 0.6, 5);
    this._geometries.sign = new T.BoxGeometry(0.22, 0.22, 0.03);
    this._geometries.window = new T.PlaneGeometry(0.3, 0.34);
    this._geometries.body = new T.BoxGeometry(1, 1, 1);
    this._geometries.chimney = new T.BoxGeometry(0.18, 0.4, 0.18);
    this._geometries.marker = new T.BoxGeometry(0.4, 0.5, 0.06);

    this._materials.firTrunk = new T.MeshStandardMaterial({ color: 0x6b4a2f });
    this._materials.firCrown = new T.MeshStandardMaterial({ color: 0x2f6b3a });
    this._materials.stripe = new T.MeshStandardMaterial({ color: 0xf2f4f8 });
    this._materials.pole = new T.MeshStandardMaterial({ color: 0x8b93a3 });
    this._materials.head = new T.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x000000,
      emissiveIntensity: 1
    });
    this._materials.lampBulb = new T.MeshStandardMaterial({
      color: 0xfff0c0,
      emissive: 0xffd34d,
      emissiveIntensity: 0.2
    });
    this._materials.disc = new T.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x000000,
      emissiveIntensity: 0.55
    });
    this._materials.roof = new T.MeshStandardMaterial({ color: 0x8a4b3c });
    this._materials.pillar = new T.MeshStandardMaterial({ color: 0xc8cedb });
    this._materials.sign = new T.MeshStandardMaterial({
      color: 0xffd34d,
      emissive: 0x2a2000,
      emissiveIntensity: 0.4
    });
    this._materials.chimney = new T.MeshStandardMaterial({ color: 0x6f4a3a });
    this._materials.door = new T.MeshStandardMaterial({ color: 0x3b2a1c });
    this._materials.garage = new T.MeshStandardMaterial({ color: 0x22262f });
    this._materials.damaged = new T.MeshStandardMaterial({ color: 0x0a0a0a });
  }

  // ==========================================================
  // Ландшафт
  // ==========================================================

  _createTerrainMeshes() {
    const T = this.THREE;

    for (const base of Object.keys(TILE_COLOR)) {
      const material = new T.MeshStandardMaterial({
        color: TILE_COLOR[base],
        roughness: base === TILE_BASE.WATER ? 0.25 : 0.85,
        metalness: base === TILE_BASE.WATER ? 0.25 : 0.02,
        transparent: base === TILE_BASE.WATER,
        opacity: base === TILE_BASE.WATER ? 0.88 : 1
      });

      const mesh = new T.InstancedMesh(
        this._geometries.tile,
        material,
        MAX_TILES
      );

      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = false;

      this.terrainMeshes.set(base, mesh);
      this.groups.terrain.add(mesh);
    }
  }

  _createGrid() {
    const T = this.THREE;

    const grid = new T.GridHelper(
      CONFIG.MAP.width,
      CONFIG.MAP.width,
      0xffffff,
      0xffffff
    );

    grid.material.opacity = 0.045;
    grid.material.transparent = true;
    grid.position.y = 0.101;

    this.groups.terrain.add(grid);
    this._grid = grid;
  }

  // ==========================================================
  // Декорации
  // ==========================================================

  _createPropMeshes() {
    const T = this.THREE;

    const definitions = [
      ["firTrunk", this._geometries.firTrunk, this._materials.firTrunk, true],
      ["firCrown", this._geometries.firCrown, this._materials.firCrown, true],
      ["stripe", this._geometries.stripe, this._materials.stripe, false],
      ["pole", this._geometries.pole, this._materials.pole, true],
      ["head", this._geometries.head, this._materials.head, false],
      ["lampBulb", this._geometries.lampBulb, this._materials.lampBulb, false],
      ["disc", this._geometries.disc, this._materials.disc, false],
      ["roofPlate", this._geometries.roofPlate, this._materials.roof, true],
      ["pillar", this._geometries.pillar, this._materials.pillar, false],
      ["sign", this._geometries.sign, this._materials.sign, false]
    ];

    for (const [id, geometry, material, castShadow] of definitions) {
      const mesh = new T.InstancedMesh(geometry, material, MAX_PROPS);

      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;

      if (id === "head" || id === "disc") {
        mesh.instanceColor = new T.InstancedBufferAttribute(
          new Float32Array(MAX_PROPS * 3),
          3
        );
      }

      this.propMeshes.set(id, mesh);
      this.groups.props.add(mesh);
    }
  }

  // ==========================================================
  // Небо
  // ==========================================================

  _createSky() {
    const T = this.THREE;

    const starField = CelestialSystem.getStarField();

    const positions = new Float32Array(starField.length * 3);

    for (let i = 0; i < starField.length; i += 1) {
      const star = starField[i];

      positions[i * 3] = star.x * 180;
      positions[i * 3 + 1] = star.y * 180 + 10;
      positions[i * 3 + 2] = star.z * 180;
    }

    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(positions, 3));

    this._stars = new T.Points(
      geometry,
      new T.PointsMaterial({
        color: 0xffffff,
        size: 1.4,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    );

    this._stars.frustumCulled = false;
    this.groups.sky.add(this._stars);

    this._sun = new T.Mesh(
      new T.SphereGeometry(4.5, 16, 12),
      new T.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 })
    );

    this._moon = new T.Mesh(
      new T.SphereGeometry(3.2, 16, 12),
      new T.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.9 })
    );

    this.groups.sky.add(this._sun);
    this.groups.sky.add(this._moon);
  }

  _createCloudShadows() {
    const T = this.THREE;

    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;

    const ctx = canvas.getContext("2d");

    const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, "rgba(0,0,0,0.85)");
    gradient.addColorStop(0.55, "rgba(0,0,0,0.45)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);

    const texture = new T.CanvasTexture(canvas);

    const geometry = new T.PlaneGeometry(1, 1);

    const maxClouds = CONFIG.WEATHER.maxClouds || 14;

    for (let i = 0; i < maxClouds; i += 1) {
      const mesh = new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({
          map: texture,
          transparent: true,
          opacity: 0.28,
          depthWrite: false
        })
      );

      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.13;
      mesh.visible = false;
      mesh.frustumCulled = false;

      this._cloudShadows.push(mesh);
      this.groups.fx.add(mesh);
    }
  }

  _createRain() {
    const T = this.THREE;

    const positions = new Float32Array(RAIN_PARTICLES * 3);
    const seeds = new Float32Array(RAIN_PARTICLES);

    for (let i = 0; i < RAIN_PARTICLES; i += 1) {
      positions[i * 3] = 0;
      positions[i * 3 + 1] = -100;
      positions[i * 3 + 2] = 0;

      seeds[i] = Math.random();
    }

    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(positions, 3));

    this._rain = new T.Points(
      geometry,
      new T.PointsMaterial({
        color: 0xbcd8ff,
        size: 0.14,
        transparent: true,
        opacity: 0.75,
        depthWrite: false
      })
    );

    this._rain.userData.seeds = seeds;
    this._rain.visible = false;
    this._rain.frustumCulled = false;

    this.groups.fx.add(this._rain);
  }

  // ==========================================================
  // Призрак и выделение
  // ==========================================================

  _createGhost() {
    const T = this.THREE;

    this._ghost = new T.Mesh(
      new T.BoxGeometry(1, 0.5, 1),
      new T.MeshBasicMaterial({
        color: 0x7dff9b,
        transparent: true,
        opacity: 0.32,
        depthWrite: false
      })
    );

    this._ghostEdges = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry(1, 0.5, 1)),
      new T.LineBasicMaterial({ color: 0x7dff9b })
    );

    this._ghost.add(this._ghostEdges);
    this._ghost.visible = false;

    this.groups.overlay.add(this._ghost);
  }

  _createSelectionRing() {
    const T = this.THREE;

    this._selectionRing = new T.Mesh(
      new T.RingGeometry(0.46, 0.6, 28),
      new T.MeshBasicMaterial({
        color: 0xffd34d,
        transparent: true,
        opacity: 0.9,
        side: T.DoubleSide,
        depthWrite: false
      })
    );

    this._selectionRing.rotation.x = -Math.PI / 2;
    this._selectionRing.position.y = 0.16;
    this._selectionRing.visible = false;

    this.groups.overlay.add(this._selectionRing);
  }

  // ==========================================================
  // Перестройка мира
  // ==========================================================

  rebuild() {
    if (!this.initialized) {
      return;
    }

    this._rebuildTerrain();
    this._rebuildProps();
    this._rebuildBuildings();

    this._dirty = false;
  }

  _rebuildTerrain() {
    const counters = new Map();

    for (const base of this.terrainMeshes.keys()) {
      counters.set(base, 0);
    }

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        const mesh = this.terrainMeshes.get(tile.base);

        if (!mesh) {
          continue;
        }

        const index = counters.get(tile.base);

        if (index >= MAX_TILES) {
          continue;
        }

        const world = MapGrid.tileToWorld(x, z);
        const top = TILE_TOP[tile.base] || 0;

        this._dummy.position.set(world.x, top - 0.1, world.z);
        this._dummy.rotation.set(0, 0, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();

        mesh.setMatrixAt(index, this._dummy.matrix);

        counters.set(tile.base, index + 1);
      }
    }

    for (const [base, mesh] of this.terrainMeshes.entries()) {
      mesh.count = counters.get(base) || 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  _rebuildProps() {
    const counters = new Map();

    for (const id of this.propMeshes.keys()) {
      counters.set(id, 0);
    }

    const push = (id, x, y, z, scaleX = 1, scaleY = 1, scaleZ = 1, rotationY = 0, color = null) => {
      const mesh = this.propMeshes.get(id);

      if (!mesh) {
        return;
      }

      const index = counters.get(id);

      if (index >= MAX_PROPS) {
        return;
      }

      this._dummy.position.set(x, y, z);
      this._dummy.rotation.set(0, rotationY, 0);
      this._dummy.scale.set(scaleX, scaleY, scaleZ);
      this._dummy.updateMatrix();

      mesh.setMatrixAt(index, this._dummy.matrix);

      if (color && mesh.instanceColor) {
        this._color.set(color);
        mesh.setColorAt(index, this._color);
      }

      counters.set(id, index + 1);
    };

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile || tile.overlay === TILE_OVERLAY.NONE) {
          continue;
        }

        const world = MapGrid.tileToWorld(x, z);
        const top = TILE_TOP[tile.base] || 0;

        switch (tile.overlay) {
          case TILE_OVERLAY.FIR:
            push("firTrunk", world.x, top + 0.15, world.z);
            push("firCrown", world.x, top + 0.75, world.z);
            break;

          case TILE_OVERLAY.CROSSWALK:
            for (let i = -1; i <= 1; i += 1) {
              push("stripe", world.x + i * 0.28, top + 0.02, world.z);
            }
            break;

          case TILE_OVERLAY.TRAFFIC_LIGHT:
            push("pole", world.x, top + 0.5, world.z);
            push("head", world.x, top + 1.1, world.z, 1, 1, 1, 0, 0x39d353);
            break;

          case TILE_OVERLAY.STREET_LAMP:
            push("pole", world.x, top + 0.5, world.z);
            push("lampBulb", world.x, top + 1.05, world.z);
            break;

          case TILE_OVERLAY.PRINT_STATION:
            push("disc", world.x, top + 0.03, world.z, 1, 1, 1, 0, 0xffd34d);
            break;

          case TILE_OVERLAY.BUS_STOP:
            for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
              push("pillar", world.x + dx, top + 0.3, world.z + dz);
            }
            push("roofPlate", world.x, top + 0.63, world.z, 0.95, 1, 0.95);
            push("sign", world.x + 0.4, top + 0.5, world.z + 0.4);
            break;

          case TILE_OVERLAY.DOCK_SIDE:
            push("sign", world.x, top + 0.45, world.z);
            push("pole", world.x, top + 0.22, world.z, 1, 0.45, 1);
            break;

          case TILE_OVERLAY.DOCK_WATER:
            push("roofPlate", world.x, 0.06, world.z, 0.9, 1, 0.9);
            break;

          default:
            break;
        }
      }
    }

    for (const [id, mesh] of this.propMeshes.entries()) {
      mesh.count = counters.get(id) || 0;
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  _rebuildBuildings() {
    const T = this.THREE;

    for (const view of this.buildingViews.values()) {
      this.groups.buildings.remove(view.group);
      this._disposeGroup(view.group);
    }

    this.buildingViews.clear();

    const buildings = BuildingRegistry.getAllBuildings();

    for (const building of buildings) {
      if (building.type === "busStop" || building.type === "dock") {
        continue;
      }

      const group = new T.Group();

      const width = building.width;
      const depth = building.depth;
      const floors = Math.max(1, building.floors || 1);
      const height = floors * 0.7;

      const centerWorld = MapGrid.tileToWorld(
        building.x + (width - 1) / 2,
        building.z + (depth - 1) / 2
      );

      const damaged = building.state !== BUILDING_STATE.NORMAL;

      const bodyMaterial = damaged
        ? this._materials.damaged
        : new T.MeshStandardMaterial({
            color: this._buildingColor(building.type),
            roughness: 0.75
          });

      const body = new T.Mesh(this._geometries.body, bodyMaterial);
      body.scale.set(width * 0.94, height, depth * 0.94);
      body.position.set(centerWorld.x, height / 2, centerWorld.z);
      body.castShadow = true;
      body.receiveShadow = true;

      group.add(body);

      // Крыша и труба.
      if (!damaged && building.type !== "park") {
        const roof = new T.Mesh(this._geometries.roofPlate, this._materials.roof);
        roof.scale.set(width * 0.98, 1, depth * 0.98);
        roof.position.set(centerWorld.x, height + 0.04, centerWorld.z);
        roof.castShadow = true;
        group.add(roof);

        const chimney = new T.Mesh(this._geometries.chimney, this._materials.chimney);
        chimney.position.set(
          centerWorld.x + width * 0.25,
          height + 0.24,
          centerWorld.z - depth * 0.2
        );
        chimney.castShadow = true;
        group.add(chimney);
      }

      // Окна: одно на клетку на этаж.
      const windowMaterial = new T.MeshStandardMaterial({
        color: damaged ? 0x111111 : 0x2b3550,
        emissive: new T.Color(0xffd98a),
        emissiveIntensity: 0
      });

      const windowCount = width * depth * floors * 2;

      const windows = new T.InstancedMesh(
        this._geometries.window,
        windowMaterial,
        Math.max(1, windowCount)
      );

      let windowIndex = 0;

      for (let floor = 0; floor < floors; floor += 1) {
        for (let dx = 0; dx < width; dx += 1) {
          for (const side of [-1, 1]) {
            const cell = MapGrid.tileToWorld(building.x + dx, building.z);

            this._dummy.position.set(
              cell.x,
              floor * 0.7 + 0.42,
              centerWorld.z + side * (depth * 0.47 + 0.01)
            );

            this._dummy.rotation.set(0, side > 0 ? 0 : Math.PI, 0);
            this._dummy.scale.set(1, 1, 1);
            this._dummy.updateMatrix();

            windows.setMatrixAt(windowIndex, this._dummy.matrix);
            windowIndex += 1;
          }
        }
      }

      windows.count = windowIndex;
      windows.instanceMatrix.needsUpdate = true;
      group.add(windows);

      // Дверь и гараж.
      if (building.door) {
        const doorWorld = MapGrid.tileToWorld(building.door.x, building.door.z);

        const door = new T.Mesh(this._geometries.marker, this._materials.door);
        door.position.set(
          doorWorld.x,
          0.28,
          centerWorld.z + Math.sign(doorWorld.z - centerWorld.z || 1) * (depth * 0.47)
        );
        group.add(door);
      }

      if (building.garage) {
        const garageWorld = MapGrid.tileToWorld(building.garage.x, building.garage.z);

        const garage = new T.Mesh(this._geometries.marker, this._materials.garage);
        garage.scale.set(1.5, 0.85, 1);
        garage.position.set(
          garageWorld.x,
          0.24,
          centerWorld.z + Math.sign(garageWorld.z - centerWorld.z || -1) * (depth * 0.47)
        );
        group.add(garage);
      }

      group.userData.buildingId = building.id;

      this.groups.buildings.add(group);

      this.buildingViews.set(building.id, {
        group,
        body,
        windows,
        windowMaterial,
        building
      });
    }
  }

  _buildingColor(type) {
    const palette = {
      house: 0xd9b38c,
      apartment: 0xc2a3d9,
      typography: 0xe0c060,
      mall: 0x7fc7d9,
      zags: 0xf2a3b8,
      hospital: 0xf0f4f8,
      kindergarten: 0xffcf8a,
      school: 0x9fd6a0,
      carDealer: 0xa8b6d9,
      busDepot: 0xd9c07f,
      seaDepot: 0x8fb8d9,
      park: 0x3f7f45,
      fountain: 0x9fd0e0,
      mayorStatue: 0xcfd4de
    };

    return palette[type] || 0xb8bcc8;
  }

  _disposeGroup(group) {
    group.traverse((object) => {
      if (object.geometry && object.geometry !== this._geometries.body &&
          object.geometry !== this._geometries.window &&
          object.geometry !== this._geometries.roofPlate &&
          object.geometry !== this._geometries.chimney &&
          object.geometry !== this._geometries.marker) {
        object.geometry.dispose();
      }

      if (object.material && !Object.values(this._materials).includes(object.material)) {
        object.material.dispose();
      }
    });
  }

  // ==========================================================
  // Покадровое обновление
  // ==========================================================

  frame(deltaSeconds) {
    if (!this.initialized) {
      return;
    }

    this._rebuildTimer += deltaSeconds;

    if (this._dirty && this._rebuildTimer >= REBUILD_INTERVAL) {
      this._rebuildTimer = 0;
      this.rebuild();
    }

    this._updateSky();
    this._updateCloudShadows();
    this._updateRain(deltaSeconds);
    this._updateDynamicProps();
    this._updateWindows(deltaSeconds);
    this._updateGhost();
    this._updateSelection();
  }

  _updateSky() {
    const sky = CelestialSystem.getSkyState();
    const T = this.THREE;

    const dayColor = new T.Color(0x8fc4e8);
    const nightColor = new T.Color(0x070d1e);

    const blend = sky.sunVisible ? sky.sun.elevation : 0;

    const background = nightColor.clone().lerp(dayColor, blend);

    this.scene.background = background;

    if (this.scene.fog) {
      this.scene.fog.color.copy(background);
    }

    if (Renderer.sunLight) {
      const source = sky.sunVisible ? sky.sun : sky.moon;

      Renderer.sunLight.position.set(
        source.position.x * 70,
        Math.max(6, source.position.y * 70),
        source.position.z * 70
      );

      Renderer.sunLight.intensity = sky.sunVisible
        ? 0.35 + sky.sun.elevation * 0.85
        : 0.18;

      Renderer.sunLight.color.setHex(sky.sunVisible ? 0xfff2cc : 0xbcd0ff);
    }

    if (Renderer.ambientLight) {
      Renderer.ambientLight.intensity = sky.ambient;
    }

    this._sun.visible = sky.sunVisible;
    this._moon.visible = sky.moonVisible;

    if (sky.sunVisible) {
      this._sun.position.set(
        sky.sun.position.x * 150,
        sky.sun.position.y * 150 + 8,
        sky.sun.position.z * 150
      );
    }

    if (sky.moonVisible) {
      this._moon.position.set(
        sky.moon.position.x * 150,
        sky.moon.position.y * 150 + 8,
        sky.moon.position.z * 150
      );
    }

    this._stars.material.opacity = sky.starsVisible ? 0.9 : 0;
    this._stars.visible = sky.starsVisible;

    this._materials.lampBulb.emissiveIntensity = sky.isNight ? 1.2 : 0.15;
  }

  _updateCloudShadows() {
    const clouds = WeatherSystem.getClouds();

    for (let i = 0; i < this._cloudShadows.length; i += 1) {
      const mesh = this._cloudShadows[i];
      const cloud = clouds[i];

      if (!cloud) {
        mesh.visible = false;
        continue;
      }

      const world = MapGrid.tileToWorld(cloud.x, cloud.z);

      mesh.visible = true;
      mesh.position.set(world.x, 0.13, world.z);
      mesh.scale.set(cloud.scale * 1.6, cloud.scale * 1.2, 1);
      mesh.material.opacity = cloud.shadowOpacity;
      mesh.rotation.z = cloud.shapeSeed * 0.001;
    }
  }

  _updateRain(deltaSeconds) {
    const zones = WeatherSystem.getRainZones();

    if (!zones.length) {
      this._rain.visible = false;
      return;
    }

    this._rain.visible = true;

    const positions = this._rain.geometry.attributes.position.array;
    const seeds = this._rain.userData.seeds;

    const wind = WeatherSystem.getState();

    for (let i = 0; i < RAIN_PARTICLES; i += 1) {
      const zone = zones[i % zones.length];
      const center = MapGrid.tileToWorld(zone.x, zone.z);

      let y = positions[i * 3 + 1];

      if (y < -1 || y === -100) {
        const angle = seeds[i] * Math.PI * 2;
        const radius = zone.radius * Math.sqrt((i % 97) / 97);

        positions[i * 3] = center.x + Math.cos(angle) * radius;
        positions[i * 3 + 1] = 8 + seeds[i] * 6;
        positions[i * 3 + 2] = center.z + Math.sin(angle) * radius;

        continue;
      }

      y -= (14 + seeds[i] * 8) * deltaSeconds;

      positions[i * 3] += Math.cos(wind.windDirection) * wind.windStrength * deltaSeconds;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] += Math.sin(wind.windDirection) * wind.windStrength * deltaSeconds;
    }

    this._rain.geometry.attributes.position.needsUpdate = true;
  }

    _updateDynamicProps() {
    // Безопасно получаем станции типографии.
    let stations = [];

    try {
      // Проверяем существование модуля и метода.
      if (
        typeof PrintingSystem !== "undefined" &&
        PrintingSystem !== null
      ) {
        if (typeof PrintingSystem.getPanelState === "function") {
          const panelState = PrintingSystem.getPanelState();

          if (panelState && Array.isArray(panelState.stations)) {
            stations = panelState.stations;
          }
        } else if (Array.isArray(PrintingSystem.stations)) {
          // Запасной вариант: прямой доступ к массиву станков.
          stations = PrintingSystem.stations;
        }
      }
    } catch (error) {
      // Игнорируем ошибки — просто работаем без станций.
      if (CONFIG && CONFIG.DEBUG) {
        console.warn("[WorldView] Не удалось получить станции:", error);
      }
    }

    const stationByTile = new Map();

    for (const station of stations) {
      if (
        station &&
        Number.isFinite(station.x) &&
        Number.isFinite(station.z)
      ) {
        stationByTile.set(`${station.x},${station.z}`, station);
      }
    }

    // Безопасно получаем состояния светофоров.
    const lights = [];

    try {
      if (
        typeof TrafficSystem !== "undefined" &&
        TrafficSystem !== null &&
        typeof TrafficSystem.getTrafficLightStates === "function"
      ) {
        const result = TrafficSystem.getTrafficLightStates();

        if (Array.isArray(result)) {
          lights.push(...result);
        }
      }
    } catch (error) {
      // Игнорируем.
    }

    const lightByTile = new Map();

    for (const light of lights) {
      if (light && Number.isFinite(light.x) && Number.isFinite(light.z)) {
        lightByTile.set(`${light.x},${light.z}`, light);
      }
    }

    const discMesh = this.propMeshes.get("disc");
    const headMesh = this.propMeshes.get("head");

    if (!discMesh || !headMesh) {
      return;
    }

    let discIndex = 0;
    let headIndex = 0;

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        if (
          tile.overlay === TILE_OVERLAY.PRINT_STATION &&
          discIndex < discMesh.count
        ) {
          const station = stationByTile.get(`${x},${z}`);
          const occupied = station && station.state === "occupied";

          this._color.setHex(occupied ? 0x39d353 : 0xffd34d);
          discMesh.setColorAt(discIndex, this._color);

          discIndex += 1;
        }

        if (
          tile.overlay === TILE_OVERLAY.TRAFFIC_LIGHT &&
          headIndex < headMesh.count
        ) {
          const light = lightByTile.get(`${x},${z}`);
          const green = !light || light.phase === 0;

          this._color.setHex(green ? 0x39d353 : 0xff6d6d);
          headMesh.setColorAt(headIndex, this._color);

          headIndex += 1;
        }
      }
    }

    if (discMesh.instanceColor) {
      discMesh.instanceColor.needsUpdate = true;
    }

    if (headMesh.instanceColor) {
      headMesh.instanceColor.needsUpdate = true;
    }
  }

  _updateWindows(deltaSeconds) {
    this._windowGlowTimer += deltaSeconds;

    if (this._windowGlowTimer < 0.5) {
      return;
    }

    this._windowGlowTimer = 0;

    const sky = CelestialSystem.getSkyState();

    // Безопасно получаем статус печати.
    let printing = false;

    try {
      if (
        typeof PrintingSystem !== "undefined" &&
        PrintingSystem !== null
      ) {
        if (typeof PrintingSystem.getPanelState === "function") {
          const panelState = PrintingSystem.getPanelState();
          printing = Boolean(panelState && panelState.activeJob);
        } else if (Array.isArray(PrintingSystem.jobs)) {
          // Запасной вариант: проверяем активные задания напрямую.
          printing = PrintingSystem.jobs.some(
            (job) =>
              job &&
              (job.status === "assigning" || job.status === "printing")
          );
        }
      }
    } catch (error) {
      // Игнорируем.
    }

    for (const view of this.buildingViews.values()) {
      const building = view.building;

      if (building.state !== BUILDING_STATE.NORMAL) {
        view.windowMaterial.emissiveIntensity = 0;
        continue;
      }

      if (building.type === "typography") {
        view.windowMaterial.emissiveIntensity = printing ? 1.1 : 0;
        continue;
      }

      if (!building.residential) {
        view.windowMaterial.emissiveIntensity = sky.isNight ? 0.35 : 0;
        continue;
      }

      if (!sky.isNight && sky.sunVisible) {
        view.windowMaterial.emissiveIntensity = 0;
        continue;
      }

      const slots = BuildingRegistry.getHousingSlots(building.id);
      const occupied = slots.filter((slot) => slot.occupiedBy).length;

      const ratio = slots.length ? occupied / slots.length : 0;

      view.windowMaterial.emissiveIntensity = 0.25 + ratio * 0.9;
    }
  }

  _updateGhost() {
    if (!BuildSystem.active || !this._hoverTile) {
      this._ghost.visible = false;
      return;
    }

    const ghost = BuildSystem.getGhost(this._hoverTile.x, this._hoverTile.z);

    if (!ghost || !ghost.active) {
      this._ghost.visible = false;
      return;
    }

    const center = MapGrid.tileToWorld(
      ghost.x + (ghost.width - 1) / 2,
      ghost.z + (ghost.depth - 1) / 2
    );

    const color = !ghost.valid || !ghost.canAfford
      ? 0xff6d6d
      : ghost.warnings.length
        ? 0xffd34d
        : 0x7dff9b;

    this._ghost.visible = true;
    this._ghost.position.set(center.x, 0.3, center.z);
    this._ghost.scale.set(ghost.width, 1, ghost.depth);
    this._ghost.material.color.setHex(color);
    this._ghostEdges.material.color.setHex(color);
  }

  _updateSelection() {
    const selection = UIManager.getSelection();

    if (!selection) {
      this._selectionRing.visible = false;
      return;
    }

    let tileX = null;
    let tileZ = null;

    if (selection.type === "building" || selection.type === "depot") {
      const building = BuildingRegistry.getBuilding(selection.id);

      if (building) {
        tileX = building.x + (building.width - 1) / 2;
        tileZ = building.z + (building.depth - 1) / 2;
      }
    } else if (selection.data && Number.isFinite(selection.data.x)) {
      tileX = selection.data.x;
      tileZ = selection.data.z;
    }

    if (tileX === null) {
      this._selectionRing.visible = false;
      return;
    }

    const world = MapGrid.tileToWorld(tileX, tileZ);

    this._selectionRing.visible = true;
    this._selectionRing.position.set(world.x, 0.17, world.z);
  }

  // ==========================================================
  // Пикинг
  // ==========================================================

  setHoverTile(tileX, tileZ) {
    if (tileX === null || tileZ === null) {
      this._hoverTile = null;
      return;
    }

    this._hoverTile = { x: tileX, z: tileZ };
  }

  registerPickable(object, meta) {
    if (!object) {
      return;
    }

    object.userData.pickMeta = meta;
    this.pickables.push(object);
  }

  unregisterPickable(object) {
    const index = this.pickables.indexOf(object);

    if (index !== -1) {
      this.pickables.splice(index, 1);
    }
  }

  pick(clientX, clientY) {
    const canvas = Renderer.getCanvas();
    const camera = Renderer.getCamera();

    if (!canvas || !camera) {
      return null;
    }

    const rect = canvas.getBoundingClientRect();

    this._pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointer, camera);

    let entity = null;

    if (this.pickables.length) {
      const hits = this._raycaster.intersectObjects(this.pickables, true);

      if (hits.length) {
        let node = hits[0].object;

        while (node && !node.userData.pickMeta) {
          node = node.parent;
        }

        if (node && node.userData.pickMeta) {
          entity = node.userData.pickMeta;
        }
      }
    }

    let building = null;

    const buildingHits = this._raycaster.intersectObjects(
      this.groups.buildings.children,
      true
    );

    if (buildingHits.length) {
      let node = buildingHits[0].object;

      while (node && !node.userData.buildingId) {
        node = node.parent;
      }

      if (node) {
        building = BuildingRegistry.getBuilding(node.userData.buildingId);
      }
    }

    const hit = this._raycaster.ray.intersectPlane(this._groundPlane, this._hitPoint);

    let tile = null;

    if (hit) {
      const coords = MapGrid.worldToTile(hit.x, hit.z);

      if (MapGrid.isInBounds(coords.x, coords.z)) {
        tile = coords;
      }
    }

    if (!entity && building) {
      entity = {
        type: building.type === "busDepot" || building.type === "seaDepot"
          ? "depot"
          : "building",
        id: building.id
      };
    }

    return { tile, entity, building };
  }

  getTileFromScreen(clientX, clientY) {
    const result = this.pick(clientX, clientY);
    return result ? result.tile : null;
  }
}

/**
 * Единый экземпляр визуализации мира.
 */
export const WorldView = new WorldViewClass();

export default WorldView;