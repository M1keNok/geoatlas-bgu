/**
 * ГеоАтлас / Тренажер ОЗК — MapEngine (Silhouettes, Polylines, Normalized Bounds, Offline Fallback)
 */
(function (global) {
  'use strict';

  const GeoAtlas = (global.GeoAtlas = global.GeoAtlas || {});

  const LAYER_DEFS = {
    esri_phys: {
      id: 'esri_phys',
      label: 'Физическая',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}',
      maxNativeZoom: 8,
      maxZoom: 13
    },
    esri_sat: {
      id: 'esri_sat',
      label: 'Спутник',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      maxNativeZoom: 14,
      maxZoom: 14
    }
  };

  const CATEGORY_COLORS = {
    mountains: '#f59e0b', volcanoes: '#ef4444', plains: '#84cc16', depressions: '#a855f7',
    seas: '#38bdf8', straits: '#22d3ee', gulfs: '#0ea5e9', trenches: '#e879f9',
    currents: '#ef4444', rivers: '#38bdf8', waterfalls: '#2dd4bf', lakes: '#34d399',
    extreme_point: '#f472b6', continental_island: '#eab308', volcanic_island: '#f97316',
    coral_island: '#2dd4bf', peninsula: '#fb923c', desert: '#fcd34d', oceania_part: '#a855f7'
  };

  const MapEngine = {
    map: null,
    canvasRenderer: null,
    activeTileLayer: null,
    vectorLayer: null,
    graticuleLayer: null,
    specialGroup: null,
    orogenyGroup: null,
    poolGroup: null,
    atlasGroup: null,
    trainerGroup: null,
    attemptsGroup: null,
    currentLayerId: 'esri_phys',
    _tileErrorCount: 0,
    _onOfflineFallback: null,
    _onMapClick: null,

    init(containerId, opts = {}) {
      if (this.map || typeof global.L === 'undefined') return;
      const L = global.L;

      this.currentLayerId = opts.layerId || 'esri_phys';
      this._onOfflineFallback = opts.onOfflineFallback || null;

      this.map = L.map(containerId, {
        center: [24, 25],
        zoom: 2.5,
        minZoom: 2,
        maxZoom: 12,
        worldCopyJump: true,
        zoomControl: false,
        attributionControl: false,
        preferCanvas: true,
        tap: true,
        tapTolerance: 18,
        bounceAtZoomLimits: false
      });

      this.canvasRenderer = L.canvas({ padding: 0.45, tolerance: 16 });
      this.svgRenderer = typeof L.svg === 'function' ? L.svg({ padding: 0.45 }) : this.canvasRenderer;
      this.specialGroup = L.layerGroup().addTo(this.map);
      this.orogenyGroup = L.layerGroup().addTo(this.map);
      this.poolGroup = L.layerGroup().addTo(this.map);
      this.atlasGroup = L.layerGroup().addTo(this.map);
      this.trainerGroup = L.layerGroup().addTo(this.map);
      this.attemptsGroup = L.layerGroup().addTo(this.map);

      this.setLayer(this.currentLayerId);

      this.map.on('click', (e) => {
        if (typeof this._onMapClick === 'function') {
          this._onMapClick(e.latlng.lat, GeoAtlas.GeoMath.normalizeLng(e.latlng.lng), this.map.getZoom(), null);
        }
      });
    },

    setMapClickHandler(fn) {
      this._onMapClick = fn;
    },

    invalidateSize() {
      if (this.map) {
        setTimeout(() => this.map && this.map.invalidateSize({ animate: false }), 60);
      }
    },

    zoomIn() {
      if (this.map) this.map.zoomIn();
    },

    zoomOut() {
      if (this.map) this.map.zoomOut();
    },

    _animOpt() {
      return !(GeoAtlas.MotionFX && GeoAtlas.MotionFX.prefersReduced());
    },

    resetWorldView() {
      if (this.map) this.map.setView([24, 25], 2.5, { animate: this._animOpt() });
    },

    setLayer(layerId) {
      if (!this.map || typeof global.L === 'undefined') return;
      const L = global.L;
      const def = LAYER_DEFS[layerId] || LAYER_DEFS.esri_phys;
      this.currentLayerId = def.id;
      this._tileErrorCount = 0;
      this._offlineActive = false;

      if (this.activeTileLayer) {
        this.map.removeLayer(this.activeTileLayer);
        this.activeTileLayer = null;
      }
      if (this.vectorLayer) {
        this.map.removeLayer(this.vectorLayer);
        this.vectorLayer = null;
      }
      if (this.graticuleLayer) {
        this.map.removeLayer(this.graticuleLayer);
        this.graticuleLayer = null;
      }

      const mapEl = this.map.getContainer();
      mapEl.classList.remove('map-vector-bg');
      this.activeTileLayer = L.tileLayer(def.url, {
        maxNativeZoom: def.maxNativeZoom,
        maxZoom: def.maxZoom,
        noWrap: false,
        keepBuffer: 4
      });
      this.activeTileLayer.on('tileerror', () => {
        this._tileErrorCount += 1;
        if (this._tileErrorCount >= 4 && !this._offlineActive) {
          this._offlineActive = true;
          if (this.activeTileLayer) {
            this.map.removeLayer(this.activeTileLayer);
            this.activeTileLayer = null;
          }
          mapEl.classList.add('map-vector-bg');
          this._renderVectorBase(L);
          if (typeof this._onOfflineFallback === 'function') this._onOfflineFallback(this.currentLayerId);
        }
      });
      this.activeTileLayer.addTo(this.map);
    },

    _renderVectorBase(L) {
      const gratLines = [];
      for (let lat = -60; lat <= 60; lat += 30) gratLines.push([[lat, -540], [lat, 540]]);
      for (let lng = -540; lng <= 540; lng += 30) gratLines.push([[-82, lng], [82, lng]]);
      this.graticuleLayer = L.polyline(gratLines, {
        color: 'rgba(148, 163, 184, 0.14)', weight: 1, dashArray: '3 5', interactive: false, renderer: this.canvasRenderer
      }).addTo(this.map);

      if (global.OFFLINE_WORLD_LAND) {
        const gm = GeoAtlas.GeoMath;
        const style = { color: '#2dd4bf', weight: 1, opacity: 0.42, fillColor: '#16222f', fillOpacity: 0.94 };
        this.vectorLayer = L.layerGroup([-360, 0, 360].map((off) =>
          L.geoJSON(gm.shiftGeoJsonLng(global.OFFLINE_WORLD_LAND, off), { renderer: this.canvasRenderer, interactive: false, style })
        )).addTo(this.map);
      }
    },

    clearTrainer() {
      if (this.trainerGroup) this.trainerGroup.clearLayers();
      if (this.attemptsGroup) this.attemptsGroup.clearLayers();
    },

    clearOrogenyZones() {
      if (this.orogenyGroup) this.orogenyGroup.clearLayers();
    },

    clearPool() {
      if (this.poolGroup) this.poolGroup.clearLayers();
    },

    clearAtlas() {
      if (this.atlasGroup) this.atlasGroup.clearLayers();
    },

    clearSpecialOverlays() {
      if (this.specialGroup) this.specialGroup.clearLayers();
    },

    _unwrapAntimeridian(coords) {
      return GeoAtlas.GeoMath.unwrapAntimeridianCoords(coords);
    },

    fitPolylineSmart(coords, maxZoom = 6) {
      if (!this.map || !Array.isArray(coords) || coords.length === 0 || typeof global.L === 'undefined') {
        return;
      }
      const clean = this._unwrapAntimeridian(coords);
      const bounds = global.L.latLngBounds(clean);
      if (bounds.isValid()) {
        this.map.fitBounds(bounds, { padding: [60, 60], maxZoom, animate: true });
      }
    },

    fitItem(item, maxZoom = 6, padOpts = null) {
      if (!this.map || !item || GeoAtlas.GeoMath.isOralTheoryItem(item)) return;
      const L = global.L;
      const gm = GeoAtlas.GeoMath;
      const refLng = this.map.getCenter ? this.map.getCenter().lng : 0;
      const nb = gm.normalizeBounds(item.bounds);
      const fitOpts = padOpts
        ? { paddingTopLeft: padOpts.tl || [28, 110], paddingBottomRight: padOpts.br || [28, 190], maxZoom, animate: this._animOpt() }
        : { padding: [65, 65], maxZoom, animate: this._animOpt() };
      if (nb) {
        const mid = (nb[0][1] + nb[1][1]) / 2;
        const sb = gm.shiftBoundsLng(nb, Math.round((gm.wrapLngNear(mid, refLng) - mid) / 360) * 360);
        const b = L.latLngBounds(sb[0], sb[1]);
        if (b.isValid()) { this.map.fitBounds(b, fitOpts); return; }
      }
      if (item.geometryType === 'polyline' && Array.isArray(item.coords) && item.coords.length >= 2) {
        const clean = this._unwrapAntimeridian(item.coords);
        const mid = clean[Math.floor(clean.length / 2)][1];
        const shifted = gm.shiftCoordsLng(clean, Math.round((gm.wrapLngNear(mid, refLng) - mid) / 360) * 360);
        const b = L.latLngBounds(shifted);
        if (b.isValid()) { this.map.fitBounds(b, fitOpts); return; }
      }
      const c = gm.getItemCenter(item);
      this.map.setView([c.lat, gm.wrapLngNear(c.lng, refLng)], Math.min(maxZoom, 5), { animate: this._animOpt() });
    },

    fitBounds(boundsArr, maxZoom = 4) {
      if (!this.map || typeof global.L === 'undefined') return;
      const nb = GeoAtlas.GeoMath.normalizeBounds(boundsArr);
      if (!nb) return;
      const b = global.L.latLngBounds(nb[0], nb[1]);
      if (b.isValid()) {
        this.map.fitBounds(b, { padding: [55, 55], maxZoom, animate: true });
      }
    },

    fitBatch(items, maxZoom = 5) {
      if (!this.map || !Array.isArray(items) || typeof global.L === 'undefined') return;
      const pts = [];
      items.forEach((it) => {
        if (!it || GeoAtlas.GeoMath.isOralTheoryItem(it)) return;
        const nb = GeoAtlas.GeoMath.normalizeBounds(it.bounds);
        if (it.geometryType === 'polygon' && Array.isArray(it.polygon) && it.polygon.length >= 3) {
          it.polygon.forEach((c) => pts.push([Number(c[0]) || 0, Number(c[1]) || 0]));
        } else if (Array.isArray(it.coords) && it.coords.length) {
          it.coords.forEach((c) => pts.push([c[0], c[1]]));
        } else if (nb) {
          pts.push(nb[0], nb[1]);
        } else {
          const c = GeoAtlas.GeoMath.getItemCenter(it);
          pts.push([c.lat, c.lng]);
        }
      });
      if (pts.length === 0) {
        this.resetWorldView();
        return;
      }
      if (pts.length === 1) {
        this.map.setView(pts[0], 4, { animate: true });
        return;
      }
      const normPts = pts.map(([la, lo]) => [la, GeoAtlas.GeoMath.normalizeLng(lo)]);
      const normLngs = normPts.map((p) => p[1]);
      const posPts = normPts.map(([la, lo]) => [la, lo < 0 ? lo + 360 : lo]);
      const posLngs = posPts.map((p) => p[1]);
      const normSpan = Math.max(...normLngs) - Math.min(...normLngs);
      const posSpan = Math.max(...posLngs) - Math.min(...posLngs);
      if (Math.min(normSpan, posSpan) > 220) {
        this.resetWorldView();
        return;
      }
      const chosen = posSpan < normSpan ? posPts : normPts;
      const bounds = global.L.latLngBounds(chosen);
      if (bounds.isValid()) {
        this.map.fitBounds(bounds, { padding: [65, 65], maxZoom, animate: true });
      }
    },

    _getItemColor(item) {
      if (!item) return '#10b981';
      if (item.category === 'currents') {
        const flowType = String((item.flowStyle && item.flowStyle.tempType) || '').toLowerCase();
        if (flowType === 'warm') return '#ef4444';
        if (flowType === 'cold') return '#38bdf8';
        if (flowType === 'neutral') return '#fbbf24';

        const tempMetric = (item.ankiCard && Array.isArray(item.ankiCard.backMetrics)
          ? item.ankiCard.backMetrics.find((m) => String(m.label || '').toLowerCase().includes('температур'))
          : null);
        const t = String(
          item.currentType || item.temperature || item.temp || (tempMetric && tempMetric.value) || ''
        ).toLowerCase();
        if (t.includes('холод') || t.startsWith('х ')) return '#38bdf8';
        if (t.includes('тёпл') || t.includes('тепл') || t.startsWith('т ')) return '#ef4444';
        if (t.includes('нейтр') || t.startsWith('н ')) return '#fbbf24';
        return '#fbbf24';
      }
      if (item.submoduleId === 'm2_depressions') return CATEGORY_COLORS.depressions;
      return CATEGORY_COLORS[item.category] || '#10b981';
    },

    _addDirectionArrow(L, group, coords, color) {
      if (!Array.isArray(coords) || coords.length < 2) return;
      const a = coords[coords.length - 2];
      const b = coords[coords.length - 1];
      const dy = b[0] - a[0];
      const dx = (b[1] - a[1]) * Math.cos((b[0] * Math.PI) / 180);
      const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
      const icon = L.divIcon({
        className: 'geo-arrow-icon',
        html: `<div style="transform: rotate(${angle}deg); color: ${color}; font-size: 16px; line-height: 1; text-shadow: 0 1px 4px #000;">▲</div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });
      L.marker([b[0], b[1]], { icon, interactive: false }).addTo(group);
    },

    drawItemShape(group, item, opts = {}) {
      if (!this.map || !item || GeoAtlas.GeoMath.isOralTheoryItem(item) || typeof global.L === 'undefined') {
        return null;
      }
      const L = global.L;
      const gm = GeoAtlas.GeoMath;
      const color = opts.color || this._getItemColor(item);
      const showLabel = !!opts.showLabel;
      const hoverLabel = !!opts.hoverLabel;
      const labelText = opts.labelText || item.name;
      const onClick = opts.onClick || null;
      const interactive = opts.interactive !== false;
      const weight = opts.weight || (opts.highlight ? 4 : opts.atlasMode ? 2.5 : opts.subtle ? 2.5 : 2.8);
      const nb = gm.normalizeBounds(item.bounds);
      const bindClick = (layer) => { if (onClick) layer.on('click', (e) => { L.DomEvent.stopPropagation(e); onClick(item, e.latlng); }); };
      const addPill = (lat, lng) => L.marker([lat, lng], {
        interactive: !!onClick,
        icon: L.divIcon({ className: 'geo-pill-label' + (opts.highlight ? ' is-highlight' : ''), html: `<span>${labelText}</span>`, iconSize: null })
      }).addTo(group).on('click', (e) => { L.DomEvent.stopPropagation(e); if (onClick) onClick(item, e.latlng); });
      let primaryLayer = null;

      if (item.geometryType === 'polygon' && Array.isArray(item.polygon) && item.polygon.length >= 3) {
        const lngs = item.polygon.map((p) => Number(p[1]) || 0);
        const c = gm.getItemCenter(item);
        const refLng = lngs.reduce((s, v) => s + v, 0) / lngs.length;
        const labelLng = refLng + gm.shortestLngDelta(refLng, c.lng);
        gm.getWrapOffsets(Math.min(...lngs), Math.max(...lngs)).forEach((off) => {
          const polyLayer = L.polygon(gm.shiftCoordsLng(item.polygon, off), {
            color, weight: opts.highlight ? 2.8 : opts.subtle ? 1.5 : 2, opacity: opts.highlight ? 0.96 : opts.subtle ? 0.72 : 0.85,
            fillColor: color, fillOpacity: opts.highlight ? 0.3 : opts.subtle ? 0.13 : 0.18,
            dashArray: opts.dashed || opts.subtle ? '5 4' : null, interactive, renderer: this.canvasRenderer
          }).addTo(group);
          bindClick(polyLayer);
          if (showLabel) addPill(c.lat, labelLng + off);
          else if (hoverLabel) polyLayer.bindTooltip(labelText, { sticky: true, className: 'geo-map-tooltip' });
          if (!primaryLayer || off === 0) primaryLayer = polyLayer;
        });
        return primaryLayer;
      }

      if (nb && !opts.pointOnly) {
        const isOutlineOnly = Boolean(item.outlineOnly && opts.subtle && !opts.highlight);
        gm.getWrapOffsets(nb[0][1], nb[1][1]).forEach((off) => {
          const rect = L.rectangle(gm.shiftBoundsLng(nb, off), {
            color, weight: opts.highlight ? 2.5 : opts.subtle ? 1.3 : 1.6, opacity: opts.highlight ? 0.95 : opts.subtle ? 0.5 : 0.75,
            fill: !isOutlineOnly, fillColor: color, fillOpacity: isOutlineOnly ? 0 : opts.highlight ? 0.22 : opts.subtle ? 0.08 : 0.12,
            dashArray: opts.dashed || opts.subtle ? '5 4' : null, interactive: isOutlineOnly ? false : interactive, renderer: this.canvasRenderer
          }).addTo(group);
          if (!isOutlineOnly) bindClick(rect);
          if (!primaryLayer || off === 0) primaryLayer = rect;
        });
      }

      if (item.geometryType === 'polyline' && Array.isArray(item.coords) && item.coords.length >= 2) {
        const rawLine = gm.unwrapAntimeridianCoords(item.coords);
        const isRiver = item.category === 'rivers';
        const baseLine = isRiver ? gm.smoothPolylineCoords(rawLine, 4) : rawLine;
        const bLngs = baseLine.map((p) => p[1]);
        gm.getWrapOffsets(Math.min(...bLngs), Math.max(...bLngs)).forEach((off) => {
          const lineCoords = gm.shiftCoordsLng(baseLine, off);
          const lineLayer = L.polyline(lineCoords, {
            color, weight: isRiver ? Math.max(1.3, weight * 0.55) : weight, opacity: opts.highlight ? 0.98 : opts.subtle ? 0.72 : 0.88,
            dashArray: item.category === 'currents' || item.category === 'ocean_boundary' ? '8 6' : null,
            lineCap: 'round', lineJoin: 'round', interactive, renderer: this.canvasRenderer
          }).addTo(group);
          if (isRiver) {
            const [, midSeg, lowSeg] = gm.splitPolylineThirds(lineCoords);
            if (midSeg.length >= 2) L.polyline(midSeg, { color, weight: Math.max(1.9, weight * 0.95), opacity: opts.highlight ? 0.98 : opts.subtle ? 0.78 : 0.9, lineCap: 'round', lineJoin: 'round', interactive: false, renderer: this.canvasRenderer }).addTo(group);
            if (lowSeg.length >= 2) L.polyline(lowSeg, { color, weight: Math.max(2.6, weight * 1.45), opacity: opts.highlight ? 1 : opts.subtle ? 0.85 : 0.95, lineCap: 'round', lineJoin: 'round', interactive: false, renderer: this.canvasRenderer }).addTo(group);
            if (opts.highlight) {
              L.polyline(lineCoords, { color: '#e0f2fe', weight: Math.max(1.6, weight * 0.45), opacity: 0.9, dashArray: '8 14', lineCap: 'round', interactive: false, className: 'geo-river-flow', renderer: this.svgRenderer }).addTo(group);
              L.circleMarker(lineCoords[0], { radius: 2.8, color: '#bae6fd', fillColor: '#0c4a6e', fillOpacity: 1, weight: 1.4, interactive: false, renderer: this.canvasRenderer }).addTo(group);
              L.circleMarker(lineCoords[lineCoords.length - 1], { radius: 4.5, color: '#38bdf8', fillColor: '#7dd3fc', fillOpacity: 0.85, weight: 1.5, interactive: false, renderer: this.canvasRenderer }).addTo(group);
            }
          }
          if (item.category === 'currents' && (opts.highlight || opts.subtle)) this._addDirectionArrow(L, group, lineCoords, color);
          bindClick(lineLayer);
          if (showLabel) {
            const mp = lineCoords[Math.floor(lineCoords.length / 2)];
            addPill(mp[0], mp[1]);
          } else if (hoverLabel) {
            lineLayer.bindTooltip(labelText, { sticky: true, className: 'geo-map-tooltip' });
          }
          if (!primaryLayer || off === 0) primaryLayer = lineLayer;
        });
        return primaryLayer;
      }

      const center = gm.getItemCenter(item);
      const cLng = gm.normalizeLng(center.lng);
      gm.getWrapOffsets(cLng, cLng).forEach((off) => {
        const marker = L.circleMarker([center.lat, cLng + off], {
          radius: opts.highlight ? 6.5 : opts.atlasMode ? 4 : opts.subtle ? 4.5 : 5, color: '#09090b',
          weight: opts.highlight ? 2 : 1.5, fillColor: color, fillOpacity: opts.highlight ? 1 : opts.subtle ? 0.75 : 0.9,
          interactive, renderer: this.canvasRenderer
        }).addTo(group);
        bindClick(marker);
        if (showLabel || hoverLabel) {
          marker.bindTooltip(labelText, { permanent: showLabel, direction: 'top', offset: [0, -8], className: 'geo-map-tooltip' + (opts.highlight ? ' is-highlight' : '') });
        }
        if (!primaryLayer || off === 0) primaryLayer = marker;
      });
      return primaryLayer;
    },

    _orderShapesForDraw(items) {
      return items.slice().sort((a, b) => {
        const ra = a && a.bounds && a.geometryType !== 'polygon' ? 0 : 1;
        const rb = b && b.bounds && b.geometryType !== 'polygon' ? 0 : 1;
        return ra - rb;
      });
    },

    drawPoolShapes(items, opts = {}) {
      if (!this.poolGroup) return;
      this.poolGroup.clearLayers();
      if (!Array.isArray(items) || items.length === 0) return;

      const selectedId = opts.selectedId || null;
      const showLabels = !!opts.showLabels && items.length <= 75;
      const hoverLabel = !!opts.hoverLabel;
      const onClick = opts.onClick || null;
      const getColor = typeof opts.getColor === 'function' ? opts.getColor : null;

      this._orderShapesForDraw(items).forEach((it) => {
        if (!it || GeoAtlas.GeoMath.isOralTheoryItem(it)) return;
        const isSel = it.id === selectedId;
        this.drawItemShape(this.poolGroup, it, {
          color: getColor ? getColor(it) : null,
          atlasMode: !!opts.atlasMode,
          subtle: !isSel,
          highlight: isSel,
          showLabel: showLabels || isSel,
          hoverLabel: !showLabels && hoverLabel,
          onClick
        });
      });
    },

    drawOrogenyZones(activeEpochs = null) {
      if (!this.orogenyGroup || typeof global.L === 'undefined') return;
      this.orogenyGroup.clearLayers();
      const zones = Array.isArray(global.GEO_OROGENY_ZONES) ? global.GEO_OROGENY_ZONES : [];
      if (!zones.length) return;
      const L = global.L;
      const activeSet = Array.isArray(activeEpochs) ? new Set(activeEpochs) : activeEpochs ? new Set([activeEpochs]) : null;
      zones.forEach((z) => {
        if (activeSet && !activeSet.has(z.id)) return;
        const isSingle = activeSet && activeSet.size === 1;
        (z.polygons || []).forEach((poly) => {
          L.polygon(poly, {
            color: z.color,
            weight: isSingle ? 2 : 1.3,
            opacity: isSingle ? 0.85 : 0.65,
            fillColor: z.color,
            fillOpacity: isSingle ? 0.28 : 0.19,
            dashArray: isSingle ? null : '4 3',
            interactive: false,
            renderer: this.canvasRenderer
          }).addTo(this.orogenyGroup);
        });
      });
    },

    drawAttemptPin(lat, lng, missNum) {
      if (!this.map || !this.attemptsGroup || typeof global.L === 'undefined') return;
      const L = global.L;
      const gm = GeoAtlas.GeoMath;
      const nLng = gm.normalizeLng(lng);
      let first = null;
      gm.getWrapOffsets(nLng, nLng).forEach((off) => {
        const m = L.marker([lat, nLng + off], {
          interactive: false,
          icon: L.divIcon({ className: 'geo-miss-pin', html: `<div>✕<span>${missNum}</span></div>`, iconSize: [24, 24], iconAnchor: [12, 12] })
        }).addTo(this.attemptsGroup);
        if (!first || off === 0) first = m;
      });
      return first;
    },

    setViewChangeHandler(fn) {
      if (!this.map) return;
      if (this._onViewChange) this.map.off('moveend', this._onViewChange);
      this._onViewChange = fn || null;
      if (fn) this.map.on('moveend', fn);
    },

    findNearestAtlasItem(lat, lng, items, maxPx = 38) {
      if (!this.map || !Array.isArray(items) || !items.length) return null;
      const gm = GeoAtlas.GeoMath;
      const refLng = this.map.getCenter ? this.map.getCenter().lng : 0;
      const tapPt = this.map.latLngToContainerPoint([lat, gm.wrapLngNear(lng, refLng)]);
      let bestItem = null, bestDist = maxPx, bestAreaItem = null, bestArea = Infinity;
      const checkPt = (la, ln, it) => {
        const pt = this.map.latLngToContainerPoint([la, gm.wrapLngNear(ln, refLng)]);
        const d = Math.hypot(pt.x - tapPt.x, pt.y - tapPt.y);
        if (d < bestDist) { bestDist = d; bestItem = it; }
      };
      items.forEach((it) => {
        if (gm.isOralTheoryItem(it)) return;
        const nb = gm.normalizeBounds(it.bounds);
        if (nb && lat >= nb[0][0] && lat <= nb[1][0]) {
          const adjLng = nb[0][1] + gm.shortestLngDelta(nb[0][1], lng);
          if ((adjLng >= nb[0][1] && adjLng <= nb[1][1]) || (adjLng < nb[0][1] && adjLng + 360 <= nb[1][1])) {
            const area = Math.abs((nb[1][0] - nb[0][0]) * (nb[1][1] - nb[0][1]));
            if (area < bestArea) { bestArea = area; bestAreaItem = it; }
          }
        }
        if (it.geometryType === 'polyline' && Array.isArray(it.coords) && it.coords.length >= 2) {
          const uc = gm.unwrapAntimeridianCoords(it.coords);
          for (let i = 0; i < uc.length; i++) {
            checkPt(uc[i][0], uc[i][1], it);
            if (i + 1 < uc.length) checkPt((uc[i][0] + uc[i + 1][0]) / 2, (uc[i][1] + uc[i + 1][1]) / 2, it);
          }
        } else if (!nb || it.geometryType === 'point') {
          const c = gm.getItemCenter(it);
          checkPt(c.lat, c.lng, it);
        }
      });
      return bestItem || bestAreaItem;
    },

    drawAtlasItems(items, showLabels, selectedId, onClickItem) {
      if (!this.atlasGroup) return;
      this.atlasGroup.clearLayers();
      const gm = GeoAtlas.GeoMath;
      const zoom = this.map ? this.map.getZoom() : 2.5;
      const refLng = this.map && this.map.getCenter ? this.map.getCenter().lng : 0;
      const viewBounds = this.map && showLabels && items.length > 80 && zoom >= 4 ? this.map.getBounds().pad(0.18) : null;
      let labelBudget = 70;
      this._orderShapesForDraw(items).forEach((it) => {
        if (gm.isOralTheoryItem(it)) return;
        const isSel = it.id === selectedId;
        let showLbl = isSel;
        if (showLabels && !showLbl) {
          if (items.length <= 80) showLbl = true;
          else if (viewBounds && labelBudget > 0) {
            const c = gm.getItemCenter(it);
            if (viewBounds.contains([c.lat, gm.wrapLngNear(c.lng, refLng)])) { showLbl = true; labelBudget -= 1; }
          }
        }
        this.drawItemShape(this.atlasGroup, it, { color: it.exploreColor || null, atlasMode: true, highlight: isSel, showLabel: showLbl, hoverLabel: !showLbl, onClick: onClickItem });
      });
    },

    drawSpecialOverlays(show) {
      if (!this.specialGroup || typeof global.L === 'undefined') return;
      this.specialGroup.clearLayers();
      if (!show) return;
      const L = global.L;
      const legacy = global.GEOGRAPHY_DATA || (global.GEO_MODULES_REGISTRY && global.GEO_MODULES_REGISTRY.module1 && global.GEO_MODULES_REGISTRY.module1.legacyData);
      if (!legacy || !legacy.special_entities) return;
      const bt = legacy.special_entities.bermuda_triangle;
      if (bt && Array.isArray(bt.vertices)) {
        const poly = bt.vertices.map((v) => [v.lat, v.lng]);
        L.polygon(poly, {
          color: '#10b981',
          weight: 2,
          dashArray: '5 5',
          fillColor: '#10b981',
          fillOpacity: 0.1,
          interactive: false,
          renderer: this.canvasRenderer
        }).addTo(this.specialGroup);
      }
    }
  };

  GeoAtlas.LAYER_DEFS = LAYER_DEFS;
  GeoAtlas.MapEngine = MapEngine;
})(window);
