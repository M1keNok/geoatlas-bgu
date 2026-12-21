/**
 * ГеоАтлас / Тренажер ОЗК — UIHub (Oral Theory Split, Bento Modules, 2 Scopes, 3 Depth Presets)
 */
(function (global) {
  'use strict';

  const GeoAtlas = (global.GeoAtlas = global.GeoAtlas || {});

  const SUBDECK_HINTS = {
    m1_continents_earth: 'Мысы, высшие/низшие точки, площади, ср. высоты и карта Океании',
    m1_peninsulas: 'Определение полуостровов на карте',
    m1_islands: 'На карте (вкл. острова Канадского арх.) + карточки состава архипелагов',
    m1_deserts: 'Пустыни мира на карте',
    m2_mountains: 'Складчатость и высота для крупнейших систем и топ-10 вершин',
    m2_volcanoes: 'Вулканы мира на карте',
    m2_plains: 'Равнины, низменности, возвышенности, плато, плоскогорья и впадины',
    m3_oceans_theory: '5 границ океанов на карте + 5 карточек океанов (площадь и глубина)',
    m3_seas_straits_gulfs: 'Моря, проливы и заливы Мирового океана на карте',
    m3_trenches: 'Глубоководные желоба на карте',
    m3_currents: 'Океанические течения на карте',
    m4_all_waters: 'Реки (характеристики для топ-5), озёра и водопады на карте'
  };

  const SVG_SOUND_ON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
  const SVG_SOUND_OFF =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';
  const SVG_HAPTIC_ON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2"></rect><path d="M3.5 8.5v7"></path><path d="M20.5 8.5v7"></path><path d="M1.5 10.5v3"></path><path d="M22.5 10.5v3"></path></svg>';
  const SVG_HAPTIC_OFF =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2"></rect><line x1="3" y1="3" x2="21" y2="21"></line></svg>';

  const UIHub = {
    _openSubdecks: new Set(),
    _confirmResetArm: false,

    init() {
      this._bindGlobalControls();
      this.render();
    },

    show() {
      const hub = document.getElementById('hubScreen');
      const mapStage = document.getElementById('mapStage');
      if (hub) hub.classList.remove('hidden');
      if (mapStage) mapStage.classList.add('hidden');
      if (GeoAtlas.TelegramBridge) {
        GeoAtlas.TelegramBridge.hideBackButton();
        GeoAtlas.TelegramBridge.setClosingConfirmation(false);
      }
      this.render();
    },

    hide() {
      const hub = document.getElementById('hubScreen');
      const mapStage = document.getElementById('mapStage');
      if (hub) hub.classList.add('hidden');
      if (mapStage) mapStage.classList.remove('hidden');
      if (GeoAtlas.MapEngine) GeoAtlas.MapEngine.invalidateSize();
    },

    _bindGlobalControls() {
      const performReset = () => {
        GeoAtlas.StorageAdapter.clearStates(GeoAtlas.LearningEngine.states);
        if (GeoAtlas.LearningEngine.meta) {
          GeoAtlas.LearningEngine.meta.exploredSections = {};
          GeoAtlas.LearningEngine.meta.skippedCards = {};
          GeoAtlas.LearningEngine.meta.sectionResume = {};
          GeoAtlas.LearningEngine.meta.tutorialSeen = false;
          GeoAtlas.LearningEngine.meta.sessionStep = 0;
          GeoAtlas.StorageAdapter.saveMeta(GeoAtlas.LearningEngine.meta);
          GeoAtlas.StorageAdapter.flushCloud?.();
        }
        GeoAtlas.TelegramBridge?.hapticNotification('warning');
        this.render();
        if (GeoAtlas.App && GeoAtlas.App.showToast) {
          GeoAtlas.App.showToast('Весь прогресс сброшен');
        }
      };

      const handleResetClick = (btn, defaultLabel) => {
        const handledByTelegram = GeoAtlas.TelegramBridge?.confirm(
          'Точно сбросить весь прогресс по всем разделам? Это действие нельзя отменить.',
          (ok) => {
            if (ok) performReset();
          }
        );
        if (handledByTelegram) {
          GeoAtlas.TelegramBridge?.hapticNotification('warning');
          return;
        }
        if (!this._confirmResetArm) {
          this._confirmResetArm = true;
          GeoAtlas.TelegramBridge?.hapticNotification('warning');
          btn.textContent = '⚠️ Точно сбросить всё? Нажмите ещё раз';
          setTimeout(() => {
            this._confirmResetArm = false;
            if (btn) btn.textContent = defaultLabel;
          }, 4000);
          return;
        }
        this._confirmResetArm = false;
        btn.textContent = defaultLabel;
        performReset();
      };

      const btnHubReset = document.getElementById('btnHubResetProgress');
      if (btnHubReset) {
        btnHubReset.addEventListener('click', () => handleResetClick(btnHubReset, '🗑 Сбросить прогресс'));
      }

      document.getElementById('btnMuteToggle')?.addEventListener('click', () => {
        const meta = GeoAtlas.LearningEngine.meta;
        meta.muted = !meta.muted;
        GeoAtlas.AudioEngine.setMuted(meta.muted);
        GeoAtlas.StorageAdapter.saveMeta(meta);
        GeoAtlas.TelegramBridge?.hapticSelection();
        this._renderControlStates();
      });

      document.getElementById('btnHapticToggle')?.addEventListener('click', () => {
        const meta = GeoAtlas.LearningEngine.meta;
        meta.haptics = meta.haptics === false;
        GeoAtlas.TelegramBridge?.setHapticsEnabled(meta.haptics);
        GeoAtlas.StorageAdapter.saveMeta(meta);
        GeoAtlas.AudioEngine.playClick();
        if (meta.haptics) GeoAtlas.TelegramBridge?.hapticNotification('success');
        this._renderControlStates();
      });

      GeoAtlas.StorageAdapter?.setSyncListener?.((status) => this._renderSyncStatus(status));
    },

    _renderSyncStatus(status) {
      const el = document.getElementById('storageSyncStatus');
      if (!el) return;
      const isTMA = GeoAtlas.TelegramBridge?.isTMA() && GeoAtlas.TelegramBridge?.getCloudStorage();
      const userLabel = GeoAtlas.TelegramBridge?.getUserLabel();
      const who = userLabel ? ` (${userLabel})` : '';
      el.classList.remove('is-cloud', 'is-offline');
      if (!isTMA) {
        el.textContent = '💾 Прогресс сохраняется локально на этом устройстве';
        return;
      }
      if (status === 'syncing') {
        el.textContent = `⏳ Синхронизация с Telegram${who}...`;
      } else if (status === 'offline') {
        el.classList.add('is-offline');
        el.textContent = `⚠️ Локально на устройстве (нет связи с облаком Telegram)`;
      } else {
        el.classList.add('is-cloud');
        el.textContent = `☁️ Синхронизировано с аккаунтом Telegram${who}`;
      }
    },

    _renderControlStates() {
      const meta = GeoAtlas.LearningEngine.meta;
      const btnMute = document.getElementById('btnMuteToggle');
      if (btnMute) {
        btnMute.innerHTML = meta.muted ? SVG_SOUND_OFF : SVG_SOUND_ON;
        btnMute.classList.toggle('is-off', Boolean(meta.muted));
        btnMute.setAttribute('aria-pressed', meta.muted ? 'false' : 'true');
        btnMute.title = meta.muted ? 'Звук: ВЫКЛ' : 'Звук: ВКЛ';
      }
      const btnHaptic = document.getElementById('btnHapticToggle');
      if (btnHaptic) {
        const hapticsOn = meta.haptics !== false;
        btnHaptic.innerHTML = hapticsOn ? SVG_HAPTIC_ON : SVG_HAPTIC_OFF;
        btnHaptic.classList.toggle('is-off', !hapticsOn);
        btnHaptic.setAttribute('aria-pressed', hapticsOn ? 'true' : 'false');
        btnHaptic.title = hapticsOn ? 'Вибрация: ВКЛ' : 'Вибрация: ВЫКЛ';
      }
      this._renderSyncStatus(GeoAtlas.StorageAdapter?.getSyncStatus?.() || 'local');

      const quickBar = document.getElementById('hubQuickBar');
      if (quickBar) {
        quickBar.innerHTML = `
          <button class="hub-quick-btn" data-hub-action="atlas" type="button">🗺 Атлас</button>
        `;
        quickBar.onclick = (e) => {
          const btn = e.target.closest('[data-hub-action]');
          if (!btn) return;
          GeoAtlas.TelegramBridge?.hapticImpact('light');
          if (btn.getAttribute('data-hub-action') === 'atlas') GeoAtlas.UIAtlas?.open();
        };
      }

      const overall = GeoAtlas.LearningEngine.getOverallStats('full');
      const pctEl = document.getElementById('overallPct');
      const cntEl = document.getElementById('overallCount');
      const barEl = document.getElementById('overallBar');

      if (pctEl) pctEl.textContent = `${overall.pct}%`;
      if (cntEl) {
        const rem = typeof overall.remaining === 'number' ? overall.remaining : Math.max(0, overall.total - overall.mastered);
        cntEl.textContent =
          overall.learning > 0
            ? `Выучено ${overall.mastered} из ${overall.total} · Осталось ${rem} (в процессе: ${overall.learning})`
            : `Выучено ${overall.mastered} из ${overall.total} · Осталось ${rem}`;
      }
      if (barEl) barEl.style.width = `${overall.pct}%`;
    },

    render() {
      this._renderControlStates();
      const grid = document.getElementById('bentoModulesGrid');
      if (!grid) return;

      const engine = GeoAtlas.LearningEngine;
      const scope = engine.meta.scope;
      grid.innerHTML = '';

      engine.modules.forEach((mod) => {
        const stats = engine.getModuleStats(mod.id, scope);
        const card = document.createElement('article');
        card.className = 'module-card stagger-item';
        card.style.setProperty('--mod-color', 'var(--accent)');

        const visibleDecks = (mod.decks || []).filter((d) => !/^m[1234]_all$/.test(d.id));

        const renderBigDeckBtn = (deck) => {
          const ds = engine.getSubmoduleStats(mod.id, deck.id, scope);
          if (ds.total === 0) return '';
          const hint = SUBDECK_HINTS[deck.id];
          const attr = deck.isTheoryDeck
            ? `data-start-mode="theory:${mod.id}"`
            : `data-sub-learn="${mod.id}:${deck.id}"`;
          const badgePrefix = deck.isTheoryDeck ? '📖 ' : '';
          const fresh = typeof ds.fresh === 'number' ? ds.fresh : Math.max(0, ds.total - ds.mastered - ds.learning);
          const donePct = Math.round((ds.mastered / ds.total) * 100);
          const activePct = Math.min(100, Math.round(((ds.mastered + ds.learning) / ds.total) * 100));
          const chipsHtml =
            ds.mastered >= ds.total
              ? `<span class="sc-chip sc-done">✓ Выучено</span>`
              : [
                  ds.mastered > 0 ? `<span class="sc-chip sc-done">✓ Выучено: ${ds.mastered}</span>` : '',
                  ds.learning > 0 ? `<span class="sc-chip sc-learn">🔁 В процессе: ${ds.learning}</span>` : '',
                  ds.mastered === 0 && ds.learning === 0 ? '' : fresh > 0 ? `<span class="sc-chip sc-new">Новых: ${fresh}</span>` : ''
                ]
                  .filter(Boolean)
                  .join('');
          return `
            <button class="subdeck-btn" ${attr} type="button">
              <span class="subdeck-btn-main">
                <span class="subdeck-btn-title">${badgePrefix}${deck.title}</span>
                ${hint ? `<span class="subdeck-btn-sub">${hint}</span>` : ''}
                ${chipsHtml ? `<span class="subdeck-counters">${chipsHtml}</span>` : ''}
                <span class="subdeck-mini-track" aria-hidden="true">
                  <span class="subdeck-mini-learn" style="width:${activePct}%"></span>
                  <span class="subdeck-mini-done" style="width:${donePct}%"></span>
                </span>
              </span>
              <span class="subdeck-btn-right">
                <span class="subdeck-ratio"><strong>${ds.mastered}</strong>/${ds.total}</span>
                <span class="subdeck-play-icon" aria-hidden="true">
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor"><path d="M4.5 3.2v9.6l8-4.8-8-4.8z"/></svg>
                </span>
              </span>
            </button>
          `;
        };

        const primaryHtml = visibleDecks.map(renderBigDeckBtn).join('');

        const displayTitle = mod.id === 'module1' ? 'Материки, острова и пустыни' : mod.shortTitle || mod.title;
        const displayDesc = mod.id === 'module1' || mod.id === 'module2' || mod.id === 'module3' ? 'Выберите подраздел для изучения' : mod.title;
        const modRem = typeof stats.remaining === 'number' ? stats.remaining : Math.max(0, stats.total - stats.mastered);
        const modFresh = typeof stats.fresh === 'number' ? stats.fresh : Math.max(0, stats.total - stats.mastered - stats.learning);
        const modActivePct = stats.total > 0 ? Math.min(100, Math.round(((stats.mastered + stats.learning) / stats.total) * 100)) : 0;

        card.innerHTML = `
          <div class="module-head">
            <div>
              <div class="module-title">${displayTitle}</div>
              <div class="module-desc">${displayDesc}</div>
            </div>
            <span class="badge ${stats.pct === 100 ? 'badge-accent' : ''}">${stats.pct}%</span>
          </div>
          <div>
            <div class="module-stats-row">
              <span>Выучено: <strong>${stats.mastered}</strong> из ${stats.total} · Осталось: <strong>${modRem}</strong></span>
              <span class="module-stats-detail">${modRem === 0 ? '✓ Закрыто' : [stats.learning > 0 ? `в процессе: ${stats.learning}` : '', modFresh > 0 ? `новых: ${modFresh}` : ''].filter(Boolean).join(' · ')}</span>
            </div>
            <div class="progress-track" style="margin-top: 6px;">
              <div class="progress-fill-learn" style="width: ${modActivePct}%;"></div>
              <div class="progress-fill" style="width: ${stats.pct}%;"></div>
            </div>
          </div>
          <button class="module-test-btn btn-shine" data-start-mode="test:${mod.id}" type="button">
            <span class="module-test-btn-main">
              <span class="module-test-btn-title">📝 Тест по разделу</span>
              <span class="module-test-btn-sub">${mod.id === 'module1' ? 'Сначала 1 материк полностью, далее случайные объекты · без подсказок' : 'Случайные объекты без повторов и подсказок · итоговый %'}</span>
            </span>
            <span class="module-test-btn-arrow" aria-hidden="true">→</span>
          </button>
          ${primaryHtml ? `<div class="subdeck-btn-list">${primaryHtml}</div>` : ''}
        `;

        grid.appendChild(card);
      });

      grid.onclick = (e) => {
        const modeBtn = e.target.closest('[data-start-mode]');
        if (modeBtn) {
          GeoAtlas.TelegramBridge?.hapticImpact('light');
          const [mode, moduleId] = modeBtn.getAttribute('data-start-mode').split(':');
          GeoAtlas.UITrainer.start({ mode, moduleId });
          return;
        }
        const subBtn = e.target.closest('[data-sub-learn]');
        if (subBtn) {
          GeoAtlas.TelegramBridge?.hapticImpact('light');
          const [moduleId, submoduleId] = subBtn.getAttribute('data-sub-learn').split(':');
          GeoAtlas.UITrainer.start({ mode: 'learn', moduleId, submoduleId });
          return;
        }
        const toggleBtn = e.target.closest('[data-toggle-decks]');
        if (toggleBtn) {
          const modId = toggleBtn.getAttribute('data-toggle-decks');
          if (this._openSubdecks.has(modId)) this._openSubdecks.delete(modId);
          else this._openSubdecks.add(modId);
          this.render();
        }
      };

      if (GeoAtlas.MotionFX) {
        GeoAtlas.MotionFX.staggerChildren(grid, '.module-card', 55);
      }
    }
  };

  const UITutorial = {
    init() {
      const modal = document.getElementById('tutorialModal');
      document.getElementById('btnCloseTutorial')?.addEventListener('click', () => this.close());
      document.getElementById('btnStartFromTutorial')?.addEventListener('click', () => this.close());
      modal?.addEventListener('click', (e) => {
        if (e.target === modal) this.close();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
          this.close();
        }
      });
    },

    open(exampleLabel) {
      const modal = document.getElementById('tutorialModal');
      if (!modal) return;
      if (GeoAtlas.LearningEngine?.meta) {
        GeoAtlas.LearningEngine.meta.tutorialSeen = true;
        GeoAtlas.StorageAdapter.saveMeta(GeoAtlas.LearningEngine.meta);
      }
      const exEl = document.getElementById('tutorialExampleName');
      if (exEl) exEl.textContent = exampleLabel || 'Объект на карте';
      modal.classList.remove('hidden');
      const panel = modal.querySelector('.modal-panel');
      if (panel) GeoAtlas.MotionFX?.reveal(panel);
    },

    close() {
      document.getElementById('tutorialModal')?.classList.add('hidden');
      GeoAtlas.TelegramBridge?.hapticImpact('light');
    }
  };

  GeoAtlas.UIHub = UIHub;
  GeoAtlas.UITutorial = UITutorial;
})(window);
