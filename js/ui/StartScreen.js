// ============================================================
// БУКВОГРАД
// Стартовое меню: компактная центральная карточка
// Файл: js/ui/StartScreen.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import SaveManager from "../core/SaveManager.js";

import UIManager, { createElement, clearElement } from "./UIManager.js";

import MapGrid from "../world/MapGrid.js";
import WorldGenerator from "../world/WorldGenerator.js";
import BuildingRegistry from "../buildings/BuildingRegistry.js";
import { EntityManager } from "../entities/EntityManager.js";

import EconomySystem from "../economy/EconomySystem.js";
import LetterSystem from "../letters/LetterSystem.js";
import RabbitSystem from "../entities/RabbitSystem.js";
import TransportSystem from "../transport/TransportSystem.js";
import DisasterSystem from "../city/DisasterSystem.js";

const DIFFICULTY_ORDER = ["sandbox", "normal", "hardcore"];

const STYLE_ID = "bukvograd-start-screen-style";

const PALETTE = {
  amber: "#ffd34d",
  amberDeep: "#ffb800",
  ink: "#080c20",
  surface: "rgba(18, 23, 44, 0.94)",
  surfaceSoft: "rgba(255, 255, 255, 0.045)",
  border: "rgba(255, 255, 255, 0.12)",
  borderStrong: "rgba(255, 211, 77, 0.34)",
  text: "#eef1f8",
  muted: "rgba(238, 241, 248, 0.58)",
  success: "#7dff9b",
  danger: "#ff5d5d",
  cyan: "#4fd6ff"
};

function injectStyle() {
  if (document.getElementById(STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");
  style.id = STYLE_ID;

  style.textContent = `
#loadingScreen.start-screen {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow: auto;
  background:
    radial-gradient(900px 520px at 22% 12%, rgba(79, 214, 255, 0.16), transparent 62%),
    radial-gradient(760px 520px at 82% 84%, rgba(255, 211, 77, 0.14), transparent 60%),
    linear-gradient(160deg, #070b1c 0%, #101736 52%, #070b1c 100%);
}

#loadingScreen.start-screen::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.5;
  background-image:
    linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px);
  background-size: 46px 46px;
  mask-image: radial-gradient(circle at 50% 45%, #000 0%, transparent 76%);
  -webkit-mask-image: radial-gradient(circle at 50% 45%, #000 0%, transparent 76%);
}

.start-shell {
  position: relative;
  width: min(430px, calc(100vw - 32px));
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 22px 22px 18px;
  border-radius: 20px;
  background: ${PALETTE.surface};
  border: 1px solid ${PALETTE.border};
  box-shadow:
    0 26px 70px rgba(0, 0, 0, 0.62),
    0 0 0 1px rgba(255, 211, 77, 0.08) inset,
    0 1px 0 rgba(255, 255, 255, 0.08) inset;
  backdrop-filter: blur(14px);
  animation: start-shell-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes start-shell-in {
  from { opacity: 0; transform: translateY(16px) scale(0.975); }
  to   { opacity: 1; transform: none; }
}

.start-shell::-webkit-scrollbar { width: 9px; }
.start-shell::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 999px;
}
.start-shell::-webkit-scrollbar-thumb {
  background: linear-gradient(${PALETTE.amber}, ${PALETTE.amberDeep});
  border-radius: 999px;
  border: 2px solid rgba(18, 23, 44, 0.94);
}
.start-shell::-webkit-scrollbar-thumb:hover { background: ${PALETTE.amber}; }
.start-shell { scrollbar-width: thin; scrollbar-color: ${PALETTE.amberDeep} rgba(255,255,255,0.05); }

.start-brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.start-brand-name {
  font-size: 27px;
  font-weight: 900;
  letter-spacing: 0.5px;
  line-height: 1;
  background: linear-gradient(96deg, ${PALETTE.amber} 0%, #fff3c4 46%, ${PALETTE.cyan} 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.start-tagline {
  text-align: center;
  font-size: 11.5px;
  line-height: 1.45;
  color: ${PALETTE.muted};
  margin-top: -4px;
}

.start-block {
  border-radius: 13px;
  border: 1px solid ${PALETTE.border};
  background: ${PALETTE.surfaceSoft};
  padding: 11px 12px;
}

.start-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.start-block-title {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1.1px;
  text-transform: uppercase;
  color: ${PALETTE.muted};
}

.start-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 7px;
}

.start-stat {
  border-radius: 10px;
  padding: 7px 6px;
  text-align: center;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
}

.start-stat-value {
  font-size: 16px;
  font-weight: 900;
  line-height: 1.15;
}

.start-stat-label {
  font-size: 9.5px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: ${PALETTE.muted};
  margin-top: 2px;
}

.start-empty {
  font-size: 11.5px;
  line-height: 1.45;
  color: ${PALETTE.muted};
  text-align: center;
}

.start-saved-at {
  font-size: 10px;
  color: ${PALETTE.muted};
  text-align: center;
  margin-top: 7px;
}

.start-difficulty-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.start-difficulty-grid .btn {
  width: 100%;
  padding: 8px 4px;
  font-size: 11.5px;
  font-weight: 700;
  border-radius: 9px;
}

.start-difficulty-hint {
  margin-top: 8px;
  min-height: 30px;
  font-size: 10.5px;
  line-height: 1.4;
  text-align: center;
  color: ${PALETTE.muted};
}

.start-actions {
  display: grid;
  gap: 8px;
}

.start-actions .btn {
  width: 100%;
  padding: 11px 12px;
  font-size: 13.5px;
  font-weight: 800;
  border-radius: 11px;
}

.start-primary {
  background: linear-gradient(100deg, ${PALETTE.amber} 0%, ${PALETTE.amberDeep} 100%) !important;
  color: ${PALETTE.ink} !important;
  border-color: ${PALETTE.amberDeep} !important;
  box-shadow: 0 8px 22px rgba(255, 184, 0, 0.26);
}

.start-primary:hover:not(:disabled) {
  filter: brightness(1.07);
  box-shadow: 0 10px 26px rgba(255, 184, 0, 0.34);
}

.start-progress-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.start-progress-fill {
  width: 0%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, ${PALETTE.cyan}, ${PALETTE.amber});
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.start-progress-text {
  font-size: 10.5px;
  text-align: center;
  color: ${PALETTE.muted};
  min-height: 14px;
}

.start-error {
  font-size: 11px;
  line-height: 1.4;
  text-align: center;
  color: ${PALETTE.danger};
  border: 1px solid rgba(255, 93, 93, 0.34);
  background: rgba(255, 93, 93, 0.1);
  border-radius: 10px;
  padding: 8px 10px;
}

.start-version {
  font-size: 10px;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  text-align: center;
  color: rgba(238, 241, 248, 0.36);
}

@media (max-height: 620px) {
  .start-shell { gap: 10px; padding: 16px 16px 14px; }
  .start-brand-name { font-size: 23px; }
  .start-tagline { display: none; }
}
`;

  document.head.appendChild(style);
}

class StartScreenClass {
  constructor() {
    this.initialized = false;
    this.difficultyId = "normal";
    this.busy = false;
    this.elements = {};
    this.difficultyButtons = new Map();
    this._coreProvidersRegistered = false;
    this._handlers = {};
  }

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const container = UIManager.getContainer(CONFIG.UI_IDS.loadingScreen);

    if (!container) {
      console.warn("[StartScreen] Контейнер стартового экрана не найден.");
      return false;
    }

    injectStyle();

    this._registerCoreSaveProviders();
    this._build(container);

    this.initialized = true;

    this.refreshSaveInfo();
    this._updateDifficultyButtons();

    EventBus.emit(EVENTS.START_MENU.OPENED, {
      version: CONFIG.VERSION,
      hasSave: SaveManager.hasSave()
    });

    return true;
  }

  setHandlers(handlers) {
    this._handlers = handlers || {};
  }

  _registerCoreSaveProviders() {
    if (this._coreProvidersRegistered) {
      return;
    }

    SaveManager.registerProvider(
      "map",
      {
        serialize: () => MapGrid.serialize(),
        deserialize: (data) => MapGrid.deserialize(data)
      },
      { priority: 130 }
    );

    SaveManager.registerProvider(
      "buildings",
      {
        serialize: () => BuildingRegistry.serialize(),
        deserialize: (data) => BuildingRegistry.deserialize(data)
      },
      { priority: 125 }
    );

    SaveManager.registerProvider(
      "entities",
      {
        serialize: () => EntityManager.serialize(),
        deserialize: (data) => EntityManager.deserialize(data),
        getSummary: () => ({
          residents: LetterSystem.getPopulationSummary().active
        })
      },
      { priority: 120 }
    );

    SaveManager.registerProvider(
      "time",
      {
        serialize: () => TimeManager.serialize(),
        deserialize: (data) => TimeManager.deserialize(data)
      },
      { priority: 115 }
    );

    this._coreProvidersRegistered = true;
  }

  // ==========================================================
  // Компоновка: одна компактная карточка по центру
  // ==========================================================

  _build(container) {
    clearElement(container);

    container.className = "loading-screen start-screen";

    const shell = createElement("div", { className: "start-shell" });
    this.elements.shell = shell;

    // Бренд -----------------------------------------------------
    const brand = createElement("div", { className: "start-brand" }, [
      this._createLogo(52),
      createElement("div", { className: "start-brand-name", text: "Буквоград" })
    ]);

    const tagline = createElement("div", {
      className: "start-tagline",
      text: "Город живого алфавита · градостроительный симулятор"
    });

    // Сохранённый город ----------------------------------------
    this.elements.saveCard = createElement("div", { className: "start-block" });

    // Сложность -------------------------------------------------
    this.difficultyButtons.clear();

    const difficultyGrid = createElement("div", {
      className: "start-difficulty-grid"
    });

    for (const id of DIFFICULTY_ORDER) {
      const difficulty = CONFIG.START_MENU.difficulties[id];

      if (!difficulty) {
        continue;
      }

      const button = UIManager.createButton({
        label: difficulty.label,
        title: difficulty.description,
        onClick: () => this.selectDifficulty(id)
      });

      UIManager.attachTooltip(button, difficulty.description);

      this.difficultyButtons.set(id, button);
      difficultyGrid.appendChild(button);
    }

    this.elements.difficultyHint = createElement("div", {
      className: "start-difficulty-hint",
      text: ""
    });

    const difficultyBlock = createElement("div", { className: "start-block" }, [
      createElement("div", { className: "start-block-head" }, [
        createElement("span", {
          className: "start-block-title",
          text: "Сложность"
        })
      ]),
      difficultyGrid,
      this.elements.difficultyHint
    ]);

    // Действия --------------------------------------------------
    this.elements.foundButton = UIManager.createButton({
      label: CONFIG.START_MENU.buttons.foundCity,
      active: true,
      className: "start-primary",
      onClick: () => this.foundCity()
    });

    this.elements.restoreButton = UIManager.createButton({
      label: CONFIG.START_MENU.buttons.restoreCity,
      onClick: () => this.restoreCity()
    });

    const actions = createElement("div", { className: "start-actions" }, [
      this.elements.foundButton,
      this.elements.restoreButton
    ]);

    // Прогресс --------------------------------------------------
    this.elements.progressFill = createElement("div", {
      className: "start-progress-fill"
    });

    const progressTrack = createElement("div", {
      className: "start-progress-track"
    }, [this.elements.progressFill]);

    this.elements.progressText = createElement("div", {
      className: "start-progress-text",
      text: "Выберите сложность и основать город"
    });

    this.elements.error = createElement("div", {
      className: "start-error",
      text: ""
    });
    this.elements.error.hidden = true;

    const version = createElement("div", {
      className: "start-version",
      text: "Версия " + CONFIG.VERSION
    });

    shell.appendChild(brand);
    shell.appendChild(tagline);
    shell.appendChild(this.elements.saveCard);
    shell.appendChild(difficultyBlock);
    shell.appendChild(actions);
    shell.appendChild(progressTrack);
    shell.appendChild(this.elements.progressText);
    shell.appendChild(this.elements.error);
    shell.appendChild(version);

    container.appendChild(shell);

    UIManager.containers.loadingText = this.elements.progressText;
    UIManager.containers.loadingFill = this.elements.progressFill;
    UIManager.containers.loadingError = this.elements.error;
  }

  _createLogo(size) {
    const ns = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 64 64");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("aria-label", "Буквоград");
    svg.style.flexShrink = "0";
    svg.style.filter = "drop-shadow(0 6px 16px rgba(255,184,0,0.32))";

    const defs = document.createElementNS(ns, "defs");

    const gradient = document.createElementNS(ns, "linearGradient");
    gradient.setAttribute("id", "bukvogradStartLogoFill");
    gradient.setAttribute("x1", "0");
    gradient.setAttribute("y1", "0");
    gradient.setAttribute("x2", "1");
    gradient.setAttribute("y2", "1");

    const stopA = document.createElementNS(ns, "stop");
    stopA.setAttribute("offset", "0%");
    stopA.setAttribute("stop-color", PALETTE.amber);

    const stopB = document.createElementNS(ns, "stop");
    stopB.setAttribute("offset", "100%");
    stopB.setAttribute("stop-color", PALETTE.amberDeep);

    gradient.appendChild(stopA);
    gradient.appendChild(stopB);
    defs.appendChild(gradient);
    svg.appendChild(defs);

    const hexagon = document.createElementNS(ns, "polygon");
    hexagon.setAttribute("points", "32,3 57,17.5 57,46.5 32,61 7,46.5 7,17.5");
    hexagon.setAttribute("fill", "url(#bukvogradStartLogoFill)");
    hexagon.setAttribute("stroke", "#2c3a66");
    hexagon.setAttribute("stroke-width", "2");
    svg.appendChild(hexagon);

    const sharedEdge = document.createElementNS(ns, "path");
    sharedEdge.setAttribute("d", "M30 17 L34 47");
    sharedEdge.setAttribute("stroke", "#000000");
    sharedEdge.setAttribute("stroke-width", "4");
    sharedEdge.setAttribute("stroke-linecap", "round");
    sharedEdge.setAttribute("fill", "none");
    svg.appendChild(sharedEdge);

    const letterA = document.createElementNS(ns, "path");
    letterA.setAttribute("d", "M30 17 L18 47 M22.5 36 L32 36");
    letterA.setAttribute("stroke", "#000000");
    letterA.setAttribute("stroke-width", "4");
    letterA.setAttribute("stroke-linecap", "round");
    letterA.setAttribute("fill", "none");
    svg.appendChild(letterA);

    const letterB = document.createElementNS(ns, "path");
    letterB.setAttribute(
      "d",
      "M30 17 L46 17 M32.5 32 L41 32 Q47 32 47 39.5 Q47 47 41 47 L34 47"
    );
    letterB.setAttribute("stroke", "#000000");
    letterB.setAttribute("stroke-width", "4");
    letterB.setAttribute("stroke-linecap", "round");
    letterB.setAttribute("stroke-linejoin", "round");
    letterB.setAttribute("fill", "none");
    svg.appendChild(letterB);

    return svg;
  }

  // ==========================================================
  // Карточка сохранения
  // ==========================================================

  refreshSaveInfo() {
    const card = this.elements.saveCard;

    if (!card) {
      return;
    }

    clearElement(card);

    const info = SaveManager.getSaveInfo();

    card.appendChild(
      createElement("div", { className: "start-block-head" }, [
        createElement("span", {
          className: "start-block-title",
          text: "Сохранённый город"
        }),
        info
          ? UIManager.createBadge("v" + (info.version || CONFIG.VERSION), true)
          : null
      ].filter(Boolean))
    );

    if (!info) {
      card.appendChild(
        createElement("div", {
          className: "start-empty",
          text: "Сохранения нет. Основать новый город?"
        })
      );

      if (this.elements.restoreButton) {
        this.elements.restoreButton.disabled = true;
      }

      return;
    }

    const summary = info.summary || {};

    const residents = Number.isFinite(summary.residents) ? summary.residents : 0;
    const words = Number.isFinite(summary.wordsTotal) ? summary.wordsTotal : 0;
    const tokens = summary.tokensInfinite
      ? "∞"
      : UIManager.formatTokens(summary.tokens || 0);

    const stats = createElement("div", { className: "start-stats" }, [
      this._stat(UIManager.formatNumber(residents), "жителей", PALETTE.cyan),
      this._stat(UIManager.formatNumber(words), "слов", PALETTE.success),
      this._stat(tokens + "₮", "токенов", PALETTE.amber)
    ]);

    card.appendChild(stats);

    if (info.savedAt) {
      const date = new Date(info.savedAt);

      if (!Number.isNaN(date.getTime())) {
        card.appendChild(
          createElement("div", {
            className: "start-saved-at",
            text: date.toLocaleString("ru-RU")
          })
        );
      }
    }

    if (this.elements.restoreButton) {
      this.elements.restoreButton.disabled = this.busy;
    }
  }

  _stat(value, label, hue) {
    return createElement("div", { className: "start-stat" }, [
      createElement("div", {
        className: "start-stat-value",
        text: value,
        style: { color: hue }
      }),
      createElement("div", { className: "start-stat-label", text: label })
    ]);
  }

  // ==========================================================
  // Сложность
  // ==========================================================

  selectDifficulty(difficultyId) {
    if (this.busy) {
      return;
    }

    if (!CONFIG.START_MENU.difficulties[difficultyId]) {
      return;
    }

    this.difficultyId = difficultyId;

    this._updateDifficultyButtons();

    EventBus.emit(EVENTS.START_MENU.DIFFICULTY_CHANGED, {
      difficulty: difficultyId
    });

    EventBus.emit(EVENTS.GAME.DIFFICULTY_SELECTED, {
      difficulty: difficultyId
    });
  }

  _updateDifficultyButtons() {
    for (const [id, button] of this.difficultyButtons.entries()) {
      UIManager.setActive(button, id === this.difficultyId);
    }

    const difficulty = CONFIG.START_MENU.difficulties[this.difficultyId];

    if (this.elements.difficultyHint) {
      this.elements.difficultyHint.textContent = difficulty
        ? difficulty.description
        : "";
    }
  }

  // ==========================================================
  // Показ и скрытие
  // ==========================================================

  show() {
    UIManager.showLoading();

    this.busy = false;

    if (this.elements.foundButton) {
      this.elements.foundButton.disabled = false;
    }

    if (this.elements.error) {
      this.elements.error.hidden = true;
    }

    for (const button of this.difficultyButtons.values()) {
      if (button) {
        button.disabled = false;
      }
    }

    UIManager.setLoadingProgress(0);
    UIManager.setLoadingText("Выберите сложность и основать город");

    this.refreshSaveInfo();
    this._updateDifficultyButtons();

    EventBus.emit(EVENTS.START_MENU.OPENED, {
      version: CONFIG.VERSION,
      hasSave: SaveManager.hasSave()
    });
  }

  hide() {
    UIManager.showUI();

    EventBus.emit(EVENTS.START_MENU.CLOSED, {});
  }

  // ==========================================================
  // Основание города
  // ==========================================================

  foundCity() {
    if (this.busy) {
      return;
    }

    const difficultyId = this.difficultyId;

    EventBus.emit(EVENTS.START_MENU.FOUND_CITY_CLICKED, {
      difficulty: difficultyId
    });

    if (typeof this._handlers.foundCity === "function") {
      this._handlers.foundCity(difficultyId);
      return;
    }

    const steps = [
      {
        label: "Подготовка города…",
        action: () => {
          EventBus.emit(EVENTS.GAME.RESET_REQUESTED, {
            difficulty: difficultyId
          });

          EconomySystem.resetForNewGame(difficultyId);
          DisasterSystem.setDifficulty(difficultyId);
        }
      },
      {
        label: "Генерация карты, реки и кварталов…",
        action: () => {
          TimeManager.reset();
          WorldGenerator.generate();
        }
      },
      {
        label: "Проверка депо, станков и маршрутов…",
        action: () => {
          const routes = TransportSystem.getAllRoutes();
          const rabbits = RabbitSystem.getActiveRabbits();

          console.info(
            "[StartScreen] Город основан: маршрутов " + routes.length +
            ", кроликов " + rabbits.length
          );
        }
      },
      {
        label: "Запуск симуляции…",
        action: () => {
          SaveManager.save({ manual: true });

          EventBus.emit(EVENTS.GAME.NEW_CITY_FOUNDED, {
            difficulty: difficultyId
          });

          EventBus.emit(EVENTS.GAME.STARTED, {
            difficulty: difficultyId,
            restored: false
          });
        }
      }
    ];

    this._runSequence(steps, () => {
      this.hide();

      const label = CONFIG.START_MENU.difficulties[difficultyId]
        ? CONFIG.START_MENU.difficulties[difficultyId].label
        : difficultyId;

      UIManager.notify("Буквоград основан · " + label, "success", 4);
    });
  }

  // ==========================================================
  // Восстановление города
  // ==========================================================

  restoreCity() {
    if (this.busy) {
      return;
    }

    if (!SaveManager.hasSave()) {
      UIManager.notify("Сохранение не найдено", "warning", 3);
      this.refreshSaveInfo();
      return;
    }

    EventBus.emit(EVENTS.START_MENU.RESTORE_CITY_CLICKED, {});

    if (typeof this._handlers.restoreCity === "function") {
      this._handlers.restoreCity();
      return;
    }

    const steps = [
      {
        label: "Чтение сохранения…",
        action: () => {
          this._registerCoreSaveProviders();
        }
      },
      {
        label: "Восстановление карты и жителей…",
        action: () => {
          if (!SaveManager.load()) {
            throw new Error("Не удалось прочитать сохранение");
          }
        }
      },
      {
        label: "Запуск симуляции…",
        action: () => {
          const population = LetterSystem.getPopulationSummary();
          const routes = TransportSystem.getAllRoutes();

          EventBus.emit(EVENTS.GAME.CITY_RESTORED, {
            residents: population.active,
            routes: routes.length
          });

          EventBus.emit(EVENTS.GAME.STARTED, {
            difficulty: this.difficultyId,
            restored: true
          });
        }
      }
    ];

    this._runSequence(steps, () => {
      this.hide();

      UIManager.notify(
        "Город восстановлен: жителей " + LetterSystem.getPopulationSummary().active,
        "success",
        4
      );
    });
  }

  // ==========================================================
  // Последовательность запуска
  // ==========================================================

  _runSequence(steps, onComplete) {
    this.busy = true;

    if (this.elements.foundButton) {
      this.elements.foundButton.disabled = true;
    }

    if (this.elements.restoreButton) {
      this.elements.restoreButton.disabled = true;
    }

    if (this.elements.error) {
      this.elements.error.hidden = true;
    }

    for (const button of this.difficultyButtons.values()) {
      if (button) {
        button.disabled = true;
      }
    }

    let index = 0;

    const finish = () => {
      this.busy = false;

      if (this.elements.foundButton) {
        this.elements.foundButton.disabled = false;
      }

      for (const button of this.difficultyButtons.values()) {
        if (button) {
          button.disabled = false;
        }
      }

      this.refreshSaveInfo();

      if (typeof onComplete === "function") {
        onComplete();
      }
    };

    const fail = (error) => {
      this.busy = false;

      if (this.elements.foundButton) {
        this.elements.foundButton.disabled = false;
      }

      if (this.elements.restoreButton) {
        this.elements.restoreButton.disabled = !SaveManager.hasSave();
      }

      for (const button of this.difficultyButtons.values()) {
        if (button) {
          button.disabled = false;
        }
      }

      const message = error && error.message ? error.message : String(error);

      UIManager.showLoadingError("Ошибка: " + message);
      UIManager.setLoadingText("Не удалось запустить город");

      EventBus.emit(EVENTS.APP.ERROR, {
        module: "StartScreen",
        error: String(error)
      });
    };

    const runNext = () => {
      if (index >= steps.length) {
        UIManager.setLoadingProgress(1);
        finish();
        return;
      }

      const step = steps[index];

      UIManager.setLoadingText(step.label);
      UIManager.setLoadingProgress(index / steps.length);

      EventBus.emit(EVENTS.START_MENU.PROGRESS_UPDATED, {
        step: index,
        total: steps.length,
        label: step.label
      });

      window.setTimeout(() => {
        try {
          step.action();
        } catch (error) {
          console.error("[StartScreen] Ошибка шага запуска:", error);
          fail(error);
          return;
        }

        index += 1;
        UIManager.setLoadingProgress(index / steps.length);

        window.setTimeout(runNext, 60);
      }, 40);
    };

    runNext();
  }
}

export const StartScreen = new StartScreenClass();

export default StartScreen;