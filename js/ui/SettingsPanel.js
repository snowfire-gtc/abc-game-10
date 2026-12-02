// ============================================================
// БУКВОГРАД
// Модуль 44: панель настроек
// Файл: js/ui/SettingsPanel.js
// ============================================================

import CONFIG from "../config.js";
import { EventBus } from "../core/EventBus.js";
import EVENTS from "../core/EventNames.js";
import TimeManager from "../core/TimeManager.js";
import GameLoop from "../core/GameLoop.js";
import SaveManager from "../core/SaveManager.js";
import { INPUT_EVENTS } from "../core/InputManager.js";

import Renderer from "../render/Renderer.js";
import WorldGenerator from "../world/WorldGenerator.js";
import EconomySystem from "../economy/EconomySystem.js";
import DisasterSystem from "../city/DisasterSystem.js";
import { EntityManager } from "../entities/EntityManager.js";

import UIManager, {
  createElement,
  clearElement,
  UI_PANEL,
  NOTIFICATION_TYPE
} from "./UIManager.js";

import TopBar from "./TopBar.js";

/**
 * Ключ хранения настроек.
 */
const STORAGE_KEY = "bukvograd_settings_v1";

/**
 * Пресеты качества графики.
 */
const QUALITY_PRESETS = Object.freeze({
  low: { label: "Низкое", pixelRatio: 0.75, shadows: false, fog: false },
  medium: { label: "Среднее", pixelRatio: 1, shadows: true, fog: true },
  high: {
    label: "Высокое",
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    shadows: true,
    fog: true
  }
});

/**
 * Каналы звука.
 */
const AUDIO_CHANNELS = Object.freeze([
  { id: "master", label: "Общая громкость" },
  { id: "ambience", label: "Амбиент и дождь" },
  { id: "sfx", label: "Эффекты города" },
  { id: "ui", label: "Интерфейс" }
]);

/**
 * SettingsPanel — системные параметры игры.
 */
class SettingsPanelClass {
  constructor() {
    this.initialized = false;

    this.elements = {};
    this.qualityButtons = new Map();
    this.speedButtons = [];
    this.volumeInputs = new Map();
    this.volumeLabels = new Map();

    this.settings = {
      quality: "medium",
      pixelRatio: QUALITY_PRESETS.medium.pixelRatio,
      shadows: true,
      fog: true,
      volumes: { master: 0.5, ambience: 0.7, sfx: 0.8, ui: 0.6 },
      autosave: true,
      difficulty: "normal",
      showNewspaper: true,
      showCompass: true
    };
  }

  // ==========================================================
  // Инициализация
  // ==========================================================

  init() {
    if (this.initialized) {
      return true;
    }

    UIManager.init();

    const uiRoot = UIManager.getContainer(CONFIG.UI_IDS.uiRoot);

    if (!uiRoot) {
      console.warn("[SettingsPanel] Корень интерфейса не найден.");
      return false;
    }

    this._loadSettings();

    const element = createElement("div", {
      className: "panel",
      style: {
        left: "50%",
        transform: "translateX(-50%)",
        top: "76px",
        width: "min(580px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 210px)",
        overflow: "auto",
        zIndex: "36",
        display: "flex",
        flexDirection: "column",
        gap: "12px"
      }
    });

    uiRoot.appendChild(element);
    this.element = element;

    this._build();
    this._bindEvents();

    UIManager.registerPanel("settings", {
      element,
      open: false,
      render: () => this.render(),
      onOpen: () => {
        this._syncControls();
        EventBus.emit(EVENTS.UI.SETTINGS_OPENED, {});
      },
      onClose: () => EventBus.emit(EVENTS.UI.SETTINGS_CLOSED, {})
    });

    this._applyGraphics();
    this._applyVolumes();
    this._applyPanelsVisibility();

    SaveManager.setAutosaveEnabled(this.settings.autosave);

    this.initialized = true;

    return true;
  }

  _bindEvents() {
    EventBus.on(INPUT_EVENTS.EXIT_BUILD_MODE_REQUESTED, () => {
      if (UIManager.isPanelOpen("settings") && !UIManager.isModalOpen()) {
        UIManager.closePanel("settings");
      }
    });

    EventBus.on(EVENTS.UI.SOUND_TOGGLE_CHANGED, () => this._syncControls());

    EventBus.on(EVENTS.TIME.SPEED_CHANGED, () => this._syncControls());
    EventBus.on(EVENTS.TIME.GAME_PAUSED, () => this._syncControls());
    EventBus.on(EVENTS.TIME.GAME_RESUMED, () => this._syncControls());

    EventBus.on(EVENTS.GAME.DIFFICULTY_SELECTED, (payload) => {
      if (payload && payload.difficulty) {
        this.settings.difficulty = payload.difficulty;
        this._persist();
        this._syncControls();
      }
    });

    EventBus.on(EVENTS.SAVE.COMPLETED, () => this._syncControls());
    EventBus.on(EVENTS.SAVE.AUTOSAVE_COMPLETED, () => this._syncControls());
  }

  // ==========================================================
  // Хранение настроек
  // ==========================================================

  _loadSettings() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw);

      this.settings = {
        ...this.settings,
        ...parsed,
        volumes: { ...this.settings.volumes, ...(parsed.volumes || {}) }
      };
    } catch (error) {
      console.warn("[SettingsPanel] Не удалось прочитать настройки:", error);
    }
  }

  _persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch (error) {
      // Недоступность localStorage не должна ломать игру.
    }
  }

  // ==========================================================
  // Построение панели
  // ==========================================================

  _build() {
    clearElement(this.element);

    const header = createElement(
      "div",
      {
        className: "row",
        style: { justifyContent: "space-between", width: "100%" }
      },
      [
        createElement("span", {
          className: "info-title",
          text: "⚙ Настройки"
        }),
        UIManager.createButton({
          icon: "✕",
          iconOnly: true,
          small: true,
          title: "Закрыть настройки",
          onClick: () => UIManager.closePanel("settings")
        })
      ]
    );

    this.element.appendChild(header);

    this._buildGraphicsSection();
    this._buildAudioSection();
    this._buildSimulationSection();
    this._buildDifficultySection();
    this._buildSaveSection();
    this._buildInterfaceSection();
    this._buildDangerSection();
    this._buildDiagnostics();
  }

  _section(title, children) {
    const block = UIManager.createInfoSection(title, children);
    this.element.appendChild(block);
    return block;
  }

  _slider(label, min, max, step, value, onInput) {
    const valueLabel = createElement("span", {
      className: "small muted",
      text: String(value)
    });

    const input = createElement("input", {
      attrs: { type: "range", min, max, step },
      style: { flex: "1" }
    });

    input.value = String(value);

    input.addEventListener("input", () => {
      const numeric = Number(input.value);
      valueLabel.textContent = numeric.toFixed(2);
      onInput(numeric);
    });

    const row = createElement(
      "div",
      {
        className: "row",
        style: { width: "100%", gap: "10px" }
      },
      [
        createElement("span", {
          className: "small",
          text: label,
          style: { minWidth: "150px" }
        }),
        input,
        valueLabel
      ]
    );

    return { row, input, valueLabel };
  }

  _checkbox(label, checked, onChange) {
    const input = createElement("input", { attrs: { type: "checkbox" } });
    input.checked = Boolean(checked);

    input.addEventListener("change", () => onChange(input.checked));

    const row = createElement("label", { className: "checkbox-row" }, [
      input,
      createElement("span", { text: label })
    ]);

    return { row, input };
  }

  // ----------------------------------------------------------
  // Графика
  // ----------------------------------------------------------

  _buildGraphicsSection() {
    this.qualityButtons.clear();

    const qualityRow = createElement("div", {
      className: "row",
      style: { flexWrap: "wrap", gap: "6px" }
    });

    for (const [id, preset] of Object.entries(QUALITY_PRESETS)) {
      const button = UIManager.createButton({
        label: preset.label,
        small: true,
        active: this.settings.quality === id,
        onClick: () => this.applyQuality(id)
      });

      this.qualityButtons.set(id, button);
      qualityRow.appendChild(button);
    }

    const pixel = this._slider(
      "Масштаб рендера",
      0.5,
      Math.min(window.devicePixelRatio || 1, 2),
      0.05,
      this.settings.pixelRatio,
      (value) => {
        this.settings.pixelRatio = value;
        this.settings.quality = "custom";
        this._applyGraphics();
        this._persist();
        this._syncControls();
      }
    );

    this.elements.pixelInput = pixel.input;
    this.elements.pixelLabel = pixel.valueLabel;

    const shadows = this._checkbox(
      "Динамические тени",
      this.settings.shadows,
      (checked) => {
        this.settings.shadows = checked;
        this.settings.quality = "custom";
        this._applyGraphics();
        this._persist();
        this._syncControls();
      }
    );

    this.elements.shadowsInput = shadows.input;

    const fog = this._checkbox(
      "Дымка и размытие дали",
      this.settings.fog,
      (checked) => {
        this.settings.fog = checked;
        this.settings.quality = "custom";
        this._applyGraphics();
        this._persist();
        this._syncControls();
      }
    );

    this.elements.fogInput = fog.input;

    this._section("Графика", [
      qualityRow,
      pixel.row,
      shadows.row,
      fog.row
    ]);
  }

  // ----------------------------------------------------------
  // Звук
  // ----------------------------------------------------------

  _buildAudioSection() {
    this.elements.muteButton = UIManager.createButton({
      label: TopBar.soundEnabled ? "Звук включён" : "Звук выключен",
      small: true,
      active: TopBar.soundEnabled,
      onClick: () => {
        TopBar.setSoundEnabled(!TopBar.soundEnabled);
        this._syncControls();
      }
    });

    const children = [this.elements.muteButton];

    this.volumeInputs.clear();
    this.volumeLabels.clear();

    for (const channel of AUDIO_CHANNELS) {
      const slider = this._slider(
        channel.label,
        0,
        1,
        0.05,
        this.settings.volumes[channel.id],
        (value) => {
          this.settings.volumes[channel.id] = value;
          this._applyVolumes();
          this._persist();
        }
      );

      this.volumeInputs.set(channel.id, slider.input);
      this.volumeLabels.set(channel.id, slider.valueLabel);

      children.push(slider.row);
    }

    this._section("Звук", children);
  }

  // ----------------------------------------------------------
  // Симуляция
  // ----------------------------------------------------------

  _buildSimulationSection() {
    this.elements.pauseButton = UIManager.createButton({
      icon: "❚❚",
      iconOnly: true,
      small: true,
      title: "Пауза / продолжить",
      onClick: () => {
        TimeManager.togglePause();
        this._syncControls();
      }
    });

    this.speedButtons = [];

    const speedRow = createElement("div", { className: "row" }, [
      this.elements.pauseButton
    ]);

    for (const speed of [1, 2, 4]) {
      const button = UIManager.createButton({
        label: `${speed}×`,
        small: true,
        onClick: () => {
          TimeManager.setSpeed(speed);
          this._syncControls();
        }
      });

      this.speedButtons.push({ speed, button });
      speedRow.appendChild(button);
    }

    const autosave = this._checkbox(
      "Автосохранение при смене дня",
      this.settings.autosave,
      (checked) => {
        this.settings.autosave = checked;
        SaveManager.setAutosaveEnabled(checked);
        this._persist();
      }
    );

    this.elements.autosaveInput = autosave.input;

    this._section("Симуляция", [speedRow, autosave.row]);
  }

  // ----------------------------------------------------------
  // Сложность
  // ----------------------------------------------------------

  _buildDifficultySection() {
    this.elements.difficultySelect = createElement("select");

    for (const [id, difficulty] of Object.entries(CONFIG.START_MENU.difficulties)) {
      const option = createElement("option", { text: difficulty.label });
      option.value = id;
      this.elements.difficultySelect.appendChild(option);
    }

    this.elements.difficultySelect.value = this.settings.difficulty;

    this.elements.difficultyHint = createElement("div", {
      className: "muted small",
      text: ""
    });

    this.elements.difficultySelect.addEventListener("change", () => {
      const id = this.elements.difficultySelect.value;

      this.settings.difficulty = id;

      EconomySystem.setDifficulty(id);
      DisasterSystem.setDifficulty(id);

      EventBus.emit(EVENTS.GAME.DIFFICULTY_SELECTED, { difficulty: id });

      this._persist();
      this._syncControls();

      UIManager.notify(
        `Сложность: ${CONFIG.START_MENU.difficulties[id].label}`,
        NOTIFICATION_TYPE.INFO,
        3
      );
    });

    this._section("Сложность", [
      this.elements.difficultySelect,
      this.elements.difficultyHint
    ]);
  }

  // ----------------------------------------------------------
  // Сохранение
  // ----------------------------------------------------------

  _buildSaveSection() {
    this.elements.saveInfo = createElement("div", {
      className: "muted small",
      text: ""
    });

    const row = createElement(
      "div",
      { className: "row", style: { flexWrap: "wrap", gap: "6px" } },
      [
        UIManager.createButton({
          label: "Сохранить",
          small: true,
          active: true,
          onClick: () => {
            const ok = SaveManager.save({ manual: true });

            UIManager.notify(
              ok ? "Город сохранён" : "Не удалось сохранить город",
              ok ? NOTIFICATION_TYPE.SUCCESS : NOTIFICATION_TYPE.DANGER,
              3
            );

            this._syncControls();
          }
        }),
        UIManager.createButton({
          label: "Загрузить",
          small: true,
          onClick: () => this._confirmLoad()
        }),
        UIManager.createButton({
          label: "Экспорт в файл",
          small: true,
          onClick: () => this._exportSave()
        }),
        UIManager.createButton({
          label: "Импорт из файла",
          small: true,
          onClick: () => this.elements.fileInput.click()
        })
      ]
    );

    this.elements.fileInput = createElement("input", {
      attrs: { type: "file", accept: ".json,application/json" },
      style: { display: "none" }
    });

    this.elements.fileInput.addEventListener("change", () => {
      const file = this.elements.fileInput.files && this.elements.fileInput.files[0];

      if (!file) {
        return;
      }

      const reader = new FileReader();

      reader.onload = () => {
        const ok = SaveManager.importSave(String(reader.result));

        UIManager.notify(
          ok ? "Сохранение импортировано" : "Файл сохранения повреждён",
          ok ? NOTIFICATION_TYPE.SUCCESS : NOTIFICATION_TYPE.DANGER,
          4
        );

        this.elements.fileInput.value = "";
        this._syncControls();
      };

      reader.onerror = () => {
        UIManager.notify("Не удалось прочитать файл", NOTIFICATION_TYPE.DANGER, 3);
        this.elements.fileInput.value = "";
      };

      reader.readAsText(file);
    });

    this._section("Сохранение", [
      this.elements.saveInfo,
      row,
      this.elements.fileInput
    ]);
  }

  // ----------------------------------------------------------
  // Интерфейс
  // ----------------------------------------------------------

  _buildInterfaceSection() {
    const newspaper = this._checkbox(
      "Показывать Вестник Буквограда",
      this.settings.showNewspaper,
      (checked) => {
        this.settings.showNewspaper = checked;
        this._applyPanelsVisibility();
        this._persist();
      }
    );

    const compass = this._checkbox(
      "Показывать компас",
      this.settings.showCompass,
      (checked) => {
        this.settings.showCompass = checked;
        this._applyPanelsVisibility();
        this._persist();
      }
    );

    this.elements.newspaperInput = newspaper.input;
    this.elements.compassInput = compass.input;

    this._section("Интерфейс", [newspaper.row, compass.row]);
  }

  // ----------------------------------------------------------
  // Опасные действия
  // ----------------------------------------------------------

  _buildDangerSection() {
    const row = createElement(
      "div",
      { className: "row", style: { flexWrap: "wrap", gap: "6px" } },
      [
        UIManager.createButton({
          label: "Удалить сохранение",
          small: true,
          danger: true,
          onClick: () => {
            UIManager.confirm({
              title: "Удалить сохранение",
              message:
                "Сохранённый город будет удалён из браузера. Текущая игра продолжится.",
              confirmLabel: "Удалить",
              danger: true,
              onConfirm: () => {
                SaveManager.clearSave();

                UIManager.notify("Сохранение удалено", NOTIFICATION_TYPE.INFO, 3);
                this._syncControls();
              }
            });
          }
        }),
        UIManager.createButton({
          label: "⟲ Сбросить город",
          small: true,
          danger: true,
          onClick: () => this._confirmReset()
        })
      ]
    );

    this._section("Опасные действия", [row]);
  }

  _buildDiagnostics() {
    this.elements.diagnostics = createElement("div", {
      className: "muted small",
      text: ""
    });

    this.element.appendChild(UIManager.createDivider());
    this.element.appendChild(this.elements.diagnostics);
  }

  // ==========================================================
  // Применение настроек
  // ==========================================================

  applyQuality(id) {
    const preset = QUALITY_PRESETS[id];

    if (!preset) {
      return;
    }

    this.settings.quality = id;
    this.settings.pixelRatio = preset.pixelRatio;
    this.settings.shadows = preset.shadows;
    this.settings.fog = preset.fog;

    this._applyGraphics();
    this._persist();
    this._syncControls();

    UIManager.notify(`Качество: ${preset.label}`, NOTIFICATION_TYPE.INFO, 2);
  }

  _applyGraphics() {
    CONFIG.GRAPHICS.shadowsEnabled = this.settings.shadows;
    CONFIG.GRAPHICS.blurFarObjects = this.settings.fog;

    if (Renderer.renderer) {
      Renderer.renderer.setPixelRatio(Math.max(0.5, this.settings.pixelRatio));
      Renderer.resize();
    }

    Renderer.setShadowsEnabled(this.settings.shadows);

    const scene = Renderer.getScene();

    if (scene && window.THREE) {
      if (this.settings.fog) {
        if (!scene.fog) {
          const color = scene.background
            ? scene.background.getHex()
            : 0x071022;

          scene.fog = new window.THREE.Fog(color, 90, 240);
        }
      } else {
        scene.fog = null;
      }
    }
  }

  _applyVolumes() {
    for (const channel of AUDIO_CHANNELS) {
      EventBus.emit(EVENTS.AUDIO.VOLUME_CHANGED, {
        channel: channel.id,
        value: this.settings.volumes[channel.id]
      });
    }
  }

  _applyPanelsVisibility() {
    if (!UIManager.getPanel(UI_PANEL.NEWSPAPER)) {
      return;
    }

    if (this.settings.showNewspaper) {
      UIManager.openPanel(UI_PANEL.NEWSPAPER);
    } else {
      UIManager.closePanel(UI_PANEL.NEWSPAPER);
    }

    if (this.settings.showCompass) {
      UIManager.openPanel(UI_PANEL.COMPASS);
    } else {
      UIManager.closePanel(UI_PANEL.COMPASS);
    }
  }

  // ==========================================================
  // Действия с сохранением
  // ==========================================================

  _confirmLoad() {
    if (!SaveManager.hasSave()) {
      UIManager.notify("Сохранение не найдено", NOTIFICATION_TYPE.WARNING, 3);
      return;
    }

    UIManager.confirm({
      title: "Загрузить город",
      message:
        "Текущее несохранённое состояние будет потеряно. Загрузить сохранённый город?",
      confirmLabel: "Загрузить",
      onConfirm: () => {
        const ok = SaveManager.load();

        UIManager.notify(
          ok ? "Город загружен" : "Не удалось загрузить город",
          ok ? NOTIFICATION_TYPE.SUCCESS : NOTIFICATION_TYPE.DANGER,
          4
        );

        if (ok) {
          UIManager.closePanel("settings");
          UIManager.clearSelection();
        }

        this._syncControls();
      }
    });
  }

  _exportSave() {
    const content = SaveManager.exportSave();

    if (!content) {
      UIManager.notify("Нечего экспортировать", NOTIFICATION_TYPE.WARNING, 3);
      return;
    }

    const blob = new Blob([content], {
      type: "application/json;charset=utf-8"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");

    link.href = url;
    link.download = `bukvograd-save-${stamp}.json`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    UIManager.notify("Сохранение выгружено в файл", NOTIFICATION_TYPE.SUCCESS, 3);
  }

  _confirmReset() {
    UIManager.confirm({
      title: "⟲ Сброс города",
      message:
        "Текущий город и сохранение будут удалены. Основать новый город на выбранный сложности?",
      confirmLabel: "Сбросить",
      danger: true,
      onConfirm: () => {
        const difficulty = this.settings.difficulty;

        EventBus.emit(EVENTS.GAME.RESET_REQUESTED, { difficulty });

        SaveManager.clearSave();

        EconomySystem.resetForNewGame(difficulty);
        DisasterSystem.setDifficulty(difficulty);

        TimeManager.reset();
        WorldGenerator.generate();

        EventBus.emit(EVENTS.GAME.RESET_COMPLETED, {});
        EventBus.emit(EVENTS.GAME.STARTED, { difficulty, restored: false });

        UIManager.closePanel("settings");
        UIManager.clearSelection();

        UIManager.notify("Новый город основан", NOTIFICATION_TYPE.SUCCESS, 4);

        this._syncControls();
      }
    });
  }

  // ==========================================================
  // Обновление
  // ==========================================================

  render() {
    if (!this.initialized) {
      return;
    }

    const stats = GameLoop.getStats();
    const time = TimeManager.getState();

    this.elements.diagnostics.textContent =
      `FPS ${stats.fps} · систем ${stats.systemsCount} · ` +
      `сущностей ${EntityManager.getAllEntities().length} · ` +
      `${time.dayLabel}, ${time.timeLabel} · версия ${CONFIG.VERSION}`;

    this._syncControls();
  }

  _syncControls() {
    for (const [id, button] of this.qualityButtons.entries()) {
      UIManager.setActive(button, id === this.settings.quality);
    }

    if (this.elements.pixelInput) {
      this.elements.pixelInput.value = String(this.settings.pixelRatio);
      this.elements.pixelLabel.textContent =
        Number(this.settings.pixelRatio).toFixed(2);
    }

    if (this.elements.shadowsInput) {
      this.elements.shadowsInput.checked = this.settings.shadows;
    }

    if (this.elements.fogInput) {
      this.elements.fogInput.checked = this.settings.fog;
    }

    if (this.elements.muteButton) {
      UIManager.setActive(this.elements.muteButton, TopBar.soundEnabled);

      this.elements.muteButton.textContent = TopBar.soundEnabled
        ? "Звук включён"
        : "Звук выключен";
    }

    for (const [id, input] of this.volumeInputs.entries()) {
      input.value = String(this.settings.volumes[id]);

      const label = this.volumeLabels.get(id);

      if (label) {
        label.textContent = Number(this.settings.volumes[id]).toFixed(2);
      }
    }

    const paused = TimeManager.isPaused();

    UIManager.setActive(this.elements.pauseButton, paused);

    for (const entry of this.speedButtons) {
      UIManager.setActive(entry.button, !paused && TimeManager.speed === entry.speed);
    }

    if (this.elements.autosaveInput) {
      this.elements.autosaveInput.checked = SaveManager.autosaveEnabled;
    }

    if (this.elements.difficultySelect) {
      this.elements.difficultySelect.value = this.settings.difficulty;

      const difficulty = CONFIG.START_MENU.difficulties[this.settings.difficulty];

      this.elements.difficultyHint.textContent = difficulty
        ? difficulty.description
        : "";
    }

    if (this.elements.saveInfo) {
      const info = SaveManager.getSaveInfo();

      if (!info) {
        this.elements.saveInfo.textContent = "Сохранение отсутствует.";
      } else {
        const summary = info.summary || {};

        const tokens = summary.tokensInfinite
          ? "∞"
          : UIManager.formatTokens(summary.tokens || 0);

        const date = info.savedAt
          ? new Date(info.savedAt).toLocaleString("ru-RU")
          : "—";

        this.elements.saveInfo.textContent =
          `Сохранение: жителей ${summary.residents || 0}, ` +
          `слов ${summary.wordsTotal || 0}, токенов ${tokens}₮ · ${date}`;
      }
    }

    if (this.elements.newspaperInput) {
      this.elements.newspaperInput.checked = this.settings.showNewspaper;
    }

    if (this.elements.compassInput) {
      this.elements.compassInput.checked = this.settings.showCompass;
    }
  }
}

/**
 * Единый экземпляр панели настроек.
 */
export const SettingsPanel = new SettingsPanelClass();

export default SettingsPanel;