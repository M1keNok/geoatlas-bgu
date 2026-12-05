/**
 * Номенклатура ОЗ — UITrainer (Explore->Recall Flow, Visible Silhouettes, Oral Theory, Blind Capes, Binary Flip Card)
 */
(function (global) {
  'use strict';

  const GeoAtlas = (global.GeoAtlas = global.GeoAtlas || {});

  const MODE_LABELS = {
    learn: '🗺️ Учить по карте',
    weak: '🎯 Слабые места',
    theory: '📖 Устная теория',
    test: '📝 Тест по разделу'
  };

  const UITrainer = {
    active: false,
    mode: 'learn',
    moduleId: null,
    submoduleId: null,
    pool: [],
    queue: [],
    currentIndex: 0,
    inExploreStage: false,
    mistakes: 0,
    revealed: false,
    awaitingNext: false,
    sessionClean: 0,
    sessionWeak: 0,
    _currentCardSpec: null,
    _exploreReturnIndex: null,
    _activeFocusGroup: null,
    _needsGroupRefit: false,
    _didInitialFit: false,

    init() {
      this._bindControls();
    },

    _bindControls() {
      const byId = (id) => document.getElementById(id);
      const toHub = () => this.exitToHub();
      const clickMap = {
        btnExitTrainer: toHub, btnExploreExit: toHub, btnFlipExitToMenu: toHub, btnCloseResults: toHub, btnResultsMenu: toHub,
        btnExploreStartRecall: () => this._startRecallFromExplore(),
        btnMarkMastered: () => this.markCurrentMastered(),
        btnReveal: () => this.revealCurrent(),
        btnFlipShowAnswer: () => this._flipCardOpen(),
        btnFlipForgot: () => this._finishFlip(false),
        btnFlipRemembered: () => this._finishFlip(true),
        btnFlipContinue: () => this._finishFlip(false),
        btnFlipSkipFront: () => this._skipFlipCard(),
        btnFlipSkipBack: () => this._skipFlipCard(),
        btnResultsContinue: () => this._continueConsolidating()
      };
      Object.entries(clickMap).forEach(([id, fn]) => byId(id)?.addEventListener('click', fn));

      byId('btnReopenExplore')?.addEventListener('click', () => {
        if (!this.active || this.mode === 'theory' || this.mode === 'test' || !this.pool.length) return;
        GeoAtlas.TelegramBridge?.hapticImpact('light');
        this._exploreReturnIndex = this.currentIndex;
        this._openExploreStage();
      });
      byId('compassBanner')?.addEventListener('click', () => {
        if (this.active && this.awaitingNext && this.revealed) this._advanceCursor();
      });
      byId('btnSwitchToFull')?.addEventListener('click', () => {
        GeoAtlas.LearningEngine.meta.scope = 'full';
        GeoAtlas.StorageAdapter.saveMeta(GeoAtlas.LearningEngine.meta);
        this.exitToHub();
      });

      global.addEventListener('keydown', (e) => {
        if (!this.active) return;
        if (!byId('tutorialModal')?.classList.contains('hidden') || !byId('cheatsheetModal')?.classList.contains('hidden')) return;
        const tag = e.target?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { if (e.key === 'Escape') e.target.blur(); return; }
        const flipOverlay = byId('flipOverlay');
        if (flipOverlay && !flipOverlay.classList.contains('hidden')) {
          const isFlipped = byId('flipCard')?.classList.contains('is-flipped');
          if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); isFlipped ? this._finishFlip(true) : this._flipCardOpen(); }
          else if (isFlipped && (e.key === '1' || e.key === 'ArrowLeft')) { e.preventDefault(); this._finishFlip(false); }
          else if (isFlipped && (e.key === '2' || e.key === 'ArrowRight')) { e.preventDefault(); this._finishFlip(true); }
          else if (e.key === 'Escape') this.exitToHub();
          return;
        }
        if (this.awaitingNext && this.revealed && (e.code === 'Space' || e.key === 'Enter')) { e.preventDefault(); this._advanceCursor(); return; }
        const key = e.key.toLowerCase();
        if (e.key === 'Escape') this.exitToHub();
        else if (key === 'm' || key === 'ь') this.markCurrentMastered();
        else if (key === 'r' || key === 'к') this.revealCurrent();
      });
    },

    start({ mode = 'learn', moduleId = null, submoduleId = null, skipExplore = false } = {}) {
      const engine = GeoAtlas.LearningEngine;
      const scope = engine.meta.scope;
      let queue = engine.buildSessionQueue({ mode, moduleId, submoduleId });

      if (!queue.length) {
        GeoAtlas.App.showToast('В выбранном разделе пока нет объектов для тренировки');
        return;
      }

      this.active = true;
      this.mode = mode;
      this.moduleId = moduleId;
      this.submoduleId = submoduleId;
      if (mode === 'learn' || mode === 'theory') {
        queue = engine.applySectionResume(this._getExploreKey(), queue);
      }
      this.queue = queue;
      this.pool =
        mode === 'theory'
          ? []
          : mode === 'weak'
          ? queue.filter((x) => !GeoAtlas.GeoMath.isOralTheoryItem(x))
          : engine.filterItems({ moduleId, submoduleId, scope, mapOnly: true });
      this.currentIndex = 0;
      this.sessionClean = 0;
      this.sessionWeak = 0;
      this._sessionRepeats = {};
      this._exploreReturnIndex = null;
      this._resetFocusState();

      GeoAtlas.UIHub.hide();
      GeoAtlas.UIAtlas.hideHud();
      document.getElementById('resultsModal')?.classList.add('hidden');

      GeoAtlas.MapEngine.clearAtlas();
      GeoAtlas.MapEngine.clearTrainer();
      GeoAtlas.MapEngine.clearPool();
      GeoAtlas.MapEngine.drawSpecialOverlays(moduleId === 'module1' && !submoduleId);

      if (GeoAtlas.TelegramBridge) {
        GeoAtlas.TelegramBridge.showBackButton(() => this.exitToHub());
        GeoAtlas.TelegramBridge.setClosingConfirmation(true);
      }

      const exploreKey = this._getExploreKey();
      const exploredMap = (engine.meta.exploredSections = engine.meta.exploredSections || {});
      const shouldShowInitialExplore = !skipExplore && mode === 'learn' && this.pool.length > 0 && !exploredMap[exploreKey];
      this._pendingFirstRunTutorial = shouldShowInitialExplore && !engine.meta.tutorialSeen;

      if (shouldShowInitialExplore) {
        exploredMap[exploreKey] = true;
        GeoAtlas.StorageAdapter.saveMeta(engine.meta);
        this._openExploreStage();
      } else {
        this._drawClickablePoolSilhouettes();
        this._presentItem(this.queue[0]);
      }
    },

    _getExploreKey() {
      return this.submoduleId ? `${this.moduleId || 'all'}:${this.submoduleId}` : this.moduleId || 'all';
    },

    _resetFocusState() {
      this._activeFocusGroup = null;
      this._needsGroupRefit = false;
      this._didInitialFit = false;
    },

    exitToHub(force = false) {
      if (!force && this.mode === 'test' && this.currentIndex > 0 && this.currentIndex < this.queue.length) {
        const msg = 'Выйти из теста? Результат текущей попытки будет потерян.';
        if (GeoAtlas.TelegramBridge?.confirm(msg, (ok) => { if (ok) this.exitToHub(true); })) return;
        if (typeof global.confirm === 'function' && !global.confirm(msg)) return;
      }
      this.active = false;
      this.inExploreStage = false;
      this._exploreReturnIndex = null;
      this._resetFocusState();
      this._pendingFirstRunTutorial = false;
      this._hideAllSubBars();
      ['tutorialModal', 'trainerHud', 'flipOverlay', 'resultsModal'].forEach((id) =>
        document.getElementById(id)?.classList.add('hidden')
      );
      GeoAtlas.MapEngine.clearTrainer();
      GeoAtlas.MapEngine.clearPool();
      GeoAtlas.MapEngine.setMapClickHandler(null);
      GeoAtlas.StorageAdapter?.flushCloud?.();
      GeoAtlas.UIHub.show();
    },

    _hideAllSubBars() {
      GeoAtlas.UIExplore?.close();
      const cb = document.getElementById('compassBanner');
      if (cb) { cb.classList.add('hidden'); cb.classList.remove('is-clickable'); }
    },

    _openExploreStage() {
      this.inExploreStage = true;
      this._hideAllSubBars();
      document.getElementById('trainerHud')?.classList.add('hidden');
      const inspectList = this.pool.length ? this.pool : this.queue;
      GeoAtlas.UIExplore?.open({
        items: inspectList,
        moduleId: this.moduleId,
        submoduleId: this.submoduleId,
        hasReturnIndex: typeof this._exploreReturnIndex === 'number'
      });
    },

    _startRecallFromExplore() {
      const showTutorial = this._pendingFirstRunTutorial;
      this._pendingFirstRunTutorial = false;
      this.inExploreStage = false;
      GeoAtlas.TelegramBridge?.hapticImpact('light');
      this.currentIndex = typeof this._exploreReturnIndex === 'number' ? this._exploreReturnIndex : 0;
      this._exploreReturnIndex = null;
      this._resetFocusState();
      GeoAtlas.UIExplore?.close();
      this._drawClickablePoolSilhouettes();
      this._presentItem(this.queue[this.currentIndex]);
      if (showTutorial) GeoAtlas.UITutorial?.open(document.getElementById('hudTargetName')?.textContent);
    },

    _drawClickablePoolSilhouettes() {
      if (this.mode === 'theory' || !this.pool.length) {
        GeoAtlas.MapEngine.clearPool();
        GeoAtlas.MapEngine.setMapClickHandler(null);
        return;
      }

      GeoAtlas.MapEngine.drawPoolShapes(this.pool, {
        showLabels: false,
        hoverLabel: false,
        onClick: (clickedItem, latlng) => {
          const z = GeoAtlas.MapEngine.map ? GeoAtlas.MapEngine.map.getZoom() : 4;
          const c = GeoAtlas.GeoMath.getItemCenter(clickedItem);
          const lat = latlng ? latlng.lat : c.lat;
          const lng = latlng ? GeoAtlas.GeoMath.normalizeLng(latlng.lng) : c.lng;
          this._handleMapClick(lat, lng, z, clickedItem);
        }
      });

      GeoAtlas.MapEngine.setMapClickHandler((lat, lng, zoom) => {
        this._handleMapClick(lat, lng, zoom, null);
      });
    },

    _currentItem() {
      return this.queue[this.currentIndex] || null;
    },

    _updateMissDots(count) {
      const wrap = document.getElementById('hudMissDots');
      if (wrap) wrap.setAttribute('aria-label', `Осталось попыток: ${Math.max(0, 3 - count)} из 3`);
      document.querySelectorAll('#hudMissDots .miss-dot').forEach((d, idx) => d.classList.toggle('is-used', idx < count));
    },

    _presentItem(item) {
      if (!item) {
        this._showResults();
        return;
      }
      this.mistakes = 0;
      this.revealed = false;
      this.awaitingNext = false;
      if (this.mode === 'learn' || this.mode === 'theory') {
        GeoAtlas.LearningEngine.saveSectionResume(this._getExploreKey(), item.id);
      }

      GeoAtlas.MapEngine.clearTrainer();
      this._hideAllSubBars();

      const hud = document.getElementById('trainerHud');
      hud?.classList.remove('hidden');

      const typeLabel = item.categoryLabel || GeoAtlas.LearningEngine.getCategoryLabel(item);
      document.getElementById('hudModeBadge').textContent = MODE_LABELS[this.mode] || 'Обучение';
      const doneCount = this.pool.length > 0 ? this.pool.filter((it) => GeoAtlas.LearningEngine.isMastered(it.id)).length : 0;
      const progressText =
        this.mode === 'learn' && this.pool.length > 0
          ? `Выучено ${doneCount} / ${this.pool.length} · Осталось ${this.pool.length - doneCount}`
          : `${this.currentIndex + 1} / ${this.queue.length}`;
      document.getElementById('hudProgressBadge').textContent = progressText;
      document.getElementById('hudCategoryBadge').textContent = typeLabel;

      const targetNameEl = document.getElementById('hudTargetName');
      const subPromptEl = document.getElementById('hudSubPrompt');
      const dotsEl = document.getElementById('hudMissDots');

      this._updateMissDots(0);

      if (dotsEl) dotsEl.classList.remove('hidden');
      document.getElementById('btnReveal')?.classList.remove('hidden');
      document.getElementById('btnMarkMastered')?.classList.toggle('hidden', this.mode === 'test');
      document.getElementById('btnReopenExplore')?.classList.toggle('hidden', this.mode === 'theory' || this.mode === 'test' || !this.pool.length);

      if (this.mode === 'theory' || GeoAtlas.GeoMath.isOralTheoryItem(item)) {
        targetNameEl.textContent = item.name;
        subPromptEl.textContent = 'Устная теоретическая карточка';
        this._openFlipCard(item, { mapMistakes: 0, mapRevealed: false });
        return;
      }

      const isCape = item.category === 'extreme_point' || item.category === 'capes';
      const isPeak = item.category === 'continent_peak';
      const isDepr = item.category === 'continent_depr';
      const isArchipelago = Boolean(item.askConstituentIslands && item.constituentIslands);
      targetNameEl.textContent = isCape
        ? GeoAtlas.extractCapePrompt(item)
        : isPeak ? `Высшая точка: ${item.region || item.continent || 'Материк'}`
        : isDepr ? `Низшая точка: ${item.region || item.continent || 'Материк'}`
        : item.name;
      subPromptEl.textContent = isCape ? 'Покажите эту крайнюю точку на карте, затем вспомните название мыса (3 попытки)'
        : isPeak ? 'Покажите вершину на карте, затем вспомните её название и высоту (3 попытки)'
        : isDepr ? 'Покажите впадину на карте, затем вспомните её название и отметку (3 попытки)'
        : isArchipelago ? 'Архипелаг · покажите на карте, затем вспомните входящие острова (3 попытки)'
        : item.category === 'oceania_part' ? 'Часть Океании · покажите область на карте (3 попытки)'
        : item.parentArchipelagoId === 'm1_cont_isl_20' ? `Канадский Арктический архипелаг (${item.archipelagoOrder || ''}/10) · покажите остров на карте (3 попытки)`
        : `${typeLabel} · найдите и нажмите на карте (3 попытки)`;

      const nextGroup = item.focusGroup || null;
      if (nextGroup && (nextGroup !== this._activeFocusGroup || this._needsGroupRefit)) {
        this._activeFocusGroup = nextGroup;
        this._needsGroupRefit = false;
        this._didInitialFit = true;
        if (item.focusBounds) GeoAtlas.MapEngine.fitBounds(item.focusBounds, 4);
      } else if (!nextGroup && (this._activeFocusGroup || !this._didInitialFit)) {
        this._resetFocusState();
        this._didInitialFit = true;
        GeoAtlas.MapEngine.fitBatch(this.pool.length ? this.pool : this.queue, 4);
      }
    },

    _handleMapClick(lat, lng, zoom, clickedItem = null) {
      if (!this.active || this.inExploreStage || this.mode === 'theory') return;
      if (this.awaitingNext) {
        if (this.revealed) this._advanceCursor();
        return;
      }
      const item = this._currentItem();
      if (!item || GeoAtlas.GeoMath.isOralTheoryItem(item)) return;

      const wrongSiblingPolygon = !!(clickedItem && clickedItem.id !== item.id && (
        (clickedItem.category === 'oceania_part' && item.category === 'oceania_part') ||
        (clickedItem.parentArchipelagoId && clickedItem.parentArchipelagoId === item.parentArchipelagoId)
      ));
      const directHit = !!(clickedItem && clickedItem.id === item.id);
      let res = directHit
        ? { hit: true, distKm: 0, targetLat: lat, targetLng: lng }
        : GeoAtlas.GeoMath.checkSpatialHit(lat, lng, item, zoom);
      if (!directHit && wrongSiblingPolygon) res = { ...res, hit: false };

      if (res.hit) {
        this.awaitingNext = true;
        GeoAtlas.AudioEngine.playSuccess();
        GeoAtlas.TelegramBridge?.hapticNotification('success');
        document.getElementById('compassBanner')?.classList.add('hidden');

        const isCape = item.category === 'extreme_point' || item.category === 'capes';
        GeoAtlas.MapEngine.drawItemShape(GeoAtlas.MapEngine.trainerGroup, item, {
          highlight: true,
          showLabel: !isCape
        });
        GeoAtlas.MotionFX?.pulseSuccess(document.querySelector('#trainerHud .hud-card'));

        setTimeout(() => {
          this._afterMapStage(item, { mapMistakes: this.mistakes, mapRevealed: false });
        }, 500);
        return;
      }

      this.mistakes += 1;
      this._updateMissDots(this.mistakes);
      GeoAtlas.AudioEngine.playMiss();
      GeoAtlas.TelegramBridge?.[this.mistakes >= 3 ? 'hapticNotification' : 'hapticImpact'](
        this.mistakes >= 3 ? 'error' : 'medium'
      );
      GeoAtlas.MapEngine.drawAttemptPin(lat, lng, this.mistakes);
      GeoAtlas.MotionFX?.shake(document.querySelector('#trainerHud .hud-card'));

      if (this.mistakes >= 3) {
        this._revealObject(item, { triggerFx: false });
        return;
      }
      if (this.mode === 'test') return;

      const rhumb = GeoAtlas.GeoMath.calcCompass8Rhumb(lat, lng, res.targetLat, res.targetLng);
      const compass = document.getElementById('compassBanner');
      if (compass) {
        compass.textContent = `${rhumb.arrow} Ищите ${rhumb.label} (~${res.distKm} км)`;
        compass.classList.remove('hidden');
      }
    },

    revealCurrent() {
      const item = this._currentItem();
      if (!item || this.inExploreStage) return;
      if (this.awaitingNext) { if (this.revealed) this._advanceCursor(); return; }
      this._revealObject(item, { triggerFx: true });
    },

    _revealObject(item, { triggerFx = false } = {}) {
      this.revealed = true;
      this.awaitingNext = true;
      if (triggerFx) {
        GeoAtlas.AudioEngine.playMiss();
        GeoAtlas.TelegramBridge?.hapticNotification('error');
      }
      if (!GeoAtlas.GeoMath.isOralTheoryItem(item)) {
        GeoAtlas.MapEngine.drawItemShape(GeoAtlas.MapEngine.trainerGroup, item, { highlight: true, showLabel: true });
        GeoAtlas.MapEngine.fitItem(item, 5);
        if (this._activeFocusGroup) this._needsGroupRefit = true;
      }
      this._recordResult(item, { mapMistakes: 3, mapRevealed: true, theoryRecalled: true, hadFlipCard: false });
      const compass = document.getElementById('compassBanner');
      if (compass) {
        const suffix = this.mode === 'test' ? 'не засчитано' : 'добавлено в повторение';
        compass.textContent = `📍 ${item.name} (${suffix}) · нажмите для продолжения →`;
        compass.classList.remove('hidden');
        compass.classList.add('is-clickable');
      }
    },

    markCurrentMastered() {
      const item = this._currentItem();
      if (!item || this.inExploreStage || this.awaitingNext || this.mode === 'test') return;
      const prev = GeoAtlas.LearningEngine.states[item.id] ? Object.assign({}, GeoAtlas.LearningEngine.states[item.id]) : null;
      GeoAtlas.AudioEngine.playSuccess();
      GeoAtlas.TelegramBridge?.hapticNotification('success');
      GeoAtlas.LearningEngine.markMastered(item.id);
      this.sessionClean += 1;
      for (let i = this.queue.length - 1; i > this.currentIndex; i--) {
        if (this.queue[i]?.id === item.id) this.queue.splice(i, 1);
      }
      GeoAtlas.App?.showToast?.(`✓ ${item.name} — отмечено как выученное`, () => {
        if (prev) GeoAtlas.LearningEngine.states[item.id] = prev;
        else delete GeoAtlas.LearningEngine.states[item.id];
        GeoAtlas.StorageAdapter?.saveStates(GeoAtlas.LearningEngine.states);
        GeoAtlas.UIHub?.render();
      });
      this._advanceCursor();
    },

    _afterMapStage(item, { mapMistakes, mapRevealed }) {
      const meta = GeoAtlas.LearningEngine.meta;
      const spec = GeoAtlas.QuizConfig.buildCardSpec(item, meta.depthPreset, meta.customModules);
      const cardSkipped = !!(meta.skippedCards && meta.skippedCards[item.id]);

      if (mapRevealed || (this.mode !== 'test' && cardSkipped) || !spec.requiresFlipCard) {
        this._recordResult(item, {
          mapMistakes,
          mapRevealed,
          theoryRecalled: true,
          hadFlipCard: false
        });
        this._advanceCursor();
        return;
      }

      this._openFlipCard(item, { mapMistakes, mapRevealed, spec });
    },

    _openFlipCard(item, { mapMistakes, mapRevealed, spec } = {}) {
      const meta = GeoAtlas.LearningEngine.meta;
      const forceTheory = this.mode === 'theory';
      const cardSpec = spec || GeoAtlas.QuizConfig.buildCardSpec(item, meta.depthPreset, meta.customModules, { forceTheory });
      const overlay = document.getElementById('flipOverlay');
      const card = document.getElementById('flipCard');
      if (!overlay || !card) return;

      this._currentCardSpec = { item, mapMistakes, mapRevealed, cardSpec };
      card.classList.remove('is-flipped');

      const isOral = forceTheory || GeoAtlas.GeoMath.isOralTheoryItem(item);
      const badgeText = cardSpec.badge || item.categoryLabel || 'Справка';
      const setFlipTxt = (id, v) => { document.getElementById(id).textContent = v; };
      setFlipTxt('flipBadgeFront', badgeText);
      setFlipTxt('flipStepFront', isOral ? `${this.currentIndex + 1} / ${this.queue.length}` : 'Устная проверка');
      setFlipTxt('flipItemTitleFront', cardSpec.frontTitle || item.name);
      setFlipTxt('flipPromptFront', cardSpec.prompt || 'Вспомните ключевой географический факт об объекте');
      setFlipTxt('flipBadgeBack', badgeText);
      setFlipTxt('flipItemTitleBack', item.peakName ? `${item.name}: ${item.peakName}` : item.deprName ? `${item.name}: ${item.deprName}` : item.name);
      setFlipTxt('flipAnswerBox', cardSpec.answer || [item.continent || item.region, item.ocean, item.description].filter(Boolean).join(' · ') || 'Изучите расположение на карте');
      document.getElementById('flipFactsList').innerHTML = (cardSpec.facts || []).map((f) => `<div class="flip-fact-row"><strong>${f.label}:</strong> ${f.val}</div>`).join('');

      const mapResBadge = document.getElementById('flipMapResultBadge');
      const binActions = document.getElementById('flipBinaryActions');
      const contAction = document.getElementById('flipContinueAction');

      if (mapRevealed) {
        mapResBadge.textContent = 'Не найдено на карте';
        mapResBadge.className = 'badge badge-danger';
        binActions?.classList.add('hidden');
        contAction?.classList.remove('hidden');
        card.classList.add('is-flipped');
      } else {
        mapResBadge.textContent = isOral
          ? 'Устная карточка'
          : mapMistakes === 0
          ? 'Точно на карте!'
          : `Найдено (промахов: ${mapMistakes})`;
        mapResBadge.className = isOral ? 'badge badge-sky' : mapMistakes === 0 ? 'badge badge-accent' : 'badge badge-amber';
        binActions?.classList.remove('hidden');
        contAction?.classList.add('hidden');
      }

      document.querySelectorAll('.flip-skip-btn, .flip-skip-hint').forEach((el) =>
        el.classList.toggle('hidden', this.mode === 'test')
      );
      this._syncFlipFaces(!!mapRevealed);
      overlay.classList.remove('hidden');
    },

    _syncFlipFaces(isFlipped) {
      const f = document.querySelector('#flipCard .flip-face-front');
      const b = document.querySelector('#flipCard .flip-face-back');
      if (f) { f.inert = isFlipped; f.setAttribute('aria-hidden', isFlipped ? 'true' : 'false'); }
      if (b) { b.inert = !isFlipped; b.setAttribute('aria-hidden', isFlipped ? 'false' : 'true'); }
    },

    _flipCardOpen() {
      const card = document.getElementById('flipCard');
      if (card) {
        card.classList.add('is-flipped');
        this._syncFlipFaces(true);
        GeoAtlas.AudioEngine.playFlip();
        GeoAtlas.TelegramBridge?.hapticImpact('light');
      }
    },

    _recordResult(item, opts) {
      if (this.mode === 'test') {
        const theoryMissed = Boolean(opts.hadFlipCard && !opts.theoryRecalled);
        this._tallyGrade(opts.mapRevealed || opts.mapMistakes >= 1 || theoryMissed ? 'WEAK' : 'STRONG');
        return;
      }
      const res = GeoAtlas.LearningEngine.recordCompositeResult(item.id, opts);
      this._tallyGrade(res.grade);
      this._scheduleAnkiRepeat(item, res);
    },

    _finishFlip(theoryRecalled) {
      GeoAtlas.AudioEngine.playClick();
      const ctx = this._currentCardSpec;
      document.getElementById('flipOverlay')?.classList.add('hidden');
      if (!ctx) {
        this._advanceCursor();
        return;
      }

      GeoAtlas.TelegramBridge?.hapticNotification(theoryRecalled ? 'success' : 'warning');
      this._recordResult(ctx.item, {
        mapMistakes: ctx.mapMistakes || 0,
        mapRevealed: !!ctx.mapRevealed,
        theoryRecalled: !!theoryRecalled,
        hadFlipCard: !!(ctx.cardSpec && ctx.cardSpec.requiresFlipCard)
      });
      this._currentCardSpec = null;
      this._advanceCursor();
    },

    _skipFlipCard() {
      if (this.mode === 'test') return;
      const ctx = this._currentCardSpec;
      document.getElementById('flipOverlay')?.classList.add('hidden');
      this._currentCardSpec = null;

      if (ctx && ctx.item) {
        const meta = GeoAtlas.LearningEngine.meta;
        meta.skippedCards = meta.skippedCards || {};
        meta.skippedCards[ctx.item.id] = true;
        GeoAtlas.StorageAdapter.saveMeta(meta);

        if (this.mode !== 'theory' && !ctx.mapRevealed) {
          this._recordResult(ctx.item, {
            mapMistakes: ctx.mapMistakes || 0,
            mapRevealed: false,
            theoryRecalled: true,
            hadFlipCard: false
          });
        }
      }

      GeoAtlas.AudioEngine.playClick();
      GeoAtlas.TelegramBridge?.hapticSelection();
      const skippedId = ctx?.item?.id;
      GeoAtlas.App?.showToast('Карточка отключена для этого объекта', skippedId ? () => {
        delete GeoAtlas.LearningEngine.meta.skippedCards[skippedId];
        GeoAtlas.StorageAdapter?.saveMeta(GeoAtlas.LearningEngine.meta);
      } : null);
      this._advanceCursor();
    },

    _tallyGrade(grade) {
      if (grade === 'STRONG') this.sessionClean += 1;
      else this.sessionWeak += 1;
    },

    _scheduleAnkiRepeat(item, res) {
      if (!item || !res || !res.state || res.state.status === 'mastered') return;
      if (this.mode !== 'learn' && this.mode !== 'theory' && this.mode !== 'weak') return;
      this._sessionRepeats = this._sessionRepeats || {};
      const repeats = this._sessionRepeats[item.id] || 0;
      if (repeats >= 2) return;
      const remaining = this.queue.length - (this.currentIndex + 1);
      const offset = Math.max(1, res.dueOffset || 6);
      // If located cleanly on the 1st try, don't force an immediate end-of-session repeat in short decks
      if (res.grade === 'STRONG' && remaining < offset) return;
      const alreadyAhead = this.queue.slice(this.currentIndex + 1).some((x) => x.id === item.id);
      if (alreadyAhead) return;
      const insertAt = Math.min(this.queue.length, this.currentIndex + 1 + offset);
      this.queue.splice(insertAt, 0, item);
      this._sessionRepeats[item.id] = repeats + 1;
    },

    _advanceCursor() {
      this.currentIndex += 1;
      if (this.currentIndex >= this.queue.length) {
        this._showResults();
      } else {
        this._presentItem(this.queue[this.currentIndex]);
      }
    },

    _continueConsolidating() {
      document.getElementById('resultsModal')?.classList.add('hidden');
      this.start({ mode: this.mode, moduleId: this.moduleId, submoduleId: this.submoduleId, skipExplore: true });
    },

    _showResults() {
      this._hideAllSubBars();
      const engine = GeoAtlas.LearningEngine;
      if (this.mode !== 'test') engine.clearSectionResume(this._getExploreKey());
      document.getElementById('trainerHud')?.classList.add('hidden');
      GeoAtlas.MapEngine.clearPool();
      const modal = document.getElementById('resultsModal');
      if (!modal) return;

      const total = this.sessionClean + this.sessionWeak;
      const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
      setTxt('resCleanCount', this.sessionClean);
      setTxt('resWeakCount', this.sessionWeak);
      setTxt('resTotalCount', total);

      const contBtn = document.getElementById('btnResultsContinue');
      const menuBtn = document.getElementById('btnResultsMenu');

      if (this.mode === 'test') {
        const pct = total > 0 ? Math.round((this.sessionClean / total) * 100) : 0;
        const verdict = pct >= 90 ? 'Отлично! Раздел усвоен уверенно.' : pct >= 70 ? 'Хороший результат, но есть небольшие пробелы.' : pct >= 50 ? 'Средний уровень — стоит доучить слабые места.' : 'Нужна дополнительная тренировка по разделу.';
        setTxt('resultsTitle', `📝 Тест завершён: ${pct}%`);
        setTxt('resultsSubtitle', `С 1-й попытки: ${this.sessionClean} из ${total}. ${verdict}`);
        if (contBtn) { contBtn.textContent = '🔁 Пройти тест заново'; contBtn.classList.remove('hidden'); }
        menuBtn?.classList.remove('btn-primary');
        if (pct >= 85 && typeof global.confetti === 'function') try { global.confetti({ particleCount: 70, spread: 65, origin: { y: 0.65 } }); } catch (_) {}
        GeoAtlas.AudioEngine[pct >= 70 ? 'playCelebrate' : 'playClick']();
        GeoAtlas.TelegramBridge?.hapticNotification(pct >= 70 ? 'success' : 'warning');
        document.getElementById('resultsUpsellFull')?.classList.add('hidden');
        modal.classList.remove('hidden');
        return;
      }

      const sectionItems = this.mode === 'weak'
        ? engine.getWeakItems(engine.meta.scope)
        : engine.filterItems({ moduleId: this.moduleId, submoduleId: this.submoduleId, scope: engine.meta.scope, mapOnly: this.mode === 'learn', theoryOnly: this.mode === 'theory' });
      const rem = sectionItems.filter((it) => !engine.isMastered(it.id)).length;
      const allMastered = sectionItems.length > 0 ? rem === 0 : rem === 0 && this.sessionWeak === 0;

      if (allMastered) {
        setTxt('resultsTitle', '🎉 Раздел полностью выучен!');
        setTxt('resultsSubtitle', `Поздравляем! Все ${sectionItems.length || total} объектов переведены в статус «Выучено».`);
        contBtn?.classList.add('hidden');
        menuBtn?.classList.add('btn-primary');
        if (typeof global.confetti === 'function') try { global.confetti({ particleCount: 70, spread: 65, origin: { y: 0.65 } }); } catch (_) {}
        GeoAtlas.AudioEngine.playCelebrate();
        GeoAtlas.TelegramBridge?.hapticNotification('success');
      } else {
        setTxt('resultsTitle', 'Круг пройден!');
        setTxt('resultsSubtitle', `В процессе: ${rem} из ${sectionItems.length}. Продолжайте, чтобы перевести всё в «Выучено».`);
        if (contBtn) { contBtn.textContent = `🔁 Продолжить (в процессе: ${rem})`; contBtn.classList.remove('hidden'); }
        menuBtn?.classList.remove('btn-primary');
        GeoAtlas.TelegramBridge?.hapticNotification('warning');
      }

      const showUpsell = engine.meta.scope === 'landmarks' && engine.getOverallStats('landmarks').pct >= 85;
      document.getElementById('resultsUpsellFull')?.classList.toggle('hidden', !showUpsell);
      GeoAtlas.StorageAdapter?.flushCloud?.();
      modal.classList.remove('hidden');
    }
  };

  GeoAtlas.UITrainer = UITrainer;
})(window);
