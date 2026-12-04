// ============================================================
// БУКВОГРАД
// Визуализация мира: ландшафт, дороги, проезды, здания, парк,
// небо, погода, призрак постройки и пикинг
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
 * Высота верхней поверхности клетки по типу покрытия.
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
 * Цвета покрытий. Дорога — графит, тротуар — светлый бетон,
 * вода — глубокая синева, зелень — приглушённая трава.
 */
const TILE_COLOR = Object.freeze({
  [TILE_BASE.GRASS]: 0x4a8a46,
  [TILE_BASE.WATER]: 0x2b6ba6,
  [TILE_BASE.ROAD]: 0x353a46,
  [TILE_BASE.SIDEWALK]: 0x99a2b1,
  [TILE_BASE.PEDESTRIAN_BRIDGE]: 0xb08a5a,
  [TILE_BASE.ROAD_BRIDGE]: 0x555b68,
  [TILE_BASE.BUILDING]: 0x6b7280,
  [TILE_BASE.PARK]: 0x3d7a43,
  [TILE_BASE.PARKING]: 0x454a57
});

const MAX_TILES = CONFIG.MAP.width * CONFIG.MAP.height;
const MAX_PROPS = 12288;
const RAIN_PARTICLES = 1500;

const REBUILD_INTERVAL = 0.32;
const GHOST_REFRESH_INTERVAL = 0.22;
const WINDOW_REFRESH_INTERVAL = 0.5;

const FALLBACK_SKY = Object.freeze({
  isDay: true,
  isNight: false,
  sunVisible: true,
  moonVisible: false,
  starsVisible: false,
  ambient: 0.7,
  sun: {
    elevation: 0.8,
    position: { x: 0.3, y: 0.9, z: 0.2 },
    horizontal: { x: 0, z: 1 }
  },
  moon: {
    elevation: 0,
    position: { x: 0, y: -1, z: 0 },
    horizontal: { x: 0, z: 0 }
  }
});

class WorldViewClass {
  constructor() {
    this.initialized = false;

    this.THREE = null;
    this.scene = null;

    this.groups = {};
    this.terrainMeshes = new Map();
    this.propMeshes = new Map();
    this.buildingViews = new Map();
    this.pickables = [];

    this._geometries = {};
    this._materials = {};

    this._dirty = true;
    this._rebuildTimer = 0;
    this._windowTimer = 0;
    this._ghostTimer = 0;
    this._time = 0;

    this._hoverTile = null;
    this._ghostSignature = "";
    this._ghostCache = null;

    this._stationTiles = [];
    this._lightTiles = [];
    this._fountains = [];

    this._cloudShadows = [];
    this._rain = null;
    this._stars = null;
    this._sun = null;
    this._moon = null;

    this._dummy = null;
    this._color = null;
    this._dayColor = null;
    this._nightColor = null;
    this._bgColor = null;

    this._raycaster = null;
    this._groundPlane = null;
    this._pointer = null;
    this._hitPoint = null;

    this._ghost = null;
    this._ghostEdges = null;
    this._selectionRing = null;

    this._unsubscribes = [];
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

    if (!this.THREE) {
      console.warn("[WorldView] three.js недоступен.");
      return false;
    }

    this.scene = Renderer.getScene();

    const T = this.THREE;

    this._dummy = new T.Object3D();
    this._color = new T.Color();
    this._dayColor = new T.Color(0x8fc4e8);
    this._nightColor = new T.Color(0x070d1e);
    this._bgColor = new T.Color();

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

    this.groups.terrain.name = "terrain";
    this.groups.props.name = "props";
    this.groups.buildings.name = "buildings";
    this.groups.sky.name = "sky";
    this.groups.fx.name = "fx";
    this.groups.overlay.name = "overlay";

    this.scene.add(this.groups.sky);
    this.scene.add(this.groups.terrain);
    this.scene.add(this.groups.props);
    this.scene.add(this.groups.buildings);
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
    this.frame(0);

    return true;
  }

  _bindEvents() {
    const markDirty = () => {
      this._dirty = true;
    };

    const events = [
      EVENTS.WORLD.GENERATED,
      EVENTS.MAP.TILE_CHANGED,
      EVENTS.MAP.TERRAIN_CHANGED,
      EVENTS.MAP.ROAD_NETWORK_CHANGED,
      EVENTS.MAP.SIDEWALK_NETWORK_CHANGED,
      EVENTS.MAP.WATER_NETWORK_CHANGED,
      EVENTS.BUILD.OBJECT_PLACED,
      EVENTS.BUILD.OBJECT_DEMOLISHED,
      EVENTS.BUILDING.PLACED,
      EVENTS.BUILDING.DEMOLISHED,
      EVENTS.BUILDING.DAMAGED,
      EVENTS.BUILDING.REPAIRED,
      EVENTS.DISASTER.AREA_DESTROYED,
      EVENTS.SAVE.LOAD_COMPLETED
    ];

    for (const name of events) {
      if (!name) {
        continue;
      }

      const off = EventBus.on(name, markDirty);

      if (typeof off === "function") {
        this._unsubscribes.push(off);
      }
    }

    const invalidateGhost = () => {
      this._ghostSignature = "";
    };

    EventBus.on(EVENTS.BUILD.MODE_ENTERED, invalidateGhost);
    EventBus.on(EVENTS.BUILD.MODE_EXITED, () => {
      this._ghostSignature = "";
      this._ghostCache = null;

      if (this._ghost) {
        this._ghost.visible = false;
      }
    });
    EventBus.on(EVENTS.BUILD.BUILDING_ROTATED, invalidateGhost);
  }

  // ==========================================================
  // Общие геометрии и материалы
  // ==========================================================

  _createSharedResources() {
    const T = this.THREE;

    this._geometries.tile = new T.BoxGeometry(1, 0.2, 1);
    this._geometries.firTrunk = new T.CylinderGeometry(0.06, 0.08, 0.32, 6);
    this._geometries.firCrown = new T.ConeGeometry(0.33, 0.95, 7);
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

    // Разметка полос: пунктир вдоль направления движения.
    this._geometries.laneDash = new T.BoxGeometry(0.34, 0.02, 0.055);
	
    // Стоп-линия перед перекрёстком: сплошная полоса поперёк полосы движения.
    this._geometries.stopLine = new T.BoxGeometry(0.12, 0.02, 0.80);

    // Зебра: полосы вытянуты ВДОЛЬ движения транспорта.
    this._geometries.crosswalkBar = new T.BoxGeometry(0.82, 0.02, 0.13);

    // Проезд.
    this._geometries.stripe = new T.BoxGeometry(0.16, 0.02, 0.8);

    // Ворота гаража депо.
    this._geometries.garageGate = new T.BoxGeometry(1, 1, 0.08);

    this._geometries.parkFloor = new T.BoxGeometry(0.98, 0.05, 0.98);

    this._geometries.fountainRim = new T.CylinderGeometry(0.42, 0.45, 0.14, 20);
    this._geometries.fountainWater = new T.CylinderGeometry(0.37, 0.37, 0.06, 20);
    this._geometries.fountainColumn = new T.CylinderGeometry(0.065, 0.09, 0.34, 10);
    this._geometries.fountainBowl = new T.CylinderGeometry(0.19, 0.13, 0.07, 16);
    this._geometries.fountainJet = new T.CylinderGeometry(0.028, 0.05, 0.3, 8);

    this._geometries.benchSeat = new T.BoxGeometry(0.74, 0.055, 0.28);
    this._geometries.benchBack = new T.BoxGeometry(0.74, 0.26, 0.05);
    this._geometries.benchLeg = new T.BoxGeometry(0.055, 0.17, 0.24);
    this._geometries.benchArm = new T.BoxGeometry(0.05, 0.13, 0.26);

    this._materials.firTrunk = new T.MeshStandardMaterial({ color: 0x6b4a2f });
    this._materials.firCrown = new T.MeshStandardMaterial({ color: 0x2f6b3a });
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

    this._materials.marking = new T.MeshStandardMaterial({
      color: 0xeef2f8,
      roughness: 0.6,
      emissive: 0x3a4150,
      emissiveIntensity: 0.35
    });

    this._materials.parkFloor = new T.MeshStandardMaterial({
      color: 0xa8b0bd,
      roughness: 0.85
    });
    this._materials.stone = new T.MeshStandardMaterial({
      color: 0xc3cad6,
      roughness: 0.65
    });
    this._materials.water = new T.MeshStandardMaterial({
      color: 0x63c8ea,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.86,
      emissive: 0x0f3b4a,
      emissiveIntensity: 0.4
    });
    this._materials.jet = new T.MeshStandardMaterial({
      color: 0xbfeaff,
      roughness: 0.1,
      transparent: true,
      opacity: 0.7,
      emissive: 0x2a6f88,
      emissiveIntensity: 0.6
    });
    this._materials.wood = new T.MeshStandardMaterial({
      color: 0xa9713f,
      roughness: 0.8
    });
    this._materials.metal = new T.MeshStandardMaterial({
      color: 0x49505f,
      roughness: 0.45,
      metalness: 0.45
    });
  }

  // ==========================================================
  // Ландшафт
  // ==========================================================

  _createTerrainMeshes() {
    const T = this.THREE;

    for (const base of Object.keys(TILE_COLOR)) {
      const isWater = base === TILE_BASE.WATER;

      const material = new T.MeshStandardMaterial({
        color: TILE_COLOR[base],
        roughness: isWater ? 0.18 : 0.88,
        metalness: isWater ? 0.35 : 0.02,
        transparent: isWater,
        opacity: isWater ? 0.9 : 1,
        emissive: isWater ? 0x0a2438 : 0x000000,
        emissiveIntensity: isWater ? 0.35 : 0
      });

      const mesh = new T.InstancedMesh(this._geometries.tile, material, MAX_TILES);

      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.name = `terrain_${base}`;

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

    grid.material.opacity = 0.05;
    grid.material.transparent = true;
    grid.material.depthWrite = false;
    grid.position.y = 0.102;

    this.groups.terrain.add(grid);
    this._grid = grid;
  }

  // ==========================================================
  // Инстансированные объекты
  // ==========================================================

  _createPropMeshes() {
    const T = this.THREE;

    const definitions = [
      ["firTrunk", this._geometries.firTrunk, this._materials.firTrunk, true],
      ["firCrown", this._geometries.firCrown, this._materials.firCrown, true],
      ["laneDash", this._geometries.laneDash, this._materials.marking, false],
      ["stopLine", this._geometries.stopLine, this._materials.marking, false],
      ["crosswalkBar", this._geometries.crosswalkBar, this._materials.marking, false],
      ["stripe", this._geometries.stripe, this._materials.marking, false],
      ["pole", this._geometries.pole, this._materials.pole, true],
      ["head", this._geometries.head, this._materials.head, false],
      ["lampBulb", this._geometries.lampBulb, this._materials.lampBulb, false],
      ["disc", this._geometries.disc, this._materials.disc, false],
      ["roofPlate", this._geometries.roofPlate, this._materials.roof, true],
      ["pillar", this._geometries.pillar, this._materials.pillar, false],
      ["sign", this._geometries.sign, this._materials.sign, false],
      ["garageGate", this._geometries.garageGate, this._materials.garage, false],

      ["parkFloor", this._geometries.parkFloor, this._materials.parkFloor, false],
      ["fountainRim", this._geometries.fountainRim, this._materials.stone, true],
      ["fountainWater", this._geometries.fountainWater, this._materials.water, false],
      ["fountainColumn", this._geometries.fountainColumn, this._materials.stone, true],
      ["fountainBowl", this._geometries.fountainBowl, this._materials.stone, true],
      ["fountainJet", this._geometries.fountainJet, this._materials.jet, false],
      ["benchSeat", this._geometries.benchSeat, this._materials.wood, true],
      ["benchBack", this._geometries.benchBack, this._materials.wood, true],
      ["benchLeg", this._geometries.benchLeg, this._materials.metal, false],
      ["benchArm", this._geometries.benchArm, this._materials.metal, false]
    ];

    for (const [id, geometry, material, castShadow] of definitions) {
      const mesh = new T.InstancedMesh(geometry, material, MAX_PROPS);

      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = id === "parkFloor";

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

    let starField = [];

    try {
      const field = CelestialSystem.getStarField();

      if (Array.isArray(field)) {
        starField = field;
      }
    } catch (error) {
      starField = [];
    }

    if (starField.length === 0) {
      starField = [{ x: 0, y: 1, z: 0 }];
    }

    const positions = new Float32Array(starField.length * 3);

    for (let i = 0; i < starField.length; i += 1) {
      const star = starField[i];

      positions[i * 3] = star.x * 190;
      positions[i * 3 + 1] = star.y * 190 + 12;
      positions[i * 3 + 2] = star.z * 190;
    }

    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(positions, 3));

    this._stars = new T.Points(
      geometry,
      new T.PointsMaterial({
        color: 0xffffff,
        size: 1.5,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    );

    this._stars.frustumCulled = false;
    this.groups.sky.add(this._stars);

    this._sun = new T.Mesh(
      new T.SphereGeometry(4.6, 18, 14),
      new T.MeshBasicMaterial({
        color: 0xffe9a8,
        transparent: true,
        opacity: 0.96,
        depthWrite: false
      })
    );

    this._sunHalo = new T.Mesh(
      new T.SphereGeometry(8.4, 16, 12),
      new T.MeshBasicMaterial({
        color: 0xffd34d,
        transparent: true,
        opacity: 0.16,
        depthWrite: false
      })
    );

    this._sun.add(this._sunHalo);

    this._moon = new T.Mesh(
      new T.SphereGeometry(3.3, 18, 14),
      new T.MeshBasicMaterial({
        color: 0xe4ecff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      })
    );

    this._moonHalo = new T.Mesh(
      new T.SphereGeometry(6.2, 16, 12),
      new T.MeshBasicMaterial({
        color: 0x9fc4ff,
        transparent: true,
        opacity: 0.12,
        depthWrite: false
      })
    );

    this._moon.add(this._moonHalo);

    this._sun.frustumCulled = false;
    this._moon.frustumCulled = false;

    this.groups.sky.add(this._sun);
    this.groups.sky.add(this._moon);
  }

  _createCloudShadows() {
    const T = this.THREE;

    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;

    const ctx = canvas.getContext("2d");

    if (ctx) {
      const gradient = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
      gradient.addColorStop(0, "rgba(0,0,0,0.9)");
      gradient.addColorStop(0.5, "rgba(0,0,0,0.48)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    }

    const texture = new T.CanvasTexture(canvas);
    const geometry = new T.PlaneGeometry(1, 1);

    const maxClouds = Math.max(4, CONFIG.WEATHER.maxClouds || 14);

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
      mesh.position.y = 0.135;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;

      this._cloudShadows.push(mesh);
      this.groups.fx.add(mesh);
    }

    this._cloudTexture = texture;
    this._cloudGeometry = geometry;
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
        color: 0xc4dcff,
        size: 0.15,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );

    this._rain.userData.seeds = seeds;
    this._rain.visible = false;
    this._rain.frustumCulled = false;

    this.groups.fx.add(this._rain);
  }

  // ==========================================================
  // Призрак постройки и выделение
  // ==========================================================

  _createGhost() {
    const T = this.THREE;

    const geometry = new T.BoxGeometry(1, 0.5, 1);

    this._ghost = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({
        color: 0x7dff9b,
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      })
    );

    this._ghostEdges = new T.LineSegments(
      new T.EdgesGeometry(geometry),
      new T.LineBasicMaterial({ color: 0x7dff9b, transparent: true, opacity: 0.95 })
    );

    this._ghost.add(this._ghostEdges);
    this._ghost.visible = false;
    this._ghost.renderOrder = 5;

    this._ghostFootprint = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        color: 0x7dff9b,
        transparent: true,
        opacity: 0.18,
        depthWrite: false
      })
    );

    this._ghostFootprint.rotation.x = -Math.PI / 2;
    this._ghostFootprint.visible = false;
    this._ghostFootprint.renderOrder = 4;

    this.groups.overlay.add(this._ghost);
    this.groups.overlay.add(this._ghostFootprint);
  }

  _createSelectionRing() {
    const T = this.THREE;

    this._selectionRing = new T.Mesh(
      new T.RingGeometry(0.72, 0.92, 40),
      new T.MeshBasicMaterial({
        color: 0xffd34d,
        transparent: true,
        opacity: 0.92,
        side: T.DoubleSide,
        depthWrite: false
      })
    );

    this._selectionRing.rotation.x = -Math.PI / 2;
    this._selectionRing.position.y = 0.17;
    this._selectionRing.visible = false;
    this._selectionRing.renderOrder = 6;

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

    this._ghostSignature = "";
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

    this._fountains = [];
    this._stationTiles = [];
    this._lightTiles = [];

    const push = (
      id,
      x,
      y,
      z,
      scaleX = 1,
      scaleY = 1,
      scaleZ = 1,
      rotationY = 0,
      color = null
    ) => {
      const mesh = this.propMeshes.get(id);

      if (!mesh) {
        return -1;
      }

      const index = counters.get(id);

      if (index >= MAX_PROPS) {
        return -1;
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

      return index;
    };

    const isRoadAt = (x, z) => {
      const tile = MapGrid.getTile(x, z);

      return Boolean(
        tile &&
        (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE)
      );
    };

    const roadNeighborCount = (x, z) =>
      (isRoadAt(x - 1, z) ? 1 : 0) +
      (isRoadAt(x + 1, z) ? 1 : 0) +
      (isRoadAt(x, z - 1) ? 1 : 0) +
      (isRoadAt(x, z + 1) ? 1 : 0);

    /**
     * Перекрёсток — это блок 2×2 дорожных клеток, у которого
     * каждая клетка имеет не менее 3 соседей (блок сплошной)
     * и хотя бы одна имеет 4 (подходит перпендикулярный рукав).
     *
     * Прямой участок (все клетки по 3 соседа) и Г-поворот
     * (есть клетка с 2 соседями) перекрёстком не считаются.
     */
    const isJunctionBlockAt = (x, z) => {
      if (
        !isRoadAt(x, z) ||
        !isRoadAt(x + 1, z) ||
        !isRoadAt(x, z + 1) ||
        !isRoadAt(x + 1, z + 1)
      ) {
        return false;
      }

      const a = roadNeighborCount(x, z);
      const b = roadNeighborCount(x + 1, z);
      const c = roadNeighborCount(x, z + 1);
      const d = roadNeighborCount(x + 1, z + 1);

      const min = Math.min(a, b, c, d);
      const max = Math.max(a, b, c, d);

      return min >= 3 && max >= 4;
    };

    const isIntersectionAt = (x, z) => {
      if (!isRoadAt(x, z)) {
        return false;
      }

      return (
        isJunctionBlockAt(x - 1, z - 1) ||
        isJunctionBlockAt(x, z - 1) ||
        isJunctionBlockAt(x - 1, z) ||
        isJunctionBlockAt(x, z)
      );
    };

    const runAlongX = (px, pz) => {
      let n = 1;
      let i = 1;

      while (i <= 12 && isRoadAt(px - i, pz)) {
        n += 1;
        i += 1;
      }

      i = 1;

      while (i <= 12 && isRoadAt(px + i, pz)) {
        n += 1;
        i += 1;
      }

      return n;
    };

    const runAlongZ = (px, pz) => {
      let n = 1;
      let i = 1;

      while (i <= 12 && isRoadAt(px, pz - i)) {
        n += 1;
        i += 1;
      }

      i = 1;

      while (i <= 12 && isRoadAt(px, pz + i)) {
        n += 1;
        i += 1;
      }

      return n;
    };

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile) {
          continue;
        }

        const world = MapGrid.tileToWorld(x, z);
        const top = TILE_TOP[tile.base] || 0;

        // ----------------------------------------------------
        // Разметка дорожных клеток
        // ----------------------------------------------------

        if (
          (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE) &&
          tile.overlay !== TILE_OVERLAY.CROSSWALK &&
          tile.overlay !== TILE_OVERLAY.DRIVEWAY
        ) {
          const left = isRoadAt(x - 1, z);
          const right = isRoadAt(x + 1, z);
          const up = isRoadAt(x, z - 1);
          const down = isRoadAt(x, z + 1);

          const neighbors =
            (left ? 1 : 0) + (right ? 1 : 0) + (up ? 1 : 0) + (down ? 1 : 0);

          // Перекрёстки (4 соседа) остаются без разметки.
          if (neighbors <= 3 && !isIntersectionAt(x, z)) {
            const horizCand = down && !up && (left || right);
            const vertCand = right && !left && (up || down);

            let drawH = false;
            let drawV = false;

            if (horizCand && vertCand) {
              if (runAlongX(x, z) >= runAlongZ(x, z)) {
                drawH = true;
              } else {
                drawV = true;
              }
            } else if (horizCand) {
              drawH = true;
            } else if (vertCand) {
              drawV = true;
            }

            if (drawH) {
              push("laneDash", world.x - 0.25, top + 0.021, world.z + 0.5);
              push("laneDash", world.x + 0.25, top + 0.021, world.z + 0.5);
            }

            if (drawV) {
              push("laneDash", world.x + 0.5, top + 0.021, world.z - 0.25, 1, 1, 1, Math.PI / 2);
              push("laneDash", world.x + 0.5, top + 0.021, world.z + 0.25, 1, 1, 1, Math.PI / 2);
            }

            if (right && isIntersectionAt(x + 1, z)) {
              push("stopLine", world.x + 0.36, top + 0.022, world.z);
            }

            if (left && isIntersectionAt(x - 1, z)) {
              push("stopLine", world.x - 0.36, top + 0.022, world.z);
            }

            if (down && isIntersectionAt(x, z + 1)) {
              push("stopLine", world.x, top + 0.022, world.z + 0.36, 1, 1, 1, Math.PI / 2);
            }

            if (up && isIntersectionAt(x, z - 1)) {
              push("stopLine", world.x, top + 0.022, world.z - 0.36, 1, 1, 1, Math.PI / 2);
            }
          }
        }

        if (tile.overlay === TILE_OVERLAY.NONE) {
          continue;
        }

        if (
          tile.overlay === TILE_OVERLAY.BENCH ||
          tile.overlay === TILE_OVERLAY.FOUNTAIN ||
          tile.overlay === TILE_OVERLAY.PRINT_STATION
        ) {
          continue;
        }

        switch (tile.overlay) {
          case TILE_OVERLAY.FIR:
            this._pushFir(push, world.x, world.z, top);
            break;

          case TILE_OVERLAY.DRIVEWAY:
            push("roofPlate", world.x, top + 0.014, world.z, 0.94, 1, 0.94);

            push("laneDash", world.x, top + 0.05, world.z - 0.30, 1.6, 1, 1);
            push("laneDash", world.x, top + 0.05, world.z + 0.30, 1.6, 1, 1);
            push("laneDash", world.x - 0.30, top + 0.05, world.z, 1.6, 1, 1, Math.PI / 2);
            push("laneDash", world.x + 0.30, top + 0.05, world.z, 1.6, 1, 1, Math.PI / 2);
            break;

          case TILE_OVERLAY.CROSSWALK: {
            const axis = MapGrid.getCrosswalkAxis(x, z);

            for (let i = -1; i <= 1; i += 1) {
              if (axis === "x") {
                push("crosswalkBar", world.x, top + 0.022, world.z + i * 0.30);
              } else {
                push(
                  "crosswalkBar",
                  world.x + i * 0.30,
                  top + 0.022,
                  world.z,
                  1, 1, 1,
                  Math.PI / 2
                );
              }
            }

            break;
          }

          case TILE_OVERLAY.TRAFFIC_LIGHT: {
            push("pole", world.x, top + 0.5, world.z);

            const headIndex = push(
              "head",
              world.x,
              top + 1.1,
              world.z,
              1, 1, 1, 0,
              0x39d353
            );

            if (headIndex >= 0) {
              this._lightTiles.push({ x, z, index: headIndex });
            }

            break;
          }

          case TILE_OVERLAY.STREET_LAMP:
            push("pole", world.x, top + 0.5, world.z);
            push("lampBulb", world.x, top + 1.05, world.z);
            break;

          case TILE_OVERLAY.BUS_STOP:
            for (const corner of [
              [-0.35, -0.35],
              [0.35, -0.35],
              [-0.35, 0.35],
              [0.35, 0.35]
            ]) {
              push("pillar", world.x + corner[0], top + 0.3, world.z + corner[1]);
            }

            push("roofPlate", world.x, top + 0.63, world.z, 0.95, 1, 0.95);
            push("sign", world.x + 0.4, top + 0.5, world.z + 0.4);
            break;

          case TILE_OVERLAY.DOCK_SIDE:
            push("pole", world.x, top + 0.22, world.z, 1, 0.45, 1);
            push("sign", world.x, top + 0.45, world.z);
            break;

          case TILE_OVERLAY.DOCK_WATER:
            push("roofPlate", world.x, 0.06, world.z, 0.9, 1, 0.9);
            break;

          default:
            break;
        }
      }
    }

    // --------------------------------------------------------
    // Площадь типографии: мощение и отметки станков
    // --------------------------------------------------------

    const typographies = BuildingRegistry.getBuildingsByType("typography");

    for (const typography of typographies) {
      const apronZ =
        typography.apron && Number.isFinite(typography.apron.z)
          ? typography.apron.z
          : typography.z + (typography.depth || 2);

      const width = typography.width || 1;

      for (let i = 0; i < width; i += 1) {
        const apronTile = MapGrid.getTile(typography.x + i, apronZ);

        if (!apronTile) {
          continue;
        }

        const apronWorld = MapGrid.tileToWorld(typography.x + i, apronZ);
        const apronTop = TILE_TOP[apronTile.base] || 0;

        push("parkFloor", apronWorld.x, apronTop + 0.03, apronWorld.z);

        const discIndex = push(
          "disc",
          apronWorld.x,
          apronTop + 0.07,
          apronWorld.z,
          1, 1, 1, 0,
          0xffd34d
        );

        if (discIndex >= 0) {
          this._stationTiles.push({
            x: typography.x + i,
            z: apronZ,
            index: discIndex
          });
        }
      }
    }

    // --------------------------------------------------------
    // Парки
    // --------------------------------------------------------

    const parks = BuildingRegistry.getBuildingsByType("park");

    for (const park of parks) {
      this._pushPark(push, park);
    }

    // --------------------------------------------------------
    // Сброс счётчиков инстансов
    // --------------------------------------------------------

    for (const entry of this.propMeshes.entries()) {
      const mesh = entry[1];

      mesh.count = counters.get(entry[0]) || 0;
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  _isRoad(x, z) {
    const tile = MapGrid.getTile(x, z);

    return Boolean(
      tile &&
      (tile.base === TILE_BASE.ROAD || tile.base === TILE_BASE.ROAD_BRIDGE)
    );
  }

  _pushFir(push, wx, wz, top) {
    push("firTrunk", wx, top + 0.17, wz);
    push("firCrown", wx, top + 0.6, wz);
    push("firCrownTop", wx, top + 0.95, wz);
  }

  /**
   * Парк — мощёная площадка: ели по углам,
   * фонтан в центре, скамейки вокруг фонтана спинкой наружу.
   */
  _pushPark(push, park) {
    const width = park.width || 3;
    const depth = park.depth || 3;

    const centerTileX = park.x + (width - 1) / 2;
    const centerTileZ = park.z + (depth - 1) / 2;

    const centerWorld = MapGrid.tileToWorld(centerTileX, centerTileZ);

    for (let dz = 0; dz < depth; dz += 1) {
      for (let dx = 0; dx < width; dx += 1) {
        const tile = MapGrid.getTile(park.x + dx, park.z + dz);

        if (!tile) {
          continue;
        }

        const world = MapGrid.tileToWorld(park.x + dx, park.z + dz);
        const top = TILE_TOP[tile.base] || 0;

        push("parkFloor", world.x, top + 0.03, world.z);
      }
    }

    const corners = [
      { x: park.x, z: park.z },
      { x: park.x + width - 1, z: park.z },
      { x: park.x, z: park.z + depth - 1 },
      { x: park.x + width - 1, z: park.z + depth - 1 }
    ];

    for (const corner of corners) {
      const tile = MapGrid.getTile(corner.x, corner.z);

      if (!tile || tile.overlay === TILE_OVERLAY.FIR) {
        continue;
      }

      const world = MapGrid.tileToWorld(corner.x, corner.z);

      this._pushFir(push, world.x, world.z, (TILE_TOP[tile.base] || 0) + 0.05);
    }

    const centerTile = MapGrid.getTile(
      Math.round(centerTileX),
      Math.round(centerTileZ)
    );

    const top =
      (TILE_TOP[centerTile ? centerTile.base : TILE_BASE.SIDEWALK] || 0) + 0.06;

    push("fountainRim", centerWorld.x, top + 0.075, centerWorld.z);
    push("fountainWater", centerWorld.x, top + 0.13, centerWorld.z);
    push("fountainColumn", centerWorld.x, top + 0.32, centerWorld.z);
    push("fountainBowl", centerWorld.x, top + 0.52, centerWorld.z);

    const jetIndex = push("fountainJet", centerWorld.x, top + 0.7, centerWorld.z);

    if (jetIndex >= 0) {
      this._fountains.push({
        index: jetIndex,
        x: centerWorld.x,
        y: top + 0.7,
        z: centerWorld.z,
        phase: (park.x + park.z) * 0.7
      });
    }

    const benchTiles = [
      { x: Math.round(centerTileX), z: park.z, rot: 0 },
      { x: Math.round(centerTileX), z: park.z + depth - 1, rot: Math.PI },
      { x: park.x, z: Math.round(centerTileZ), rot: Math.PI / 2 },
      { x: park.x + width - 1, z: Math.round(centerTileZ), rot: -Math.PI / 2 }
    ];

    for (const bench of benchTiles) {
      const tile = MapGrid.getTile(bench.x, bench.z);

      if (!tile) {
        continue;
      }

      const world = MapGrid.tileToWorld(bench.x, bench.z);

      this._pushBench(
        push,
        world.x,
        world.z,
        (TILE_TOP[tile.base] || 0) + 0.06,
        bench.rot
      );
    }
  }

  _pushBench(push, wx, wz, top, rot) {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const place = (id, lx, ly, lz) => {
      const x = wx + lx * cos + lz * sin;
      const z = wz - lx * sin + lz * cos;

      push(id, x, top + ly, z, 1, 1, 1, rot);
    };

    place("benchSeat", 0, 0.2, 0);
    place("benchBack", 0, 0.35, -0.115);

    place("benchLeg", -0.29, 0.09, 0);
    place("benchLeg", 0.29, 0.09, 0);

    place("benchArm", -0.35, 0.27, 0);
    place("benchArm", 0.35, 0.27, 0);
  }

  // ==========================================================
  // Здания
  // ==========================================================

  _rebuildBuildings() {
    const T = this.THREE;

    for (const view of this.buildingViews.values()) {
      this.groups.buildings.remove(view.group);
      this._disposeGroup(view.group);
    }

    this.buildingViews.clear();

    for (const building of BuildingRegistry.getAllBuildings()) {
      if (
        building.type === "busStop" ||
        building.type === "dock" ||
        building.type === "park" ||
        building.openArea
      ) {
        continue;
      }

      const group = new T.Group();

      const width = building.width;
      const depth = building.depth;

      const isDepot = building.type === "busDepot" || building.type === "seaDepot";

      const floors = Math.max(1, building.floors || 1);
      const height = isDepot ? 1.55 : floors * 0.7;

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

      if (!damaged) {
        const roof = new T.Mesh(this._geometries.roofPlate, this._materials.roof);
        roof.scale.set(width * 0.98, 1, depth * 0.98);
        roof.position.set(centerWorld.x, height + 0.04, centerWorld.z);
        roof.castShadow = true;
        group.add(roof);

        if (!isDepot) {
          const chimney = new T.Mesh(this._geometries.chimney, this._materials.chimney);
          chimney.position.set(
            centerWorld.x + width * 0.25,
            height + 0.24,
            centerWorld.z - depth * 0.2
          );
          chimney.castShadow = true;
          group.add(chimney);
        }
      }

      // Депо: широкие ворота гаража и вывеска.
      if (isDepot && building.garage) {
        const dx = building.garage.x - (building.x + (width - 1) / 2);
        const dz = building.garage.z - (building.z + (depth - 1) / 2);

        const alongX = Math.abs(dx) > Math.abs(dz);

        const gate = new T.Mesh(this._geometries.garageGate, this._materials.garage);

        if (alongX) {
          gate.scale.set(depth * 0.62, height * 0.72, 1);
          gate.rotation.y = Math.PI / 2;
          gate.position.set(
            centerWorld.x + Math.sign(dx || 1) * (width * 0.47),
            height * 0.38,
            centerWorld.z
          );
        } else {
          gate.scale.set(width * 0.62, height * 0.72, 1);
          gate.position.set(
            centerWorld.x,
            height * 0.38,
            centerWorld.z + Math.sign(dz || 1) * (depth * 0.47)
          );
        }

        group.add(gate);

        if (!damaged) {
          const sign = new T.Mesh(this._geometries.sign, this._materials.sign);
          sign.scale.set(2.6, 1.4, 1);

          sign.position.copy(gate.position);
          sign.position.y = height * 0.86;
          sign.rotation.y = gate.rotation.y;

          group.add(sign);
        }
      }

      const windowMaterial = new T.MeshStandardMaterial({
        color: damaged ? 0x111111 : 0x2b3550,
        emissive: new T.Color(0xffd98a),
        emissiveIntensity: 0
      });

      const windowRows = isDepot ? 1 : floors;
      const windowCount = Math.max(1, width * windowRows * 2);

      const windows = new T.InstancedMesh(
        this._geometries.window,
        windowMaterial,
        windowCount
      );

      let windowIndex = 0;

      for (let floor = 0; floor < windowRows; floor += 1) {
        for (let dx = 0; dx < width; dx += 1) {
          for (const side of [-1, 1]) {
            const cell = MapGrid.tileToWorld(building.x + dx, building.z);

            this._dummy.position.set(
              cell.x,
              isDepot ? height * 0.78 : floor * 0.7 + 0.42,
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

      if (building.door) {
        const doorWorld = MapGrid.tileToWorld(building.door.x, building.door.z);

        const door = new T.Mesh(this._geometries.marker, this._materials.door);
        door.position.set(
          doorWorld.x,
          0.28,
          centerWorld.z +
            Math.sign(doorWorld.z - centerWorld.z || 1) * (depth * 0.47)
        );
        group.add(door);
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
      fountain: 0x9fd0e0,
      mayorStatue: 0xcfd4de
    };

    return palette[type] || 0xb8bcc8;
  }

  _disposeGroup(group) {
    const sharedMaterials = Object.values(this._materials);
    const sharedGeometries = Object.values(this._geometries);

    group.traverse((object) => {
      if (typeof object.dispose === "function" && object.isInstancedMesh) {
        object.dispose();
      }

      if (object.geometry && !sharedGeometries.includes(object.geometry)) {
        object.geometry.dispose();
      }

      if (object.material && !sharedMaterials.includes(object.material)) {
        object.material.dispose();
      }
    });
  }

  // ==========================================================
  // Безопасный доступ к системам
  // ==========================================================

  _skyState() {
    try {
      if (CelestialSystem && typeof CelestialSystem.getSkyState === "function") {
        const state = CelestialSystem.getSkyState();

        if (state && state.sun && state.moon) {
          return state;
        }
      }
    } catch (error) {
      // Небо может быть ещё не готово.
    }

    return FALLBACK_SKY;
  }

  _printingState() {
    try {
      if (PrintingSystem && typeof PrintingSystem.getPanelState === "function") {
        const state = PrintingSystem.getPanelState();

        if (state) {
          return {
            stations: Array.isArray(state.stations) ? state.stations : [],
            activeJob: state.activeJob || null
          };
        }
      }
    } catch (error) {
      // Печать может быть ещё не готова.
    }

    return { stations: [], activeJob: null };
  }

  _trafficLights() {
    try {
      if (
        TrafficSystem &&
        typeof TrafficSystem.getTrafficLightStates === "function"
      ) {
        const list = TrafficSystem.getTrafficLightStates();

        if (Array.isArray(list)) {
          return list;
        }
      }
    } catch (error) {
      // Светофоры могут быть ещё не готовы.
    }

    return [];
  }

  _clouds() {
    try {
      const list = WeatherSystem.getClouds();

      if (Array.isArray(list)) {
        return list;
      }
    } catch (error) {
      // Погода может быть ещё не готова.
    }

    return [];
  }

  _rainZones() {
    try {
      const list = WeatherSystem.getRainZones();

      if (Array.isArray(list)) {
        return list;
      }
    } catch (error) {
      // Погода может быть ещё не готова.
    }

    return [];
  }

  // ==========================================================
  // Покадровое обновление
  // ==========================================================

  frame(deltaSeconds) {
    if (!this.initialized) {
      return;
    }

    const dt = Math.max(0, Math.min(0.05, deltaSeconds || 0));

    this._time += dt;
    this._rebuildTimer += dt;
    this._ghostTimer += dt;

    if (this._dirty && this._rebuildTimer >= REBUILD_INTERVAL) {
      this._rebuildTimer = 0;
      this.rebuild();
    }

    this._updateSky();
    this._updateCloudShadows();
    this._updateRain(dt);
    this._updateDynamicProps();
    this._updateFountains();
    this._updateWindows(dt);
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

    if (this._sun) {
      this._sun.visible = sky.sunVisible;

      if (sky.sunVisible) {
        this._sun.position.set(
          sky.sun.position.x * 150,
          sky.sun.position.y * 150 + 8,
          sky.sun.position.z * 150
        );
      }
    }

    if (this._moon) {
      this._moon.visible = sky.moonVisible;

      if (sky.moonVisible) {
        this._moon.position.set(
          sky.moon.position.x * 150,
          sky.moon.position.y * 150 + 8,
          sky.moon.position.z * 150
        );
      }
    }

    if (this._stars && this._stars.material) {
      this._stars.material.opacity = sky.starsVisible ? 0.9 : 0;
      this._stars.visible = sky.starsVisible;
    }

    // Подсветка материалов пишется только если они существуют.
    if (this._materials.lampBulb) {
      this._materials.lampBulb.emissiveIntensity = sky.isNight ? 1.2 : 0.15;
    }

    if (this._materials.jet) {
      this._materials.jet.emissiveIntensity = sky.isNight ? 0.9 : 0.45;
    }

    if (this._materials.water) {
      this._materials.water.opacity = 0.86;
    }
  }

  _updateCloudShadows() {
    const clouds = this._clouds();

    for (let i = 0; i < this._cloudShadows.length; i += 1) {
      const mesh = this._cloudShadows[i];
      const cloud = clouds[i];

      if (!cloud) {
        mesh.visible = false;
        continue;
      }

      const world = MapGrid.tileToWorld(cloud.x, cloud.z);

      mesh.visible = true;
      mesh.position.set(world.x, 0.135, world.z);
      mesh.scale.set(cloud.scale * 1.7, cloud.scale * 1.25, 1);
      mesh.material.opacity = Number.isFinite(cloud.shadowOpacity)
        ? cloud.shadowOpacity
        : 0.26;
      mesh.rotation.z = (cloud.shapeSeed || 0) * 0.001;
    }
  }

  _updateRain(deltaSeconds) {
    const zones = this._rainZones();

    if (!zones.length) {
      if (this._rain.visible) {
        this._rain.visible = false;
      }

      return;
    }

    this._rain.visible = true;

    const attribute = this._rain.geometry.attributes.position;
    const positions = attribute.array;
    const seeds = this._rain.userData.seeds;

    let windDirection = 0;
    let windStrength = 0.5;

    try {
      const state = WeatherSystem.getState();

      if (state) {
        windDirection = Number.isFinite(state.windDirection) ? state.windDirection : 0;
        windStrength = Number.isFinite(state.windStrength) ? state.windStrength : 0.5;
      }
    } catch (error) {
      // Используем значения по умолчанию.
    }

    const windX = Math.cos(windDirection) * windStrength * deltaSeconds;
    const windZ = Math.sin(windDirection) * windStrength * deltaSeconds;

    for (let i = 0; i < RAIN_PARTICLES; i += 1) {
      const zone = zones[i % zones.length];
      const center = MapGrid.tileToWorld(zone.x, zone.z);

      const y = positions[i * 3 + 1];

      if (y < -1 || y === -100) {
        const angle = seeds[i] * Math.PI * 2;
        const radius = (zone.radius || 4) * Math.sqrt((i % 97) / 97);

        positions[i * 3] = center.x + Math.cos(angle) * radius;
        positions[i * 3 + 1] = 8 + seeds[i] * 7;
        positions[i * 3 + 2] = center.z + Math.sin(angle) * radius;

        continue;
      }

      positions[i * 3] += windX;
      positions[i * 3 + 1] = y - (15 + seeds[i] * 9) * deltaSeconds;
      positions[i * 3 + 2] += windZ;
    }

    attribute.needsUpdate = true;
  }

  /**
   * Цвет печатных станков и светофоров обновляется
   * только по известным клеткам, а не по всей карте.
   */
  _updateDynamicProps() {
    if (this._stationTiles.length > 0) {
      const printing = this._printingState();

      const stationByTile = new Map();

      for (const station of printing.stations) {
        if (
          station &&
          Number.isFinite(station.x) &&
          Number.isFinite(station.z)
        ) {
          stationByTile.set(`${station.x},${station.z}`, station);
        }
      }

      const mesh = this.propMeshes.get("disc");

      if (mesh && mesh.instanceColor) {
        for (const entry of this._stationTiles) {
          if (entry.index >= mesh.count) {
            continue;
          }

          const station = stationByTile.get(`${entry.x},${entry.z}`);
          const occupied = station && station.state === "occupied";

          this._color.setHex(occupied ? 0x39d353 : 0xffd34d);
          mesh.setColorAt(entry.index, this._color);
        }

        mesh.instanceColor.needsUpdate = true;
      }
    }

    if (this._lightTiles.length > 0) {
      const lights = this._trafficLights();

      const lightByTile = new Map();

      for (const light of lights) {
        if (light && Number.isFinite(light.x) && Number.isFinite(light.z)) {
          lightByTile.set(`${light.x},${light.z}`, light);
        }
      }

      const mesh = this.propMeshes.get("head");

      if (mesh && mesh.instanceColor) {
        for (const entry of this._lightTiles) {
          if (entry.index >= mesh.count) {
            continue;
          }

          const light = lightByTile.get(`${entry.x},${entry.z}`);
          const green = !light || light.phase === 0;

          this._color.setHex(green ? 0x39d353 : 0xff5d5d);
          mesh.setColorAt(entry.index, this._color);
        }

        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  _updateFountains() {
    if (!this._fountains || !this._fountains.length) {
      return;
    }

    const mesh = this.propMeshes.get("fountainJet");

    if (!mesh) {
      return;
    }

    for (const fountain of this._fountains) {
      if (fountain.index >= mesh.count) {
        continue;
      }

      const wave = Math.sin(this._time * 3.4 + fountain.phase);
      const height = 0.75 + wave * 0.28;

      this._dummy.position.set(
        fountain.x,
        fountain.y + (height - 1) * 0.14,
        fountain.z
      );

      this._dummy.rotation.set(0, this._time * 0.6, 0);
      this._dummy.scale.set(0.85 + wave * 0.12, height, 0.85 + wave * 0.12);
      this._dummy.updateMatrix();

      mesh.setMatrixAt(fountain.index, this._dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;

    if (this._materials.water) {
      this._materials.water.emissiveIntensity =
        0.32 + Math.sin(this._time * 2.1) * 0.12;
    }
  }

  _updateWindows(deltaSeconds) {
    this._windowTimer += deltaSeconds;

    if (this._windowTimer < WINDOW_REFRESH_INTERVAL) {
      return;
    }

    this._windowTimer = 0;

    const sky = this._skyState();
    const printing = Boolean(this._printingState().activeJob);

    for (const view of this.buildingViews.values()) {
      const building = view.building;

      if (building.state !== BUILDING_STATE.NORMAL) {
        view.windowMaterial.emissiveIntensity = 0;
        continue;
      }

      if (building.type === "typography") {
        view.windowMaterial.emissiveIntensity = printing ? 1.15 : 0;
        continue;
      }

      if (!building.residential) {
        view.windowMaterial.emissiveIntensity = sky.isNight ? 0.4 : 0;
        continue;
      }

      if (!sky.isNight && sky.sunVisible) {
        view.windowMaterial.emissiveIntensity = 0;
        continue;
      }

      let slots = [];

      try {
        const list = BuildingRegistry.getHousingSlots(building.id);

        if (Array.isArray(list)) {
          slots = list;
        }
      } catch (error) {
        slots = [];
      }

      const occupied = slots.filter((slot) => slot && slot.occupiedBy).length;
      const ratio = slots.length ? occupied / slots.length : 0;

      view.windowMaterial.emissiveIntensity = 0.25 + ratio * 0.95;
    }
  }

  _updateGhost() {
    if (!BuildSystem.active || !BuildSystem.currentItem || !this._hoverTile) {
      this._ghost.visible = false;
      this._ghostFootprint.visible = false;
      return;
    }

    const item = BuildSystem.currentItem;

    const signature =
      `${item.id}:${this._hoverTile.x},${this._hoverTile.z}:` +
      `${BuildSystem.rotation}:${BuildSystem.typographyLevel}`;

    if (
      signature !== this._ghostSignature ||
      this._ghostTimer >= GHOST_REFRESH_INTERVAL ||
      !this._ghostCache
    ) {
      this._ghostTimer = 0;
      this._ghostSignature = signature;

      try {
        this._ghostCache = BuildSystem.getGhost(
          this._hoverTile.x,
          this._hoverTile.z
        );
      } catch (error) {
        this._ghostCache = null;
      }
    }

    const ghost = this._ghostCache;

    if (!ghost || !ghost.active) {
      this._ghost.visible = false;
      this._ghostFootprint.visible = false;
      return;
    }

    const center = MapGrid.tileToWorld(
      ghost.x + (ghost.width - 1) / 2,
      ghost.z + (ghost.depth - 1) / 2
    );

    const color =
      !ghost.valid || !ghost.canAfford
        ? 0xff5d5d
        : ghost.warnings && ghost.warnings.length
          ? 0xffd34d
          : 0x7dff9b;

    const pulse = 0.26 + Math.sin(this._time * 5) * 0.06;

    this._ghost.visible = true;
    this._ghost.position.set(center.x, 0.3, center.z);
    this._ghost.scale.set(ghost.width, 1, ghost.depth);
    this._ghost.material.color.setHex(color);
    this._ghost.material.opacity = pulse;
    this._ghostEdges.material.color.setHex(color);

    this._ghostFootprint.visible = true;
    this._ghostFootprint.position.set(center.x, 0.14, center.z);
    this._ghostFootprint.scale.set(ghost.width, ghost.depth, 1);
    this._ghostFootprint.material.color.setHex(color);
  }

  _updateSelection() {
    let selection = null;

    try {
      selection = UIManager.getSelection();
    } catch (error) {
      selection = null;
    }

    if (!selection) {
      this._selectionRing.visible = false;
      return;
    }

    let tileX = null;
    let tileZ = null;
    let span = 1;

    if (selection.type === "building" || selection.type === "depot") {
      const building = BuildingRegistry.getBuilding(selection.id);

      if (building) {
        tileX = building.x + (building.width - 1) / 2;
        tileZ = building.z + (building.depth - 1) / 2;
        span = Math.max(building.width || 1, building.depth || 1);
      }
    } else if (selection.data && Number.isFinite(selection.data.x)) {
      tileX = selection.data.x;
      tileZ = selection.data.z;
    }

    if (tileX === null || tileZ === null) {
      this._selectionRing.visible = false;
      return;
    }

    const world = MapGrid.tileToWorld(tileX, tileZ);
    const pulse = 1 + Math.sin(this._time * 4) * 0.05;
    const scale = Math.max(0.62, span * 0.62) * pulse;

    this._selectionRing.visible = true;
    this._selectionRing.position.set(world.x, 0.17, world.z);
    this._selectionRing.scale.set(scale, scale, 1);
    this._selectionRing.material.opacity = 0.78 + Math.sin(this._time * 4) * 0.14;
  }

  // ==========================================================
  // Пикинг
  // ==========================================================

  setHoverTile(tileX, tileZ) {
    if (
      !Number.isFinite(tileX) ||
      !Number.isFinite(tileZ) ||
      !MapGrid.isInBounds(tileX, tileZ)
    ) {
      this._hoverTile = null;
      this._ghostSignature = "";
      return;
    }

    if (
      this._hoverTile &&
      this._hoverTile.x === tileX &&
      this._hoverTile.z === tileZ
    ) {
      return;
    }

    this._hoverTile = { x: tileX, z: tileZ };
    this._ghostSignature = "";
  }

  registerPickable(object, meta) {
    if (!object) {
      return;
    }

    object.userData.pickMeta = meta;

    if (!this.pickables.includes(object)) {
      this.pickables.push(object);
    }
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

    if (!rect.width || !rect.height) {
      return null;
    }

    this._pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointer, camera);

    // --- Живые сущности ---
    let entity = null;
    let entityDistance = Infinity;

    if (this.pickables.length) {
      const hits = this._raycaster.intersectObjects(this.pickables, true);

      if (hits.length) {
        let node = hits[0].object;

        while (node && !node.userData.pickMeta) {
          node = node.parent;
        }

        if (node && node.userData.pickMeta) {
          entity = node.userData.pickMeta;
          entityDistance = hits[0].distance;
        }
      }
    }

    // --- Корпуса зданий ---
    let building = null;
    let buildingDistance = Infinity;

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
        buildingDistance = buildingHits[0].distance;
      }
    }

    // --- Земля ---
    let tile = null;

    const hit = this._raycaster.ray.intersectPlane(
      this._groundPlane,
      this._hitPoint
    );

    if (hit) {
      const coords = MapGrid.worldToTile(hit.x, hit.z);

      if (MapGrid.isInBounds(coords.x, coords.z)) {
        tile = coords;

        if (!building) {
          const mapTile = MapGrid.getTile(tile.x, tile.z);

          if (mapTile && mapTile.objectId) {
            building = BuildingRegistry.getBuilding(mapTile.objectId);
          }

          if (!building) {
            building = this._findAreaBuildingAt(tile.x, tile.z);
          }
        }
      }
    }

    // Ближайший объект важнее дальней сущности.
    if (entity && building && buildingDistance < entityDistance - 0.4) {
      entity = null;
    }

    if (!entity && building) {
      entity = {
        type:
          building.type === "busDepot" || building.type === "seaDepot"
            ? "depot"
            : "building",
        id: building.id
      };
    }

    return { tile, entity, building };
  }

  /**
   * Парк, остановка и причал не занимают клетку как корпус,
   * поэтому ищем их по границам площадки.
   */
  _findAreaBuildingAt(x, z) {
    let buildings = [];

    try {
      const list = BuildingRegistry.getAllBuildings();

      if (Array.isArray(list)) {
        buildings = list;
      }
    } catch (error) {
      return null;
    }

    for (const building of buildings) {
      if (
        building.type !== "park" &&
        building.type !== "busStop" &&
        building.type !== "dock" &&
        !building.openArea
      ) {
        continue;
      }

      const width = building.width || 1;
      const depth = building.depth || 1;

      if (
        x >= building.x &&
        x < building.x + width &&
        z >= building.z &&
        z < building.z + depth
      ) {
        return building;
      }
    }

    return null;
  }

  getTileFromScreen(clientX, clientY) {
    const canvas = Renderer.getCanvas();
    const camera = Renderer.getCamera();

    if (!canvas || !camera) {
      return null;
    }

    const rect = canvas.getBoundingClientRect();

    if (!rect.width || !rect.height) {
      return null;
    }

    this._pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointer, camera);

    const hit = this._raycaster.ray.intersectPlane(
      this._groundPlane,
      this._hitPoint
    );

    if (!hit) {
      return null;
    }

    const coords = MapGrid.worldToTile(hit.x, hit.z);

    return MapGrid.isInBounds(coords.x, coords.z) ? coords : null;
  }

  // ==========================================================
  // Освобождение ресурсов
  // ==========================================================

  dispose() {
    if (!this.initialized) {
      return;
    }

    for (const off of this._unsubscribes) {
      try {
        off();
      } catch (error) {
        // Подписка могла быть уже снята.
      }
    }

    this._unsubscribes = [];

    for (const view of this.buildingViews.values()) {
      this.groups.buildings.remove(view.group);
      this._disposeGroup(view.group);
    }

    this.buildingViews.clear();
    this.pickables = [];

    for (const mesh of this.terrainMeshes.values()) {
      this.groups.terrain.remove(mesh);

      if (typeof mesh.dispose === "function") {
        mesh.dispose();
      }

      mesh.material.dispose();
    }

    this.terrainMeshes.clear();

    for (const mesh of this.propMeshes.values()) {
      this.groups.props.remove(mesh);

      if (typeof mesh.dispose === "function") {
        mesh.dispose();
      }
    }

    this.propMeshes.clear();

    for (const geometry of Object.values(this._geometries)) {
      geometry.dispose();
    }

    for (const material of Object.values(this._materials)) {
      material.dispose();
    }

    this._geometries = {};
    this._materials = {};

    if (this._cloudTexture) {
      this._cloudTexture.dispose();
      this._cloudTexture = null;
    }

    if (this._cloudGeometry) {
      this._cloudGeometry.dispose();
      this._cloudGeometry = null;
    }

    for (const mesh of this._cloudShadows) {
      mesh.material.dispose();
      this.groups.fx.remove(mesh);
    }

    this._cloudShadows = [];

    if (this._rain) {
      this._rain.geometry.dispose();
      this._rain.material.dispose();
      this.groups.fx.remove(this._rain);
      this._rain = null;
    }

    if (this._stars) {
      this._stars.geometry.dispose();
      this._stars.material.dispose();
      this.groups.sky.remove(this._stars);
      this._stars = null;
    }

    for (const body of [this._sun, this._moon]) {
      if (!body) {
        continue;
      }

      body.traverse((object) => {
        if (object.geometry) {
          object.geometry.dispose();
        }

        if (object.material) {
          object.material.dispose();
        }
      });

      this.groups.sky.remove(body);
    }

    this._sun = null;
    this._moon = null;

    for (const group of Object.values(this.groups)) {
      if (group.parent) {
        group.parent.remove(group);
      }
    }

    this.groups = {};

    this._stationTiles = [];
    this._lightTiles = [];
    this._fountains = [];

    this._ghost = null;
    this._ghostEdges = null;
    this._ghostFootprint = null;
    this._selectionRing = null;
    this._grid = null;

    this.initialized = false;
  }
}

export const WorldView = new WorldViewClass();

export default WorldView;