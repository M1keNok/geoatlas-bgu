/**
 * ГеоАтлас v10.0 — UIAtlas & App Bootstrap
 */
(function (global) {
  'use strict';

  const GeoAtlas = (global.GeoAtlas = global.GeoAtlas || {});

  const UIAtlas = {
    active: false,
    selectedId: null,
    filterMod: 'module1',
    searchQuery: '',
    listOpen: false,
    expanded: false,
    _mapItems: [],

    _norm(s) {
      return String(s || '').toLowerCase().replace(/ё/g, 'е');
    },

    _fitPad() {
      const mobile = typeof global.innerWidth === 'number' && global.innerWidth <= 640;
      return mobile ? { tl: [20, 96], br: [20, 96] } : null;
    },

    init() {
      const byId = (id) => document.getElementById(id);

      byId('btnExitAtlas')?.addEventListener('click', () => this.exitToHub());
      byId('btnCloseInspector')?.addEventListener('click', () => this.closeInspector());
      byId('btnInspExpand')?.addEventListener('click', () => this.setExpanded(true));
      byId('inspCompactMain')?.addEventListener('click', () => this.setExpanded(true));
      byId('inspCompactMain')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.setExpanded(true);
        }
      });
      byId('btnInspCollapse')?.addEventListener('click', () => this.setExpanded(false));
      byId('btnInspPrev')?.addEventListener('click', () => this._stepSelection(-1, true));
      byId('btnInspNext')?.addEventListener('click', () => this._stepSelection(1, true));
      byId('btnInspPrevFull')?.addEventListener('click', () => this._stepSelection(-1, true));
      byId('btnInspNextFull')?.addEventListener('click', () => this._stepSelection(1, true));
      byId('btnInspZoom')?.addEventListener('click', () => {
        const it = this.selectedId ? GeoAtlas.LearningEngine.itemById.get(this.selectedId) : null;
        this.setExpanded(false);
        if (it) GeoAtlas.MapEngine.fitItem(it, 6, this._fitPad());
      });

      const searchEl = byId('atlasSearchInput');
      const hideKbBtn = byId('btnAtlasHideKb');
      const hudEl = byId('atlasHud');
      const setKbUi = (focused) => {
        hideKbBtn?.classList.toggle('hidden', !focused);
        hudEl?.classList.toggle('is-search-focused', !!focused);
      };
      searchEl?.addEventListener('focus', () => setKbUi(true));
      searchEl?.addEventListener('blur', () => {
        setTimeout(() => {
          if (document.activeElement !== searchEl) setKbUi(false);
        }, 120);
      });
      hideKbBtn?.addEventListener('pointerdown', (e) => e.preventDefault());
      hideKbBtn?.addEventListener('click', () => {
        searchEl?.blur();
        setKbUi(false);
      });

      searchEl?.addEventListener('input', (e) => {
        this.searchQuery = this._norm(e.target.value.trim());
        this.listOpen = !!this.searchQuery;
        this._syncSearchUi();
        this.renderMapMarkers();
        this.renderResultsList();
      });
      searchEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const matches = this._getSearchMatches();
          if (matches.length) {
            e.preventDefault();
            this.selectItem(matches[0], true);
            this.setListOpen(false);
            searchEl.blur();
            setKbUi(false);
          }
        } else if (e.key === 'Escape') {
          this.setListOpen(false);
          searchEl.blur();
          setKbUi(false);
        }
      });
      document.addEventListener('keydown', (e) => {
        if (!this.active || e.key !== 'Escape') return;
        const tag = e.target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (this.expanded) this.setExpanded(false);
        else if (this.listOpen) this.setListOpen(false);
      });
      byId('btnAtlasClearSearch')?.addEventListener('click', () => {
        if (searchEl) searchEl.value = '';
        this.searchQuery = '';
        this.listOpen = false;
        this._syncSearchUi();
        this.renderMapMarkers();
        this.renderResultsList();
      });
      byId('btnAtlasListToggle')?.addEventListener('click', () => {
        this.setListOpen(!this.listOpen);
        GeoAtlas.TelegramBridge?.hapticSelection();
      });
      byId('btnCloseAtlasResults')?.addEventListener('click', () => this.setListOpen(false));

      byId('atlasResultsList')?.addEventListener('click', (e) => {
        const row = e.target.closest('[data-atlas-id]');
        if (!row) return;
        const it = GeoAtlas.LearningEngine.itemById.get(row.getAttribute('data-atlas-id'));
        if (!it) return;
        this.selectItem(it, true);
        this.setListOpen(false);
        searchEl?.blur();
        setKbUi(false);
      });

      byId('atlasModuleFilter')?.addEventListener('change', (e) => {
        this.filterMod = e.target.value;
        GeoAtlas.MapEngine.drawSpecialOverlays(this.filterMod === 'all' || this.filterMod === 'module1');
        this.renderMapMarkers();
        if (this.listOpen) this.renderResultsList();
      });

      byId('btnAtlasLabelsToggle')?.addEventListener('click', () => {
        const meta = GeoAtlas.LearningEngine.meta;
        meta.showLabelsInAtlas = !meta.showLabelsInAtlas;
        GeoAtlas.StorageAdapter.saveMeta(meta);
        this._syncLabelToggle();
        this.renderMapMarkers();
      });
    },

    _syncSearchUi() {
      document.getElementById('btnAtlasClearSearch')?.classList.toggle('hidden', !this.searchQuery);
      const panel = document.getElementById('atlasResultsPanel');
      if (panel) panel.classList.toggle('hidden', !this.listOpen);
      const btn = document.getElementById('btnAtlasListToggle');
      if (btn) {
        btn.classList.toggle('is-active', this.listOpen);
        btn.setAttribute('aria-expanded', this.listOpen ? 'true' : 'false');
      }
    },

    setListOpen(open) {
      this.listOpen = !!open;
      this._syncSearchUi();
      if (this.listOpen) this.renderResultsList();
    },

    setExpanded(flag) {
      this.expanded = !!flag;
      document.getElementById('atlasInspector')?.classList.toggle('is-expanded', this.expanded);
    },

    _syncLabelToggle() {
      const btn = document.getElementById('btnAtlasLabelsToggle');
      if (btn) {
        const on = !!GeoAtlas.LearningEngine.meta.showLabelsInAtlas;
        btn.textContent = on ? '🏷 ВКЛ' : '🏷 ВЫКЛ';
        btn.title = on ? 'Подписи на карте: ВКЛ' : 'Подписи на карте: ВЫКЛ';
        btn.setAttribute('aria-label', on ? 'Подписи на карте: включены' : 'Подписи на карте: выключены');
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.classList.toggle('is-active', on);
      }
    },

    open(focusItemId = null) {
      this.active = true;
      this.listOpen = false;
      this.expanded = false;
      document.body?.classList?.add('is-atlas-open');
      GeoAtlas.UIHub.hide();
      document.getElementById('trainerHud')?.classList.add('hidden');
      document.getElementById('atlasHud')?.classList.remove('hidden');
      this._syncLabelToggle();
      this._syncSearchUi();

      GeoAtlas.MapEngine.clearTrainer();
      GeoAtlas.MapEngine.setMapClickHandler((lat, lng) => {
        const isTouch = typeof global.matchMedia === 'function' && global.matchMedia('(pointer: coarse)').matches;
        const hit = GeoAtlas.MapEngine.findNearestAtlasItem(lat, lng, this._mapItems, isTouch ? 40 : 28);
        if (hit) this.selectItem(hit, false);
        else this.closeInspector();
      });
      GeoAtlas.MapEngine.setViewChangeHandler(() => {
        if (this.active && GeoAtlas.LearningEngine.meta.showLabelsInAtlas && this._mapItems.length > 80) {
          this.renderMapMarkers();
        }
      });
      GeoAtlas.MapEngine.drawSpecialOverlays(this.filterMod === 'all' || this.filterMod === 'module1');

      if (GeoAtlas.TelegramBridge) {
        GeoAtlas.TelegramBridge.hapticImpact('light');
        GeoAtlas.TelegramBridge.showBackButton(() => this.exitToHub());
      }

      if (focusItemId) {
        const item = GeoAtlas.LearningEngine.itemById.get(focusItemId);
        if (item) {
          this.selectItem(item, true);
          return;
        }
      }

      const sel = document.getElementById('atlasModuleFilter');
      if (sel) sel.value = this.filterMod;
      this.renderMapMarkers();
      GeoAtlas.MapEngine.resetWorldView();
    },

    closeInspector() {
      this.selectedId = null;
      this.setExpanded(false);
      GeoAtlas.TelegramBridge?.hapticSelection();
      document.getElementById('atlasInspector')?.classList.add('hidden');
      document.body?.classList?.remove('is-atlas-insp-open');
      this.renderMapMarkers();
    },

    hideHud() {
      this.active = false;
      this.listOpen = false;
      this.setExpanded(false);
      document.body?.classList?.remove('is-atlas-open', 'is-atlas-insp-open');
      document.getElementById('atlasHud')?.classList.add('hidden');
      document.getElementById('atlasHud')?.classList.remove('is-search-focused');
      document.getElementById('btnAtlasHideKb')?.classList.add('hidden');
      document.getElementById('atlasInspector')?.classList.add('hidden');
      GeoAtlas.MapEngine.setMapClickHandler(null);
      GeoAtlas.MapEngine.setViewChangeHandler(null);
    },

    exitToHub() {
      this.hideHud();
      GeoAtlas.MapEngine.clearAtlas();
      GeoAtlas.UIHub.show();
    },

    _matchesQuery(it, q) {
      const card = it.ankiCard || {};
      const hay = this._norm([
        it.name, ...(it.aliases || []), it.categoryLabel, it.categoryRu, it.constituentIslands,
        it.region, it.continent, it.ocean, it.basin, it.foldingAge, it.peakName,
        it.locationDesc, it.description, card.backMainAnswer
      ].filter(Boolean).join(' '));
      return hay.includes(q);
    },

    _getSearchMatches() {
      const all = GeoAtlas.LearningEngine.allItems.filter((it) => !GeoAtlas.GeoMath.isOralTheoryItem(it));
      if (!this.searchQuery) {
        return all.filter((it) => this.filterMod === 'all' || it.moduleId === this.filterMod);
      }
      const inMod = [];
      const other = [];
      all.forEach((it) => {
        if (!this._matchesQuery(it, this.searchQuery)) return;
        if (this.filterMod === 'all' || it.moduleId === this.filterMod) inMod.push(it);
        else other.push(it);
      });
      return inMod.concat(other);
    },

    renderResultsList() {
      const listEl = document.getElementById('atlasResultsList');
      const countEl = document.getElementById('atlasResultsCount');
      if (!listEl || !countEl) return;
      const matches = this._getSearchMatches();
      countEl.textContent = matches.length ? `Найдено: ${matches.length}` : 'Ничего не найдено';
      if (!matches.length) {
        listEl.innerHTML = '<div class="atlas-results-empty">Попробуйте другое слово или очистите фильтр</div>';
        return;
      }
      const modNames = { module1: 'М1', module2: 'М2', module3: 'М3', module4: 'М4' };
      listEl.innerHTML = matches.slice(0, 80).map((it) => {
        const sub = [it.categoryLabel, it.region || it.continent, this.filterMod !== 'all' && it.moduleId !== this.filterMod ? modNames[it.moduleId] : '']
          .filter(Boolean).join(' · ');
        const selCls = it.id === this.selectedId ? ' is-selected' : '';
        return `<button class="atlas-result-row${selCls}" data-atlas-id="${it.id}" type="button"><span class="atlas-result-name">${it.name}</span><span class="atlas-result-meta">${sub}</span></button>`;
      }).join('');
    },

    selectItem(item, fit = true, keepExpanded = false) {
      if (!item) return;
      if (this.filterMod !== 'all' && item.moduleId && item.moduleId !== this.filterMod) {
        this.filterMod = item.moduleId;
        const sel = document.getElementById('atlasModuleFilter');
        if (sel) sel.value = this.filterMod;
        GeoAtlas.MapEngine.drawSpecialOverlays(this.filterMod === 'all' || this.filterMod === 'module1');
      }
      this.selectedId = item.id;
      if (!keepExpanded) this.setExpanded(false);
      GeoAtlas.TelegramBridge?.hapticSelection();
      this.inspectItem(item);
      this.renderMapMarkers();
      if (fit) GeoAtlas.MapEngine.fitItem(item, 6, this._fitPad());
    },

    _stepSelection(delta, keepExpanded = false) {
      if (!this._mapItems.length) return;
      const idx = this._mapItems.findIndex((i) => i.id === this.selectedId);
      const nextIdx = idx < 0 ? 0 : (idx + delta + this._mapItems.length) % this._mapItems.length;
      this.selectItem(this._mapItems[nextIdx], true, keepExpanded);
    },

    renderMapMarkers() {
      if (!this.active) return;
      const engine = GeoAtlas.LearningEngine;
      const items = this.searchQuery
        ? this._getSearchMatches().filter((it) => this.filterMod === 'all' || it.moduleId === this.filterMod || it.id === this.selectedId)
        : engine.allItems.filter((it) => !GeoAtlas.GeoMath.isOralTheoryItem(it) && (this.filterMod === 'all' || it.moduleId === this.filterMod));
      this._mapItems = items;

      GeoAtlas.MapEngine.drawAtlasItems(items, engine.meta.showLabelsInAtlas, this.selectedId, (clicked) => {
        this.selectItem(clicked, true);
      });
    },

    inspectItem(item) {
      const box = document.getElementById('atlasInspector');
      if (!box || !item) return;
      const badge = item.categoryLabel || item.continent || 'Объект';
      document.getElementById('inspBadge').textContent = badge;
      document.getElementById('inspTitle').textContent = item.name;
      const fullBadge = document.getElementById('inspFullBadge');
      const fullTitle = document.getElementById('inspFullTitle');
      if (fullBadge) fullBadge.textContent = badge;
      if (fullTitle) fullTitle.textContent = item.name;

      const card = item.ankiCard || {};
      const rows = [];
      if (item.region || item.continent) rows.push(['Регион / Материк', item.region || item.continent]);
      if (item.constituentIslands) rows.push(['Основные острова', item.constituentIslands]);
      if (Array.isArray(card.backMetrics)) {
        card.backMetrics.forEach((m) => {
          if (m && m.label && m.value) rows.push([m.label, m.value]);
        });
      }
      if (card.backMainAnswer && rows.length < 2) rows.push(['Сводка', card.backMainAnswer]);
      if (card.backNote || item.locationDesc) rows.push(['Описание', card.backNote || item.locationDesc]);

      document.getElementById('inspDetails').innerHTML = rows
        .map(([k, v]) => `<div class="flip-fact-row"><strong>${k}:</strong> ${v}</div>`)
        .join('');
      box.classList.remove('hidden');
      document.body?.classList?.add('is-atlas-insp-open');
      GeoAtlas.MotionFX?.reveal(box);
    }
  };

  const App = {
    _toastTimer: null,

    showToast(text, undoCb = null) {
      const pill = document.getElementById('toastPill');
      const txtEl = document.getElementById('toastText');
      const undoBtn = document.getElementById('toastUndoBtn');
      if (!pill || !txtEl) return;

      txtEl.textContent = text;
      if (undoBtn) {
        if (typeof undoCb === 'function') {
          undoBtn.classList.remove('hidden');
          undoBtn.onclick = () => {
            pill.classList.add('hidden');
            undoCb();
          };
        } else {
          undoBtn.classList.add('hidden');
          undoBtn.onclick = null;
        }
      }
      pill.classList.remove('hidden');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => pill.classList.add('hidden'), undoCb ? 4500 : 2800);
    },

    _bindMapControls() {
      document.getElementById('btnZoomIn')?.addEventListener('click', () => {
        GeoAtlas.TelegramBridge?.hapticSelection();
        GeoAtlas.MapEngine.zoomIn();
      });
      document.getElementById('btnZoomOut')?.addEventListener('click', () => {
        GeoAtlas.TelegramBridge?.hapticSelection();
        GeoAtlas.MapEngine.zoomOut();
      });
      document.getElementById('btnZoomReset')?.addEventListener('click', () => {
        GeoAtlas.TelegramBridge?.hapticImpact('light');
        GeoAtlas.MapEngine.resetWorldView();
      });

      const syncLayerButtons = (activeId) => {
        document.querySelectorAll('#mapLayerPills [data-layer]').forEach((b) => {
          b.classList.toggle('is-active-emerald', b.getAttribute('data-layer') === activeId);
        });
      };

      syncLayerButtons(GeoAtlas.LearningEngine.meta.layerId);
      document.getElementById('mapLayerPills')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-layer]');
        if (!btn) return;
        const layerId = btn.getAttribute('data-layer');
        GeoAtlas.LearningEngine.meta.layerId = layerId;
        GeoAtlas.StorageAdapter.saveMeta(GeoAtlas.LearningEngine.meta);
        GeoAtlas.MapEngine.setLayer(layerId);
        GeoAtlas.TelegramBridge?.hapticSelection();
        syncLayerButtons(layerId);
      });
    },

    init() {
      GeoAtlas.TelegramBridge.init();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          GeoAtlas.StorageAdapter.flushCloud?.();
        }
      });
      global.addEventListener('pagehide', () => GeoAtlas.StorageAdapter.flushCloud?.());

      GeoAtlas.StorageAdapter.load(({ states, meta }) => {
        GeoAtlas.AudioEngine.init(meta.muted);
        GeoAtlas.TelegramBridge?.setHapticsEnabled(meta.haptics !== false);
        GeoAtlas.LearningEngine.init(states, meta);

        GeoAtlas.MapEngine.init('mapCanvas', {
          layerId: meta.layerId,
          onOfflineFallback: (newLayerId) => {
            meta.layerId = newLayerId;
            GeoAtlas.StorageAdapter.saveMeta(meta);
            document.querySelectorAll('#mapLayerPills [data-layer]').forEach((b) => {
              b.classList.toggle('is-active-emerald', b.getAttribute('data-layer') === newLayerId);
            });
            this.showToast('Сеть недоступна — включена офлайн векторная карта');
          }
        });

        this._bindMapControls();
        GeoAtlas.UIHub.init();
        GeoAtlas.UITrainer.init();
        GeoAtlas.UIExplore.init();
        GeoAtlas.UIAtlas.init();
        GeoAtlas.UITutorial.init();
      });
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

  const UIExplore = {
    active: false,
    items: [],
    moduleId: null,
    submoduleId: null,
    selectedId: null,
    searchQuery: '',
    orogenyFilter: 'all',
    showZones: false,

    init() {
      const byId = (id) => document.getElementById(id);
      byId('exploreSearchInput')?.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this.render({ fit: true });
      });
      byId('btnExploreZonesToggle')?.addEventListener('click', () => {
        this.showZones = !this.showZones;
        GeoAtlas.TelegramBridge?.hapticSelection();
        this.render({ fit: false });
      });
      byId('exploreOrogenyBar')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-orogeny]');
        if (!btn) return;
        this.orogenyFilter = btn.getAttribute('data-orogeny') || 'all';
        GeoAtlas.TelegramBridge?.hapticSelection();
        this.render({ fit: true });
      });
    },

    _getZoneMeta(id) {
      return (Array.isArray(global.GEO_OROGENY_ZONES) ? global.GEO_OROGENY_ZONES : []).find((z) => z.id === id) || null;
    },

    _selectItem(it, fit = true) {
      this.selectedId = it.id;
      GeoAtlas.TelegramBridge?.hapticSelection();
      if (fit) GeoAtlas.MapEngine.fitItem(it, 5);
      this.render({ fit: false });
    },

    open({ items = [], moduleId = null, submoduleId = null, hasReturnIndex = false } = {}) {
      this.active = true;
      this.items = items;
      this.moduleId = moduleId;
      this.submoduleId = submoduleId;
      this.searchQuery = '';
      this.orogenyFilter = 'all';
      this.showZones = false;
      this.selectedId = items[0]?.id || null;

      const input = document.getElementById('exploreSearchInput');
      if (input) input.value = '';
      const mod = GeoAtlas.LearningEngine.modules.find((m) => m.id === moduleId);
      const deck = mod && submoduleId ? mod.decks.find((d) => d.id === submoduleId) : null;
      this._baseTitle = (deck && deck.title) || (mod && mod.shortTitle) || 'Раздел карты';
      const startBtn = document.getElementById('btnExploreStartRecall');
      if (startBtn) startBtn.textContent = 'К проверке →';

      const isMtn = submoduleId === 'm2_mountains';
      document.getElementById('btnExploreZonesToggle')?.classList.toggle('hidden', !isMtn);
      document.getElementById('exploreOrogenyBar')?.classList.toggle('hidden', !isMtn);

      GeoAtlas.MapEngine.setMapClickHandler(null);
      this.render({ fit: true });
      const bar = document.getElementById('exploreBar');
      document.body?.classList?.add('is-explore-open');
      if (bar) {
        bar.classList.remove('hidden');
        GeoAtlas.MotionFX?.reveal(bar);
      }
    },

    close() {
      this.active = false;
      this.showZones = false;
      document.body?.classList?.remove('is-explore-open');
      document.getElementById('exploreBar')?.classList.add('hidden');
      GeoAtlas.MapEngine.clearOrogenyZones();
    },

    _filtered() {
      const isMtn = this.submoduleId === 'm2_mountains';
      return this.items.filter((it) => {
        if (isMtn && this.orogenyFilter !== 'all' && it.orogeny !== this.orogenyFilter) return false;
        if (this.searchQuery) {
          const hay = [it.name, ...(it.aliases || []), it.region, it.continent, it.locationDesc, it.categoryRu, it.peakName, it.constituentIslands]
            .filter(Boolean).join(' ').toLowerCase();
          if (!hay.includes(this.searchQuery)) return false;
        }
        return true;
      });
    },

    _renderInfoStrip(it, count = 0) {
      const infoEl = document.getElementById('exploreInfoStrip');
      if (!infoEl) return;
      if (count === 0) {
        infoEl.innerHTML = 'Ничего не найдено';
        infoEl.classList.remove('hidden');
        return;
      }
      if (!it) { infoEl.classList.add('hidden'); return; }
      const typeLbl = it.categoryLabel || GeoAtlas.LearningEngine.getCategoryLabel(it);
      const zone = this.submoduleId === 'm2_mountains' ? this._getZoneMeta(it.orogeny) : null;
      const peakStr = it.heightM ? `${it.heightM} м${it.peakName && it.peakName !== '-' ? ` (${it.peakName})` : ''}` : '';
      const detail = [zone?.fullLabel, it.region || it.continent, peakStr, it.ocean || it.basin, it.description || (it.exploreColor || it.parentArchipelagoId ? it.locationDesc : '')].filter(Boolean).join(' · ');
      infoEl.innerHTML = `<span class="badge badge-type-prominent">${typeLbl}</span> <strong>${it.name}</strong>${detail ? ` — ${detail}` : ''}`;
      infoEl.classList.remove('hidden');
    },

    render({ fit = false } = {}) {
      if (!this.active) return;
      const isMtn = this.submoduleId === 'm2_mountains';
      const zonesBtn = document.getElementById('btnExploreZonesToggle');
      if (zonesBtn) {
        zonesBtn.classList.toggle('is-active', this.showZones);
        zonesBtn.setAttribute('aria-pressed', this.showZones ? 'true' : 'false');
        zonesBtn.textContent = this.showZones ? '🗺 Зоны: ВКЛ' : '🗺 Зоны на карте';
      }

      const orogenyBar = document.getElementById('exploreOrogenyBar');
      if (orogenyBar && isMtn) {
        const zones = Array.isArray(global.GEO_OROGENY_ZONES) ? global.GEO_OROGENY_ZONES : [];
        const pills = [`<button class="orogeny-pill ${this.orogenyFilter === 'all' ? 'is-active' : ''}" data-orogeny="all" type="button">Все (${this.items.length})</button>`];
        zones.forEach((z) => {
          const cnt = this.items.filter((i) => i.orogeny === z.id).length;
          pills.push(`<button class="orogeny-pill ${this.orogenyFilter === z.id ? 'is-active' : ''}" data-orogeny="${z.id}" type="button"><span class="orogeny-dot" style="background:${z.color}"></span>${z.label} (${cnt})</button>`);
        });
        orogenyBar.innerHTML = pills.join('');
      }

      const list = this._filtered();
      const titleEl = document.getElementById('exploreTitle');
      if (titleEl) titleEl.textContent = `${this._baseTitle || 'Обзор'} · ${list.length}`;
      if (!list.some((x) => x.id === this.selectedId)) this.selectedId = list[0]?.id || null;
      const selItem = list.find((x) => x.id === this.selectedId) || null;
      this._renderInfoStrip(selItem, list.length);

      if (isMtn && this.showZones) {
        GeoAtlas.MapEngine.drawOrogenyZones(this.orogenyFilter === 'all' ? null : this.orogenyFilter);
      } else {
        GeoAtlas.MapEngine.clearOrogenyZones();
      }

      GeoAtlas.MapEngine.drawPoolShapes(list, {
        selectedId: this.selectedId,
        showLabels: true,
        hoverLabel: true,
        getColor: isMtn ? (it) => this._getZoneMeta(it.orogeny)?.color || '#f59e0b' : (it) => it.exploreColor || null,
        onClick: (clicked) => this._selectItem(clicked, true)
      });
      if (fit) GeoAtlas.MapEngine.fitBatch(list, 4);
    }
  };

  GeoAtlas.UIAtlas = UIAtlas;
  GeoAtlas.UIExplore = UIExplore;
  GeoAtlas.UITutorial = UITutorial;
  GeoAtlas.App = App;

  global.addEventListener('DOMContentLoaded', () => App.init());
})(window);
