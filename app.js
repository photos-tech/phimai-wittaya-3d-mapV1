// ============================================================================
// Phimai Wittaya School 3D Campus Map & Interactive Editor (Drone-Calibrated v2)
// ============================================================================

(function () {
  'use strict';

  // --- Persistence Constants & State ---
  const IDB_NAME = 'pm_campus_db';
  const IDB_VERSION = 1;
  const IDB_STORE = 'campus_store';
  let loadedFromPersistedStorage = false;
  let serverSaveTimer = null;

  // --- App State ---
  let campusData = loadCampusData();
  let appMode = 'view'; // 'view' | 'edit' | 'realmap'
  let selectedId = null;
  let placingTemplateKey = null;
  let showLabels = true;
  let showAerialPhoto = true;
  let showBoundaryOverlay = localStorage.getItem('pm_show_boundary') !== 'false';
  let showSiteContext = false;
  let isPublicMode = false;
  let lightingMode = 'day'; // 'day' | 'sunset' | 'night'
  let currentCategoryFilter = 'all';
  let currentSearchQuery = '';
  const layerVisibility = {
    academic: true,
    hall: true,
    landmark: true,
    facility: true,
    sports: true,
    prop: true,
    context: true
  };

  // --- Three.js Core ---
  let scene, camera, renderer, controls;
  let ambientLight, sunLight, hemiLight;
  let groundPlane, aerialBaseMesh, aerialWideMesh, gridHelper, blueprintMesh;
  let buildingsGroup, stylizedGroundGroup, selectionBox, ghostMesh;
  let rotationGizmo, rotRingMesh, rotArmMesh, rotHandleMesh;
  let vertexHandlesGroup, trafficOverlayGroup, examOverlayGroup;
  let currentTrafficPlan = 'rush';
  let currentExamLevelFilter = 'all';
  const trafficAnimatedArrows = [];
  const buildingMeshes = new Map(); // id -> THREE.Group
  const labelElements = new Map();  // id -> HTMLElement
  const flagMeshes = [];

  // --- Camera Animation ---
  let camAnim = null;

  // --- Raycasting & Drag State ---
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const dragIntersect = new THREE.Vector3();
  const dragOffset = new THREE.Vector3();
  let isDraggingBuilding = false;
  let isRotatingBuilding = false;
  let isDraggingVertex = false;
  let draggedVertexIdx = -1;
  let isDrawingPolygon = false;
  let polygonPoints = [];
  let polygonPreviewGroup = null;
  let draggedBuildingId = null;
  let pointerDownPos = { x: 0, y: 0 };

  // --- Street View Mode State ---
  let isStreetView = false;
  let svDragging = false;
  let svYaw = 0;      // radians (0 = looking South +Z into campus from Main Gate)
  let svPitch = -0.04;
  let svLastPtr = { x: 0, y: 0 };
  const svKeys = new Set();

  // --- Undo / Redo History & Image Element State ---
  const MAX_HISTORY = 40;
  let undoStack = [];
  let redoStack = [];
  let historyDebounceTimer = null;
  let pendingImageUpload = null; // { dataUrl, aspect, name }
  let isReplacingImage = false;
  const imageTextureCache = new Map();

  // --- Leaflet Real Map ---
  let leafletMap = null;
  let osmLayer = null;
  let satLayer = null;

  // --- DOM References ---
  const el = {
    canvasContainer: document.getElementById('canvas-container'),
    labelsLayer: document.getElementById('labels-layer'),
    tabView: document.getElementById('tab-3d-view'),
    tabTraffic: document.getElementById('tab-traffic'),
    tabExam: document.getElementById('tab-exam'),
    tabEdit: document.getElementById('tab-3d-edit'),
    tabRealMap: document.getElementById('tab-real-map'),
    sidebarViewer: document.getElementById('sidebar-viewer'),
    sidebarEditor: document.getElementById('sidebar-editor'),
    sidebarTraffic: document.getElementById('sidebar-traffic'),
    sidebarExam: document.getElementById('sidebar-exam'),
    // Traffic & Exam UI
    chkTrfArrows: document.getElementById('chk-trf-arrows'),
    chkTrfDropoff: document.getElementById('chk-trf-dropoff'),
    chkTrfNopark: document.getElementById('chk-trf-nopark'),
    btnTrfAddBarrier: document.getElementById('btn-trf-add-barrier'),
    btnTrfAddSign: document.getElementById('btn-trf-add-sign'),
    examSearchInput: document.getElementById('exam-search-input'),
    examSearchResult: document.getElementById('exam-search-result'),
    examLevelChips: document.getElementById('exam-level-chips'),
    examBldgCount: document.getElementById('exam-bldg-count'),
    examSeatTotal: document.getElementById('exam-seat-total'),
    examBuildingList: document.getElementById('exam-building-list'),
    examAdminEditor: document.getElementById('exam-admin-editor'),
    examSelName: document.getElementById('exam-sel-name'),
    examIsActive: document.getElementById('exam-is-active'),
    examLevel: document.getElementById('exam-level'),
    examSeats: document.getElementById('exam-seats'),
    examRoomsRange: document.getElementById('exam-rooms-range'),
    examSeatRange: document.getElementById('exam-seat-range'),
    btnSaveExamInfo: document.getElementById('btn-save-exam-info'),
    realMapContainer: document.getElementById('real-map-container'),
    cameraHud: document.getElementById('camera-hud'),
    controlsHint: document.getElementById('controls-hint'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    categoryChips: document.getElementById('category-chips'),
    buildingList: document.getElementById('building-list'),
    buildingCount: document.getElementById('building-count'),
    btnToggleAerial: document.getElementById('btn-toggle-aerial'),
    btnToggleBoundary: document.getElementById('btn-toggle-boundary'),
    btnToggleContext: document.getElementById('btn-toggle-context'),
    btnToggleLabels: document.getElementById('btn-toggle-labels'),
    undoRedoGroup: document.getElementById('undo-redo-group'),
    btnUndo: document.getElementById('btn-undo'),
    btnRedo: document.getElementById('btn-redo'),
    btnLighting: document.getElementById('btn-lighting'),
    btnSaveNow: document.getElementById('btn-save-now'),
    btnOpenPublish: document.getElementById('btn-open-publish'),
    btnExitPublic: document.getElementById('btn-exit-public'),
    publishModal: document.getElementById('publish-modal'),
    btnClosePublish: document.getElementById('btn-close-publish'),
    btnEnterPublic: document.getElementById('btn-enter-public'),
    btnCopyPublicUrl: document.getElementById('btn-copy-public-url'),
    chkPublishLock: document.getElementById('chk-publish-lock'),
    btnExportPublishedJs: document.getElementById('btn-export-published-js'),
    cloudApiUrl: document.getElementById('cloud-api-url'),
    cloudAdminPass: document.getElementById('cloud-admin-pass'),
    btnCloudSaveNow: document.getElementById('btn-cloud-save-now'),
    btnCloudLoadNow: document.getElementById('btn-cloud-load-now'),
    adminLoginModal: document.getElementById('admin-login-modal'),
    adminLoginPass: document.getElementById('admin-login-pass'),
    btnSubmitAdminLogin: document.getElementById('btn-submit-admin-login'),
    btnCloseAdminLogin: document.getElementById('btn-close-admin-login'),
    // Inspector
    inspector: document.getElementById('inspector'),
    inspectorTitle: document.getElementById('inspector-title'),
    inspectorView: document.getElementById('inspector-view'),
    inspectorEdit: document.getElementById('inspector-edit'),
    btnCloseInspector: document.getElementById('btn-close-inspector'),
    // View fields
    viewCategory: document.getElementById('view-category'),
    viewFloors: document.getElementById('view-floors'),
    viewName: document.getElementById('view-name'),
    viewSubtitle: document.getElementById('view-subtitle'),
    viewDesc: document.getElementById('view-desc'),
    viewRooms: document.getElementById('view-rooms'),
    viewSize: document.getElementById('view-size'),
    viewPos: document.getElementById('view-pos'),
    btnFocusBuilding: document.getElementById('btn-focus-building'),
    btnEditThis: document.getElementById('btn-edit-this'),
    // Edit fields
    editName: document.getElementById('edit-name'),
    editWallSign: document.getElementById('edit-wall-sign'),
    editSubtitle: document.getElementById('edit-subtitle'),
    editCategory: document.getElementById('edit-category'),
    editRoofType: document.getElementById('edit-roof-type'),
    editOpenGround: document.getElementById('edit-open-ground'),
    editSolar: document.getElementById('edit-solar'),
    editTierEaves: document.getElementById('edit-tier-eaves'),
    editStripedAwning: document.getElementById('edit-striped-awning'),
    editFloorHeight: document.getElementById('edit-floor-height'),
    editWindowColor: document.getElementById('edit-window-color'),
    editSignBg: document.getElementById('edit-sign-bg'),
    editSignScale: document.getElementById('edit-sign-scale'),
    editShowWindows: document.getElementById('edit-show-windows'),
    editShowCanopy: document.getElementById('edit-show-canopy'),
    editWidth: document.getElementById('edit-width'),
    editDepth: document.getElementById('edit-depth'),
    editFloors: document.getElementById('edit-floors'),
    editX: document.getElementById('edit-x'),
    editZ: document.getElementById('edit-z'),
    editRot: document.getElementById('edit-rot'),
    editRotSlider: document.getElementById('edit-rot-slider'),
    editColor: document.getElementById('edit-color'),
    editRoofColor: document.getElementById('edit-roof-color'),
    editLayer: document.getElementById('edit-layer'),
    editLayerOrder: document.getElementById('edit-layer-order'),
    btnOrderUp: document.getElementById('btn-order-up'),
    btnOrderDown: document.getElementById('btn-order-down'),
    editElevation: document.getElementById('edit-elevation'),
    editOpacity: document.getElementById('edit-opacity'),
    editOpacityVal: document.getElementById('edit-opacity-val'),
    imageElemOptions: document.getElementById('image-elem-options'),
    editImageMode: document.getElementById('edit-image-mode'),
    btnReplaceImage: document.getElementById('btn-replace-image'),
    btnAddImageElem: document.getElementById('btn-add-image-elem'),
    imageElemFile: document.getElementById('image-elem-file'),
    signBoardOptions: document.getElementById('sign-board-options'),
    editSignText1: document.getElementById('edit-sign-text1'),
    editSignText2: document.getElementById('edit-sign-text2'),
    boundaryResizerBox: document.getElementById('boundary-resizer-box'),
    boundaryAreaText: document.getElementById('boundary-area-text'),
    btnSelectBoundary: document.getElementById('btn-select-boundary'),
    btnBoundaryAddPt: document.getElementById('btn-boundary-add-pt'),
    btnBoundaryDelPt: document.getElementById('btn-boundary-del-pt'),
    btnBoundaryAutofit: document.getElementById('btn-boundary-autofit'),
    btnBoundaryReset: document.getElementById('btn-boundary-reset'),
    editDesc: document.getElementById('edit-desc'),
    editRooms: document.getElementById('edit-rooms'),
    btnDuplicate: document.getElementById('btn-duplicate-building'),
    btnDelete: document.getElementById('btn-delete-building'),
    // Editor tools
    editorSubtabs: document.getElementById('editor-subtabs'),
    editorPaneAdd: document.getElementById('editor-pane-add'),
    editorPaneCustomize: document.getElementById('editor-pane-customize'),
    editorPaneObjects: document.getElementById('editor-pane-objects'),
    custAerialOpacity: document.getElementById('cust-aerial-opacity'),
    custAerialOpVal: document.getElementById('cust-aerial-op-val'),
    custSunAngle: document.getElementById('cust-sun-angle'),
    custSunAngleVal: document.getElementById('cust-sun-angle-val'),
    custSunIntensity: document.getElementById('cust-sun-intensity'),
    custSunIntVal: document.getElementById('cust-sun-int-val'),
    custLabelSize: document.getElementById('cust-label-size'),
    custLabelSizeVal: document.getElementById('cust-label-size-val'),
    custGroundColor: document.getElementById('cust-ground-color'),
    custSkyColor: document.getElementById('cust-sky-color'),
    custShadows: document.getElementById('cust-shadows'),
    btnResetSceneStyle: document.getElementById('btn-reset-scene-style'),
    editorObjSearch: document.getElementById('editor-obj-search'),
    editorObjFilter: document.getElementById('editor-obj-filter'),
    editorObjList: document.getElementById('editor-obj-list'),
    layerManagerList: document.getElementById('layer-manager-list'),
    newLayerName: document.getElementById('new-layer-name'),
    btnAddLayer: document.getElementById('btn-add-layer'),
    btnDrawPolygon: document.getElementById('btn-draw-polygon'),
    polygonHint: document.getElementById('polygon-hint'),
    polyPtCount: document.getElementById('poly-pt-count'),
    btnFinishPoly: document.getElementById('btn-finish-poly'),
    btnCancelPoly: document.getElementById('btn-cancel-poly'),
    templateGrid: document.getElementById('template-grid'),
    placementHint: document.getElementById('placement-hint'),
    btnCancelPlace: document.getElementById('btn-cancel-place'),
    chkSnapGrid: document.getElementById('chk-snap-grid'),
    chkShowGrid: document.getElementById('chk-show-grid'),
    blueprintFile: document.getElementById('blueprint-file'),
    btnUploadBlueprint: document.getElementById('btn-upload-blueprint'),
    btnClearBlueprint: document.getElementById('btn-clear-blueprint'),
    blueprintControls: document.getElementById('blueprint-controls'),
    bpOpacity: document.getElementById('bp-opacity'),
    bpOpacityVal: document.getElementById('bp-opacity-val'),
    bpScale: document.getElementById('bp-scale'),
    bpScaleVal: document.getElementById('bp-scale-val'),
    btnExportJson: document.getElementById('btn-export-json'),
    btnImportJson: document.getElementById('btn-import-json'),
    importJsonFile: document.getElementById('import-json-file'),
    btnResetDefault: document.getElementById('btn-reset-default'),
    toast: document.getElementById('toast')
  };

  // ============================================================================
  // Storage Helpers (localStorage + IndexedDB + Local Server API + Cloud)
  // ============================================================================
  function isHttpProtocol() {
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  function getDataTimestamp(data) {
    if (!data || typeof data.updatedAt !== 'string') return 0;
    const ms = Date.parse(data.updatedAt);
    return Number.isNaN(ms) ? 0 : ms;
  }

  function normalizeCampusData(raw) {
    const parsed = JSON.parse(JSON.stringify(raw));
    // Always sync updated real-world GPS coordinates (15°12'57.9"N 102°29'32.0"E)
    parsed.coordinates = { lat: 15.216083, lng: 102.492222 };
    // Respect 100% of user's saved layout (NEVER re-inject deleted buildings!)
    // Only strip legacy external community shophouses if any remained from older versions
    parsed.buildings = parsed.buildings.filter(
      (x) => x.roofType !== 'shophouse' && x.id !== 'ctx-market' && !(x.id || '').startsWith('ctx-shop-')
    );
    // One-time migration: add movable internal campus roads ONLY if user's saved map doesn't have any yet
    // Never wipe, replace, or revert existing user buildings
    if (!parsed.migratedMovableRoads) {
      const roadTypes = new Set(['road_concrete', 'road_asphalt', 'road_curve', 'road_tee', 'road_cross']);
      const hasEditableRoad = parsed.buildings.some((x) => roadTypes.has(x.roofType));
      if (!hasEditableRoad) {
        const existingIds = new Set(parsed.buildings.map((x) => x.id));
        DEFAULT_CAMPUS_DATA.buildings
          .filter((x) => roadTypes.has(x.roofType) && !existingIds.has(x.id))
          .forEach((r) => parsed.buildings.push(JSON.parse(JSON.stringify(r))));
      }
      parsed.migratedMovableRoads = true;
    }
    // Sync default wallSign & examInfo onto existing buildings if not yet set
    parsed.buildings.forEach((b) => {
      const def = DEFAULT_CAMPUS_DATA.buildings.find((x) => x.id === b.id);
      if (def) {
        if (b.wallSign === undefined && def.wallSign) b.wallSign = def.wallSign;
        if (!b.examInfo && def.examInfo) b.examInfo = JSON.parse(JSON.stringify(def.examInfo));
      }
    });
    return parsed;
  }

  function readLocalStorageCampusData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.buildings)) {
        return parsed;
      }
    } catch (err) {
      console.warn('Could not read localStorage campus data:', err);
    }
    return null;
  }

  function loadCampusData() {
    const parsed = readLocalStorageCampusData();
    if (parsed) {
      loadedFromPersistedStorage = true;
      return normalizeCampusData(parsed);
    }
    loadedFromPersistedStorage = false;
    return JSON.parse(JSON.stringify(DEFAULT_CAMPUS_DATA));
  }

  // --- IndexedDB Helper (unlimited-capacity local fallback for large images) ---
  function openCampusDB() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }

  async function idbLoadCampusData() {
    const db = await openCampusDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(STORAGE_KEY);
        req.onsuccess = () => {
          const val = req.result;
          resolve(val && Array.isArray(val.buildings) ? val : null);
        };
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }

  async function idbSaveCampusData(data) {
    const db = await openCampusDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(data, STORAGE_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  }

  // --- Local Server API Helpers (/api/load-map & /api/save-map) ---
  async function fetchServerCampusData() {
    if (!isHttpProtocol()) return null;
    try {
      const res = await fetch('/api/load-map', { method: 'GET', cache: 'no-store' });
      if (!res.ok) return null;
      const json = await res.json();
      if (json && json.ok && json.exists && json.data && Array.isArray(json.data.buildings)) {
        return json.data;
      }
    } catch (err) {
      // Ignore cleanly on static hosts (e.g. GitHub Pages) or offline
    }
    return null;
  }

  async function saveToServerApi(data) {
    if (!isHttpProtocol()) return false;
    try {
      const res = await fetch('/api/save-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ data })
      });
      if (!res.ok) return false;
      const json = await res.json();
      return Boolean(json && json.ok);
    } catch (err) {
      // Ignore cleanly on static hosts (e.g. GitHub Pages) or file://
      return false;
    }
  }

  function scheduleServerSave(data, immediate = false) {
    if (!isHttpProtocol()) return Promise.resolve(false);
    clearTimeout(serverSaveTimer);
    if (immediate) {
      serverSaveTimer = null;
      return saveToServerApi(data);
    }
    return new Promise((resolve) => {
      serverSaveTimer = setTimeout(() => {
        serverSaveTimer = null;
        saveToServerApi(data).then(resolve);
      }, 200);
    });
  }

  function syncMirrorsWithoutRestamping(data, { syncServer = true } = {}) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      // QuotaExceededError on large images is fine; IndexedDB + server store it
    }
    idbSaveCampusData(data);
    if (syncServer) {
      scheduleServerSave(data, true);
    }
  }

  function saveCampusData(showNotification = false) {
    campusData.updatedAt = new Date().toISOString();
    loadedFromPersistedStorage = true;

    let localStorageOk = false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(campusData));
      localStorageOk = true;
    } catch (err) {
      console.warn('localStorage quota exceeded or unavailable; falling back to IndexedDB & server API:', err);
    }

    const idbPromise = idbSaveCampusData(campusData);
    const serverPromise = scheduleServerSave(campusData, showNotification);

    if (showNotification) {
      if (localStorageOk) {
        showToast('💾 บันทึกข้อมูลผังโรงเรียนเรียบร้อยแล้ว');
      } else {
        Promise.all([idbPromise, serverPromise]).then(([idbOk, serverOk]) => {
          if (idbOk || serverOk) {
            showToast('💾 บันทึกข้อมูลผังโรงเรียนเรียบร้อยแล้ว (จัดเก็บข้อมูลขนาดใหญ่)');
          } else {
            showToast('⚠️ ไม่สามารถบันทึกลงเบราว์เซอร์ได้ กรุณาส่งออกเป็นไฟล์ JSON');
          }
        });
      }
    }
  }

  async function fetchCloudCampusData() {
    const apiUrl = getCloudApiUrl();
    if (!apiUrl) return null;
    try {
      const res = await fetch(apiUrl, { method: 'GET' });
      if (!res.ok) return null;
      const json = await res.json();
      if (json && json.ok && !json.empty && json.data && Array.isArray(json.data.buildings)) {
        return json.data;
      }
    } catch (err) {
      // Ignore network/cloud errors cleanly on startup
    }
    return null;
  }

  async function hydrateLatestCampusData() {
    const startUpdatedAt = getDataTimestamp(campusData);
    const localSnapshot = readLocalStorageCampusData();

    const [idbData, serverData, cloudData] = await Promise.all([
      idbLoadCampusData(),
      fetchServerCampusData(),
      fetchCloudCampusData()
    ]);

    let bestData = campusData;
    let bestTs = getDataTimestamp(campusData);
    let bestIsPersisted = loadedFromPersistedStorage || bestTs > 0;
    let bestSource = loadedFromPersistedStorage ? 'memory-saved' : 'default';

    // If the user already made an edit while async hydration was in flight, never overwrite it
    if (bestTs > startUpdatedAt) {
      return;
    }

    const candidates = [
      { source: 'localStorage', data: localSnapshot },
      { source: 'indexedDB', data: idbData },
      { source: 'server', data: serverData },
      { source: 'cloud', data: cloudData }
    ];

    for (const cand of candidates) {
      if (!cand.data || !Array.isArray(cand.data.buildings)) continue;
      const candTs = getDataTimestamp(cand.data);
      if (candTs > bestTs || (candTs === 0 && bestTs === 0 && !bestIsPersisted)) {
        bestData = cand.data;
        bestTs = candTs;
        bestIsPersisted = true;
        bestSource = cand.source;
      }
    }

    if (bestSource !== 'memory-saved' && bestSource !== 'default') {
      campusData = normalizeCampusData(bestData);
      loadedFromPersistedStorage = true;
      deselectBuilding();
      rebuildAllBuildings();
      undoStack = [JSON.stringify(campusData)];
      redoStack = [];
      updateUndoRedoButtons();
    }

    if (bestIsPersisted) {
      const serverTs = getDataTimestamp(serverData);
      const needsServerSync = !serverData || bestTs > serverTs;
      syncMirrorsWithoutRestamping(campusData, { syncServer: needsServerSync });
    }
  }

  window.addEventListener('pagehide', () => {
    if (serverSaveTimer) {
      clearTimeout(serverSaveTimer);
      serverSaveTimer = null;
      saveToServerApi(campusData);
    }
  });

  let toastTimer = null;
  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2800);
  }

  // ============================================================================
  // Undo / Redo History Manager (ย้อนกลับ / ไปข้างหน้า)
  // ============================================================================
  function updateUndoRedoButtons() {
    if (el.btnUndo) el.btnUndo.disabled = undoStack.length <= 1;
    if (el.btnRedo) el.btnRedo.disabled = redoStack.length === 0;
  }

  function pushHistory() {
    clearTimeout(historyDebounceTimer);
    const snap = JSON.stringify(campusData);
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snap) {
      updateUndoRedoButtons();
      return;
    }
    undoStack.push(snap);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    updateUndoRedoButtons();
  }

  function scheduleHistoryPush() {
    clearTimeout(historyDebounceTimer);
    historyDebounceTimer = setTimeout(() => {
      pushHistory();
    }, 450);
  }

  function restoreHistorySnapshot(snapStr) {
    campusData = JSON.parse(snapStr);
    rebuildAllBuildings();
    if (selectedId) {
      const b = campusData.buildings.find((item) => item.id === selectedId);
      if (b) populateInspector(b);
      else deselectBuilding();
    }
    saveCampusData(false);
    updateUndoRedoButtons();
  }

  function undoEdit() {
    if (undoStack.length <= 1) return;
    const current = undoStack.pop();
    redoStack.push(current);
    restoreHistorySnapshot(undoStack[undoStack.length - 1]);
    showToast('↩️ ย้อนกลับการแก้ไขแล้ว');
  }

  function redoEdit() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();
    undoStack.push(next);
    restoreHistorySnapshot(next);
    showToast('↪️ ไปข้างหน้า (ทำซ้ำ) แล้ว');
  }

  function getCachedImageTexture(dataUrl) {
    if (!dataUrl) return null;
    if (imageTextureCache.has(dataUrl)) return imageTextureCache.get(dataUrl);
    const tex = new THREE.TextureLoader().load(dataUrl);
    tex.anisotropy = 4;
    imageTextureCache.set(dataUrl, tex);
    return tex;
  }

  function compressImageFile(file, callback) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let tw = img.width;
        let th = img.height;
        if (tw > maxDim || th > maxDim) {
          if (tw >= th) {
            th = Math.round((th * maxDim) / tw);
            tw = maxDim;
          } else {
            tw = Math.round((tw * maxDim) / th);
            th = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, tw, th);
        const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
        const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.82);
        callback({ dataUrl, aspect: tw / Math.max(1, th), name: file.name.replace(/\.[^.]+$/, '') });
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ============================================================================
  // Three.js Scene Initialization
  // ============================================================================
  function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xcce7ff);
    scene.fog = new THREE.FogExp2(0xcce7ff, 0.00095);

    const w = el.canvasContainer.clientWidth;
    const h = el.canvasContainer.clientHeight;
    camera = new THREE.PerspectiveCamera(45, w / h, 1, 1800);
    // Wide hero view showing the main campus and extending toward the football stadium
    camera.position.set(110, 145, 165);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.canvasContainer.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.screenSpacePanning = false;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 12;
    controls.maxDistance = 720;
    controls.target.set(60, 0, -45);

    // Lighting
    hemiLight = new THREE.HemisphereLight(0xffffff, 0x6b8e4e, 0.65);
    scene.add(hemiLight);

    ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    sunLight = new THREE.DirectionalLight(0xfffbeb, 0.92);
    sunLight.position.set(140, 180, 90);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 700;
    const d = 310;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    // Expanded Outer Ground Backdrop (covers main campus + wooded park + football stadium)
    const groundGeo = new THREE.PlaneGeometry(1100, 850);
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x94b885 });
    groundPlane = new THREE.Mesh(groundGeo, groundMat);
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.set(90, -0.06, -65);
    groundPlane.receiveShadow = true;
    scene.add(groundPlane);

    // 1. Wide DJI Drone Aerial Orthophoto covering full boundary to Football Stadium (485m x 273m)
    const aerialLoader = new THREE.TextureLoader();
    aerialLoader.load(
      'aerial-wide.jpg',
      (tex) => {
        tex.anisotropy = 8;
        const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: 1 });
        aerialWideMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(
            campusData.aerialWideWidth || DEFAULT_CAMPUS_DATA.aerialWideWidth || 485,
            campusData.aerialWideDepth || DEFAULT_CAMPUS_DATA.aerialWideDepth || 273
          ),
          mat
        );
        aerialWideMesh.rotation.x = -Math.PI / 2;
        aerialWideMesh.position.set(
          campusData.aerialWideX !== undefined ? campusData.aerialWideX : 91,
          0.015,
          campusData.aerialWideZ !== undefined ? campusData.aerialWideZ : -68.5
        );
        aerialWideMesh.receiveShadow = true;
        aerialWideMesh.visible = showAerialPhoto;
        scene.add(aerialWideMesh);
      }
    );

    // 2. High-Res Close-Up DJI Drone Aerial Base Layer for Main Campus (240m x 135m)
    aerialLoader.load(
      'aerial-ref.jpg',
      (tex) => {
        tex.anisotropy = 8;
        const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: 1 });
        aerialBaseMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(campusData.aerialWidth || 240, campusData.aerialDepth || 135),
          mat
        );
        aerialBaseMesh.rotation.x = -Math.PI / 2;
        aerialBaseMesh.position.y = 0.035;
        aerialBaseMesh.receiveShadow = true;
        aerialBaseMesh.visible = showAerialPhoto;
        scene.add(aerialBaseMesh);
        updateGroundVisibility();
      },
      undefined,
      () => {
        showAerialPhoto = false;
        el.btnToggleAerial.classList.remove('active');
        updateGroundVisibility();
      }
    );

    // Stylized Ground (visible when aerial photo is toggled OFF)
    stylizedGroundGroup = new THREE.Group();
    scene.add(stylizedGroundGroup);

    buildStylizedGround();
    updateGroundVisibility();

    // Expanded Editor Grid Helper (covers main campus + football stadium)
    gridHelper = new THREE.GridHelper(640, 160, 0x64748b, 0xcbd5e1);
    gridHelper.position.set(90, 0.09, -65);
    gridHelper.material.opacity = 0.35;
    gridHelper.material.transparent = true;
    gridHelper.visible = false;
    scene.add(gridHelper);

    // Dynamic Buildings Container
    buildingsGroup = new THREE.Group();
    scene.add(buildingsGroup);

    // Polygon Drawing Preview Container
    polygonPreviewGroup = new THREE.Group();
    scene.add(polygonPreviewGroup);

    // 3D Draggable Corner Vertex Handles for Boundary / Polygon Resizing
    vertexHandlesGroup = new THREE.Group();
    scene.add(vertexHandlesGroup);

    // 3D Traffic Management & Exam Layout Overlay Groups
    trafficOverlayGroup = new THREE.Group();
    trafficOverlayGroup.visible = false;
    scene.add(trafficOverlayGroup);

    examOverlayGroup = new THREE.Group();
    examOverlayGroup.visible = false;
    scene.add(examOverlayGroup);

    // Selection Highlight Box
    const selGeo = new THREE.BoxGeometry(1, 1, 1);
    const selEdges = new THREE.EdgesGeometry(selGeo);
    selectionBox = new THREE.LineSegments(
      selEdges,
      new THREE.LineBasicMaterial({ color: 0xfacc15, linewidth: 2 })
    );
    selectionBox.visible = false;
    scene.add(selectionBox);

    // 360° Interactive Rotation Ring Gizmo (visible in Editor Mode when a building is selected)
    rotationGizmo = new THREE.Group();
    rotRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 64),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    rotRingMesh.rotation.x = -Math.PI / 2;
    rotationGizmo.add(rotRingMesh);

    rotArmMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.25, 1),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    rotationGizmo.add(rotArmMesh);

    rotHandleMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.75, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4, roughness: 0.25 })
    );
    rotHandleMesh.userData.isRotateHandle = true;
    rotationGizmo.add(rotHandleMesh);

    rotationGizmo.visible = false;
    scene.add(rotationGizmo);

    rebuildAllBuildings();

    window.addEventListener('resize', onResize);
    animate();
  }

  function updateGroundVisibility() {
    if (aerialBaseMesh) aerialBaseMesh.visible = showAerialPhoto;
    if (aerialWideMesh) aerialWideMesh.visible = showAerialPhoto;
    if (stylizedGroundGroup) stylizedGroundGroup.visible = !showAerialPhoto;
  }

  function buildStylizedGround() {
    while (stylizedGroundGroup.children.length > 0) {
      stylizedGroundGroup.remove(stylizedGroundGroup.children[0]);
    }

    // Build campus ground pad matching the exact school boundary polygon (พอดีแนวรั้วขอบเขตโรงเรียน)
    const boundary =
      (campusData && campusData.buildings && campusData.buildings.find((b) => b.id === 'b-campus-boundary')) ||
      (DEFAULT_CAMPUS_DATA && DEFAULT_CAMPUS_DATA.buildings && DEFAULT_CAMPUS_DATA.buildings.find((b) => b.id === 'b-campus-boundary'));

    if (boundary && Array.isArray(boundary.points) && boundary.points.length >= 3) {
      const campusShape = new THREE.Shape();
      boundary.points.forEach(([px, pz], idx) => {
        if (idx === 0) campusShape.moveTo(px, -pz);
        else campusShape.lineTo(px, -pz);
      });
      campusShape.closePath();

      const campusGeo = new THREE.ShapeGeometry(campusShape);
      campusGeo.rotateX(-Math.PI / 2);
      const campusPad = new THREE.Mesh(
        campusGeo,
        new THREE.MeshLambertMaterial({ color: 0xcbd5c0 })
      );
      campusPad.position.set(boundary.x || 0, 0.015, boundary.z || 0);
      campusPad.rotation.y = THREE.MathUtils.degToRad(boundary.rotation || 0);
      campusPad.receiveShadow = true;
      stylizedGroundGroup.add(campusPad);
    } else {
      const campusPad = new THREE.Mesh(
        new THREE.PlaneGeometry(520, 310),
        new THREE.MeshLambertMaterial({ color: 0xcbd5c0 })
      );
      campusPad.rotation.x = -Math.PI / 2;
      campusPad.position.set(95, 0.015, -70);
      campusPad.receiveShadow = true;
      stylizedGroundGroup.add(campusPad);
    }

    // Extended Mun River / คูเมือง sweeping from West Bridge past Main Campus all the way under the Football Stadium
    const riverShape = new THREE.Shape();
    riverShape.moveTo(-155, -75);
    riverShape.lineTo(350, -75);
    riverShape.lineTo(350, 95);
    riverShape.lineTo(250, 72);
    riverShape.lineTo(165, 62);
    riverShape.lineTo(85, -5);
    riverShape.lineTo(48, -32);
    riverShape.lineTo(-155, -35);
    riverShape.closePath();

    const riverGeo = new THREE.ShapeGeometry(riverShape);
    riverGeo.rotateX(-Math.PI / 2);
    const riverMesh = new THREE.Mesh(
      riverGeo,
      new THREE.MeshLambertMaterial({ color: 0x2c4c54 })
    );
    riverMesh.position.y = 0.012;
    stylizedGroundGroup.add(riverMesh);

    // Outer perimeter town roads aligned cleanly outside the school boundary fence
    const roadMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const addRoad = (x, z, w, d, rotDeg = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = THREE.MathUtils.degToRad(rotDeg);
      m.position.set(x, 0.035, z);
      m.receiveShadow = true;
      stylizedGroundGroup.add(m);
    };
    // ถนนอนันทจินดา (Front main road running parallel & outside the front fence (-92,-40)->(88,-50))
    addRoad(-2, -48.5, 196, 6, 3.18);
    // Western street outside the western fence (-108,-16)->(-107,42)
    addRoad(-111.5, 13, 5.5, 64, 0);
  }

  // ============================================================================
  // Procedural Textures & 3D Building Builder
  // ============================================================================
  function createFacadeTexture(wallHex, floors, width, windowColor = '#7dd3fc', showWindows = true) {
    const canvas = document.createElement('canvas');
    const cols = Math.max(3, Math.round(width / 3.0));
    canvas.width = 256;
    canvas.height = Math.max(64, floors * 64);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = wallHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const floorH = canvas.height / floors;
    const colW = canvas.width / cols;

    for (let f = 0; f < floors; f++) {
      const y = f * floorH;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.fillRect(0, y + floorH - 7, canvas.width, 7);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(0, y + floorH - 9, canvas.width, 2);

      if (!showWindows) continue;
      for (let c = 0; c < cols; c++) {
        const wx = c * colW + colW * 0.16;
        const ww = colW * 0.68;
        const wy = y + floorH * 0.22;
        const wh = floorH * 0.48;

        ctx.fillStyle = '#334155';
        ctx.fillRect(wx - 1.5, wy - 1.5, ww + 3, wh + 3);

        ctx.fillStyle = lightingMode === 'night' ? '#fef08a' : (windowColor || '#7dd3fc');
        ctx.fillRect(wx, wy, ww, wh);

        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(wx + 2, wy + 2, ww * 0.35, wh - 4);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  let solarTextureCache = null;
  function getSolarPanelTexture() {
    if (solarTextureCache) return solarTextureCache;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, 256, 128);

    // Subtle glossy blue gradient
    const grad = ctx.createLinearGradient(0, 0, 256, 128);
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(0.5, '#1e3a8a');
    grad.addColorStop(1, '#172554');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);

    // Crisp silver cell grid
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke();
    }
    for (let y = 0; y <= 128; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }

    solarTextureCache = new THREE.CanvasTexture(canvas);
    solarTextureCache.anisotropy = 4;
    return solarTextureCache;
  }

  function getDomeStripeTexture(baseColor) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff7ed';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = baseColor || '#ea8c55';
    for (let y = 0; y < 128; y += 16) {
      ctx.fillRect(0, y, 256, 7);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 2);
    return tex;
  }

  let redWhiteStripeTex = null;
  function getRedWhiteStripeTexture() {
    if (redWhiteStripeTex) return redWhiteStripeTex;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x, 0, 16, 64);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 16, 0, 16, 64);
    }
    redWhiteStripeTex = new THREE.CanvasTexture(canvas);
    redWhiteStripeTex.wrapS = THREE.RepeatWrapping;
    redWhiteStripeTex.wrapT = THREE.RepeatWrapping;
    redWhiteStripeTex.repeat.set(3, 1);
    return redWhiteStripeTex;
  }

  // ============================================================================
  // Layer Management & Overlap Helpers
  // ============================================================================
  function ensureLayers() {
    if (!Array.isArray(campusData.layers) || campusData.layers.length === 0) {
      campusData.layers = JSON.parse(JSON.stringify(DEFAULT_LAYERS));
    }
    return campusData.layers;
  }

  function getItemLayerId(b) {
    return b.layer || b.category || 'academic';
  }

  function getLayerObj(layerId) {
    return ensureLayers().find((l) => l.id === layerId) || null;
  }

  function isItemLocked(b) {
    const l = getLayerObj(getItemLayerId(b));
    return Boolean(l && l.locked);
  }

  function renderLayerManager() {
    const layers = ensureLayers();
    // 1. Render Layer Manager rows in Customize tab
    if (el.layerManagerList) {
      el.layerManagerList.innerHTML = '';
      layers.forEach((layer) => {
        const count = campusData.buildings.filter((b) => getItemLayerId(b) === layer.id).length;
        const row = document.createElement('div');
        row.className = 'layer-row';
        row.innerHTML = `
          <label class="layer-row-left">
            <input type="checkbox" ${layer.visible ? 'checked' : ''} data-action="vis" />
            <span title="${escapeHtml(layer.name)}">${escapeHtml(layer.name)} (${count})</span>
          </label>
          <div class="layer-row-actions">
            <button type="button" class="layer-icon-btn ${layer.locked ? 'locked' : ''}" data-action="lock" title="${layer.locked ? 'ปลดล็อกเลเยอร์' : 'ล็อกเลเยอร์ไม่ให้เผลอขยับ'}">${layer.locked ? '🔒' : '🔓'}</button>
            ${layer.builtin ? '' : '<button type="button" class="layer-icon-btn" data-action="del" title="ลบเลเยอร์นี้">🗑️</button>'}
          </div>
        `;
        row.querySelector('[data-action="vis"]').addEventListener('change', (e) => {
          layer.visible = e.target.checked;
          layerVisibility[layer.id] = layer.visible;
          if (layer.id === 'context') {
            showSiteContext = layer.visible;
            if (el.btnToggleContext) el.btnToggleContext.classList.toggle('active', showSiteContext);
          }
          updateContextVisibility();
          saveCampusData(false);
        });
        row.querySelector('[data-action="lock"]').addEventListener('click', () => {
          layer.locked = !layer.locked;
          renderLayerManager();
          saveCampusData(false);
        });
        const delBtn = row.querySelector('[data-action="del"]');
        if (delBtn) {
          delBtn.addEventListener('click', () => {
            if (!confirm(`ลบเลเยอร์ "${layer.name}"? (ชิ้นงานในเลเยอร์นี้จะย้ายไปเลเยอร์พื้นที่เพิ่มเติม)`)) return;
            campusData.buildings.forEach((b) => {
              if (getItemLayerId(b) === layer.id) b.layer = 'zone';
            });
            campusData.layers = layers.filter((l) => l.id !== layer.id);
            renderLayerManager();
            updateContextVisibility();
            saveCampusData(false);
          });
        }
        el.layerManagerList.appendChild(row);
      });
    }

    // 2. Refresh #edit-layer dropdown in Inspector
    if (el.editLayer) {
      const prev = el.editLayer.value;
      el.editLayer.innerHTML = '';
      layers.forEach((l) => {
        const opt = document.createElement('option');
        opt.value = l.id;
        opt.textContent = l.name;
        el.editLayer.appendChild(opt);
      });
      if (prev && layers.some((l) => l.id === prev)) el.editLayer.value = prev;
    }
  }

  function applyTransformAndOpacity(group, b, totalH) {
    const order = Math.max(0, Math.min(20, Number(b.layerOrder) || 0));
    const elev = Math.max(0, Number(b.elevation) || 0);
    const yPos = elev + order * 0.08;
    group.position.set(b.x, yPos, b.z);
    group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
    group.userData.totalHeight = totalH;
    group.userData.baseY = yPos;

    const op = b.opacity !== undefined ? Math.max(0.15, Math.min(1, Number(b.opacity))) : 1;
    group.traverse((child) => {
      if (child.isMesh && child.material) {
        child.renderOrder = 10 + order;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (op < 0.99) {
            m.transparent = true;
            m.opacity = op;
          }
          if (b.roofType === 'zone' || b.roofType === 'polygon' || b.roofType === 'none') {
            m.polygonOffset = true;
            m.polygonOffsetFactor = -(order + 1);
            m.polygonOffsetUnits = -(order + 1);
          }
        });
      }
    });
    return group;
  }

  function createBuildingMesh(b) {
    const group = new THREE.Group();
    group.userData.buildingId = b.id;

    const w = Math.max(1.5, Number(b.width) || 12);
    const d = Math.max(1.5, Number(b.depth) || 10);
    const floors = Math.max(0.5, Number(b.floors) || 1);
    const floorHeight = Math.max(2.2, Math.min(6.0, Number(b.floorHeight) || 3.4));
    const totalH = (b.roofType === 'none' || b.roofType === 'pond' || b.roofType === 'zone' || b.roofType === 'polygon') ? 0.35 : floors * floorHeight;

    // 0a. Custom Rectangular Area / Overlapping Zone (พื้นที่/โซนสี่เหลี่ยม)
    if (b.roofType === 'zone') {
      const thickness = 0.18;
      const op = b.opacity !== undefined ? Number(b.opacity) : 0.65;
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w, thickness, d),
        new THREE.MeshLambertMaterial({
          color: b.color || '#22c55e',
          transparent: op < 0.99,
          opacity: op
        })
      );
      pad.position.y = thickness / 2 + 0.06;
      pad.receiveShadow = true;
      group.add(pad);

      // Crisp border outline
      const border = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(w, thickness + 0.04, d)),
        new THREE.LineBasicMaterial({ color: b.roofColor || '#15803d' })
      );
      border.position.y = thickness / 2 + 0.08;
      group.add(border);

      return applyTransformAndOpacity(group, b, 0.8);
    }

    // 0b. Custom Freeform Polygon Area (พื้นที่หลายเหลี่ยมอิสระ)
    if (b.roofType === 'polygon' && Array.isArray(b.points) && b.points.length >= 3) {
      const shape = new THREE.Shape();
      b.points.forEach(([px, pz], idx) => {
        if (idx === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      });
      shape.closePath();

      const thickness = 0.2;
      const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const op = b.opacity !== undefined ? Number(b.opacity) : 0.65;
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshLambertMaterial({
          color: b.color || '#3b82f6',
          transparent: op < 0.99,
          opacity: op
        })
      );
      mesh.position.y = 0.07;
      mesh.receiveShadow = true;
      group.add(mesh);

      const border = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: b.roofColor || '#1d4ed8' })
      );
      border.position.y = 0.09;
      group.add(border);

      return applyTransformAndOpacity(group, b, 0.8);
    }

    // 0. Editable Prop & Site Context Pieces (tree, palm, flagpole, arch, bridge, crosswalk, hyacinth, car, shophouse)
    if (b.roofType === 'tree') {
      const s = Math.max(0.5, (w + d) / 8.4);
      const trunkH = Math.max(1.8, floors * 1.6);
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32 * s, 0.48 * s, trunkH, 6),
        new THREE.MeshLambertMaterial({ color: b.color || '#78350f' })
      );
      trunk.position.y = trunkH / 2;
      trunk.castShadow = true;
      group.add(trunk);

      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(Math.max(w, d) * 0.48, 1),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#15803d' })
      );
      crown.position.y = trunkH + Math.max(w, d) * 0.25;
      crown.scale.set(1.05, 0.82, 1.05);
      crown.castShadow = true;
      group.add(crown);

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = trunkH + Math.max(w, d) * 0.65;
      return group;
    }

    if (b.roofType === 'palm') {
      const h = Math.max(3.0, floors * 3.2);
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.28, h, 6),
        new THREE.MeshLambertMaterial({ color: b.color || '#92400e' })
      );
      trunk.position.y = h / 2;
      trunk.castShadow = true;
      group.add(trunk);

      const leafMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#16a34a' });
      for (let a = 0; a < 6; a++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.45, Math.max(1.8, w * 0.62), 4), leafMat);
        frond.position.y = h + 0.1;
        frond.rotation.z = Math.PI / 2.6;
        frond.rotation.y = (a * Math.PI) / 3;
        frond.translateY(0.9);
        frond.castShadow = true;
        group.add(frond);
      }
      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = h + 1.4;
      return group;
    }

    if (b.roofType === 'flagpole') {
      const poleH = Math.max(8, floors * 3.4);
      const terrace = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.55, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' })
      );
      terrace.position.y = 0.28;
      terrace.receiveShadow = true;
      group.add(terrace);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.4, 0.28, d + 0.4),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#b91c1c' })
      );
      trim.position.y = 0.14;
      group.add(trim);

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.2, poleH, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 })
      );
      pole.position.y = 0.55 + poleH / 2;
      pole.castShadow = true;
      group.add(pole);

      const flagCanvas = document.createElement('canvas');
      flagCanvas.width = 90; flagCanvas.height = 60;
      const fctx = flagCanvas.getContext('2d');
      fctx.fillStyle = '#dc2626'; fctx.fillRect(0, 0, 90, 10);
      fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 10, 90, 10);
      fctx.fillStyle = '#1e3a8a'; fctx.fillRect(0, 20, 90, 20);
      fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 40, 90, 10);
      fctx.fillStyle = '#dc2626'; fctx.fillRect(0, 50, 90, 10);
      const fm = new THREE.Mesh(
        new THREE.PlaneGeometry(3.5, 2.2, 8, 2),
        new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(flagCanvas), side: THREE.DoubleSide })
      );
      fm.position.set(1.75, poleH - 0.8, 0);
      group.add(fm);
      flagMeshes.push(fm);

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = poleH + 1.0;
      return group;
    }

    if (b.roofType === 'arch') {
      const h = Math.max(4.5, floors * 3.4);
      const trussMat = new THREE.MeshStandardMaterial({ color: b.color || '#f1f5f9', metalness: 0.5, roughness: 0.35 });
      [-w / 2 + 0.5, w / 2 - 0.5].forEach((px) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, h, 0.65), trussMat);
        pillar.position.set(px, h / 2, 0);
        pillar.castShadow = true;
        group.add(pillar);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, Math.max(0.75, d * 0.5)), trussMat);
      beam.position.set(0, h - 0.2, 0);
      beam.castShadow = true;
      group.add(beam);

      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, 1.15, 0.25),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#1e3a8a' })
      );
      signBoard.position.set(0, h - 0.15, 0);
      group.add(signBoard);

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = h + 0.8;
      return group;
    }

    if (b.roofType === 'bridge') {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1.0, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#e2e8f0' })
      );
      deck.position.y = 1.0;
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      const railMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#94a3b8' });
      [-w / 2 + 0.25, w / 2 - 0.25].forEach((ox) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, d), railMat);
        rail.position.set(ox, 1.9, 0);
        group.add(rail);
      });
      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = 2.6;
      return group;
    }

    if (b.roofType === 'crosswalk') {
      const count = Math.max(3, Math.round(w / 1.15));
      const stripeMat = new THREE.MeshBasicMaterial({ color: b.color || '#ffffff' });
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * (w / count);
        const m = new THREE.Mesh(new THREE.BoxGeometry(w / count * 0.55, 0.12, d), stripeMat);
        m.position.set(offset, 0.08, 0);
        group.add(m);
      }
      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = 0.6;
      return group;
    }

    if (b.roofType === 'hyacinth') {
      const patch = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.5, w * 0.54, 0.28, 9),
        new THREE.MeshLambertMaterial({ color: b.color || '#84cc16' })
      );
      patch.scale.set(1, 1, d / w);
      patch.position.y = 0.14;
      group.add(patch);
      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = 0.7;
      return group;
    }

    if (b.roofType === 'car') {
      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.75, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' })
      );
      chassis.position.y = 0.55;
      chassis.castShadow = true;
      group.add(chassis);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.84, 0.62, d * 0.52),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#e2e8f0' })
      );
      cabin.position.set(0, 1.18, -d * 0.04);
      group.add(cabin);
      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = 1.8;
      return group;
    }

    if (b.roofType === 'shophouse') {
      const h = floors * 3.2;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' })
      );
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.4, 0.55, d + 0.4),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' })
      );
      roof.position.y = h + 0.28;
      group.add(roof);
      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = h + 0.6;
      return group;
    }

    // 0b. 3D Thai Octagonal Pavilion (ศาลา 8 เหลี่ยม — 8 เสา หลังคาซ้อน 2 ชั้น + ยอดฉัตรทอง)
    if (b.roofType === 'octagon') {
      const radius = Math.max(2.2, (w + d) / 4);
      const colH = Math.max(2.6, floors * 2.8);
      const baseMat = new THREE.MeshLambertMaterial({ color: b.color || '#fefce8' });
      const roofMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#22c55e' });
      const trimMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });

      // Octagonal plinth base
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 1.12, 0.55, 8), trimMat);
      plinth.position.y = 0.275;
      plinth.receiveShadow = true;
      group.add(plinth);

      // Floor deck
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.16, 8), baseMat);
      deck.position.y = 0.62;
      deck.receiveShadow = true;
      group.add(deck);

      // 8 slender columns + octagonal seating balustrade
      const colR = radius * 0.82;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + Math.PI / 8;
        const cx = Math.cos(ang) * colR;
        const cz = Math.sin(ang) * colR;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, colH, 8), baseMat);
        col.position.set(cx, 0.65 + colH / 2, cz);
        col.castShadow = true;
        group.add(col);
      }

      // Low octagonal railing ring (leave front open visually by keeping low height)
      const rail = new THREE.Mesh(
        new THREE.CylinderGeometry(colR + 0.08, colR + 0.08, 0.65, 8, 1, true),
        new THREE.MeshLambertMaterial({ color: b.color || '#fefce8', side: THREE.DoubleSide })
      );
      rail.position.y = 1.05;
      group.add(rail);

      // 2-Tier Thai Octagonal Roof
      const roof1Y = 0.65 + colH;
      const roof1H = Math.max(1.5, radius * 0.55);
      const roof1 = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.32, roof1H, 8), roofMat);
      roof1.position.y = roof1Y + roof1H / 2;
      roof1.castShadow = true;
      roof1.receiveShadow = true;
      group.add(roof1);

      // Upper ventilation drum + 2nd tier octagonal spire roof
      const drumH = 0.45;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.62, drumH, 8), baseMat);
      drum.position.y = roof1Y + roof1H * 0.72;
      group.add(drum);

      const roof2H = Math.max(1.4, radius * 0.52);
      const roof2 = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.78, roof2H, 8), roofMat);
      roof2.position.y = roof1Y + roof1H * 0.8 + roof2H / 2;
      roof2.castShadow = true;
      group.add(roof2);

      // Golden Thai Finial Spire (ยอดแหลมสีทอง)
      const spireH = Math.max(0.9, radius * 0.32);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.16, spireH, 8), goldMat);
      spire.position.y = roof1Y + roof1H * 0.8 + roof2H + spireH / 2 - 0.1;
      group.add(spire);

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = roof1Y + roof1H * 0.8 + roof2H + spireH;
      return group;
    }

    // 0c. Concrete Wall (กำแพงคอนกรีตพร้อมเสาหัว-ท้าย)
    if (b.roofType === 'wall') {
      const h = Math.max(1.2, floors * 2.6);
      const wallThick = Math.max(0.35, Math.min(2.5, d));
      const wallMat = new THREE.MeshLambertMaterial({ color: b.color || '#f1f5f9' });
      const capMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' });

      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallThick), wallMat);
      panel.position.y = h / 2;
      panel.castShadow = true;
      panel.receiveShadow = true;
      group.add(panel);

      // Top coping cap
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.22, wallThick + 0.24), capMat);
      cap.position.y = h + 0.11;
      cap.castShadow = true;
      group.add(cap);

      // Pillars at both ends and every ~8m
      const pillarCount = Math.max(2, Math.floor(w / 8) + 1);
      for (let i = 0; i < pillarCount; i++) {
        const px = -w / 2 + (i / (pillarCount - 1)) * w;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(wallThick + 0.35, h + 0.45, wallThick + 0.35), capMat);
        pillar.position.set(px, (h + 0.45) / 2, 0);
        pillar.castShadow = true;
        group.add(pillar);
      }
      group.userData.totalHeight = h + 0.6;
      return group;
    }

    // 0d. School Metal Fence (รั้วเหล็กฐานคอนกรีต)
    if (b.roofType === 'fence') {
      const h = Math.max(1.2, floors * 2.4);
      const baseH = Math.min(0.65, h * 0.32);
      const baseMat = new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' });
      const ironMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#334155', metalness: 0.55, roughness: 0.4 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(w, baseH, Math.max(0.35, d)), baseMat);
      base.position.y = baseH / 2;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      // Top & bottom iron rails
      [baseH + 0.2, h - 0.12].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.12), ironMat);
        rail.position.y = ry;
        group.add(rail);
      });

      // Vertical pickets
      const pickets = Math.min(48, Math.max(4, Math.round(w * 1.4)));
      const picketH = Math.max(0.5, h - baseH);
      for (let i = 0; i <= pickets; i++) {
        const px = -w / 2 + (i / pickets) * w;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, picketH, 0.08), ironMat);
        bar.position.set(px, baseH + picketH / 2, 0);
        group.add(bar);
      }

      // End & mid concrete pillars
      const pillarCount = Math.max(2, Math.floor(w / 8) + 1);
      for (let i = 0; i < pillarCount; i++) {
        const px = -w / 2 + (i / (pillarCount - 1)) * w;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, h + 0.3, 0.65), baseMat);
        pillar.position.set(px, (h + 0.3) / 2, 0);
        pillar.castShadow = true;
        group.add(pillar);
      }
      group.userData.totalHeight = h + 0.4;
      return group;
    }

    // 0e. Traffic Barrier (ที่กั้น / แบริเออร์ลายแดง-ขาว)
    if (b.roofType === 'barrier') {
      const h = Math.max(0.9, floors * 2.0);
      const stripeTex = getRedWhiteStripeTexture();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, Math.max(0.45, d * 0.7)),
        new THREE.MeshLambertMaterial({ map: stripeTex, color: b.roofColor || '#ffffff' })
      );
      body.position.y = h / 2 + 0.15;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Feet / concrete base blocks
      const footMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      [-w * 0.38, w * 0.38].forEach((fx) => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, Math.max(0.9, d)), footMat);
        foot.position.set(fx, 0.1, 0);
        group.add(foot);
      });
      group.userData.totalHeight = h + 0.3;
      return group;
    }

    // 0f. Traffic Sign (ป้ายจราจรพร้อมเสาโลหะ)
    if (b.roofType === 'sign') {
      const poleH = Math.max(2.6, floors * 2.8);
      const boardR = Math.max(0.65, Math.min(2.2, (w + d) / 4));
      const poleMat = new THREE.MeshStandardMaterial({ color: b.color || '#e2e8f0', metalness: 0.6, roughness: 0.3 });

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.25, 8), new THREE.MeshLambertMaterial({ color: 0x64748b }));
      base.position.y = 0.125;
      group.add(base);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, poleH, 8), poleMat);
      pole.position.y = poleH / 2 + 0.2;
      pole.castShadow = true;
      group.add(pole);

      // Octagonal traffic sign board with white rim + colored face + center white bar
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(boardR, boardR, 0.12, 8),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = poleH + boardR * 0.6;
      rim.castShadow = true;
      group.add(rim);

      const face = new THREE.Mesh(
        new THREE.CylinderGeometry(boardR * 0.86, boardR * 0.86, 0.15, 8),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#dc2626' })
      );
      face.rotation.x = Math.PI / 2;
      face.position.y = poleH + boardR * 0.6;
      group.add(face);

      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(boardR * 1.1, boardR * 0.24, 0.18),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      bar.position.y = poleH + boardR * 0.6;
      group.add(bar);

      group.userData.totalHeight = poleH + boardR * 1.65;
      return group;
    }

    // 0h. School Name Sign Wall (ป้ายชื่อโรงเรียน: กำแพงสีส้มอิฐ แผ่นหินดำ ตัวอักษรทอง ตราโรงเรียน เสาไฟ ขั้นบันได)
    if (b.roofType === 'schoolsign') {
      const H = Math.max(2.5, floors * 3.0);
      const baseCol = b.color || '#c9807a';
      const goldHex = b.roofColor || '#d9a521';
      const wallMat = new THREE.MeshLambertMaterial({ color: baseCol });
      const trimMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(baseCol).multiplyScalar(0.82) });
      const stoneMat = new THREE.MeshLambertMaterial({ color: 0xe5e7eb });
      const pillarW = Math.min(2.2, Math.max(1.3, w * 0.08));
      const innerW = Math.max(3, w - pillarW * 2);
      const baseY = 0.51;

      // 3 front steps
      for (let i = 0; i < 3; i++) {
        const stepD = d + (3 - i) * 0.9;
        const step = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.17, stepD), stoneMat);
        step.position.set(0, 0.085 + i * 0.17, (stepD - d) / 2);
        step.receiveShadow = true;
        step.castShadow = true;
        group.add(step);
      }

      // Main wall body
      const bodyH = H * 0.8;
      const body = new THREE.Mesh(new THREE.BoxGeometry(innerW, bodyH, d), wallMat);
      body.position.y = baseY + bodyH / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Black granite panel
      const panelH = H * 0.52;
      const panelY = baseY + H * 0.4;
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(innerW * 0.92, panelH, 0.1),
        new THREE.MeshLambertMaterial({ color: 0x0f1115 })
      );
      panel.position.set(0, panelY, d / 2 + 0.05);
      group.add(panel);

      // Gold text (Thai + English) – editable via signText1 / signText2
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 256;
      const ctx = c.getContext('2d');
      const textTex = new THREE.CanvasTexture(c);
      const drawSignText = () => {
        ctx.clearRect(0, 0, 1024, 256);
        ctx.fillStyle = goldHex;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '600 104px Prompt, Tahoma, sans-serif';
        ctx.fillText(b.signText1 || 'โรงเรียนพิมายวิทยา', 512, 92, 960);
        ctx.font = '600 66px Prompt, Tahoma, sans-serif';
        ctx.fillText(b.signText2 || 'Phimai wittaya School', 512, 192, 960);
        textTex.needsUpdate = true;
      };
      drawSignText();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawSignText);
      const textPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(innerW * 0.88, panelH * 0.9),
        new THREE.MeshBasicMaterial({ map: textTex, transparent: true })
      );
      textPlane.position.set(0, panelY, d / 2 + 0.12);
      group.add(textPlane);

      // Top ledge
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(innerW + 0.2, 0.28, d + 0.3), trimMat);
      ledge.position.y = baseY + bodyH + 0.14;
      ledge.castShadow = true;
      group.add(ledge);

      // Central pediment + arched top with school emblem
      const pedR = innerW * 0.12;
      const pedBlockH = H * 0.16;
      const pedBaseY = baseY + bodyH + 0.28;
      const pedBlock = new THREE.Mesh(new THREE.BoxGeometry(pedR * 2.6, pedBlockH, d), wallMat);
      pedBlock.position.y = pedBaseY + pedBlockH / 2;
      pedBlock.castShadow = true;
      group.add(pedBlock);

      const arcShape = new THREE.Shape();
      arcShape.absarc(0, 0, pedR * 1.3, 0, Math.PI, false);
      arcShape.closePath();
      const arcGeo = new THREE.ExtrudeGeometry(arcShape, { depth: d, bevelEnabled: false });
      arcGeo.translate(0, 0, -d / 2);
      const arc = new THREE.Mesh(arcGeo, wallMat);
      arc.position.y = pedBaseY + pedBlockH;
      arc.castShadow = true;
      group.add(arc);

      const emblem = new THREE.Mesh(
        new THREE.CylinderGeometry(pedR * 0.7, pedR * 0.7, 0.12, 20),
        new THREE.MeshStandardMaterial({ color: 0x9a5a50, metalness: 0.5, roughness: 0.4 })
      );
      emblem.rotation.x = Math.PI / 2;
      emblem.position.set(0, pedBaseY + pedBlockH + pedR * 0.55, d / 2 + 0.08);
      group.add(emblem);

      // End pillars with caps and lamps
      [-1, 1].forEach((side) => {
        const px = side * (w / 2 - pillarW / 2);
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(pillarW, H, d + 0.5), wallMat);
        pillar.position.set(px, baseY + H / 2, 0);
        pillar.castShadow = true;
        group.add(pillar);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(pillarW + 0.3, 0.3, d + 0.8), trimMat);
        cap.position.set(px, baseY + H + 0.15, 0);
        group.add(cap);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 14), new THREE.MeshBasicMaterial({ color: 0xfffbeb }));
        lamp.position.set(px, baseY + H + 0.62, 0);
        group.add(lamp);
      });

      group.userData.totalHeight = baseY + H + pedR + 1.0;
      return group;
    }

    // 0g. Uploaded Image 3D Map Element (ชิ้นงานรูปภาพ 3D: ป้ายตั้ง หรือ แปะพื้น)
    if (b.roofType === 'image') {
      const tex = getCachedImageTexture(b.imageData);
      const op = b.opacity !== undefined ? Number(b.opacity) : 1;
      const imgMat = new THREE.MeshBasicMaterial({
        map: tex || null,
        color: tex ? 0xffffff : (b.color || '#cbd5e1'),
        transparent: true,
        opacity: op,
        side: THREE.DoubleSide
      });

      if (b.imageMode === 'flat') {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), imgMat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = 0.14;
        group.add(plane);
        group.userData.totalHeight = 0.6;
        return group;
      } else {
        // Standing 3D billboard / sign with subtle support legs
        const boardH = Math.max(2.5, floors * 3.0);
        const legH = 1.2;
        const legMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#334155', metalness: 0.5, roughness: 0.4 });
        [-w * 0.34, w * 0.34].forEach((lx) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, legH, 0.28), legMat);
          leg.position.set(lx, legH / 2, 0);
          leg.castShadow = true;
          group.add(leg);
        });
        const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, boardH + 0.3, 0.22), legMat);
        frame.position.y = legH + boardH / 2;
        frame.castShadow = true;
        group.add(frame);

        // Front & back image faces
        [0.13, -0.13].forEach((fz) => {
          const face = new THREE.Mesh(new THREE.PlaneGeometry(w, boardH), imgMat);
          face.position.set(0, legH + boardH / 2, fz);
          if (fz < 0) face.rotation.y = Math.PI;
          group.add(face);
        });
        group.userData.totalHeight = legH + boardH + 0.3;
        return group;
      }
    }

    // 1. Pond (สระน้ำหน้าโรงเรียน / สระน้ำสนามฟุตบอล)
    if (b.roofType === 'pond') {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(w + 1.4, 0.55, d + 1.4),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#cbd5e1' })
      );
      curb.position.y = 0.27;
      curb.receiveShadow = true;
      group.add(curb);

      const water = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.62, d),
        new THREE.MeshStandardMaterial({
          color: b.color || '#1e5245',
          roughness: 0.2,
          metalness: 0.25
        })
      );
      water.position.y = 0.32;
      group.add(water);

      // Fountain ring in center
      const ripple = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 1.3, 24),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
      );
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = 0.66;
      group.add(ripple);

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = 1.6;
      return group;
    }

    // 1b. Football Stadium & Oval Running Track (สนามฟุตบอลและลู่วิ่งกรีฑา 3D)
    if (b.roofType === 'stadium') {
      const trackR = d / 2;
      const straightHalf = Math.max(4, (w - d) / 2);

      // Oval stadium shape for terracotta-clay running track
      const trackShape = new THREE.Shape();
      trackShape.absarc(-straightHalf, 0, trackR, Math.PI / 2, Math.PI * 1.5, false);
      trackShape.absarc(straightHalf, 0, trackR, -Math.PI / 2, Math.PI / 2, false);
      trackShape.closePath();

      const trackGeo = new THREE.ExtrudeGeometry(trackShape, { depth: 0.25, bevelEnabled: false });
      trackGeo.rotateX(-Math.PI / 2);
      const trackMesh = new THREE.Mesh(
        trackGeo,
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#d97742' })
      );
      trackMesh.position.y = 0.08;
      trackMesh.receiveShadow = true;
      group.add(trackMesh);

      // Inner green grass football field
      const pitchW = Math.max(12, w * 0.64);
      const pitchD = Math.max(8, d * 0.62);
      const grass = new THREE.Mesh(
        new THREE.BoxGeometry(pitchW, 0.3, pitchD),
        new THREE.MeshLambertMaterial({ color: b.color || '#22c55e' })
      );
      grass.position.y = 0.2;
      grass.receiveShadow = true;
      group.add(grass);

      // Crisp white football pitch markings
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const addLine = (lx, lz, lw, ld) => {
        const lm = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), lineMat);
        lm.rotation.x = -Math.PI / 2;
        lm.position.set(lx, 0.37, lz);
        group.add(lm);
      };
      const bw = pitchW * 0.92;
      const bd = pitchD * 0.88;
      addLine(0, -bd / 2, bw, 0.4);
      addLine(0, bd / 2, bw, 0.4);
      addLine(-bw / 2, 0, 0.4, bd);
      addLine(bw / 2, 0, 0.4, bd);
      addLine(0, 0, 0.4, bd); // Halfway line

      const circle = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.6, 32), lineMat);
      circle.rotation.x = -Math.PI / 2;
      circle.position.y = 0.37;
      group.add(circle);

      // 3D White Football Goalposts at both ends
      const goalMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      [-bw / 2, bw / 2].forEach((gx) => {
        const gPost1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.4, 0.25), goalMat);
        gPost1.position.set(gx, 1.4, -3.5);
        const gPost2 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.4, 0.25), goalMat);
        gPost2.position.set(gx, 1.4, 3.5);
        const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 7.2), goalMat);
        crossbar.position.set(gx, 2.55, 0);
        group.add(gPost1, gPost2, crossbar);
      });

      group.userData.totalHeight = 3.2;
      return group;
    }

    // 1c. Concrete Road (ถนนคอนกรีตพร้อมเส้นจราจรและขอบทาง)
    if (b.roofType === 'road_concrete') {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.16, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#cbd5e1' })
      );
      slab.position.y = 0.08;
      slab.receiveShadow = true;
      group.add(slab);

      const curbMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      [-d / 2 + 0.18, d / 2 - 0.18].forEach((cz) => {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, 0.32), curbMat);
        curb.position.set(0, 0.12, cz);
        group.add(curb);
      });

      const dashMat = new THREE.MeshBasicMaterial({ color: b.roofColor || '#facc15' });
      const dashes = Math.max(2, Math.floor(w / 5));
      for (let i = 0; i < dashes; i++) {
        const dx = -w / 2 + 2.5 + i * (w / dashes);
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.22), dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(dx, 0.18, 0);
        group.add(dash);
      }
      group.userData.totalHeight = 0.5;
      return group;
    }

    // 1c-2. Seamless Flat Asphalt Roads: Straight, 90° Curve, T-Junction, 4-Way Cross (ไร้ขอบ ไร้เส้นประ ซ้อนทับเนียนไม่เกิดรอย!)
    if (
      b.roofType === 'road_asphalt' || b.roofType === 'road_curve' ||
      b.roofType === 'road_tee' || b.roofType === 'road_cross'
    ) {
      // Tiny deterministic micro-elevation (0.0005m) prevents Z-fighting when roads overlap while staying visually flush!
      let idHash = 0;
      for (let i = 0; i < (b.id || '').length; i++) idHash = (idHash * 31 + b.id.charCodeAt(i)) % 97;
      const microY = 0.14 + idHash * 0.0004;

      const asphaltMat = new THREE.MeshLambertMaterial({
        color: b.color || '#334155',
        polygonOffset: true,
        polygonOffsetFactor: -2 - (idHash % 5) * 0.2,
        polygonOffsetUnits: -2
      });

      const makeFlatShapeMesh = (shape) => {
        const geo = new THREE.ShapeGeometry(shape, 24);
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, asphaltMat);
        m.position.y = microY;
        m.receiveShadow = true;
        return m;
      };

      if (b.roofType === 'road_asphalt') {
        const s = new THREE.Shape();
        s.moveTo(-w / 2, -d / 2);
        s.lineTo(w / 2, -d / 2);
        s.lineTo(w / 2, d / 2);
        s.lineTo(-w / 2, d / 2);
        s.closePath();
        group.add(makeFlatShapeMesh(s));
      } else if (b.roofType === 'road_curve') {
        // Smooth 90-degree curved asphalt bend (outer radius R, road width ~46% of R)
        const R = Math.min(w, d);
        const roadW = Math.max(3.5, Math.min(R * 0.55, 6.5));
        const innerR = Math.max(1.2, R - roadW);
        const cx = -R / 2;
        const cy = -R / 2;
        const s = new THREE.Shape();
        s.absarc(cx, cy, R, 0, Math.PI / 2, false);
        s.absarc(cx, cy, innerR, Math.PI / 2, 0, true);
        s.closePath();
        group.add(makeFlatShapeMesh(s));
      } else if (b.roofType === 'road_tee') {
        // Seamless unified T-junction (สามแยก) with smooth rounded inner corners
        const rw = Math.min(w * 0.42, d * 0.52, 6.5);
        const hrw = rw / 2;
        const hw = w / 2;
        const hd = d / 2;
        const cr = Math.min(2.2, (hw - hrw) * 0.45, (hd - hrw) * 0.45);
        const s = new THREE.Shape();
        s.moveTo(-hw, hrw);
        s.lineTo(hw, hrw);
        s.lineTo(hw, -hrw);
        s.lineTo(hrw + cr, -hrw);
        s.quadraticCurveTo(hrw, -hrw, hrw, -hrw - cr);
        s.lineTo(hrw, -hd);
        s.lineTo(-hrw, -hd);
        s.lineTo(-hrw, -hrw - cr);
        s.quadraticCurveTo(-hrw, -hrw, -hrw - cr, -hrw);
        s.lineTo(-hw, -hrw);
        s.closePath();
        group.add(makeFlatShapeMesh(s));
      } else {
        // Seamless unified 4-Way Cross Intersection (สี่แยก) with smooth rounded inner corners
        const rw = Math.min(w * 0.42, d * 0.42, 6.5);
        const hrw = rw / 2;
        const hw = w / 2;
        const hd = d / 2;
        const cr = Math.min(2.2, (hw - hrw) * 0.45, (hd - hrw) * 0.45);
        const s = new THREE.Shape();
        s.moveTo(-hrw, hd);
        s.lineTo(hrw, hd);
        s.lineTo(hrw, hrw + cr);
        s.quadraticCurveTo(hrw, hrw, hrw + cr, hrw);
        s.lineTo(hw, hrw);
        s.lineTo(hw, -hrw);
        s.lineTo(hrw + cr, -hrw);
        s.quadraticCurveTo(hrw, -hrw, hrw, -hrw - cr);
        s.lineTo(hrw, -hd);
        s.lineTo(-hrw, -hd);
        s.lineTo(-hrw, -hrw - cr);
        s.quadraticCurveTo(-hrw, -hrw, -hrw - cr, -hrw);
        s.lineTo(-hw, -hrw);
        s.lineTo(-hw, hrw);
        s.lineTo(-hrw - cr, hrw);
        s.quadraticCurveTo(-hrw, hrw, -hrw, hrw + cr);
        s.closePath();
        group.add(makeFlatShapeMesh(s));
      }

      group.userData.totalHeight = 0.45;
      return group;
    }

    // 1d. Lighting Poles & CCTV (เสาไฟเดี่ยว, เสาส่องถนน, กล้องวงจรปิด)
    if (b.roofType === 'lamp_single') {
      const h = Math.max(3.2, floors * 3.0);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.13, h, 8),
        new THREE.MeshStandardMaterial({ color: b.color || '#334155', metalness: 0.6, roughness: 0.3 })
      );
      pole.position.y = h / 2;
      pole.castShadow = true;
      group.add(pole);

      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 12),
        new THREE.MeshBasicMaterial({ color: b.roofColor || '#fef08a' })
      );
      globe.position.y = h + 0.32;
      group.add(globe);
      group.userData.totalHeight = h + 0.9;
      return group;
    }

    if (b.roofType === 'lamp_street') {
      const h = Math.max(5.5, floors * 3.2);
      const poleMat = new THREE.MeshStandardMaterial({ color: b.color || '#94a3b8', metalness: 0.65, roughness: 0.3 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, h, 8), poleMat);
      pole.position.y = h / 2;
      pole.castShadow = true;
      group.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.12), poleMat);
      arm.position.set(0.9, h - 0.15, 0);
      arm.rotation.z = 0.14;
      group.add(arm);

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.18, 0.42),
        new THREE.MeshBasicMaterial({ color: b.roofColor || '#fef9c3' })
      );
      head.position.set(1.75, h - 0.02, 0);
      group.add(head);
      group.userData.totalHeight = h + 0.4;
      return group;
    }

    if (b.roofType === 'cctv') {
      const h = Math.max(4.0, floors * 2.8);
      const poleMat = new THREE.MeshStandardMaterial({ color: b.color || '#64748b', metalness: 0.6, roughness: 0.35 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, h, 8), poleMat);
      pole.position.y = h / 2;
      pole.castShadow = true;
      group.add(pole);

      const camBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.32, 0.85),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#f8fafc' })
      );
      camBody.position.set(0, h - 0.2, 0.45);
      camBody.rotation.x = 0.3;
      group.add(camBody);

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.15, 10),
        new THREE.MeshBasicMaterial({ color: 0x0f172a })
      );
      lens.rotation.x = Math.PI / 2 + 0.3;
      lens.position.set(0, h - 0.33, 0.88);
      group.add(lens);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      led.position.set(0.12, h - 0.22, 0.86);
      group.add(led);
      group.userData.totalHeight = h + 0.4;
      return group;
    }

    // 1e. Covered Walkway & Face-Scan Entrance Gate (ซุ้มทางเดิน / ซุ้มสแกนใบหน้า)
    if (b.roofType === 'walkway' || b.roofType === 'facescan') {
      const h = Math.max(2.8, floors * 3.0);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.4 });
      const floorSlab = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.2, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#e2e8f0' })
      );
      floorSlab.position.y = 0.1;
      floorSlab.receiveShadow = true;
      group.add(floorSlab);

      const cols = Math.max(2, Math.round(w / 4.5) + 1);
      for (let i = 0; i < cols; i++) {
        const cx = -w / 2 + 0.5 + (i / (cols - 1)) * (w - 1);
        [-d / 2 + 0.3, d / 2 - 0.3].forEach((cz) => {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h, 8), postMat);
          p.position.set(cx, h / 2 + 0.1, cz);
          p.castShadow = true;
          group.add(p);
        });
      }

      // Arched canopy roof
      const r = d / 2 + 0.4;
      const archGeo = new THREE.CylinderGeometry(r, r, w + 0.6, 16, 1, false, 0, Math.PI);
      archGeo.rotateZ(Math.PI / 2);
      archGeo.scale(1, 0.36, 1);
      const canopy = new THREE.Mesh(
        archGeo,
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#16a34a', side: THREE.DoubleSide })
      );
      canopy.position.y = h + 0.1;
      canopy.castShadow = true;
      group.add(canopy);

      // Face-Scan Turnstiles & Glowing Blue Screens
      if (b.roofType === 'facescan') {
        const kioskMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
        const screenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const lanes = Math.max(2, Math.min(5, Math.floor(w / 3)));
        for (let i = 0; i < lanes; i++) {
          const lx = -w * 0.36 + (i / Math.max(1, lanes - 1)) * (w * 0.72);
          const stand = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, 1.4), kioskMat);
          stand.position.set(lx, 0.85, 0);
          stand.castShadow = true;
          group.add(stand);

          const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 0.08), screenMat);
          screen.position.set(lx, 1.72, 0.4);
          group.add(screen);
        }
        // Glowing top LED banner
        const banner = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.82, 0.55, 0.18),
          new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
        );
        banner.position.set(0, h + 0.1, d / 2 + 0.1);
        group.add(banner);
      }

      group.userData.totalHeight = h + r * 0.36 + 0.3;
      return group;
    }

    // 1f. Marine Department Waterfront Fence (รั้วกรมเจ้าท่าติดลำน้ำ)
    if (b.roofType === 'marine_fence') {
      const h = Math.max(1.1, floors * 2.0);
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.45, Math.max(0.55, d)),
        new THREE.MeshLambertMaterial({ color: b.color || '#e2e8f0' })
      );
      curb.position.y = 0.225;
      curb.castShadow = true;
      curb.receiveShadow = true;
      group.add(curb);

      const pipeMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#0284c7', metalness: 0.55, roughness: 0.35 });
      const posts = Math.max(3, Math.round(w / 2.6) + 1);
      for (let i = 0; i < posts; i++) {
        const px = -w / 2 + (i / (posts - 1)) * w;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, h, 8), pipeMat);
        post.position.set(px, 0.45 + h / 2, 0);
        group.add(post);
      }
      // Twin horizontal marine safety rails
      [0.45 + h * 0.48, 0.45 + h * 0.94].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w, 8), pipeMat);
        rail.rotation.z = Math.PI / 2;
        rail.position.y = ry;
        group.add(rail);
      });
      group.userData.totalHeight = 0.45 + h + 0.2;
      return group;
    }

    // 1g. OBEC Standard Restroom Building (ห้องน้ำตามแบบ สพฐ.)
    if (b.roofType === 'restroom_obec') {
      const bodyH = Math.max(2.8, floors * 3.1);
      const wallMat = new THREE.MeshLambertMaterial({ color: b.color || '#fefce8' });
      const roofMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#b91c1c' });

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.4, d + 1.2), new THREE.MeshLambertMaterial({ color: 0x94a3b8 }));
      plinth.position.y = 0.2;
      group.add(plinth);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d * 0.8), wallMat);
      body.position.set(0, 0.4 + bodyH / 2, -d * 0.1);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Top ventilation louver strip
      const louver = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.45, d * 0.82), new THREE.MeshLambertMaterial({ color: 0x475569 }));
      louver.position.set(0, 0.4 + bodyH - 0.35, -d * 0.1);
      group.add(louver);

      // Male (blue) & Female (pink) entrance plaques + front washbasins
      const maleSign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.1), new THREE.MeshBasicMaterial({ color: 0x2563eb }));
      maleSign.position.set(-w * 0.25, 1.35, d * 0.32);
      const femaleSign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.1), new THREE.MeshBasicMaterial({ color: 0xec4899 }));
      femaleSign.position.set(w * 0.25, 1.35, d * 0.32);
      group.add(maleSign, femaleSign);

      // Classic OBEC pitched gable roof overhanging front veranda
      const roofH = Math.min(2.6, d * 0.35);
      const shape = new THREE.Shape();
      const hw = d / 2 + 0.9;
      shape.moveTo(-hw, 0); shape.lineTo(0, roofH); shape.lineTo(hw, 0); shape.closePath();
      const rGeo = new THREE.ExtrudeGeometry(shape, { depth: w + 1.4, bevelEnabled: false });
      rGeo.rotateY(Math.PI / 2);
      rGeo.translate(-(w + 1.4) / 2, 0.4 + bodyH, 0);
      const roof = new THREE.Mesh(rGeo, roofMat);
      roof.castShadow = true;
      group.add(roof);

      group.userData.totalHeight = 0.4 + bodyH + roofH;
      attachWallNameplate(group, b, w, d, 0.4 + bodyH);
      return group;
    }

    // 1h. Enclosed Octagonal Roof Building (อาคารหลังคาแปดเหลี่ยม)
    if (b.roofType === 'octagon_bldg') {
      const r = Math.max(3.5, (w + d) / 4);
      const bodyH = Math.max(3.2, floors * 3.4);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.12, 0.5, 8), new THREE.MeshLambertMaterial({ color: 0x94a3b8 }));
      plinth.position.y = 0.25;
      group.add(plinth);

      const facadeTex = createFacadeTexture(b.color || '#fffbeb', Math.max(1, Math.round(floors)), r * 6.2);
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, bodyH, 8),
        new THREE.MeshLambertMaterial({ map: facadeTex })
      );
      body.position.y = 0.5 + bodyH / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const roofH = Math.max(2.6, r * 0.55);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(r * 1.18, roofH, 8),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' })
      );
      roof.position.y = 0.5 + bodyH + roofH / 2;
      roof.castShadow = true;
      group.add(roof);

      group.userData.totalHeight = 0.5 + bodyH + roofH;
      attachWallNameplate(group, b, r * 1.9, r * 1.9, 0.5 + bodyH);
      return group;
    }

    // 1i. Boxing Gym with 3D Boxing Ring Inside (อาคารโรงมวย)
    if (b.roofType === 'boxing_gym') {
      const colH = Math.max(4.5, floors * 3.4);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' }));
      slab.position.y = 0.225;
      slab.receiveShadow = true;
      group.add(slab);

      // Perimeter columns (open-air gym)
      const colMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const cols = Math.max(3, Math.round(w / 5));
      for (let i = 0; i < cols; i++) {
        const cx = -w / 2 + 0.8 + (i / (cols - 1)) * (w - 1.6);
        [-d / 2 + 0.8, d / 2 - 0.8].forEach((cz) => {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, colH, 0.45), colMat);
          col.position.set(cx, 0.45 + colH / 2, cz);
          col.castShadow = true;
          group.add(col);
        });
      }

      // Elevated 3D Boxing Ring inside!
      const ringSz = Math.min(w, d) * 0.48;
      const ringBase = new THREE.Mesh(new THREE.BoxGeometry(ringSz, 1.0, ringSz), new THREE.MeshLambertMaterial({ color: 0x1e3a8a }));
      ringBase.position.y = 0.95;
      ringBase.castShadow = true;
      group.add(ringBase);

      const canvasTop = new THREE.Mesh(new THREE.BoxGeometry(ringSz * 0.94, 0.12, ringSz * 0.94), new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
      canvasTop.position.y = 1.48;
      group.add(canvasTop);

      // 4 Corner Posts (Red, Blue, White, White) + 3 Rope Tiers
      const cornerCols = [0xdc2626, 0x2563eb, 0xffffff, 0xffffff];
      const hs = ringSz * 0.44;
      [[-hs, -hs], [hs, hs], [-hs, hs], [hs, -hs]].forEach(([rx, rz], ci) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.5, 8), new THREE.MeshLambertMaterial({ color: cornerCols[ci] }));
        post.position.set(rx, 2.2, rz);
        group.add(post);
      });
      const ropeColors = [0xdc2626, 0xffffff, 0x2563eb];
      [1.85, 2.25, 2.65].forEach((ry, ri) => {
        const ropeEdge = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(hs * 2, 0.04, hs * 2)),
          new THREE.LineBasicMaterial({ color: ropeColors[ri] })
        );
        ropeEdge.position.y = ry;
        group.add(ropeEdge);
      });

      // High pitched gable roof
      const roofH = Math.min(3.6, d * 0.28);
      const shape = new THREE.Shape();
      const hw = d / 2 + 1.0;
      shape.moveTo(-hw, 0); shape.lineTo(0, roofH); shape.lineTo(hw, 0); shape.closePath();
      const rGeo = new THREE.ExtrudeGeometry(shape, { depth: w + 1.4, bevelEnabled: false });
      rGeo.rotateY(Math.PI / 2);
      rGeo.translate(-(w + 1.4) / 2, 0.45 + colH, 0);
      const roof = new THREE.Mesh(rGeo, new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' }));
      roof.castShadow = true;
      group.add(roof);

      group.userData.totalHeight = 0.45 + colH + roofH;
      attachWallNameplate(group, b, w, d, 0.45 + colH);
      return group;
    }

    // 1j. Specialized Sports Courts (ฟุตซอล, ตะกร้อ, เปตอง, วอลเลย์บอล)
    if (b.roofType === 'court_futsal' || b.roofType === 'court_takraw' || b.roofType === 'court_petanque' || b.roofType === 'court_volleyball') {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.28, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#2563eb' })
      );
      pad.position.y = 0.14;
      pad.receiveShadow = true;
      group.add(pad);

      if (b.roofType === 'court_petanque') {
        const frameMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#78350f' });
        [
          [0, -d / 2, w + 0.4, 0.35], [0, d / 2, w + 0.4, 0.35],
          [-w / 2, 0, 0.35, d], [w / 2, 0, 0.35, d]
        ].forEach(([bx, bz, bw, bd]) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.42, bd), frameMat);
          rail.position.set(bx, 0.21, bz);
          group.add(rail);
        });
        group.userData.totalHeight = 0.6;
        return group;
      }

      const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const bw = w * 0.88, bd = d * 0.84;
      const addCourtLine = (lx, lz, lw, ld) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), lineMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(lx, 0.31, lz);
        group.add(m);
      };
      addCourtLine(0, -bd / 2, bw, 0.22);
      addCourtLine(0, bd / 2, bw, 0.22);
      addCourtLine(-bw / 2, 0, 0.22, bd);
      addCourtLine(bw / 2, 0, 0.22, bd);
      addCourtLine(0, 0, 0.22, bd);

      if (b.roofType === 'court_futsal') {
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.45, 24), lineMat);
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.31; group.add(ring);
        const gMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
        [-bw / 2, bw / 2].forEach((gx) => {
          const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.18), gMat); p1.position.set(gx, 1.1, -1.7);
          const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.18), gMat); p2.position.set(gx, 1.1, 1.7);
          const top = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 3.6), gMat); top.position.set(gx, 2.0, 0);
          group.add(p1, p2, top);
        });
        group.userData.totalHeight = 2.4;
      } else {
        // Takraw or Volleyball center net & posts
        const netH = b.roofType === 'court_volleyball' ? 2.4 : 1.55;
        const postMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
        [-bd / 2 - 0.3, bd / 2 + 0.3].forEach((nz) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, netH + 0.2, 8), postMat);
          post.position.set(0, (netH + 0.2) / 2 + 0.2, nz);
          group.add(post);
        });
        const net = new THREE.Mesh(
          new THREE.PlaneGeometry(bd + 0.4, 0.85),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
        );
        net.rotation.y = Math.PI / 2;
        net.position.set(0, netH - 0.2, 0);
        group.add(net);
        group.userData.totalHeight = netH + 0.5;
      }
      return group;
    }

    // 1k. Parking Lots & Vehicle Garages (ที่จอดรถมี/ไม่มีหลังคา, ผู้บริหาร, รถหกล้อ, รถบัส, มอเตอร์ไซค์)
    if (
      b.roofType === 'parking_covered' || b.roofType === 'parking_open' ||
      b.roofType === 'parking_exec' || b.roofType === 'garage_truck' ||
      b.roofType === 'garage_bus' || b.roofType === 'parking_moto'
    ) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.22, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#475569' })
      );
      pad.position.y = 0.11;
      pad.receiveShadow = true;
      group.add(pad);

      // Painted parking bay lines
      const lineMat = new THREE.MeshBasicMaterial({ color: b.roofType === 'parking_exec' ? 0xfacc15 : 0xffffff });
      const bayStep = b.roofType === 'parking_moto' ? 1.5 : (b.roofType === 'garage_bus' || b.roofType === 'garage_truck') ? 4.5 : 2.8;
      const bays = Math.max(2, Math.floor(w / bayStep));
      for (let i = 0; i <= bays; i++) {
        const bx = -w / 2 + (i / bays) * w;
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, d * 0.78), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(bx, 0.24, 0);
        group.add(line);
      }

      if (b.roofType === 'parking_open') {
        group.userData.totalHeight = 0.6;
        return group;
      }

      // Canopy / Garage Roof
      const h = (b.roofType === 'garage_bus' || b.roofType === 'garage_truck') ? Math.max(4.6, floors * 3.0) : Math.max(2.6, floors * 2.8);
      const colMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 });
      const cols = Math.max(2, Math.round(w / 5) + 1);
      for (let i = 0; i < cols; i++) {
        const cx = -w / 2 + 0.5 + (i / (cols - 1)) * (w - 1);
        [-d / 2 + 0.4, d / 2 - 0.4].forEach((cz) => {
          const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, h, 0.24), colMat);
          p.position.set(cx, 0.22 + h / 2, cz);
          p.castShadow = true;
          group.add(p);
        });
      }

      const roofMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#334155', side: THREE.DoubleSide });
      if (b.roofType === 'parking_exec') {
        // VIP arched roof with gold front trim
        const r = d / 2 + 0.4;
        const arch = new THREE.CylinderGeometry(r, r, w + 0.8, 16, 1, false, 0, Math.PI);
        arch.rotateZ(Math.PI / 2); arch.scale(1, 0.35, 1);
        const roof = new THREE.Mesh(arch, roofMat);
        roof.position.y = 0.22 + h;
        roof.castShadow = true;
        group.add(roof);
        const goldBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.28, 0.2), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
        goldBar.position.set(0, 0.22 + h, d / 2 + 0.3);
        group.add(goldBar);
      } else {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.28, d + 0.8), roofMat);
        roof.position.y = 0.22 + h + 0.14;
        roof.rotation.x = 0.08;
        roof.castShadow = true;
        group.add(roof);
      }

      // Add a realistic 3D vehicle silhouette inside Truck / Bus garage!
      if (b.roofType === 'garage_truck' || b.roofType === 'garage_bus') {
        const isBus = b.roofType === 'garage_bus';
        const vehLen = Math.min(w * 0.72, isBus ? 11.5 : 7.5);
        const vehH = isBus ? 3.1 : 2.6;
        const vehBody = new THREE.Mesh(
          new THREE.BoxGeometry(vehLen, vehH, 2.5),
          new THREE.MeshLambertMaterial({ color: isBus ? 0xfacc15 : 0xe2e8f0 })
        );
        vehBody.position.set(0, 0.65 + vehH / 2, 0);
        vehBody.castShadow = true;
        group.add(vehBody);
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(vehLen + 0.06, 0.45, 2.54),
          new THREE.MeshBasicMaterial({ color: isBus ? 0x1e3a8a : 0xdc2626 })
        );
        stripe.position.set(0, 1.5, 0);
        group.add(stripe);
      }

      group.userData.totalHeight = h + 1.4;
      return group;
    }

    // 1l. Standing Golden Buddha Statue with Tiered Pedestal & Royal Umbrella (พระพุทธรูปประจำโรงเรียน)
    if (b.roofType === 'buddha_statue') {
      const tileMat = new THREE.MeshLambertMaterial({ color: 0xe7dfd5 });
      const redMat = new THREE.MeshLambertMaterial({ color: b.color || '#991b1b' });
      const goldMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#facc15', metalness: 0.72, roughness: 0.25 });
      const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.25 });

      // 4-step tiled square pedestal stairs
      const baseSz = Math.max(3.6, Math.min(w, d));
      for (let i = 0; i < 4; i++) {
        const s = baseSz - i * 0.55;
        const step = new THREE.Mesh(new THREE.BoxGeometry(s, 0.22, s), tileMat);
        step.position.y = 0.11 + i * 0.22;
        step.receiveShadow = true;
        step.castShadow = true;
        group.add(step);
      }

      // 3-tier crimson-red & gold Thai lotus pedestal (ฐานชุกชี)
      const pedY = 0.88;
      const tier1 = new THREE.Mesh(new THREE.BoxGeometry(baseSz * 0.42, 0.9, baseSz * 0.42), redMat);
      tier1.position.y = pedY + 0.45; tier1.castShadow = true; group.add(tier1);
      const trim1 = new THREE.Mesh(new THREE.BoxGeometry(baseSz * 0.45, 0.12, baseSz * 0.45), goldMat);
      trim1.position.y = pedY + 0.92; group.add(trim1);

      const tier2 = new THREE.Mesh(new THREE.BoxGeometry(baseSz * 0.34, 0.55, baseSz * 0.34), redMat);
      tier2.position.y = pedY + 1.24; tier2.castShadow = true; group.add(tier2);
      const lotus = new THREE.Mesh(new THREE.CylinderGeometry(baseSz * 0.18, baseSz * 0.22, 0.35, 12), goldMat);
      lotus.position.y = pedY + 1.68; group.add(lotus);

      // Standing Golden Buddha Statue (องค์พระพุทธรูปยืนสีทอง)
      const figY = pedY + 1.85;
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.85, 12), goldMat);
      robe.position.y = figY + 0.92; robe.castShadow = true; group.add(robe);
      const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), goldMat);
      shoulders.scale.set(1.15, 0.7, 0.8);
      shoulders.position.y = figY + 1.82; group.add(shoulders);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), goldMat);
      head.position.y = figY + 2.22; group.add(head);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 8), goldMat);
      flame.position.y = figY + 2.52; group.add(flame);

      // Tall Silver/White Royal Multi-Tiered Umbrella (ฉัตร) behind & above statue
      const poleH = 4.6;
      const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, poleH, 8), silverMat);
      uPole.position.set(0, pedY + 1.5 + poleH / 2, -0.38);
      group.add(uPole);
      [0, 1, 2, 3, 4].forEach((t) => {
        const r = 0.78 - t * 0.13;
        const umbrellaTier = new THREE.Mesh(new THREE.ConeGeometry(r, 0.26, 8), silverMat);
        umbrellaTier.position.set(0, figY + 2.85 + t * 0.32, -0.05);
        group.add(umbrellaTier);
      });

      // Twin Red-and-White Floral Offering Vases flanking front of pedestal
      const vaseMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const flowerRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const flowerWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
      [-baseSz * 0.28, baseSz * 0.28].forEach((vx) => {
        const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.55, 8), vaseMat);
        vase.position.set(vx, pedY + 0.28, baseSz * 0.22);
        group.add(vase);
        const bouquet = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), flowerRed);
        bouquet.position.set(vx, pedY + 0.72, baseSz * 0.22);
        group.add(bouquet);
        const crownW = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), flowerWhite);
        crownW.position.set(vx, pedY + 0.95, baseSz * 0.22);
        group.add(crownW);
      });

      group.userData.totalHeight = figY + 4.4;
      return group;
    }

    // 1m. Ratpracha Samakhuan Hall (อาคารรัฐประชาสมควร — บันไดคู่สีม่วง หลังคาโค้งเขียว พญานาคคู่ โซลาร์เซลล์)
    if (b.roofType === 'ratpracha_hall') {
      const bodyH = Math.max(6.4, floors * 3.5);
      const wallMat = new THREE.MeshLambertMaterial({ color: b.color || '#f7d6c4' });
      const greenTrimMat = new THREE.MeshLambertMaterial({ color: 0x86efac });
      const lilacMat = new THREE.MeshLambertMaterial({ color: 0xc084a8 });
      const greenGlassMat = new THREE.MeshLambertMaterial({
        color: 0x059669, transparent: true, opacity: 0.78, side: THREE.DoubleSide
      });
      const nagaMat = new THREE.MeshLambertMaterial({ color: 0x881337 });

      // Plinth + Main 2-story body
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.45, d + 0.8), new THREE.MeshLambertMaterial({ color: 0x94a3b8 }));
      plinth.position.y = 0.225; plinth.receiveShadow = true; group.add(plinth);

      const facadeTex = createFacadeTexture(b.color || '#f7d6c4', Math.max(2, Math.round(floors)), w);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, bodyH, d),
        [wallMat, wallMat, wallMat, wallMat, new THREE.MeshLambertMaterial({ map: facadeTex }), new THREE.MeshLambertMaterial({ map: facadeTex })]
      );
      body.position.y = 0.45 + bodyH / 2;
      body.castShadow = true; body.receiveShadow = true;
      group.add(body);

      // Pale green horizontal cornice trim
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6), greenTrimMat);
      trim.position.y = 0.45 + bodyH;
      group.add(trim);

      // Hip roof + 2 rows of blue solar panels
      const roofY = 0.45 + bodyH + 0.2;
      const roofH = Math.min(3.4, d * 0.26);
      const rGeo = new THREE.ConeGeometry(Math.SQRT1_2, roofH, 4);
      rGeo.rotateY(Math.PI / 4);
      rGeo.scale(w + 1.6, 1, d + 1.6);
      const roof = new THREE.Mesh(rGeo, new THREE.MeshLambertMaterial({ color: b.roofColor || '#16a34a' }));
      roof.position.y = roofY + roofH / 2;
      roof.castShadow = true;
      group.add(roof);

      if (b.hasSolar !== false) {
        const solarMat = new THREE.MeshStandardMaterial({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.4 });
        const slopeAngle = Math.atan2(roofH, d / 2) * 0.75;
        [-1, 1].forEach((side) => {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.22, d * 0.34), solarMat);
          panel.position.set(0, roofY + roofH * 0.52, side * (d * 0.23));
          panel.rotation.x = side * slopeAngle;
          group.add(panel);
        });
      }

      // Red-white striped awnings along long sides
      if (b.hasStripedAwning !== false) {
        const sMat = new THREE.MeshLambertMaterial({ map: getRedWhiteStripeTexture() });
        const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.22, 2.2), sMat);
        aw.position.set(0, 3.2, d / 2 + 0.95);
        aw.rotation.x = THREE.MathUtils.degToRad(18);
        group.add(aw);
      }

      // --- Iconic Front Entrance Facade on +X end (points North toward Pond when rotation = 90) ---
      const fx = w / 2;
      // Central 2nd-floor white gabled portico
      const porticoW = 4.2, porticoD = 2.6;
      const pRoofShape = new THREE.Shape();
      pRoofShape.moveTo(-porticoW / 2 - 0.4, 0); pRoofShape.lineTo(0, 1.8); pRoofShape.lineTo(porticoW / 2 + 0.4, 0); pRoofShape.closePath();
      const pRoofGeo = new THREE.ExtrudeGeometry(pRoofShape, { depth: porticoD + 0.6, bevelEnabled: false });
      pRoofGeo.rotateY(Math.PI / 2);
      const pRoof = new THREE.Mesh(pRoofGeo, new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
      pRoof.position.set(fx, bodyH - 0.1, 0);
      pRoof.castShadow = true;
      group.add(pRoof);

      // Maroon-brown signboard "อาคารรัฐประชาสมควร" above ground entrance
      const signCanvas = document.createElement('canvas');
      signCanvas.width = 512; signCanvas.height = 128;
      const sctx = signCanvas.getContext('2d');
      sctx.fillStyle = '#5c2c35'; sctx.fillRect(0, 0, 512, 128);
      sctx.strokeStyle = '#ffffff'; sctx.lineWidth = 8; sctx.strokeRect(4, 4, 504, 120);
      sctx.fillStyle = '#ffffff'; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
      sctx.font = '600 44px Prompt, Tahoma, sans-serif';
      sctx.fillText('อาคารรัฐประชาสมควร', 256, 72, 470);
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(0.25, 1.35, 4.4),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas) })
      );
      signBoard.position.set(fx + porticoD - 0.1, 3.6, 0);
      group.add(signBoard);

      // Dual Symmetrical Lavender Exterior Staircases + Translucent Emerald-Green Curved Canopies!
      [-1, 1].forEach((side) => {
        const stairLen = d * 0.44;
        const stair = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.15, stairLen), lilacMat);
        stair.position.set(fx + 1.4, 2.2, side * (porticoW / 2 + stairLen * 0.42));
        stair.rotation.x = side * THREE.MathUtils.degToRad(26);
        stair.castShadow = true;
        group.add(stair);

        const canopy = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, stairLen + 1.2, 12, 1, false, 0, Math.PI), greenGlassMat);
        canopy.rotation.x = Math.PI / 2 + side * THREE.MathUtils.degToRad(26);
        canopy.scale.set(1, 0.55, 1);
        canopy.position.set(fx + 1.5, 4.1, side * (porticoW / 2 + stairLen * 0.44));
        group.add(canopy);
      });

      // Twin Crimson-Red Naga Balustrades flanking Ground-Floor Entrance
      [-1.7, 1.7].forEach((nz) => {
        const nagaBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.42), nagaMat);
        nagaBody.position.set(fx + 1.5, 0.65, nz);
        group.add(nagaBody);
        const nagaHead = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 10), nagaMat);
        nagaHead.scale.set(0.8, 1.35, 0.85);
        nagaHead.position.set(fx + 2.7, 1.35, nz);
        group.add(nagaHead);
      });

      group.userData.totalHeight = roofY + roofH;
      attachWallNameplate(group, b, w, d, roofY);
      return group;
    }

    // 1n. White Steel Lattice Welcome Truss Arch with 5 Signboards (ซุ้มโครงเหล็กต้อนรับ 5 ป้าย)
    if (b.roofType === 'welcome_truss') {
      const h = Math.max(5.5, floors * 3.0);
      const trussMat = new THREE.MeshStandardMaterial({ color: b.color || '#f8fafc', metalness: 0.45, roughness: 0.35 });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

      // Two lattice tower legs (left & right)
      [-w / 2 + 0.7, w / 2 - 0.7].forEach((lx) => {
        [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(([ox, oz]) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h + 1.1, 0.14), trussMat);
          post.position.set(lx + ox, (h + 1.1) / 2, oz);
          post.castShadow = true;
          group.add(post);
        });
        for (let r = 0.8; r < h + 0.8; r += 1.0) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.95), trussMat);
          rung.position.set(lx, r, 0);
          group.add(rung);
        }
      });

      // Horizontal overhead lattice beam
      [h - 0.5, h + 0.4].forEach((by) => {
        [-0.38, 0.38].forEach((bz) => {
          const chord = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.14), trussMat);
          chord.position.set(0, by, bz);
          chord.castShadow = true;
          group.add(chord);
        });
      });
      const struts = Math.max(8, Math.round(w * 0.9));
      for (let i = 0; i <= struts; i++) {
        const sx = -w / 2 + 0.7 + (i / struts) * (w - 1.4);
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.8), trussMat);
        strut.position.set(sx, h - 0.05, 0);
        group.add(strut);
      }

      // 5 Mounted Signboards across center: Thai Blue | White | Crest | White | English Blue
      const makeSignBoard = (bg, txt1, txt2, isCrest = false) => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 128);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 122);
        if (isCrest) {
          ctx.fillStyle = '#991b1b';
          ctx.beginPath(); ctx.arc(128, 64, 38, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 32px Prompt, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('พ.ว.', 128, 66);
        } else {
          ctx.fillStyle = bg === '#ffffff' ? '#1e3a8a' : '#ffffff';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.font = '700 34px Prompt, sans-serif';
          ctx.fillText(txt1, 128, txt2 ? 46 : 64, 230);
          if (txt2) {
            ctx.font = '600 24px Prompt, sans-serif';
            ctx.fillText(txt2, 128, 88, 230);
          }
        }
        return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) });
      };

      const blueHex = b.roofColor || '#1e3a8a';
      const boards = [
        { x: -w * 0.25, bw: w * 0.19, bh: 1.35, mat: makeSignBoard(blueHex, 'ยินดีต้อนรับ', 'สู่โรงเรียนพิมายวิทยา') },
        { x: -w * 0.1, bw: w * 0.085, bh: 1.15, mat: makeSignBoard('#ffffff', 'สพฐ.', '') },
        { x: 0, bw: w * 0.095, bh: 1.35, mat: makeSignBoard('#ffffff', '', '', true) },
        { x: w * 0.1, bw: w * 0.085, bh: 1.15, mat: makeSignBoard('#ffffff', 'TH', '') },
        { x: w * 0.25, bw: w * 0.19, bh: 1.35, mat: makeSignBoard(blueHex, 'WELCOME TO', 'PHIMAIWITTAYA') }
      ];
      boards.forEach((bd) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(bd.bw + 0.1, bd.bh + 0.1, 0.22), darkMat);
        frame.position.set(bd.x, h - 0.05, 0);
        group.add(frame);
        [0.12, -0.12].forEach((fz) => {
          const face = new THREE.Mesh(new THREE.PlaneGeometry(bd.bw, bd.bh), bd.mat);
          face.position.set(bd.x, h - 0.05, fz);
          if (fz < 0) face.rotation.y = Math.PI;
          group.add(face);
        });
      });

      group.userData.totalHeight = h + 1.2;
      return group;
    }

    // 1o. Curved Brick-Framed School Sign Wall (ป้ายโค้งอิฐแดง โรงเรียนพิมายวิทยา)
    if (b.roofType === 'brick_sign') {
      const h = Math.max(2.6, floors * 2.8);
      const brickMat = new THREE.MeshLambertMaterial({ color: b.color || '#b4533c' });
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });

      // Curved brick wall body (built from 5 angled segments to create authentic gentle curve)
      const segs = 5;
      const segW = w / segs;
      for (let i = 0; i < segs; i++) {
        const t = (i / (segs - 1)) - 0.5; // -0.5 .. +0.5
        const sx = t * (w - segW);
        const sz = (t * t) * 1.8;
        const rotY = -t * 0.35;
        const wallSeg = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.25, h, d * 0.55), brickMat);
        wallSeg.position.set(sx, h / 2, sz);
        wallSeg.rotation.y = rotY;
        wallSeg.castShadow = true;
        wallSeg.receiveShadow = true;
        group.add(wallSeg);
      }

      // White front recessed panel with bold pink-red Thai text
      const c = document.createElement('canvas');
      c.width = 768; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, 768, 256);
      ctx.fillStyle = b.roofColor || '#db2777';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 88px Prompt, Tahoma, sans-serif';
      ctx.fillText('โรงเรียนพิมายวิทยา', 384, 108, 720);
      ctx.font = '600 44px Prompt, Tahoma, sans-serif';
      ctx.fillText('กระทรวงศึกษาธิการ', 384, 194, 680);

      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.84, h * 0.72),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })
      );
      panel.position.set(0, h * 0.52, d * 0.3 + 0.14);
      group.add(panel);

      // Brick side piers
      [-w / 2, w / 2].forEach((px) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.95, h + 0.35, d * 0.72), brickMat);
        pier.position.set(px, (h + 0.35) / 2, 0.45);
        pier.castShadow = true;
        group.add(pier);
      });

      group.userData.totalHeight = h + 0.5;
      return group;
    }

    // 1p. 9-Flagpole Ceremonial Granite Plaza (แท่นเสาธง 9 เสา: เสากลางสูง + บริวารข้างละ 4 เสา)
    if (b.roofType === 'flag_plaza_9') {
      const darkStone = new THREE.MeshLambertMaterial({ color: b.color || '#1e293b' });
      const poleMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#e2e8f0', metalness: 0.65, roughness: 0.25 });

      // 3-step dark granite podium
      for (let i = 0; i < 3; i++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(w - i * 1.1, 0.3, d - i * 0.8), darkStone);
        step.position.y = 0.15 + i * 0.3;
        step.castShadow = true;
        step.receiveShadow = true;
        group.add(step);
      }

      // Shared Thai Flag Canvas Texture
      const fc = document.createElement('canvas');
      fc.width = 90; fc.height = 60;
      const fctx = fc.getContext('2d');
      fctx.fillStyle = '#dc2626'; fctx.fillRect(0, 0, 90, 10);
      fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 10, 90, 10);
      fctx.fillStyle = '#1e3a8a'; fctx.fillRect(0, 20, 90, 20);
      fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 40, 90, 10);
      fctx.fillStyle = '#dc2626'; fctx.fillRect(0, 50, 90, 10);
      const flagTex = new THREE.CanvasTexture(fc);
      const flagMat = new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide });

      const mainH = Math.max(10, floors * 3.4);
      const sideH = mainH * 0.58;
      const podiumTop = 0.9;

      // 9 Flagpoles: center (i = 0) tall, 4 left & 4 right shorter
      for (let i = -4; i <= 4; i++) {
        const isCenter = i === 0;
        const px = (i / 4.5) * (w * 0.44);
        const ph = isCenter ? mainH : sideH;
        const r = isCenter ? 0.13 : 0.08;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, ph, 8), poleMat);
        pole.position.set(px, podiumTop + ph / 2, 0);
        pole.castShadow = true;
        group.add(pole);

        const fw = isCenter ? 3.2 : 1.7;
        const fh = isCenter ? 2.0 : 1.1;
        const fm = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh, 6, 2), flagMat);
        fm.position.set(px + fw / 2, podiumTop + ph - fh / 2 - 0.15, 0);
        group.add(fm);
        flagMeshes.push(fm);
      }

      group.userData.totalHeight = podiumTop + mainH + 0.5;
      return group;
    }

    // 1q. Twin-Pole High-Voltage Electrical Transformer (เสาหม้อแปลงไฟฟ้าแรงสูงคู่)
    if (b.roofType === 'transformer_pole') {
      const h = Math.max(6.5, floors * 3.2);
      const concMat = new THREE.MeshLambertMaterial({ color: b.color || '#cbd5e1' });
      const steelMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#64748b', metalness: 0.55, roughness: 0.4 });
      const insMat = new THREE.MeshLambertMaterial({ color: 0x7c2d12 });

      const span = Math.max(2.4, w * 0.65);
      // Twin concrete poles
      [-span / 2, span / 2].forEach((px) => {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.32), concMat);
        pole.position.set(px, h / 2, 0);
        pole.castShadow = true;
        group.add(pole);
      });

      // Platform beam + 2 upper cross-arms
      const platY = h * 0.48;
      const platform = new THREE.Mesh(new THREE.BoxGeometry(span + 0.9, 0.38, 0.85), concMat);
      platform.position.set(0, platY, 0);
      platform.castShadow = true;
      group.add(platform);

      [h * 0.78, h * 0.92].forEach((cy) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.18, 0.22), concMat);
        arm.position.set(0, cy, 0);
        group.add(arm);
        [-span * 0.35, 0, span * 0.35].forEach((ix) => {
          const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.38, 8), insMat);
          ins.position.set(ix, cy + 0.25, 0);
          group.add(ins);
        });
      });

      // Steel electrical transformer box mounted on platform
      const txBox = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.35, 1.05), steelMat);
      txBox.position.set(0, platY + 0.88, 0);
      txBox.castShadow = true;
      group.add(txBox);

      // Lower control cabinet on left pole
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.05, 0.45), concMat);
      cab.position.set(-span / 2, 2.2, 0.3);
      group.add(cab);

      group.userData.totalHeight = h + 0.6;
      return group;
    }

    // 1r. A-Frame Gable Monk Shrine Pavilion (ศาลาหลวงพ่อทรงจั่วสามเหลี่ยม A-Frame)
    if (b.roofType === 'aframe_shrine') {
      const tileMat = new THREE.MeshLambertMaterial({ color: 0xc2956b });
      const whiteMat = new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' });
      const darkRoofMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const goldMat = new THREE.MeshStandardMaterial({ color: b.roofColor || '#d97706', metalness: 0.65, roughness: 0.3 });
      const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3f3a36, metalness: 0.4, roughness: 0.5 });

      // 3-step warm-brown tiled platform
      for (let i = 0; i < 3; i++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(w - i * 0.6, 0.24, d - i * 0.6), tileMat);
        step.position.y = 0.12 + i * 0.24;
        step.receiveShadow = true;
        step.castShadow = true;
        group.add(step);
      }

      const deckY = 0.72;
      const peakH = Math.max(4.8, floors * 3.4);

      // 4 White Roman-style inner columns
      const colH = peakH * 0.56;
      [-w * 0.22, w * 0.22].forEach((cx) => {
        [-d * 0.24, d * 0.24].forEach((cz) => {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, colH, 12), whiteMat);
          col.position.set(cx, deckY + colH / 2, cz);
          col.castShadow = true;
          group.add(col);
        });
      });

      // Steep White A-Frame Roof Slopes sweeping down to platform!
      const slopeLen = Math.hypot(w * 0.46, peakH);
      const slopeAng = Math.atan2(peakH, w * 0.46);
      [-1, 1].forEach((side) => {
        const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.34, d * 0.82), darkRoofMat);
        roofSlab.position.set(side * (w * 0.23), deckY + peakH / 2, 0);
        roofSlab.rotation.z = -side * slopeAng;
        roofSlab.castShadow = true;
        group.add(roofSlab);

        // Thick white front & back A-frame fascia beams
        [-d * 0.41, d * 0.41].forEach((fz) => {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.2, 0.48, 0.28), whiteMat);
          beam.position.set(side * (w * 0.23), deckY + peakH / 2, fz);
          beam.rotation.z = -side * slopeAng;
          beam.castShadow = true;
          group.add(beam);
        });
      });

      // White upper gable wall + Golden Triangular Pediment Relief (หน้าบันสีทอง)
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-w * 0.24, 0);
      gableShape.lineTo(0, peakH * 0.42);
      gableShape.lineTo(w * 0.24, 0);
      gableShape.closePath();
      const gableMesh = new THREE.Mesh(new THREE.ShapeGeometry(gableShape), whiteMat);
      gableMesh.position.set(0, deckY + colH, d * 0.36);
      group.add(gableMesh);

      const goldTri = new THREE.Shape();
      goldTri.moveTo(-w * 0.13, 0);
      goldTri.lineTo(0, peakH * 0.24);
      goldTri.lineTo(w * 0.13, 0);
      goldTri.closePath();
      const goldMesh = new THREE.Mesh(new THREE.ShapeGeometry(goldTri), goldMat);
      goldMesh.position.set(0, deckY + colH + 0.35, d * 0.38);
      group.add(goldMesh);

      // White Altar Table + Seated Bronze Monk Statue in Saffron-Gold Robe!
      const altar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 1.1), whiteMat);
      altar.position.set(0, deckY + 0.45, 0.2);
      altar.castShadow = true;
      group.add(altar);

      const baseSeat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 0.9), bronzeMat);
      baseSeat.position.set(0, deckY + 1.12, -0.1);
      group.add(baseSeat);
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 0.85, 10), goldMat);
      torso.position.set(0, deckY + 1.72, -0.1);
      group.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), bronzeMat);
      head.position.set(0, deckY + 2.3, -0.1);
      group.add(head);

      // Twin White-Flower Vases flanking the statue
      const flwWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
      [-1.15, 1.15].forEach((vx) => {
        const flw = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), flwWhite);
        flw.position.set(vx, deckY + 1.45, -0.1);
        group.add(flw);
      });

      group.userData.totalHeight = deckY + peakH + 0.5;
      return group;
    }

    // 2. Flat ground zones / Plazas / Sports fields
    if (b.roofType === 'none') {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.32, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#e2e8f0' })
      );
      pad.position.y = 0.16;
      pad.receiveShadow = true;
      group.add(pad);

      // Open Steel-Frame Covered Parking Carports in front of Building 6 (ไม่ทึบ เป็นโครงจอดรถมีหลังคา 3 แถว!)
      if (b.id === 'b-plaza-east') {
        const colMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.4 });
        const stripeMat = new THREE.MeshLambertMaterial({ map: getRedWhiteStripeTexture(), side: THREE.DoubleSide });
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        [-5.6, 0, 5.6].forEach((tz) => {
          // Open steel columns along both sides (completely open underneath!)
          [-7.2, -2.4, 2.4, 7.2].forEach((cx) => {
            [-1.35, 1.35].forEach((cz) => {
              const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.7, 0.18), colMat);
              post.position.set(cx, 1.5, tz + cz);
              post.castShadow = true;
              group.add(post);
            });
          });
          // Overhead thin red-and-white striped carport roof (open underneath)
          const roof = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.16, 3.4), stripeMat);
          roof.position.set(0, 2.9, tz);
          roof.rotation.x = 0.06;
          roof.castShadow = true;
          group.add(roof);

          // Crisp white parking stall lines underneath
          for (let sx = -6; sx <= 6; sx += 3) {
            const stall = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 2.8), lineMat);
            stall.rotation.x = -Math.PI / 2;
            stall.position.set(sx, 0.34, tz);
            group.add(stall);
          }
        });
      }

      // Outdoor concrete sports courts markings (Northeast Sports Zone from Video 0032)
      if (b.id === 'b-ne-courts') {
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const addCourtBox = (ox, oz, cw, cd) => {
          const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.85, 24), lineMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(ox, 0.36, oz);
          group.add(ring);
          const border = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(cw, 0.05, cd)),
            new THREE.LineBasicMaterial({ color: 0xffffff })
          );
          border.position.set(ox, 0.36, oz);
          group.add(border);
        };
        addCourtBox(-8, 0, 11, 18);  // Basketball court
        addCourtBox(8, 0, 14, 18);   // Futsal/Volleyball court
      }

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = b.id === 'b-plaza-east' ? 3.5 : 1.5;
      return group;
    }

    // 3. Arched Dome (โดม 70 ปี / โดมเล็ก)
    if (b.roofType === 'dome') {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.5, d),
        new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' })
      );
      slab.position.y = 0.25;
      slab.receiveShadow = true;
      group.add(slab);

      // Indoor basketball court markings inside Dome 70 ปี
      if (b.id === 'b-dome70') {
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const courtRing = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.35, 24), lineMat);
        courtRing.rotation.x = -Math.PI / 2;
        courtRing.position.y = 0.54;
        group.add(courtRing);
        const halfLine = new THREE.Mesh(new THREE.PlaneGeometry(0.3, d * 0.72), lineMat);
        halfLine.rotation.x = -Math.PI / 2;
        halfLine.position.y = 0.54;
        group.add(halfLine);
      }

      const colH = floors * 3.4;
      const colMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const colCount = Math.max(4, Math.round(w / 5.5));
      for (let i = 0; i < colCount; i++) {
        const cx = -w / 2 + 1 + (i / (colCount - 1)) * (w - 2);
        [-d / 2 + 0.8, d / 2 - 0.8].forEach((cz) => {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, colH, 0.55), colMat);
          col.position.set(cx, colH / 2 + 0.4, cz);
          col.castShadow = true;
          group.add(col);
        });
      }

      const radius = d / 2 + 0.6;
      const archGeo = new THREE.CylinderGeometry(radius, radius, w + 1.0, 24, 1, false, 0, Math.PI);
      archGeo.rotateZ(Math.PI / 2);
      archGeo.scale(1, 0.44, 1);
      const domeTex = getDomeStripeTexture(b.roofColor);
      const archMesh = new THREE.Mesh(
        archGeo,
        new THREE.MeshLambertMaterial({ map: domeTex, side: THREE.DoubleSide })
      );
      archMesh.position.y = colH + 0.4;
      archMesh.castShadow = true;
      archMesh.receiveShadow = true;
      group.add(archMesh);

      // Optional red-and-white striped lean-to side awning (like Dome 70 ปี east side!)
      if (b.hasStripedAwning) {
        const leanAwning = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.96, 0.25, 4.2),
          new THREE.MeshLambertMaterial({ map: getRedWhiteStripeTexture() })
        );
        leanAwning.position.set(0, colH * 0.78, d / 2 + 1.9);
        leanAwning.rotation.x = THREE.MathUtils.degToRad(16);
        leanAwning.castShadow = true;
        group.add(leanAwning);
      }

      group.position.set(b.x, 0, b.z);
      group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      group.userData.totalHeight = colH + radius * 0.44 + 0.6;
      attachWallNameplate(group, b, w, d, colH + 0.4);
      return group;
    }

    // 4. Standard Architectural Building (Gable / Hip / Flat + Optional Solar Panels!)
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6),
      new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
    );
    plinth.position.y = 0.22;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Main body with optional Open Ground Floor (อาคารใต้ถุนโล่ง / ทึบ)
    const wallMatSide = new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' });
    const useOpenGround = Boolean(b.openGroundFloor) && floors >= 1.5;

    if (useOpenGround) {
      // Open ground floor (ใต้ถุนโล่ง): structural concrete columns on floor 1!
      const colMat = new THREE.MeshLambertMaterial({ color: b.color || '#f8fafc' });
      const colsX = Math.max(3, Math.round(w / 4.2) + 1);
      for (let i = 0; i < colsX; i++) {
        const cx = -w / 2 + 0.6 + (i / (colsX - 1)) * (w - 1.2);
        [-d / 2 + 0.6, d / 2 - 0.6].forEach((cz) => {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, floorHeight, 0.55), colMat);
          col.position.set(cx, 0.45 + floorHeight / 2, cz);
          col.castShadow = true;
          group.add(col);
        });
      }
      // Enclosed upper floors (floors - 1)
      const upperFloors = Math.max(0.5, floors - 1);
      const upperH = upperFloors * floorHeight;
      const facadeTex = createFacadeTexture(
        b.color || '#f8fafc', Math.max(1, Math.round(upperFloors)), w,
        b.windowColor || '#7dd3fc', b.showWindows !== false
      );
      const wallMatFront = new THREE.MeshLambertMaterial({ map: facadeTex });
      const upperBody = new THREE.Mesh(
        new THREE.BoxGeometry(w, upperH, d),
        [wallMatSide, wallMatSide, wallMatSide, wallMatSide, wallMatFront, wallMatFront]
      );
      upperBody.position.y = 0.45 + floorHeight + upperH / 2;
      upperBody.castShadow = true;
      upperBody.receiveShadow = true;
      group.add(upperBody);
    } else {
      const facadeTex = createFacadeTexture(
        b.color || '#f8fafc', Math.max(1, Math.round(floors)), w,
        b.windowColor || '#7dd3fc', b.showWindows !== false
      );
      const wallMatFront = new THREE.MeshLambertMaterial({ map: facadeTex });
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, totalH, d),
        [wallMatSide, wallMatSide, wallMatSide, wallMatSide, wallMatFront, wallMatFront]
      );
      body.position.y = 0.45 + totalH / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);
    }

    // Optional Front Entrance Canopy (กันสาดมุขหน้าทางเข้า)
    if (b.showCanopy) {
      const canopyW = Math.min(w * 0.4, 7);
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(canopyW, 0.35, 2.6),
        new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' })
      );
      canopy.position.set(0, Math.min(3.3, floorHeight), d / 2 + 1.2);
      canopy.castShadow = true;
      group.add(canopy);
    }

    const roofMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' });
    const roofY = 0.45 + totalH;
    let roofHeight = 0;

    if (b.roofType === 'gable') {
      roofHeight = Math.min(3.8, d * 0.3);
      const shape = new THREE.Shape();
      const hw = d / 2 + 0.8;
      shape.moveTo(-hw, 0);
      shape.lineTo(0, roofHeight);
      shape.lineTo(hw, 0);
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: w + 1.2, bevelEnabled: false });
      extrudeGeo.rotateY(Math.PI / 2);
      extrudeGeo.translate(-(w + 1.2) / 2, roofY, 0);
      const roof = new THREE.Mesh(extrudeGeo, roofMat);
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);
    } else if (b.roofType === 'hip') {
      roofHeight = Math.min(3.6, Math.min(w, d) * 0.28);
      const roofGeo = new THREE.ConeGeometry(Math.SQRT1_2, roofHeight, 4);
      roofGeo.rotateY(Math.PI / 4);
      roofGeo.scale(w + 1.4, 1, d + 1.4);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = roofY + roofHeight / 2;
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);
    } else {
      roofHeight = 0.8;
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.8, d + 0.4), roofMat);
      parapet.position.y = roofY + 0.4;
      parapet.castShadow = true;
      group.add(parapet);
    }

    // 3D Projecting Sunshade Tier Eaves on every floor (like the 4-story Red Roof Building!)
    if (b.hasTierEaves && floors >= 2) {
      const eaveMat = new THREE.MeshLambertMaterial({ color: b.roofColor || '#991b1b' });
      const wholeFloors = Math.floor(floors);
      for (let f = 1; f < wholeFloors; f++) {
        const ey = 0.45 + f * floorHeight + 0.15;
        [-1, 1].forEach((side) => {
          const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.25, 1.35), eaveMat);
          eave.position.set(0, ey, side * (d / 2 + 0.55));
          eave.rotation.x = side * THREE.MathUtils.degToRad(18);
          eave.castShadow = true;
          group.add(eave);
        });
      }
    }

    // 3D Red-and-White Striped Side Awning (like Solar Bldg West & Roadside Shelters!)
    if (b.hasStripedAwning) {
      const stripeMat = new THREE.MeshLambertMaterial({ map: getRedWhiteStripeTexture() });
      if (b.roofType === 'flat' && floors <= 1.2) {
        // Striped shelter roof
        const topStripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.3, d + 0.8), stripeMat);
        topStripe.position.y = roofY + 0.9;
        topStripe.castShadow = true;
        group.add(topStripe);
      } else {
        // Ground-floor cantilevered striped awning
        const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.22, 2.2), stripeMat);
        awning.position.set(0, 3.2, d / 2 + 0.95);
        awning.rotation.x = THREE.MathUtils.degToRad(18);
        awning.castShadow = true;
        group.add(awning);
      }
    }

    // 3D Solar Panel Arrays mounted on roof slopes (matching the 2 real solar buildings!)
    if (b.hasSolar) {
      const solarMat = new THREE.MeshStandardMaterial({
        map: getSolarPanelTexture(),
        roughness: 0.22,
        metalness: 0.4
      });
      const panelW = w * 0.78;
      const panelD = d * 0.34;
      const slopeAngle = Math.atan2(roofHeight, d / 2) * 0.75;

      [-1, 1].forEach((side) => {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.22, panelD), solarMat);
        panel.position.set(0, roofY + roofHeight * 0.52, side * (d * 0.23));
        panel.rotation.x = side * slopeAngle;
        panel.castShadow = true;
        group.add(panel);
      });
    }

    group.position.set(b.x, 0, b.z);
    group.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
    group.userData.totalHeight = roofY + roofHeight;

    // 3D Wall-Mounted Building Nameplate (ชื่ออาคารติดอยู่บนผนังอาคาร เช่น อาคาร 1)
    attachWallNameplate(group, b, w, d, roofY);

    return group;
  }

  function getWallSignText(b) {
    if (b.wallSign === '-') return '';
    if (b.wallSign && b.wallSign.trim()) return b.wallSign.trim();
    return (b.name || '').trim();
  }

  function attachWallNameplate(group, b, w, d, roofY) {
    const label = getWallSignText(b);
    if (!label) return;

    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = b.signBg || '#7f1d1d';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 118);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = label.length <= 14 ? 54 : (label.length <= 24 ? 42 : 34);
    ctx.font = `700 ${fontSize}px Prompt, Tahoma, sans-serif`;
    ctx.fillText(label, 256, 68, 472);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const sc = Number(b.signScale) || 1;
    const plateW = Math.min(w * 0.7, 8.2 * sc);
    const plateH = Math.min(2.4, plateW * 0.24);
    const py = Math.max(2.6, roofY - plateH * 0.65);

    // Mount on both long walls (+Z and -Z) so readable from either side
    [1, -1].forEach((side) => {
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(plateW, plateH), mat);
      plaque.position.set(0, py, side * (d / 2 + 0.08));
      if (side < 0) plaque.rotation.y = Math.PI;
      group.add(plaque);
    });

    // Also mount on the end wall (+X) facing the front/pond road when building is wide
    if (d >= 6) {
      const endW = Math.min(d * 0.72, 6.2);
      const endH = endW * 0.25;
      const endPlaque = new THREE.Mesh(new THREE.PlaneGeometry(endW, endH), mat);
      endPlaque.position.set(w / 2 + 0.08, py, 0);
      endPlaque.rotation.y = Math.PI / 2;
      group.add(endPlaque);
    }
  }

  function rebuildAllBuildings() {
    while (buildingsGroup.children.length > 0) {
      buildingsGroup.remove(buildingsGroup.children[0]);
    }
    buildingMeshes.clear();
    flagMeshes.length = 0;
    el.labelsLayer.innerHTML = '';
    labelElements.clear();

    campusData.buildings.forEach((b) => addBuildingToScene(b));
    buildStylizedGround();

    renderLayerManager();
    updateContextVisibility();
    updateSelectionVisual();
    renderDirectoryList();
  }

  function updateContextVisibility() {
    campusData.buildings.forEach((b) => {
      const mesh = buildingMeshes.get(b.id);
      if (!mesh) return;
      if (b.id === 'b-campus-boundary') {
        mesh.visible = showBoundaryOverlay;
        return;
      }
      const layerId = getItemLayerId(b);
      const layerObj = getLayerObj(layerId);
      const layerOn = layerObj ? layerObj.visible : (layerVisibility[layerId] !== false);
      mesh.visible = layerId === 'context' ? (showSiteContext && layerOn) : layerOn;
    });
  }

  function addBuildingToScene(b) {
    const mesh = createBuildingMesh(b);
    if (b.roofType !== 'zone' && b.roofType !== 'polygon') {
      applyTransformAndOpacity(mesh, b, mesh.userData.totalHeight || 4);
    }
    const layerId = getItemLayerId(b);
    const layerObj = getLayerObj(layerId);
    const layerOn = layerObj ? layerObj.visible : (layerVisibility[layerId] !== false);
    mesh.visible = b.id === 'b-campus-boundary'
      ? showBoundaryOverlay
      : (layerId === 'context' ? (showSiteContext && layerOn) : layerOn);
    buildingsGroup.add(mesh);
    buildingMeshes.set(b.id, mesh);

    const lbl = document.createElement('div');
    lbl.className = 'map-label';
    lbl.textContent = b.name;
    lbl.style.fontSize = `${el.custLabelSize ? el.custLabelSize.value : 9}px`;
    el.labelsLayer.appendChild(lbl);
    labelElements.set(b.id, lbl);
  }

  function rebuildSingleBuilding(id) {
    const b = campusData.buildings.find((item) => item.id === id);
    if (!b) return;

    const oldMesh = buildingMeshes.get(id);
    if (oldMesh) buildingsGroup.remove(oldMesh);

    const newMesh = createBuildingMesh(b);
    if (b.roofType !== 'zone' && b.roofType !== 'polygon') {
      applyTransformAndOpacity(newMesh, b, newMesh.userData.totalHeight || 4);
    }
    buildingsGroup.add(newMesh);
    buildingMeshes.set(id, newMesh);

    const lbl = labelElements.get(id);
    if (lbl) lbl.textContent = b.name;
    if (id === 'b-campus-boundary') buildStylizedGround();

    renderLayerManager();
    updateContextVisibility();
    updateSelectionVisual();
    renderDirectoryList();
  }

  function updateSelectionVisual() {
    labelElements.forEach((lbl, id) => {
      lbl.classList.toggle('selected', id === selectedId);
    });

    if (!selectedId || !buildingMeshes.has(selectedId)) {
      selectionBox.visible = false;
      if (rotationGizmo) rotationGizmo.visible = false;
      clearVertexHandles();
      return;
    }

    const b = campusData.buildings.find((item) => item.id === selectedId);
    const mesh = buildingMeshes.get(selectedId);
    if (!b || !mesh) {
      selectionBox.visible = false;
      if (rotationGizmo) rotationGizmo.visible = false;
      clearVertexHandles();
      return;
    }

    const h = mesh.userData.totalHeight || 4;
    const baseY = mesh.userData.baseY || 0;
    selectionBox.scale.set(b.width + 1.8, h + 1.0, b.depth + 1.8);
    selectionBox.position.set(b.x, baseY + (h + 1.0) / 2, b.z);
    selectionBox.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
    selectionBox.visible = true;

    // Position 360° Rotation Ring Gizmo in Editor Mode
    if (rotationGizmo) {
      if (appMode === 'edit') {
        const radius = Math.hypot(b.width / 2, b.depth / 2) + 4.5;
        rotRingMesh.scale.set(radius, radius, 1);
        rotArmMesh.scale.set(1, 1, radius);
        rotArmMesh.position.set(0, 0.25, radius / 2);
        rotHandleMesh.position.set(0, 1.4, radius);
        rotationGizmo.position.set(b.x, baseY + 0.2, b.z);
        rotationGizmo.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
        rotationGizmo.visible = true;
      } else {
        rotationGizmo.visible = false;
      }
    }

    updateVertexHandles();
  }

  // ============================================================================
  // 3D Polygon / School Boundary Corner Handles & Area Calculator
  // ============================================================================
  function computePolygonAreaSqm(points) {
    if (!Array.isArray(points) || points.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      const [x1, z1] = points[i];
      const [x2, z2] = points[(i + 1) % points.length];
      sum += x1 * z2 - x2 * z1;
    }
    return Math.abs(sum) / 2;
  }

  function formatThaiArea(sqm) {
    const rounded = Math.round(sqm);
    const totalWa = Math.round(sqm / 4);
    const rai = Math.floor(totalWa / 400);
    const ngan = Math.floor((totalWa % 400) / 100);
    const wa = totalWa % 100;
    return `${rounded.toLocaleString()} ตร.ม. (${rai} ไร่ ${ngan} งาน ${wa} ตร.วา)`;
  }

  function syncPolygonBounds(b) {
    if (!Array.isArray(b.points) || b.points.length < 3) return;
    const xs = b.points.map((p) => p[0]);
    const zs = b.points.map((p) => p[1]);
    b.width = Math.max(4, Math.round(Math.max(...xs) - Math.min(...xs)));
    b.depth = Math.max(4, Math.round(Math.max(...zs) - Math.min(...zs)));
    if (el.editWidth) el.editWidth.value = b.width;
    if (el.editDepth) el.editDepth.value = b.depth;
    if (el.boundaryAreaText) el.boundaryAreaText.textContent = formatThaiArea(computePolygonAreaSqm(b.points));
  }

  function clearVertexHandles() {
    if (!vertexHandlesGroup) return;
    while (vertexHandlesGroup.children.length > 0) {
      vertexHandlesGroup.remove(vertexHandlesGroup.children[0]);
    }
  }

  function updateVertexHandles() {
    clearVertexHandles();
    if (appMode !== 'edit' || !selectedId) return;
    const b = campusData.buildings.find((item) => item.id === selectedId);
    if (!b || b.roofType !== 'polygon' || !Array.isArray(b.points)) return;

    const rad = THREE.MathUtils.degToRad(b.rotation || 0);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const baseY = (Number(b.elevation) || 0) + (Number(b.layerOrder) || 0) * 0.08;

    const sphereMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.2
    });
    const pinMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    b.points.forEach(([px, pz], idx) => {
      // Transform local (px, pz) -> world (wx, wz) matching Three.js rotation.y
      const wx = b.x + px * cos + pz * sin;
      const wz = b.z - px * sin + pz * cos;

      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.4, 8), pinMat);
      pin.position.set(wx, baseY + 1.2, wz);
      vertexHandlesGroup.add(pin);

      const handle = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 16), sphereMat);
      handle.position.set(wx, baseY + 2.5, wz);
      handle.userData.vertexIdx = idx;
      vertexHandlesGroup.add(handle);
    });
  }

  function hitVertexHandle(event) {
    if (!vertexHandlesGroup || vertexHandlesGroup.children.length === 0) return -1;
    getPointerNDC(event);
    raycaster.setFromCamera(pointer, camera);
    const spheres = vertexHandlesGroup.children.filter((c) => c.userData.vertexIdx !== undefined);
    const hits = raycaster.intersectObjects(spheres, false);
    if (hits.length === 0) return -1;
    return hits[0].object.userData.vertexIdx;
  }

  // ============================================================================
  // Floating Labels & Animation Loop
  // ============================================================================
  const projVec = new THREE.Vector3();

  function updateFloatingLabels() {
    if (!showLabels || appMode === 'realmap') {
      el.labelsLayer.style.display = 'none';
      return;
    }
    el.labelsLayer.style.display = 'block';

    const w = el.canvasContainer.clientWidth;
    const h = el.canvasContainer.clientHeight;

    campusData.buildings.forEach((b) => {
      const lbl = labelElements.get(b.id);
      const mesh = buildingMeshes.get(b.id);
      if (!lbl || !mesh) return;

      // Keep 3D view uncluttered: only show labels for main buildings/landmarks (or selected prop/context)
      if ((b.category === 'prop' || b.category === 'context') && b.id !== selectedId) {
        lbl.style.display = 'none';
        return;
      }
      if (!mesh.visible) {
        lbl.style.display = 'none';
        return;
      }

      projVec.set(b.x, (mesh.userData.totalHeight || 4) + 2.2, b.z);
      projVec.project(camera);

      if (projVec.z > 1) {
        lbl.style.display = 'none';
        return;
      }

      const sx = (projVec.x * 0.5 + 0.5) * w;
      const sy = (-projVec.y * 0.5 + 0.5) * h;

      if (sx < -60 || sx > w + 60 || sy < -30 || sy > h + 30) {
        lbl.style.display = 'none';
      } else {
        lbl.style.display = 'block';
        lbl.style.left = `${sx}px`;
        lbl.style.top = `${sy}px`;
      }
    });
  }

  function animateCameraTo(pos, target, duration = 650) {
    camAnim = {
      startTime: performance.now(),
      duration,
      startPos: camera.position.clone(),
      endPos: pos.clone(),
      startTarget: controls.target.clone(),
      endTarget: target.clone()
    };
  }

  function focusOnBuilding(id) {
    const b = campusData.buildings.find((item) => item.id === id);
    if (!b) return;
    const dist = Math.max(b.width, b.depth) * 1.15 + 22;
    animateCameraTo(
      new THREE.Vector3(b.x + dist * 0.55, dist * 0.7, b.z + dist * 0.75),
      new THREE.Vector3(b.x, 2, b.z)
    );
  }

  function animate(now = 0) {
    requestAnimationFrame(animate);

    // Street View W/A/S/D or Arrow Key Walking
    if (isStreetView && svKeys.size > 0) {
      const speed = 0.65;
      const fwdX = Math.sin(svYaw), fwdZ = Math.cos(svYaw);
      const rightX = Math.cos(svYaw), rightZ = -Math.sin(svYaw);
      if (svKeys.has('w') || svKeys.has('arrowup')) { camera.position.x += fwdX * speed; camera.position.z += fwdZ * speed; }
      if (svKeys.has('s') || svKeys.has('arrowdown')) { camera.position.x -= fwdX * speed; camera.position.z -= fwdZ * speed; }
      if (svKeys.has('d') || svKeys.has('arrowright')) { camera.position.x -= rightX * speed; camera.position.z -= rightZ * speed; }
      if (svKeys.has('a') || svKeys.has('arrowleft')) { camera.position.x += rightX * speed; camera.position.z += rightZ * speed; }
      updateStreetViewLook();
    }

    if (camAnim) {
      const t = Math.min(1, (now - camAnim.startTime) / camAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
      controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
      if (t >= 1) camAnim = null;
    }

    if (flagMeshes.length > 0) {
      const time = now * 0.004;
      flagMeshes.forEach((fm) => {
        const posAttr = fm.geometry.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const factor = (vx + 1.75) / 3.5;
          posAttr.setZ(i, Math.sin(vx * 2.2 - time) * 0.22 * factor);
        }
        posAttr.needsUpdate = true;
      });
    }

    // Subtle animated pulse on Traffic Flow Arrows when in Traffic Mode
    if (appMode === 'traffic' && trafficAnimatedArrows.length > 0) {
      const t = now * 0.005;
      trafficAnimatedArrows.forEach((arrow, idx) => {
        arrow.position.y = 0.85 + Math.sin(t + idx * 0.6) * 0.28;
      });
    }

    if (!isStreetView) controls.update();
    renderer.render(scene, camera);
    updateFloatingLabels();
  }

  function updateStreetViewLook() {
    const lookX = camera.position.x + Math.sin(svYaw) * Math.cos(svPitch) * 20;
    const lookY = camera.position.y + Math.sin(svPitch) * 20;
    const lookZ = camera.position.z + Math.cos(svYaw) * Math.cos(svPitch) * 20;
    camera.lookAt(lookX, lookY, lookZ);
    controls.target.set(lookX, Math.max(0, lookY), lookZ);
  }

  function enterStreetView(startX = -18, startZ = -34) {
    isStreetView = true;
    camAnim = null;
    controls.enabled = false;
    camera.position.set(startX, 3.8, startZ);
    svYaw = 0; // Look South (+Z) straight down the main entrance boulevard into the school
    svPitch = -0.04;
    updateStreetViewLook();
    const btn = document.getElementById('btn-street-view');
    if (btn) btn.classList.add('active');
    el.controlsHint.textContent = '🚶 โหมดสตรีทวิว: คลิกซ้ายค้างลากเพื่อหันมองรอบตัว 360° • เลื่อนลูกกลิ้ง/W-A-S-D เพื่อเดิน • ดับเบิลคลิกพื้นเพื่อวาร์ป • กด Esc เพื่อออก';
    showToast('🚶 เข้าสู่โหมดสตรีทวิวแล้ว (ลากเมาส์หันมอง 360° • ลูกกลิ้ง/WASD เดินชม)');
  }

  function exitStreetView() {
    if (!isStreetView) return;
    isStreetView = false;
    svDragging = false;
    svKeys.clear();
    controls.enabled = true;
    const btn = document.getElementById('btn-street-view');
    if (btn) btn.classList.remove('active');
    el.controlsHint.textContent = '🖱️ ลากซ้าย: หมุนมุมมอง • ลากขวา: เลื่อนผัง • ดับเบิลคลิก: ตั้งจุดศูนย์กลางซูม • กด 🚶 สตรีทวิว เพื่อเดินชม';
    animateCameraTo(new THREE.Vector3(45, 92, 118), new THREE.Vector3(-5, 0, -4));
  }

  function onResize() {
    if (!renderer || !camera) return;
    const w = el.canvasContainer.clientWidth;
    const h = el.canvasContainer.clientHeight;
    if (w === 0 || h === 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  // ============================================================================
  // Raycasting, Picking, Placing & Dragging (Editor Mode)
  // ============================================================================
  function getPointerNDC(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function hitBuilding(event) {
    getPointerNDC(event);
    raycaster.setFromCamera(pointer, camera);
    const visibleTargets = buildingsGroup.children.filter((c) => {
      if (!c.visible) return false;
      if (appMode === 'edit') {
        const b = campusData.buildings.find((item) => item.id === c.userData.buildingId);
        if (b && isItemLocked(b)) return false;
      }
      return true;
    });
    const hits = raycaster.intersectObjects(visibleTargets, true);
    if (hits.length === 0) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.buildingId) {
      obj = obj.parent;
    }
    return obj ? obj.userData.buildingId : null;
  }

  function hitGroundPoint(event) {
    getPointerNDC(event);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
      return dragIntersect.clone();
    }
    return null;
  }

  function snapVal(v) {
    return el.chkSnapGrid.checked ? Math.round(v / 2) * 2 : Math.round(v);
  }

  function hitRotateHandle(event) {
    if (!rotationGizmo || !rotationGizmo.visible) return false;
    getPointerNDC(event);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(rotHandleMesh, false);
    return hits.length > 0;
  }

  function normalizeDeg(deg) {
    let d = Math.round(deg) % 360;
    if (d < 0) d += 360;
    return d;
  }

  function setSelectedRotation(deg, save = false) {
    if (!selectedId) return;
    const b = campusData.buildings.find((item) => item.id === selectedId);
    const mesh = buildingMeshes.get(selectedId);
    if (!b || !mesh) return;
    b.rotation = normalizeDeg(deg);
    mesh.rotation.y = THREE.MathUtils.degToRad(b.rotation);
    el.editRot.value = b.rotation;
    el.editRotSlider.value = b.rotation;
    updateSelectionVisual();
    if (save) {
      saveCampusData(false);
      pushHistory();
    }
  }

  function setupPointerEvents() {
    const dom = renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      pointerDownPos = { x: e.clientX, y: e.clientY };

      // Street View left-click hold & drag to look around 360°!
      if (isStreetView) {
        svDragging = true;
        svLastPtr = { x: e.clientX, y: e.clientY };
        return;
      }

      if (appMode === 'edit' && isDrawingPolygon) {
        const pt = hitGroundPoint(e);
        if (pt) addPolygonPoint(snapVal(pt.x), snapVal(pt.z));
        return;
      }

      if (appMode === 'edit' && placingTemplateKey) {
        const pt = hitGroundPoint(e);
        if (pt) {
          placeNewBuilding(placingTemplateKey, snapVal(pt.x), snapVal(pt.z));
        }
        return;
      }

      // Check 3D Polygon Corner Vertex Handles first in Editor Mode!
      if (appMode === 'edit' && selectedId) {
        const vIdx = hitVertexHandle(e);
        if (vIdx !== -1) {
          isDraggingVertex = true;
          draggedVertexIdx = vIdx;
          controls.enabled = false;
          el.canvasContainer.classList.add('dragging-item');
          return;
        }
      }

      // Check 360° Rotation Handle Sphere next in Editor Mode!
      if (appMode === 'edit' && selectedId && hitRotateHandle(e)) {
        isRotatingBuilding = true;
        controls.enabled = false;
        el.canvasContainer.classList.add('dragging-item');
        return;
      }

      if (appMode === 'edit') {
        const bId = hitBuilding(e);
        if (bId) {
          const b = campusData.buildings.find((item) => item.id === bId);
          const pt = hitGroundPoint(e);
          if (b && pt) {
            selectBuilding(bId, false);
            isDraggingBuilding = true;
            draggedBuildingId = bId;
            dragOffset.set(b.x - pt.x, 0, b.z - pt.z);
            controls.enabled = false;
            el.canvasContainer.classList.add('dragging-item');
          }
        }
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (isStreetView && svDragging) {
        const dx = e.clientX - svLastPtr.x;
        const dy = e.clientY - svLastPtr.y;
        svLastPtr = { x: e.clientX, y: e.clientY };
        svYaw += dx * 0.005;
        svPitch = Math.max(-1.1, Math.min(1.1, svPitch + dy * 0.004));
        updateStreetViewLook();
        return;
      }

      if (appMode === 'edit' && placingTemplateKey && ghostMesh) {
        const pt = hitGroundPoint(e);
        if (pt) {
          ghostMesh.position.set(snapVal(pt.x), ghostMesh.userData.halfH, snapVal(pt.z));
          ghostMesh.visible = true;
        }
        return;
      }

      // Dragging a 3D Polygon / Boundary Corner Vertex
      if (isDraggingVertex && draggedVertexIdx !== -1 && selectedId) {
        const pt = hitGroundPoint(e);
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (pt && b && Array.isArray(b.points) && b.points[draggedVertexIdx]) {
          const wx = snapVal(pt.x);
          const wz = snapVal(pt.z);
          const dx = wx - b.x;
          const dz = wz - b.z;
          const rad = THREE.MathUtils.degToRad(b.rotation || 0);
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          // Inverse rotation.y from world delta to local (lx, lz)
          const lx = Math.round(dx * cos - dz * sin);
          const lz = Math.round(dx * sin + dz * cos);
          b.points[draggedVertexIdx] = [lx, lz];
          syncPolygonBounds(b);
          rebuildSingleBuilding(b.id);
        }
        return;
      }

      // Rotating selected building 360° around its center
      if (isRotatingBuilding && selectedId) {
        const pt = hitGroundPoint(e);
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (pt && b) {
          const rad = Math.atan2(pt.x - b.x, pt.z - b.z);
          let deg = THREE.MathUtils.radToDeg(rad);
          if (el.chkSnapGrid.checked) deg = Math.round(deg / 5) * 5;
          setSelectedRotation(deg, false);
        }
        return;
      }

      if (isDraggingBuilding && draggedBuildingId) {
        const pt = hitGroundPoint(e);
        const b = campusData.buildings.find((item) => item.id === draggedBuildingId);
        const mesh = buildingMeshes.get(draggedBuildingId);
        if (pt && b && mesh) {
          b.x = snapVal(pt.x + dragOffset.x);
          b.z = snapVal(pt.z + dragOffset.z);
          mesh.position.set(b.x, mesh.userData.baseY || 0, b.z);
          updateSelectionVisual();
          el.editX.value = b.x;
          el.editZ.value = b.z;
        }
      }
    });

    dom.addEventListener('pointerup', (e) => {
      if (isStreetView) {
        svDragging = false;
        return;
      }

      if (isDraggingVertex) {
        isDraggingVertex = false;
        draggedVertexIdx = -1;
        controls.enabled = true;
        el.canvasContainer.classList.remove('dragging-item');
        saveCampusData(false);
        pushHistory();
        return;
      }

      if (isRotatingBuilding) {
        isRotatingBuilding = false;
        controls.enabled = true;
        el.canvasContainer.classList.remove('dragging-item');
        saveCampusData(false);
        pushHistory();
        return;
      }

      if (isDraggingBuilding) {
        isDraggingBuilding = false;
        draggedBuildingId = null;
        controls.enabled = true;
        el.canvasContainer.classList.remove('dragging-item');
        saveCampusData(false);
        pushHistory();
        return;
      }

      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist < 6 && !placingTemplateKey) {
        const bId = hitBuilding(e);
        if (bId) selectBuilding(bId, false);
        else deselectBuilding();
      }
    });

    // Street View mouse-wheel forward/backward movement
    dom.addEventListener('wheel', (e) => {
      if (!isStreetView) return;
      e.preventDefault();
      const step = e.deltaY < 0 ? 3.5 : -3.5;
      camera.position.x += Math.sin(svYaw) * step;
      camera.position.z += Math.cos(svYaw) * step;
      updateStreetViewLook();
    }, { passive: false });

    // Double-Click on 3D canvas: re-center zoom pivot (Orbit Mode) OR glide to spot (Street View)!
    dom.addEventListener('dblclick', (e) => {
      if (appMode === 'edit' && (isDrawingPolygon || placingTemplateKey)) return;
      const pt = hitGroundPoint(e);
      if (!pt) return;
      if (isStreetView) {
        camera.position.set(pt.x, 3.8, pt.z);
        updateStreetViewLook();
        showToast('🚶 ย้ายจุดยืนสตรีทวิวแล้ว');
      } else {
        const offset = camera.position.clone().sub(controls.target);
        const clampedLen = Math.max(22, Math.min(offset.length() * 0.72, 160));
        offset.setLength(clampedLen);
        const newTarget = new THREE.Vector3(pt.x, 0, pt.z);
        animateCameraTo(newTarget.clone().add(offset), newTarget, 550);
        showToast('🎯 ปรับจุดศูนย์กลางซูมแล้ว');
      }
    });
  }

  // ============================================================================
  // Selection, Directory & Inspector Logic
  // ============================================================================
  function renderDirectoryList() {
    const q = currentSearchQuery.trim().toLowerCase();
    const filtered = campusData.buildings.filter((b) => {
      if (currentCategoryFilter === 'all' && !q) {
        if (b.category === 'prop' || b.category === 'context') return false;
      }
      const catOk = currentCategoryFilter === 'all' || b.category === currentCategoryFilter;
      if (!catOk) return false;
      if (!q) return true;
      const haystack = `${b.name} ${b.subtitle} ${b.description} ${(b.rooms || []).join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });

    el.buildingCount.textContent = filtered.length;
    el.buildingList.innerHTML = '';

    filtered.forEach((b) => {
      const card = document.createElement('div');
      card.className = `building-card${b.id === selectedId ? ' selected' : ''}`;
      card.innerHTML = `
        <span class="building-dot" style="background:${b.roofType === 'none' || b.roofType === 'pond' ? b.color : b.roofColor}"></span>
        <div class="building-card-info">
          <h4>${escapeHtml(b.name)}</h4>
          <p>${escapeHtml(b.subtitle || CATEGORY_LABELS[b.category] || '')}</p>
        </div>
      `;
      card.addEventListener('click', () => selectBuilding(b.id, true));
      el.buildingList.appendChild(card);
    });

    renderEditorObjectList();
  }

  function renderEditorObjectList() {
    if (!el.editorObjList) return;
    const q = (el.editorObjSearch?.value || '').trim().toLowerCase();
    const cat = el.editorObjFilter?.value || 'all';
    const items = campusData.buildings.filter((b) => {
      if (cat !== 'all' && b.category !== cat) return false;
      if (!q) return true;
      return `${b.name} ${b.subtitle || ''} ${b.roofType || ''}`.toLowerCase().includes(q);
    });

    el.editorObjList.innerHTML = '';
    items.forEach((b) => {
      const card = document.createElement('div');
      card.className = `building-card${b.id === selectedId ? ' selected' : ''}`;
      card.innerHTML = `
        <span class="building-dot" style="background:${b.roofColor || b.color}"></span>
        <div class="building-card-info">
          <h4>${escapeHtml(b.name)}</h4>
          <p>${escapeHtml(CATEGORY_LABELS[b.category] || b.category)} • (${b.x}, ${b.z})</p>
        </div>
      `;
      card.addEventListener('click', () => selectBuilding(b.id, true));
      el.editorObjList.appendChild(card);
    });
  }

  function selectBuilding(id, shouldFocus = false) {
    selectedId = id;
    const b = campusData.buildings.find((item) => item.id === id);
    if (!b) return;

    if (appMode === 'exam') {
      populateExamAdminEditor(b);
      updateSelectionVisual();
      renderExamSidebar();
      if (shouldFocus) focusOnBuilding(id);
      return;
    }

    el.inspector.classList.remove('hidden');
    populateInspector(b);
    updateSelectionVisual();
    renderDirectoryList();

    if (shouldFocus) focusOnBuilding(id);
  }

  function deselectBuilding() {
    selectedId = null;
    el.inspector.classList.add('hidden');
    updateSelectionVisual();
    renderDirectoryList();
  }

  function populateInspector(b) {
    if (appMode === 'edit') {
      el.inspectorTitle.textContent = 'แก้ไขข้อมูลอาคาร';
      el.inspectorView.classList.add('hidden');
      el.inspectorEdit.classList.remove('hidden');

      el.editName.value = b.name || '';
      if (el.editWallSign) el.editWallSign.value = b.wallSign || '';
      el.editSubtitle.value = b.subtitle || '';
      el.editCategory.value = b.category || 'academic';
      el.editRoofType.value = b.roofType || 'gable';
      if (el.editOpenGround) el.editOpenGround.checked = Boolean(b.openGroundFloor);
      el.editSolar.checked = Boolean(b.hasSolar);
      el.editTierEaves.checked = Boolean(b.hasTierEaves);
      el.editStripedAwning.checked = Boolean(b.hasStripedAwning);
      if (el.editFloorHeight) el.editFloorHeight.value = Number(b.floorHeight) || 3.4;
      if (el.editWindowColor) el.editWindowColor.value = b.windowColor || '#7dd3fc';
      if (el.editSignBg) el.editSignBg.value = b.signBg || '#7f1d1d';
      if (el.editSignScale) el.editSignScale.value = String(b.signScale || 1);
      if (el.editShowWindows) el.editShowWindows.checked = b.showWindows !== false;
      if (el.editShowCanopy) el.editShowCanopy.checked = Boolean(b.showCanopy);
      el.editWidth.value = b.width;
      el.editDepth.value = b.depth;
      el.editFloors.value = b.floors;
      el.editX.value = b.x;
      el.editZ.value = b.z;
      const normRot = normalizeDeg(b.rotation || 0);
      el.editRot.value = normRot;
      el.editRotSlider.value = normRot;
      el.editColor.value = b.color || '#f8fafc';
      el.editRoofColor.value = b.roofColor || '#991b1b';
      if (el.editLayer) el.editLayer.value = getItemLayerId(b);
      if (el.editLayerOrder) el.editLayerOrder.value = Number(b.layerOrder) || 0;
      if (el.editElevation) el.editElevation.value = Number(b.elevation) || 0;
      const opPct = Math.round((b.opacity !== undefined ? Number(b.opacity) : 1) * 100);
      if (el.editOpacity) el.editOpacity.value = opPct;
      if (el.editOpacityVal) el.editOpacityVal.textContent = `${opPct}%`;
      if (el.imageElemOptions) {
        el.imageElemOptions.classList.toggle('hidden', b.roofType !== 'image');
        if (el.editImageMode) el.editImageMode.value = b.imageMode || 'standing';
      }
      if (el.signBoardOptions) {
        el.signBoardOptions.classList.toggle('hidden', b.roofType !== 'schoolsign');
        el.editSignText1.value = b.signText1 || 'โรงเรียนพิมายวิทยา';
        el.editSignText2.value = b.signText2 || 'Phimai wittaya School';
      }
      if (el.boundaryResizerBox) {
        const isPoly = b.roofType === 'polygon' && Array.isArray(b.points);
        el.boundaryResizerBox.classList.toggle('hidden', !isPoly);
        if (isPoly && el.boundaryAreaText) {
          el.boundaryAreaText.textContent = formatThaiArea(computePolygonAreaSqm(b.points));
        }
      }
      el.editDesc.value = b.description || '';
      el.editRooms.value = (b.rooms || []).join(', ');
    } else {
      el.inspectorTitle.textContent = 'รายละเอียดสถานที่';
      el.inspectorEdit.classList.add('hidden');
      el.inspectorView.classList.remove('hidden');

      el.viewCategory.textContent = CATEGORY_LABELS[b.category] || b.category;
      el.viewFloors.textContent =
        b.roofType === 'pond' ? 'แหล่งน้ำ' :
        b.roofType === 'none' ? 'พื้นที่กลางแจ้ง' :
        `${b.floors} ชั้น` + (b.hasSolar ? ' • ☀️ โซลาร์เซลล์' : '');
      el.viewName.textContent = b.name;
      el.viewSubtitle.textContent = b.subtitle || '';
      el.viewDesc.textContent = b.description || '-';
      el.viewSize.textContent = `${b.width} × ${b.depth} ม.`;
      el.viewPos.textContent = `X: ${b.x}, Z: ${b.z}`;

      el.viewRooms.innerHTML = '';
      (b.rooms || []).forEach((r) => {
        const li = document.createElement('li');
        li.textContent = r;
        el.viewRooms.appendChild(li);
      });
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // ============================================================================
  // Editor Actions (Place, Edit, Duplicate, Delete, Blueprint Overlay, JSON)
  // ============================================================================
  function startPlacingTemplate(key) {
    placingTemplateKey = key;
    document.querySelectorAll('.template-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.template === key);
    });
    el.placementHint.classList.remove('hidden');
    el.canvasContainer.classList.add('placing');

    if (ghostMesh) scene.remove(ghostMesh);
    const tpl = BUILDING_TEMPLATES[key];
    const h = (tpl.roofType === 'none' || tpl.roofType === 'pond') ? 0.6 : tpl.floors * 3.4;
    ghostMesh = new THREE.Mesh(
      new THREE.BoxGeometry(tpl.width, h, tpl.depth),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, opacity: 0.45, transparent: true })
    );
    ghostMesh.rotation.y = THREE.MathUtils.degToRad(tpl.rotation || 0);
    ghostMesh.userData.halfH = h / 2;
    ghostMesh.visible = false;
    scene.add(ghostMesh);
  }

  function cancelPlacingTemplate() {
    placingTemplateKey = null;
    document.querySelectorAll('.template-btn').forEach((btn) => btn.classList.remove('active'));
    el.placementHint.classList.add('hidden');
    el.canvasContainer.classList.remove('placing');
    if (ghostMesh) {
      scene.remove(ghostMesh);
      ghostMesh = null;
    }
  }

  function placeNewBuilding(templateKey, x, z) {
    const tpl = BUILDING_TEMPLATES[templateKey];
    if (!tpl) return;
    const newB = {
      ...JSON.parse(JSON.stringify(tpl)),
      id: 'b-' + Date.now(),
      x,
      z
    };
    if (templateKey === 'image' && pendingImageUpload) {
      newB.imageData = pendingImageUpload.dataUrl;
      newB.name = pendingImageUpload.name || 'ชิ้นงานรูปภาพ 3D';
      const baseW = 12;
      newB.width = baseW;
      newB.depth = Math.max(4, Math.round(baseW / pendingImageUpload.aspect));
      newB.floors = Number(Math.max(1, Math.min(5, (baseW / pendingImageUpload.aspect) / 3.0)).toFixed(1));
      pendingImageUpload = null;
    }
    campusData.buildings.push(newB);
    addBuildingToScene(newB);
    cancelPlacingTemplate();
    selectBuilding(newB.id, false);
    saveCampusData(false);
    pushHistory();
    showToast(`➕ เพิ่ม "${newB.name}" เรียบร้อยแล้ว`);
  }

  // ============================================================================
  // Freeform Polygon Zone Drawing (วาดพื้นที่หลายเหลี่ยมอิสระ)
  // ============================================================================
  function startDrawingPolygon() {
    cancelPlacingTemplate();
    isDrawingPolygon = true;
    polygonPoints = [];
    clearPolygonPreview();
    el.polyPtCount.textContent = '0';
    el.polygonHint.classList.remove('hidden');
    el.btnDrawPolygon.classList.add('active');
    el.canvasContainer.classList.add('placing');
    showToast('✏️ คลิกจุดมุมบนพื้น 3D อย่างน้อย 3 จุด แล้วกด "เสร็จสิ้น"');
  }

  function clearPolygonPreview() {
    if (!polygonPreviewGroup) return;
    while (polygonPreviewGroup.children.length > 0) {
      polygonPreviewGroup.remove(polygonPreviewGroup.children[0]);
    }
  }

  function addPolygonPoint(x, z) {
    polygonPoints.push([x, z]);
    el.polyPtCount.textContent = polygonPoints.length;
    clearPolygonPreview();

    // Draw vertex markers
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    polygonPoints.forEach(([px, pz]) => {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 12), dotMat);
      dot.position.set(px, 0.7, pz);
      polygonPreviewGroup.add(dot);
    });

    // Draw connecting outline
    if (polygonPoints.length >= 2) {
      const pts3 = polygonPoints.map(([px, pz]) => new THREE.Vector3(px, 0.65, pz));
      if (polygonPoints.length >= 3) pts3.push(pts3[0].clone());
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts3);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x16a34a }));
      polygonPreviewGroup.add(line);
    }
  }

  function cancelDrawingPolygon() {
    isDrawingPolygon = false;
    polygonPoints = [];
    clearPolygonPreview();
    el.polygonHint.classList.add('hidden');
    el.btnDrawPolygon.classList.remove('active');
    el.canvasContainer.classList.remove('placing');
  }

  function finishDrawingPolygon() {
    if (polygonPoints.length < 3) {
      showToast('⚠️ กรุณาคลิกอย่างน้อย 3 จุดเพื่อสร้างพื้นที่');
      return;
    }
    const xs = polygonPoints.map((p) => p[0]);
    const zs = polygonPoints.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const cx = Math.round((minX + maxX) / 2);
    const cz = Math.round((minZ + maxZ) / 2);
    const relPoints = polygonPoints.map(([px, pz]) => [px - cx, pz - cz]);

    const newPoly = {
      id: 'zone-' + Date.now(),
      name: 'พื้นที่วาดใหม่ (โซนอิสระ)',
      subtitle: 'พื้นที่เพิ่มเติม • ปรับเลเยอร์และทับซ้อนได้',
      category: 'zone',
      layer: 'zone',
      layerOrder: 2,
      elevation: 0,
      opacity: 0.65,
      x: cx,
      z: cz,
      width: Math.max(4, Math.round(maxX - minX)),
      depth: Math.max(4, Math.round(maxZ - minZ)),
      floors: 1,
      rotation: 0,
      roofType: 'polygon',
      points: relPoints,
      color: '#3b82f6',
      roofColor: '#1d4ed8',
      description: 'พื้นที่หลายเหลี่ยมที่วาดขึ้นเอง สามารถย้าย หมุน 360° เปลี่ยนสี ความโปร่งแสง เลเยอร์ และลำดับการทับซ้อนได้',
      rooms: ['พื้นที่เพิ่มเติม']
    };

    campusData.buildings.push(newPoly);
    addBuildingToScene(newPoly);
    cancelDrawingPolygon();
    renderLayerManager();
    selectBuilding(newPoly.id, false);
    saveCampusData(false);
    pushHistory();
    showToast('✅ สร้างพื้นที่อิสระใหม่เรียบร้อยแล้ว');
  }

  function applyInspectorEdits() {
    if (!selectedId) return;
    const b = campusData.buildings.find((item) => item.id === selectedId);
    if (!b) return;

    const prevName = b.name;
    const prevWallSign = b.wallSign || '';
    b.name = el.editName.value.trim() || 'อาคารไม่มีชื่อ';
    if (el.editWallSign) {
      const nextWallSign = el.editWallSign.value.trim();
      if (b.name !== prevName && nextWallSign !== '-' && nextWallSign === prevWallSign) {
        b.wallSign = '';
        el.editWallSign.value = '';
      } else {
        b.wallSign = nextWallSign;
      }
    }
    b.subtitle = el.editSubtitle.value.trim();
    b.category = el.editCategory.value;
    b.roofType = el.editRoofType.value;
    b.openGroundFloor = Boolean(el.editOpenGround && el.editOpenGround.checked);
    b.hasSolar = el.editSolar.checked;
    b.hasTierEaves = el.editTierEaves.checked;
    b.hasStripedAwning = el.editStripedAwning.checked;
    if (el.editFloorHeight) b.floorHeight = Math.max(2.2, Math.min(6.0, Number(el.editFloorHeight.value) || 3.4));
    if (el.editWindowColor) b.windowColor = el.editWindowColor.value;
    if (el.editSignBg) b.signBg = el.editSignBg.value;
    if (el.editSignScale) b.signScale = Number(el.editSignScale.value) || 1;
    if (el.editShowWindows) b.showWindows = el.editShowWindows.checked;
    if (el.editShowCanopy) b.showCanopy = el.editShowCanopy.checked;
    b.width = Math.max(1, Number(el.editWidth.value) || 4);
    b.depth = Math.max(1, Number(el.editDepth.value) || 4);
    b.floors = Math.max(0.5, Math.min(8, Number(el.editFloors.value) || 1));
    b.x = Number(el.editX.value) || 0;
    b.z = Number(el.editZ.value) || 0;
    b.rotation = normalizeDeg(Number(el.editRot.value) || 0);
    el.editRotSlider.value = b.rotation;
    b.color = el.editColor.value;
    b.roofColor = el.editRoofColor.value;
    if (el.editLayer && el.editLayer.value) b.layer = el.editLayer.value;
    if (el.editLayerOrder) b.layerOrder = Math.max(0, Math.min(20, Number(el.editLayerOrder.value) || 0));
    if (el.editElevation) b.elevation = Math.max(0, Math.min(30, Number(el.editElevation.value) || 0));
    if (el.editOpacity) {
      const opPct = Math.max(15, Math.min(100, Number(el.editOpacity.value) || 100));
      b.opacity = opPct / 100;
      if (el.editOpacityVal) el.editOpacityVal.textContent = `${opPct}%`;
    }
    if (el.editImageMode && b.roofType === 'image') {
      b.imageMode = el.editImageMode.value;
    }
    if (el.editSignText1) {
      b.signText1 = el.editSignText1.value;
      b.signText2 = el.editSignText2.value;
      el.signBoardOptions.classList.toggle('hidden', b.roofType !== 'schoolsign');
    }
    if (el.imageElemOptions) {
      el.imageElemOptions.classList.toggle('hidden', b.roofType !== 'image');
    }
    b.description = el.editDesc.value.trim();
    b.rooms = el.editRooms.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    rebuildSingleBuilding(b.id);
    saveCampusData(false);
    scheduleHistoryPush();
  }

  function duplicateSelectedBuilding() {
    if (!selectedId) return;
    const orig = campusData.buildings.find((item) => item.id === selectedId);
    if (!orig) return;
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = 'b-' + Date.now();
    copy.name = orig.name + ' (สำเนา)';
    copy.x = orig.x + 8;
    copy.z = orig.z + 8;
    campusData.buildings.push(copy);
    addBuildingToScene(copy);
    selectBuilding(copy.id, false);
    saveCampusData(false);
    pushHistory();
    showToast('📋 ทำสำเนาอาคารเรียบร้อยแล้ว');
  }

  function deleteSelectedBuilding() {
    if (!selectedId) return;
    const idx = campusData.buildings.findIndex((item) => item.id === selectedId);
    if (idx === -1) return;
    const name = campusData.buildings[idx].name;
    if (!confirm(`ต้องการลบ "${name}" ออกจากผังใช่หรือไม่?`)) return;

    campusData.buildings.splice(idx, 1);
    const mesh = buildingMeshes.get(selectedId);
    if (mesh) buildingsGroup.remove(mesh);
    buildingMeshes.delete(selectedId);

    const lbl = labelElements.get(selectedId);
    if (lbl) lbl.remove();
    labelElements.delete(selectedId);

    deselectBuilding();
    saveCampusData(false);
    pushHistory();
    showToast(`🗑️ ลบ "${name}" แล้ว`);
  }

  function setBlueprintImage(dataUrl) {
    const loader = new THREE.TextureLoader();
    loader.load(dataUrl, (tex) => {
      if (blueprintMesh) scene.remove(blueprintMesh);
      const aspect = tex.image.width / tex.image.height;
      const baseW = 240;
      const baseH = baseW / aspect;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: Number(el.bpOpacity.value) / 100,
        depthWrite: false
      });
      blueprintMesh = new THREE.Mesh(new THREE.PlaneGeometry(baseW, baseH), mat);
      blueprintMesh.rotation.x = -Math.PI / 2;
      blueprintMesh.position.y = 0.08;
      scene.add(blueprintMesh);

      el.blueprintControls.classList.remove('hidden');
      el.btnClearBlueprint.classList.remove('hidden');
      showToast('🖼️ วางภาพผัง 2D อ้างอิงบนพื้น 3D แล้ว');
    });
  }

  // ============================================================================
  // Traffic Management Mode (โหมดจัดการจราจรในโรงเรียน)
  // ============================================================================
  function rebuildTrafficOverlay() {
    if (!trafficOverlayGroup) return;
    while (trafficOverlayGroup.children.length > 0) {
      trafficOverlayGroup.remove(trafficOverlayGroup.children[0]);
    }
    trafficAnimatedArrows.length = 0;

    const showArrows = !el.chkTrfArrows || el.chkTrfArrows.checked;
    const showDropoff = !el.chkTrfDropoff || el.chkTrfDropoff.checked;
    const showNopark = !el.chkTrfNopark || el.chkTrfNopark.checked;

    const addArrow = (x, z, rotDeg, colorHex) => {
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 3.2), mat);
      shaft.position.z = -1.2;
      const head = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.4, 3), mat);
      head.rotation.x = Math.PI / 2;
      head.position.z = 1.4;
      grp.add(shaft, head);
      grp.position.set(x, 0.85, z);
      grp.rotation.y = THREE.MathUtils.degToRad(rotDeg);
      trafficOverlayGroup.add(grp);
      trafficAnimatedArrows.push(grp);
    };

    const addZoneBox = (x, z, w, d, colorHex) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.22, d),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.42 })
      );
      m.position.set(x, 0.25, z);
      trafficOverlayGroup.add(m);
      const bdr = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.26, d)),
        new THREE.LineBasicMaterial({ color: colorHex })
      );
      bdr.position.set(x, 0.28, z);
      trafficOverlayGroup.add(bdr);
    };

    if (showArrows) {
      if (currentTrafficPlan === 'rush') {
        // Green One-Way Entry: Main Gate -> Central Boulevard -> Riverfront
        [[-18, -34, 0], [-18, -20, 0], [-18, -6, 0], [-18, 10, 0], [-18, 22, 0]].forEach(([x, z, r]) => addArrow(x, z, r, 0x16a34a));
        // Blue Exit Flow: Riverfront -> West Exit & East Exit
        [[-36, 30, 270], [-58, 30, 270], [-82, 30, 270], [4, 30, 90], [28, 30, 90], [52, 24, 50], [74, 6, 45]].forEach(([x, z, r]) => addArrow(x, z, r, 0x2563eb));
      } else if (currentTrafficPlan === 'normal') {
        // Limited entry around front pond loop & parking
        [[-18, -34, 0], [-18, -20, 0], [-6, -33.5, 90], [10, -33.5, 90]].forEach(([x, z, r]) => addArrow(x, z, r, 0x16a34a));
        [[-18, -10, 180], [-30, -5.5, 270]].forEach(([x, z, r]) => addArrow(x, z, r, 0x2563eb));
      } else {
        // Event / Exam day: Divert traffic to East Parking & West Gate
        [[12, -33.5, 90], [32, -33.5, 90], [-83, -24, 0], [-83, -8, 0]].forEach(([x, z, r]) => addArrow(x, z, r, 0x16a34a));
        [[56, -33.5, 90], [-83, 18, 180]].forEach(([x, z, r]) => addArrow(x, z, r, 0x2563eb));
      }
    }

    if (showDropoff) {
      addZoneBox(-18, -28, 8, 9, 0xf59e0b); // Front Gate Drop-Off
      if (currentTrafficPlan === 'rush') {
        addZoneBox(-18, 14, 7.5, 14, 0xf59e0b); // Central Boulevard Drop-Off
      } else {
        addZoneBox(35, -23, 20, 14, 0xf59e0b); // East Carport Parking Drop-Off
      }
    }

    if (showNopark) {
      addZoneBox(-36, -6, 18, 5, 0xdc2626); // Pedestrian crossing near pond
      if (currentTrafficPlan === 'event') {
        addZoneBox(-18, 6, 8, 34, 0xdc2626); // Closed central boulevard on event/exam day
      }
    }
  }

  // ============================================================================
  // Exam Building Layout Mode (โหมดจัดผังอาคารสอบ)
  // ============================================================================
  const EXAM_LEVEL_COLORS = {
    'ม.ต้น': '#2563eb',
    'ม.ปลาย': '#7c3aed',
    'สอบเข้า': '#ea580c'
  };

  function rebuildExamOverlay() {
    if (!examOverlayGroup) return;
    while (examOverlayGroup.children.length > 0) {
      examOverlayGroup.remove(examOverlayGroup.children[0]);
    }

    campusData.buildings.forEach((b) => {
      if (!b.examInfo || !b.examInfo.active) return;
      if (currentExamLevelFilter !== 'all' && b.examInfo.level !== currentExamLevelFilter) return;

      const mesh = buildingMeshes.get(b.id);
      const h = (mesh && mesh.userData.totalHeight) ? mesh.userData.totalHeight : 12;
      const colHex = EXAM_LEVEL_COLORS[b.examInfo.level] || '#2563eb';

      // Glowing 3D wireframe box around exam building
      const box = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(b.width + 2.4, h + 1.4, b.depth + 2.4)),
        new THREE.LineBasicMaterial({ color: colHex })
      );
      box.position.set(b.x, (h + 1.4) / 2, b.z);
      box.rotation.y = THREE.MathUtils.degToRad(b.rotation || 0);
      examOverlayGroup.add(box);

      // 3D Roof Exam Banner Plaque
      const c = document.createElement('canvas');
      c.width = 512; c.height = 160;
      const ctx = c.getContext('2d');
      ctx.fillStyle = colHex; ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, 502, 150);
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 44px Prompt, Tahoma, sans-serif';
      ctx.fillText(`${b.wallSign || b.name.slice(0, 16)} (${b.examInfo.level})`, 256, 54, 470);
      ctx.font = '500 34px Prompt, Tahoma, sans-serif';
      ctx.fillText(b.examInfo.roomsRange || 'อาคารสอบ', 256, 114, 470);

      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
      sprite.position.set(b.x, h + 6.5, b.z);
      sprite.scale.set(16, 5, 1);
      examOverlayGroup.add(sprite);
    });
  }

  function renderExamSidebar() {
    if (!el.examBuildingList) return;
    const examBldgs = campusData.buildings.filter((b) => {
      if (!b.examInfo || !b.examInfo.active) return false;
      if (currentExamLevelFilter !== 'all' && b.examInfo.level !== currentExamLevelFilter) return false;
      return true;
    });

    const totalSeats = examBldgs.reduce((acc, b) => acc + (Number(b.examInfo.seats) || 0), 0);
    if (el.examBldgCount) el.examBldgCount.textContent = examBldgs.length;
    if (el.examSeatTotal) el.examSeatTotal.textContent = totalSeats.toLocaleString();

    el.examBuildingList.innerHTML = '';
    examBldgs.forEach((b) => {
      const col = EXAM_LEVEL_COLORS[b.examInfo.level] || '#2563eb';
      const card = document.createElement('div');
      card.className = `building-card${b.id === selectedId ? ' selected' : ''}`;
      card.innerHTML = `
        <span class="building-dot" style="background:${col}"></span>
        <div class="building-card-info">
          <h4><span class="exam-badge" style="background:${col}">${escapeHtml(b.examInfo.level)}</span>${escapeHtml(b.wallSign || b.name)}</h4>
          <p>${escapeHtml(b.examInfo.roomsRange || '-')} • ${b.examInfo.seats || 0} ที่นั่ง</p>
          <p style="font-size:10px;color:#475569;">เลขที่นั่ง: ${escapeHtml(b.examInfo.seatRange || '-')}</p>
        </div>
      `;
      card.addEventListener('click', () => selectBuilding(b.id, true));
      el.examBuildingList.appendChild(card);
    });
  }

  function populateExamAdminEditor(b) {
    if (!el.examAdminEditor || isPublicMode) return;
    el.examAdminEditor.classList.remove('hidden');
    el.examSelName.textContent = b.wallSign || b.name;
    const info = b.examInfo || { active: false, level: 'ม.ต้น', roomsRange: '', seatRange: '', seats: 300 };
    el.examIsActive.checked = Boolean(info.active);
    el.examLevel.value = info.level || 'ม.ต้น';
    el.examSeats.value = Number(info.seats) || 0;
    el.examRoomsRange.value = info.roomsRange || '';
    el.examSeatRange.value = info.seatRange || '';
  }

  function handleExamSearch() {
    const q = (el.examSearchInput?.value || '').trim();
    if (!q) {
      el.examSearchResult.classList.add('hidden');
      return;
    }
    const qNum = Number(q);
    const match = campusData.buildings.find((b) => {
      if (!b.examInfo || !b.examInfo.active) return false;
      const txt = `${b.name} ${b.wallSign || ''} ${b.examInfo.roomsRange || ''} ${b.examInfo.seatRange || ''}`.toLowerCase();
      if (txt.includes(q.toLowerCase())) return true;
      // Match numeric room range or seat range (e.g., "101 - 112" or "69001 - 69360")
      if (!isNaN(qNum) && qNum > 0) {
        const ranges = [b.examInfo.roomsRange || '', b.examInfo.seatRange || ''];
        for (const r of ranges) {
          const m = r.match(/(\d+)\s*[-–]\s*(\d+)/);
          if (m && qNum >= Number(m[1]) && qNum <= Number(m[2])) return true;
        }
      }
      return false;
    });

    el.examSearchResult.classList.remove('hidden');
    if (match) {
      el.examSearchResult.innerHTML = `✅ พบที่ <strong>${escapeHtml(match.wallSign || match.name)}</strong> (${escapeHtml(match.examInfo.level)})<br>${escapeHtml(match.examInfo.roomsRange || '')} • เลขที่นั่ง ${escapeHtml(match.examInfo.seatRange || '-')}`;
      selectBuilding(match.id, true);
    } else {
      el.examSearchResult.textContent = '❌ ไม่พบห้องสอบหรือเลขที่นั่งนี้ในผังอาคารสอบ';
    }
  }

  // ============================================================================
  // Mode Switching, Lighting & Real-World Leaflet Map
  // ============================================================================
  function setAppMode(mode) {
    appMode = mode;
    cancelPlacingTemplate();
    cancelDrawingPolygon();

    el.tabView.classList.toggle('active', mode === 'view');
    if (el.tabTraffic) el.tabTraffic.classList.toggle('active', mode === 'traffic');
    if (el.tabExam) el.tabExam.classList.toggle('active', mode === 'exam');
    el.tabEdit.classList.toggle('active', mode === 'edit');
    el.tabRealMap.classList.toggle('active', mode === 'realmap');

    el.sidebarViewer.classList.toggle('hidden', mode !== 'view');
    if (el.sidebarTraffic) el.sidebarTraffic.classList.toggle('hidden', mode !== 'traffic');
    if (el.sidebarExam) el.sidebarExam.classList.toggle('hidden', mode !== 'exam');
    el.sidebarEditor.classList.toggle('hidden', mode !== 'edit');
    if (el.undoRedoGroup) el.undoRedoGroup.classList.toggle('hidden', mode !== 'edit');
    // Hide "บริบทชุมชน" button in Editor Mode as requested
    if (el.btnToggleContext) el.btnToggleContext.classList.toggle('hidden', mode === 'edit');

    el.realMapContainer.classList.toggle('hidden', mode !== 'realmap');
    el.cameraHud.classList.toggle('hidden', mode === 'realmap');
    el.controlsHint.classList.toggle('hidden', mode === 'realmap');

    gridHelper.visible = mode === 'edit' && el.chkShowGrid.checked;
    if (trafficOverlayGroup) {
      trafficOverlayGroup.visible = mode === 'traffic';
      if (mode === 'traffic') rebuildTrafficOverlay();
    }
    if (examOverlayGroup) {
      examOverlayGroup.visible = mode === 'exam';
      if (mode === 'exam') {
        el.inspector.classList.add('hidden');
        rebuildExamOverlay();
        renderExamSidebar();
      }
    }

    if (mode === 'edit') {
      el.controlsHint.textContent = '🛠️ โหมดแก้ไข: คลิกเลือกอาคาร • ลากอาคารเพื่อย้าย • ลากลูกบอลสีทองรอบอาคาร หรือกด Q/E เพื่อหมุน 360°';
    } else if (mode === 'traffic') {
      el.controlsHint.textContent = '🚦 โหมดจัดการจราจร: เลือกแผนจราจรทางซ้ายเพื่อดูเส้นทางเดินรถวันเวย์และจุดรับ-ส่งนักเรียน';
    } else if (mode === 'exam') {
      el.controlsHint.textContent = '📝 โหมดผังอาคารสอบ: พิมพ์ค้นหาเลขที่นั่งสอบ/ห้องสอบ หรือคลิกอาคารบนผัง 3D';
    } else if (mode === 'view') {
      el.controlsHint.textContent = '🖱️ ลากซ้าย: หมุนมุมมอง • ลากขวา: เลื่อนผัง • ดับเบิลคลิก: ตั้งจุดศูนย์กลางซูม • กด 🚶 สตรีทวิว เพื่อเดินชม';
    } else if (mode === 'realmap') {
      el.inspector.classList.add('hidden');
      initLeafletMap();
      return;
    }

    if (selectedId && mode !== 'exam') {
      const b = campusData.buildings.find((item) => item.id === selectedId);
      if (b) populateInspector(b);
    }
    updateSelectionVisual();
  }

  function cycleLightingMode() {
    const order = ['day', 'sunset', 'night'];
    lightingMode = order[(order.indexOf(lightingMode) + 1) % order.length];

    if (lightingMode === 'day') {
      scene.background.setHex(0xcce7ff);
      scene.fog.color.setHex(0xcce7ff);
      sunLight.color.setHex(0xfffbeb);
      sunLight.intensity = 0.92;
      sunLight.position.set(70, 125, 65);
      hemiLight.intensity = 0.65;
      ambientLight.intensity = 0.4;
      el.btnLighting.textContent = '☀️ กลางวัน';
    } else if (lightingMode === 'sunset') {
      scene.background.setHex(0xfdba74);
      scene.fog.color.setHex(0xfdba74);
      sunLight.color.setHex(0xfb923c);
      sunLight.intensity = 0.85;
      sunLight.position.set(-120, 42, 60);
      hemiLight.intensity = 0.45;
      ambientLight.intensity = 0.25;
      el.btnLighting.textContent = '🌅 ยามเย็น';
    } else {
      scene.background.setHex(0x0f172a);
      scene.fog.color.setHex(0x0f172a);
      sunLight.color.setHex(0x93c5fd);
      sunLight.intensity = 0.35;
      sunLight.position.set(-60, 90, -50);
      hemiLight.intensity = 0.25;
      ambientLight.intensity = 0.22;
      el.btnLighting.textContent = '🌙 กลางคืน';
    }

    rebuildAllBuildings();
  }

  function initLeafletMap() {
    if (leafletMap) {
      setTimeout(() => leafletMap.invalidateSize(), 120);
      return;
    }
    const { lat, lng } = campusData.coordinates || { lat: 15.216083, lng: 102.492222 };
    leafletMap = L.map('leaflet-map').setView([lat, lng], 17);

    osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    });

    satLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri World Imagery'
      }
    );

    satLayer.addTo(leafletMap);
    document.getElementById('btn-map-sat').classList.add('active');
    document.getElementById('btn-map-osm').classList.remove('active');

    L.marker([lat, lng])
      .addTo(leafletMap)
      .bindPopup('<strong>โรงเรียนพิมายวิทยา</strong><br>397 หมู่ 14 ถ.อนันทจินดา อ.พิมาย จ.นครราชสีมา')
      .openPopup();
  }

  // ============================================================================
  // Event Listeners Wiring
  // ============================================================================
  function bindUIEvents() {
    el.tabView.addEventListener('click', () => setAppMode('view'));
    if (el.tabTraffic) el.tabTraffic.addEventListener('click', () => setAppMode('traffic'));
    if (el.tabExam) el.tabExam.addEventListener('click', () => setAppMode('exam'));
    el.tabEdit.addEventListener('click', () => setAppMode('edit'));
    el.tabRealMap.addEventListener('click', () => setAppMode('realmap'));

    // Traffic Mode Controls
    document.querySelectorAll('.traffic-plan-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentTrafficPlan = btn.dataset.plan;
        document.querySelectorAll('.traffic-plan-btn').forEach((b) => b.classList.toggle('active', b === btn));
        rebuildTrafficOverlay();
      });
    });
    [el.chkTrfArrows, el.chkTrfDropoff, el.chkTrfNopark].filter(Boolean).forEach((chk) => {
      chk.addEventListener('change', rebuildTrafficOverlay);
    });
    if (el.btnTrfAddBarrier) {
      el.btnTrfAddBarrier.addEventListener('click', () => { setAppMode('edit'); startPlacingTemplate('barrier'); });
    }
    if (el.btnTrfAddSign) {
      el.btnTrfAddSign.addEventListener('click', () => { setAppMode('edit'); startPlacingTemplate('sign'); });
    }

    // Exam Mode Controls
    if (el.examSearchInput) el.examSearchInput.addEventListener('input', handleExamSearch);
    if (el.examLevelChips) {
      el.examLevelChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        currentExamLevelFilter = chip.dataset.examLvl;
        el.examLevelChips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
        rebuildExamOverlay();
        renderExamSidebar();
      });
    }
    if (el.btnSaveExamInfo) {
      el.btnSaveExamInfo.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b) return;
        b.examInfo = {
          active: el.examIsActive.checked,
          level: el.examLevel.value,
          seats: Number(el.examSeats.value) || 0,
          roomsRange: el.examRoomsRange.value.trim(),
          seatRange: el.examSeatRange.value.trim()
        };
        rebuildExamOverlay();
        renderExamSidebar();
        saveCampusData(false);
        pushHistory();
        showToast(`💾 บันทึกข้อมูลอาคารสอบ "${b.wallSign || b.name}" แล้ว`);
      });
    }

    // Undo / Redo buttons
    el.btnUndo.addEventListener('click', undoEdit);
    el.btnRedo.addEventListener('click', redoEdit);

    // Add Image as 3D Map Element & Replace Image
    el.btnAddImageElem.addEventListener('click', () => {
      isReplacingImage = false;
      el.imageElemFile.value = '';
      el.imageElemFile.click();
    });
    el.btnReplaceImage.addEventListener('click', () => {
      if (!selectedId) return;
      isReplacingImage = true;
      el.imageElemFile.value = '';
      el.imageElemFile.click();
    });
    el.imageElemFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      compressImageFile(file, (result) => {
        if (isReplacingImage && selectedId) {
          const b = campusData.buildings.find((item) => item.id === selectedId);
          if (b) {
            b.imageData = result.dataUrl;
            b.roofType = 'image';
            rebuildSingleBuilding(b.id);
            saveCampusData(false);
            pushHistory();
            showToast('🖼️ เปลี่ยนรูปภาพชิ้นงานเรียบร้อยแล้ว');
          }
          isReplacingImage = false;
        } else {
          pendingImageUpload = result;
          cancelDrawingPolygon();
          startPlacingTemplate('image');
          showToast('📍 คลิกบนพื้นที่ 3D เพื่อวางชิ้นงานรูปภาพนี้');
        }
      });
    });

    el.btnToggleAerial.addEventListener('click', () => {
      showAerialPhoto = !showAerialPhoto;
      el.btnToggleAerial.classList.toggle('active', showAerialPhoto);
      updateGroundVisibility();
    });

    if (el.btnToggleBoundary) {
      el.btnToggleBoundary.classList.toggle('active', showBoundaryOverlay);
      el.btnToggleBoundary.addEventListener('click', () => {
        showBoundaryOverlay = !showBoundaryOverlay;
        localStorage.setItem('pm_show_boundary', String(showBoundaryOverlay));
        el.btnToggleBoundary.classList.toggle('active', showBoundaryOverlay);
        updateContextVisibility();
        showToast(showBoundaryOverlay ? '📐 แสดงสีขอบเขตพื้นที่โรงเรียนแล้ว' : '📐 ซ่อนสีขอบเขตพื้นที่โรงเรียนแล้ว');
      });
    }

    if (el.btnToggleContext) {
      el.btnToggleContext.addEventListener('click', () => {
        showSiteContext = !showSiteContext;
        layerVisibility.context = showSiteContext;
        el.btnToggleContext.classList.toggle('active', showSiteContext);
        const ctxChk = document.querySelector('.layer-toggle[data-layer="context"]');
        if (ctxChk) ctxChk.checked = showSiteContext;
        updateContextVisibility();
      });
    }

    // Editor Sub-Menu Tabs (Add / Customize / All Objects)
    el.editorSubtabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.subtab-btn');
      if (!btn) return;
      const tab = btn.dataset.subtab;
      el.editorSubtabs.querySelectorAll('.subtab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      el.editorPaneAdd.classList.toggle('hidden', tab !== 'add');
      el.editorPaneCustomize.classList.toggle('hidden', tab !== 'customize');
      el.editorPaneObjects.classList.toggle('hidden', tab !== 'objects');
      if (tab === 'objects') renderEditorObjectList();
    });

    // Add Custom Layer button
    el.btnAddLayer.addEventListener('click', () => {
      const name = (el.newLayerName.value || '').trim();
      if (!name) {
        showToast('⚠️ กรุณากรอกชื่อเลเยอร์ใหม่');
        return;
      }
      const id = 'layer-' + Date.now();
      ensureLayers().push({ id, name: '📌 ' + name, visible: true, locked: false, builtin: false });
      el.newLayerName.value = '';
      renderLayerManager();
      saveCampusData(false);
      showToast(`➕ เพิ่มเลเยอร์ "${name}" เรียบร้อยแล้ว`);
    });

    // Quick-Select School Boundary Button (ประตูหลัก-โดม 70 ปี ถึงสนามฟุตบอล-สระน้ำ)
    if (el.btnSelectBoundary) {
      el.btnSelectBoundary.addEventListener('click', () => {
        let boundary = campusData.buildings.find((b) => b.id === 'b-campus-boundary');
        if (!boundary) {
          const def = DEFAULT_CAMPUS_DATA.buildings.find((b) => b.id === 'b-campus-boundary');
          if (def) {
            boundary = JSON.parse(JSON.stringify(def));
            campusData.buildings.push(boundary);
            addBuildingToScene(boundary);
          }
        }
        if (!boundary) return;
        // Ensure zone layer is visible & unlocked
        const zLayer = getLayerObj(getItemLayerId(boundary));
        if (zLayer) { zLayer.visible = true; zLayer.locked = false; }
        renderLayerManager();
        updateContextVisibility();
        selectBuilding(boundary.id, false);
        animateCameraTo(new THREE.Vector3(105, 225, 195), new THREE.Vector3(90, 0, -68));
        showToast('📐 เลือกขอบเขตโรงเรียนแล้ว — ลากลูกบอลสีฟ้าที่มุม หรือปรับขนาดทางแถบขวา');
      });
    }

    // Boundary Uniform Scale buttons (-10%, -5%, +5%, +10%)
    document.querySelectorAll('[data-bscale]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b || !Array.isArray(b.points)) return;
        const k = Number(btn.dataset.bscale);
        b.points = b.points.map(([px, pz]) => [Math.round(px * k), Math.round(pz * k)]);
        syncPolygonBounds(b);
        rebuildSingleBuilding(b.id);
        saveCampusData(false);
        pushHistory();
      });
    });

    // Boundary Cardinal Edge Expand/Shrink buttons (N / S / W / E)
    document.querySelectorAll('[data-bedge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b || !Array.isArray(b.points)) return;
        const edge = btn.dataset.bedge;
        const delta = Number(btn.dataset.bdelta);
        const xs = b.points.map((p) => p[0]);
        const zs = b.points.map((p) => p[1]);
        const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
        const midZ = (Math.min(...zs) + Math.max(...zs)) / 2;

        b.points = b.points.map(([px, pz]) => {
          if (edge === 'N' && pz <= midZ) return [px, pz - delta];
          if (edge === 'S' && pz >= midZ) return [px, pz + delta];
          if (edge === 'W' && px <= midX) return [px - delta, pz];
          if (edge === 'E' && px >= midX) return [px + delta, pz];
          return [px, pz];
        });
        syncPolygonBounds(b);
        rebuildSingleBuilding(b.id);
        saveCampusData(false);
        pushHistory();
      });
    });

    // Add Corner Vertex on longest edge
    if (el.btnBoundaryAddPt) {
      el.btnBoundaryAddPt.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b || !Array.isArray(b.points) || b.points.length < 3) return;
        let maxLen = -1, maxIdx = 0;
        for (let i = 0; i < b.points.length; i++) {
          const [x1, z1] = b.points[i];
          const [x2, z2] = b.points[(i + 1) % b.points.length];
          const len = Math.hypot(x2 - x1, z2 - z1);
          if (len > maxLen) { maxLen = len; maxIdx = i; }
        }
        const [x1, z1] = b.points[maxIdx];
        const [x2, z2] = b.points[(maxIdx + 1) % b.points.length];
        b.points.splice(maxIdx + 1, 0, [Math.round((x1 + x2) / 2), Math.round((z1 + z2) / 2)]);
        syncPolygonBounds(b);
        rebuildSingleBuilding(b.id);
        saveCampusData(false);
        pushHistory();
        showToast(`➕ เพิ่มจุดมุมขอบเขตเป็น ${b.points.length} จุดแล้ว`);
      });
    }

    // Remove Last Corner Vertex (keep >= 3)
    if (el.btnBoundaryDelPt) {
      el.btnBoundaryDelPt.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b || !Array.isArray(b.points)) return;
        if (b.points.length <= 3) {
          showToast('⚠️ ขอบเขตต้องมีอย่างน้อย 3 จุดมุม');
          return;
        }
        b.points.pop();
        syncPolygonBounds(b);
        rebuildSingleBuilding(b.id);
        saveCampusData(false);
        pushHistory();
        showToast(`➖ ลบจุดมุมล่าสุดแล้ว (เหลือ ${b.points.length} จุด)`);
      });
    }

    // Auto-Fit Boundary to Cover All School Buildings (Main Gate & Dome 70 -> Football Stadium & North Pond)
    if (el.btnBoundaryAutofit) {
      el.btnBoundaryAutofit.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b || !Array.isArray(b.points)) return;
        const targets = campusData.buildings.filter(
          (item) => item.id !== b.id && item.category !== 'context' && item.category !== 'zone' && item.roofType !== 'bridge'
        );
        if (targets.length === 0) return;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        targets.forEach((t) => {
          const hw = (t.width || 10) / 2;
          const hd = (t.depth || 10) / 2;
          const r = Math.max(hw, hd);
          minX = Math.min(minX, t.x - r);
          maxX = Math.max(maxX, t.x + r);
          minZ = Math.min(minZ, t.z - r);
          maxZ = Math.max(maxZ, t.z + r);
        });
        const pad = 10;
        minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
        const cx = Math.round((minX + maxX) / 2);
        const cz = Math.round((minZ + maxZ) / 2);
        b.x = cx;
        b.z = cz;
        b.rotation = 0;
        b.points = [
          [Math.round(minX - cx), Math.round(maxZ - cz)],
          [Math.round(minX - cx), Math.round(minZ - cz)],
          [Math.round(maxX - cx), Math.round(minZ - cz)],
          [Math.round(maxX - cx), Math.round(maxZ - cz)]
        ];
        el.editX.value = cx; el.editZ.value = cz; el.editRot.value = 0; el.editRotSlider.value = 0;
        syncPolygonBounds(b);
        rebuildSingleBuilding(b.id);
        saveCampusData(false);
        pushHistory();
        showToast('🎯 จัดขอบเขตให้ครอบคลุมทุกอาคารและสนามฟุตบอลอัตโนมัติแล้ว');
      });
    }

    // Reset Boundary to Default Phimai Wittaya Calibrated Outline
    if (el.btnBoundaryReset) {
      el.btnBoundaryReset.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        const def = DEFAULT_CAMPUS_DATA.buildings.find((item) => item.id === 'b-campus-boundary');
        if (!b || !def) return;
        b.x = def.x; b.z = def.z; b.rotation = 0;
        b.points = JSON.parse(JSON.stringify(def.points));
        el.editX.value = b.x; el.editZ.value = b.z; el.editRot.value = 0; el.editRotSlider.value = 0;
        syncPolygonBounds(b);
        rebuildSingleBuilding(b.id);
        saveCampusData(false);
        pushHistory();
        showToast('🔄 รีเซ็ตขอบเขตโรงเรียนกลับเป็นแนวมาตรฐานแล้ว');
      });
    }

    // Freeform Polygon Zone Drawing controls
    el.btnDrawPolygon.addEventListener('click', () => {
      if (isDrawingPolygon) cancelDrawingPolygon();
      else startDrawingPolygon();
    });
    el.btnFinishPoly.addEventListener('click', finishDrawingPolygon);
    el.btnCancelPoly.addEventListener('click', cancelDrawingPolygon);

    // Scene Atmosphere & Style Controls
    el.custAerialOpacity.addEventListener('input', () => {
      const v = Number(el.custAerialOpacity.value);
      el.custAerialOpVal.textContent = `${v}%`;
      if (aerialBaseMesh) {
        aerialBaseMesh.material.opacity = v / 100;
        aerialBaseMesh.visible = showAerialPhoto && v > 0;
      }
      if (aerialWideMesh) {
        aerialWideMesh.material.opacity = v / 100;
        aerialWideMesh.visible = showAerialPhoto && v > 0;
      }
    });

    el.custSunAngle.addEventListener('input', () => {
      const deg = Number(el.custSunAngle.value);
      el.custSunAngleVal.textContent = `${deg}°`;
      const rad = THREE.MathUtils.degToRad(deg);
      sunLight.position.set(Math.cos(rad) * 105, 120, Math.sin(rad) * 105);
    });

    el.custSunIntensity.addEventListener('input', () => {
      const pct = Number(el.custSunIntensity.value);
      el.custSunIntVal.textContent = `${pct}%`;
      const k = pct / 100;
      sunLight.intensity = 0.92 * k;
      hemiLight.intensity = 0.65 * k;
      ambientLight.intensity = 0.4 * k;
    });

    el.custLabelSize.addEventListener('input', () => {
      const px = Number(el.custLabelSize.value);
      el.custLabelSizeVal.textContent = `${px}px`;
      labelElements.forEach((lbl) => { lbl.style.fontSize = `${px}px`; });
    });

    el.custGroundColor.addEventListener('input', () => {
      if (groundPlane) groundPlane.material.color.set(el.custGroundColor.value);
    });

    el.custSkyColor.addEventListener('input', () => {
      scene.background.set(el.custSkyColor.value);
      scene.fog.color.set(el.custSkyColor.value);
    });

    el.custShadows.addEventListener('change', () => {
      const on = el.custShadows.checked;
      renderer.shadowMap.enabled = on;
      sunLight.castShadow = on;
      renderer.shadowMap.needsUpdate = true;
    });

    el.btnResetSceneStyle.addEventListener('click', () => {
      el.custAerialOpacity.value = 100; el.custAerialOpVal.textContent = '100%';
      if (aerialBaseMesh) { aerialBaseMesh.material.opacity = 1; aerialBaseMesh.visible = showAerialPhoto; }
      if (aerialWideMesh) { aerialWideMesh.material.opacity = 1; aerialWideMesh.visible = showAerialPhoto; }
      el.custSunAngle.value = 42; el.custSunAngleVal.textContent = '42°';
      sunLight.position.set(70, 125, 65);
      el.custSunIntensity.value = 100; el.custSunIntVal.textContent = '100%';
      sunLight.intensity = 0.92; hemiLight.intensity = 0.65; ambientLight.intensity = 0.4;
      el.custLabelSize.value = 9; el.custLabelSizeVal.textContent = '9px';
      labelElements.forEach((lbl) => { lbl.style.fontSize = '9px'; });
      el.custGroundColor.value = '#94b885'; if (groundPlane) groundPlane.material.color.set('#94b885');
      el.custSkyColor.value = '#cce7ff'; scene.background.set('#cce7ff'); scene.fog.color.set('#cce7ff');
      el.custShadows.checked = true; renderer.shadowMap.enabled = true; sunLight.castShadow = true;
      Object.keys(layerVisibility).forEach((k) => { layerVisibility[k] = true; });
      showSiteContext = false;
      if (el.btnToggleContext) el.btnToggleContext.classList.remove('active');
      document.querySelectorAll('.layer-toggle').forEach((c) => { c.checked = true; });
      updateContextVisibility();
      showToast('🔄 รีเซ็ตการปรับแต่งฉากกลับเป็นค่าเริ่มต้นแล้ว');
    });

    // Editor All-Objects Search & Filter
    el.editorObjSearch.addEventListener('input', renderEditorObjectList);
    el.editorObjFilter.addEventListener('change', renderEditorObjectList);

    // Publish Mode Modal & Controls
    el.btnOpenPublish.addEventListener('click', () => {
      saveCampusData(false);
      el.publishModal.classList.remove('hidden');
    });
    el.btnClosePublish.addEventListener('click', () => {
      el.publishModal.classList.add('hidden');
    });
    el.publishModal.addEventListener('click', (e) => {
      if (e.target === el.publishModal) el.publishModal.classList.add('hidden');
    });
    el.btnEnterPublic.addEventListener('click', () => {
      el.publishModal.classList.add('hidden');
      enterPublicMode(true);
    });
    el.btnExitPublic.addEventListener('click', () => {
      exitPublicMode();
    });
    el.btnCopyPublicUrl.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'public');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url.toString()).then(() => {
          showToast('🔗 คัดลอกลิงก์โหมดเผยแพร่แล้ว');
        });
      } else {
        prompt('คัดลอกลิงก์โหมดเผยแพร่:', url.toString());
      }
    });
    el.btnExportPublishedJs.addEventListener('click', exportPublishedDataJs);

    // Google Drive Cloud Sync controls
    const savedCloudUrl = localStorage.getItem('pm_cloud_api_url') || (typeof CLOUD_API_URL !== 'undefined' ? CLOUD_API_URL : '');
    if (el.cloudApiUrl) el.cloudApiUrl.value = savedCloudUrl;
    if (el.cloudApiUrl) {
      el.cloudApiUrl.addEventListener('change', () => {
        localStorage.setItem('pm_cloud_api_url', el.cloudApiUrl.value.trim());
      });
    }
    if (el.btnCloudSaveNow) el.btnCloudSaveNow.addEventListener('click', saveToGoogleDrive);
    if (el.btnCloudLoadNow) el.btnCloudLoadNow.addEventListener('click', () => loadFromGoogleDrive(true));
    if (el.btnCloseAdminLogin) el.btnCloseAdminLogin.addEventListener('click', () => el.adminLoginModal.classList.add('hidden'));
    if (el.btnSubmitAdminLogin) el.btnSubmitAdminLogin.addEventListener('click', verifyAdminLogin);
    if (el.adminLoginPass) {
      el.adminLoginPass.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') verifyAdminLogin();
      });
    }

    el.btnToggleLabels.addEventListener('click', () => {
      showLabels = !showLabels;
      el.btnToggleLabels.classList.toggle('active', showLabels);
    });
    el.btnLighting.addEventListener('click', cycleLightingMode);
    el.btnSaveNow.addEventListener('click', () => saveCampusData(true));

    el.searchInput.addEventListener('input', () => {
      currentSearchQuery = el.searchInput.value;
      el.searchClear.classList.toggle('hidden', !currentSearchQuery);
      renderDirectoryList();
    });
    el.searchClear.addEventListener('click', () => {
      el.searchInput.value = '';
      currentSearchQuery = '';
      el.searchClear.classList.add('hidden');
      renderDirectoryList();
    });
    el.categoryChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      currentCategoryFilter = chip.dataset.cat;
      el.categoryChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      renderDirectoryList();
    });

    // Camera Presets HUD
    el.cameraHud.addEventListener('click', (e) => {
      const btn = e.target.closest('.hud-btn');
      if (!btn) return;
      const preset = btn.dataset.cam;
      if (preset === 'street') {
        if (isStreetView) exitStreetView();
        else enterStreetView(-18, -34);
        return;
      }
      if (isStreetView) {
        isStreetView = false;
        svDragging = false;
        svKeys.clear();
        controls.enabled = true;
        const svBtn = document.getElementById('btn-street-view');
        if (svBtn) svBtn.classList.remove('active');
      }
      if (preset === 'iso') {
        animateCameraTo(new THREE.Vector3(45, 92, 118), new THREE.Vector3(-5, 0, -4));
      } else if (preset === 'all' || preset === 'reset') {
        animateCameraTo(new THREE.Vector3(110, 185, 220), new THREE.Vector3(75, 0, -55));
      } else if (preset === 'stadium') {
        animateCameraTo(new THREE.Vector3(245, 72, -32), new THREE.Vector3(231, 0, -127));
      } else if (preset === 'top') {
        // Top-down view oriented from the Front of School (North looking South into the campus!)
        animateCameraTo(new THREE.Vector3(-12, 235, -70), new THREE.Vector3(-12, 0, -5));
      } else if (preset === 'front') {
        animateCameraTo(new THREE.Vector3(-18, 46, -110), new THREE.Vector3(-18, 4, -5));
      }
    });

    el.btnCloseInspector.addEventListener('click', deselectBuilding);
    el.btnFocusBuilding.addEventListener('click', () => {
      if (selectedId) focusOnBuilding(selectedId);
    });
    el.btnEditThis.addEventListener('click', () => setAppMode('edit'));

    const editInputs = [
      el.editName, el.editWallSign, el.editSubtitle, el.editCategory, el.editRoofType,
      el.editOpenGround, el.editSolar, el.editTierEaves, el.editStripedAwning,
      el.editFloorHeight, el.editWindowColor, el.editSignBg, el.editSignScale,
      el.editShowWindows, el.editShowCanopy,
      el.editWidth, el.editDepth, el.editFloors, el.editX, el.editZ,
      el.editRot, el.editColor, el.editRoofColor,
      el.editLayer, el.editLayerOrder, el.editElevation, el.editOpacity,
      el.editImageMode, el.editSignText1, el.editSignText2, el.editDesc, el.editRooms
    ].filter(Boolean);
    editInputs.forEach((input) => {
      input.addEventListener('input', applyInspectorEdits);
      input.addEventListener('change', applyInspectorEdits);
    });

    // Overlap Stack Order Up / Down buttons
    el.btnOrderUp.addEventListener('click', () => {
      if (!selectedId) return;
      const val = Math.min(20, (Number(el.editLayerOrder.value) || 0) + 1);
      el.editLayerOrder.value = val;
      applyInspectorEdits();
    });
    el.btnOrderDown.addEventListener('click', () => {
      if (!selectedId) return;
      const val = Math.max(0, (Number(el.editLayerOrder.value) || 0) - 1);
      el.editLayerOrder.value = val;
      applyInspectorEdits();
    });

    // 360° Rotation Slider & Quick Rotate Buttons
    el.editRotSlider.addEventListener('input', () => {
      setSelectedRotation(Number(el.editRotSlider.value), false);
    });
    el.editRotSlider.addEventListener('change', () => {
      saveCampusData(false);
    });
    document.querySelectorAll('.rot-quick-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!selectedId) return;
        const b = campusData.buildings.find((item) => item.id === selectedId);
        if (!b) return;
        if (btn.dataset.rotSet !== undefined) {
          setSelectedRotation(Number(btn.dataset.rotSet), true);
        } else if (btn.dataset.rotDelta !== undefined) {
          setSelectedRotation((b.rotation || 0) + Number(btn.dataset.rotDelta), true);
        }
      });
    });

    el.btnDuplicate.addEventListener('click', duplicateSelectedBuilding);
    el.btnDelete.addEventListener('click', deleteSelectedBuilding);

    el.templateGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.template-btn');
      if (!btn || !btn.dataset.template) return;
      cancelDrawingPolygon();
      const key = btn.dataset.template;
      if (placingTemplateKey === key) cancelPlacingTemplate();
      else startPlacingTemplate(key);
    });
    el.btnCancelPlace.addEventListener('click', cancelPlacingTemplate);

    el.chkShowGrid.addEventListener('change', () => {
      gridHelper.visible = appMode === 'edit' && el.chkShowGrid.checked;
    });

    el.btnUploadBlueprint.addEventListener('click', () => el.blueprintFile.click());
    el.blueprintFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => setBlueprintImage(ev.target.result);
      reader.readAsDataURL(file);
    });
    el.btnClearBlueprint.addEventListener('click', () => {
      if (blueprintMesh) {
        scene.remove(blueprintMesh);
        blueprintMesh = null;
      }
      el.blueprintControls.classList.add('hidden');
      el.btnClearBlueprint.classList.add('hidden');
      el.blueprintFile.value = '';
    });
    el.bpOpacity.addEventListener('input', () => {
      const val = Number(el.bpOpacity.value);
      el.bpOpacityVal.textContent = `${val}%`;
      if (blueprintMesh) blueprintMesh.material.opacity = val / 100;
    });
    el.bpScale.addEventListener('input', () => {
      const val = Number(el.bpScale.value);
      el.bpScaleVal.textContent = `${val}%`;
      if (blueprintMesh) {
        const s = val / 100;
        blueprintMesh.scale.set(s, s, 1);
      }
    });

    el.btnExportJson.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(campusData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'phimai-wittaya-3d-map.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('⬇️ ส่งออกไฟล์ phimai-wittaya-3d-map.json แล้ว');
    });

    el.btnImportJson.addEventListener('click', () => el.importJsonFile.click());
    el.importJsonFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !Array.isArray(parsed.buildings)) throw new Error('Invalid format');
          campusData = normalizeCampusData(parsed);
          deselectBuilding();
          rebuildAllBuildings();
          saveCampusData(false);
          pushHistory();
          showToast('⬆️ นำเข้าข้อมูลผังโรงเรียนเรียบร้อยแล้ว');
        } catch (err) {
          showToast('❌ ไฟล์ JSON ไม่ถูกต้อง');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    el.btnResetDefault.addEventListener('click', () => {
      if (!confirm('ต้องการรีเซ็ตผังทั้งหมดกลับเป็นค่าเริ่มต้นตามภาพโดรนจริงใช่หรือไม่?')) return;
      campusData = JSON.parse(JSON.stringify(DEFAULT_CAMPUS_DATA));
      deselectBuilding();
      rebuildAllBuildings();
      saveCampusData(false);
      pushHistory();
      showToast('🔄 รีเซ็ตเป็นผังตามภาพโดรนจริงเรียบร้อยแล้ว');
    });

    const btnOsm = document.getElementById('btn-map-osm');
    const btnSat = document.getElementById('btn-map-sat');
    btnOsm.addEventListener('click', () => {
      if (!leafletMap) return;
      if (leafletMap.hasLayer(satLayer)) leafletMap.removeLayer(satLayer);
      osmLayer.addTo(leafletMap);
      btnOsm.classList.add('active');
      btnSat.classList.remove('active');
    });
    btnSat.addEventListener('click', () => {
      if (!leafletMap) return;
      if (leafletMap.hasLayer(osmLayer)) leafletMap.removeLayer(osmLayer);
      satLayer.addTo(leafletMap);
      btnSat.classList.add('active');
      btnOsm.classList.remove('active');
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (isStreetView) { exitStreetView(); return; }
        if (isDrawingPolygon) cancelDrawingPolygon();
        else if (placingTemplateKey) cancelPlacingTemplate();
        else deselectBuilding();
      }
      if (e.key === 'Enter' && isDrawingPolygon) {
        finishDrawingPolygon();
        return;
      }
      const activeTag = document.activeElement?.tagName;
      const inInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (inInput) return;

      if (isStreetView) {
        svKeys.add(e.key.toLowerCase());
        return;
      }

      // Ctrl+Z (Undo) / Ctrl+Y or Ctrl+Shift+Z (Redo) in Editor Mode
      if (appMode === 'edit' && (e.ctrlKey || e.metaKey)) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          undoEdit();
          return;
        }
        if (k === 'y' || (k === 'z' && e.shiftKey)) {
          e.preventDefault();
          redoEdit();
          return;
        }
      }

      if (appMode === 'edit' && selectedId) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          deleteSelectedBuilding();
        } else if (e.key === 'q' || e.key === 'Q') {
          const b = campusData.buildings.find((item) => item.id === selectedId);
          if (b) setSelectedRotation((b.rotation || 0) - 15, true);
        } else if (e.key === 'e' || e.key === 'E') {
          const b = campusData.buildings.find((item) => item.id === selectedId);
          if (b) setSelectedRotation((b.rotation || 0) + 15, true);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      svKeys.delete(e.key.toLowerCase());
    });
  }

  // ============================================================================
  // Publish Mode (Public Presentation View & Ready-to-Deploy Export)
  // ============================================================================
  function enterPublicMode() {
    isPublicMode = true;
    document.body.classList.add('public-mode');
    setAppMode('view');
    el.btnExitPublic.classList.add('hidden');
    showToast('🚀 เข้าสู่โหมดเผยแพร่สาธารณะแล้ว');
  }

  function exitPublicMode() {
    isPublicMode = false;
    document.body.classList.remove('public-mode');
    el.btnExitPublic.classList.add('hidden');
    showToast('🔓 กลับสู่โหมดผู้ดูแลแล้ว');
  }

  function getCloudApiUrl() {
    const fromInput = el.cloudApiUrl ? el.cloudApiUrl.value.trim() : '';
    const fromStorage = localStorage.getItem('pm_cloud_api_url') || '';
    const fromConfig = typeof CLOUD_API_URL !== 'undefined' ? CLOUD_API_URL : '';
    return fromInput || fromStorage || fromConfig || '';
  }

  async function loadFromGoogleDrive(showNotice = false) {
    const apiUrl = getCloudApiUrl();
    if (!apiUrl) {
      if (showNotice) showToast('⚠️ กรุณาวางลิงก์ Google Apps Script Web App URL ก่อน');
      return;
    }
    try {
      if (showNotice) showToast('🔄 กำลังดึงข้อมูลผังจาก Google Drive...');
      const res = await fetch(apiUrl, { method: 'GET' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'โหลดไม่สำเร็จ');
      if (json.empty || !json.data || !Array.isArray(json.data.buildings)) {
        if (showNotice) showToast('ℹ️ ยังไม่มีไฟล์ข้อมูลผังใน Google Drive');
        return;
      }
      if (!showNotice) {
        const cloudTs = getDataTimestamp(json.data);
        const currentTs = getDataTimestamp(campusData);
        if (currentTs > 0 && cloudTs <= currentTs) {
          return;
        }
      }
      campusData = normalizeCampusData(json.data);
      loadedFromPersistedStorage = true;
      deselectBuilding();
      rebuildAllBuildings();
      if (showNotice) {
        saveCampusData(false);
      } else {
        syncMirrorsWithoutRestamping(campusData, { syncServer: true });
      }
      pushHistory();
      if (showNotice) showToast('☁️ โหลดผังล่าสุดจาก Google Drive เรียบร้อยแล้ว');
    } catch (err) {
      if (showNotice) showToast('❌ ดึงข้อมูลจาก Drive ไม่สำเร็จ: ' + err.message);
    }
  }

  async function saveToGoogleDrive() {
    const apiUrl = getCloudApiUrl();
    const pass = (el.cloudAdminPass && el.cloudAdminPass.value.trim()) || sessionStorage.getItem('pm_admin_pass') || '';
    if (!apiUrl) {
      showToast('⚠️ กรุณาวางลิงก์ Google Apps Script Web App URL ก่อน');
      return;
    }
    if (!pass) {
      showToast('⚠️ กรุณากรอกรหัสผ่านแอดมิน');
      return;
    }
    localStorage.setItem('pm_cloud_api_url', apiUrl);
    sessionStorage.setItem('pm_admin_pass', pass);
    campusData.updatedAt = new Date().toISOString();
    try {
      showToast('☁️ กำลังบันทึกผังขึ้น Google Drive...');
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'save', password: pass, data: campusData })
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
      syncMirrorsWithoutRestamping(campusData, { syncServer: true });
      showToast('✅ บันทึกผังขึ้น Google Drive สำเร็จ! ทุกคนเห็นอัปเดตทันที');
    } catch (err) {
      showToast('❌ บันทึกขึ้น Drive ไม่สำเร็จ: ' + err.message);
    }
  }

  async function verifyAdminLogin() {
    const pass = el.adminLoginPass ? el.adminLoginPass.value.trim() : '';
    const apiUrl = getCloudApiUrl();
    if (!pass) {
      showToast('⚠️ กรุณากรอกรหัสผ่านแอดมิน');
      return;
    }
    if (!apiUrl) {
      // Offline / local fallback password check
      if (pass === 'phimai2569') {
        sessionStorage.setItem('pm_admin_pass', pass);
        if (el.cloudAdminPass) el.cloudAdminPass.value = pass;
        el.adminLoginModal.classList.add('hidden');
        exitPublicMode();
        setAppMode('edit');
        showToast('🔓 เข้าสู่ระบบแอดมินสำเร็จ');
      } else {
        showToast('❌ รหัสผ่านแอดมินไม่ถูกต้อง');
      }
      return;
    }
    try {
      showToast('🔐 กำลังตรวจสอบรหัสผ่านกับ Google Drive...');
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'verify', password: pass })
      });
      const json = await res.json();
      if (!json.ok || !json.verified) throw new Error(json.error || 'รหัสผ่านไม่ถูกต้อง');
      sessionStorage.setItem('pm_admin_pass', pass);
      if (el.cloudAdminPass) el.cloudAdminPass.value = pass;
      el.adminLoginModal.classList.add('hidden');
      exitPublicMode();
      setAppMode('edit');
      showToast('🔓 เข้าสู่ระบบแอดมินสำเร็จ (บันทึกขึ้น Drive ได้ทันที)');
    } catch (err) {
      showToast('❌ ' + err.message);
    }
  }

  function exportPublishedDataJs() {
    const lockPublic = el.chkPublishLock.checked;
    const cloudUrl = getCloudApiUrl();
    const output = `// ============================================================================
// Phimai Wittaya School 3D Campus — Published Dataset
// Exported: ${new Date().toISOString()}
// ============================================================================

const STORAGE_KEY = '${STORAGE_KEY}_pub';
const PUBLISH_LOCKED = ${lockPublic};
const CLOUD_API_URL = ${JSON.stringify(cloudUrl)};

const CATEGORY_LABELS = ${JSON.stringify(CATEGORY_LABELS, null, 2)};

const DEFAULT_LAYERS = ${JSON.stringify(ensureLayers(), null, 2)};

const DEFAULT_CAMPUS_DATA = ${JSON.stringify(campusData, null, 2)};

const BUILDING_TEMPLATES = ${JSON.stringify(BUILDING_TEMPLATES, null, 2)};
`;
    const blob = new Blob([output], { type: 'application/javascript; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.js';
    a.click();
    URL.revokeObjectURL(url);
    showToast('📦 ดาวน์โหลดไฟล์ data.js พร้อมเผยแพร่แล้ว!');
  }

  // ============================================================================
  // Bootstrap
  // ============================================================================
  initThree();
  setupPointerEvents();
  bindUIEvents();
  pushHistory();

  // Hydrate newest campus map across localStorage, IndexedDB, /api/load-map, and Cloud
  hydrateLatestCampusData();

  // Auto-enter Public Mode when ?mode=public or PUBLISH_LOCKED === true
  // Admins on a published site can append ?admin=1 to open the Admin Login dialog!
  const urlParams = new URLSearchParams(window.location.search);
  const wantAdminLogin = urlParams.get('admin') === '1';
  if ((typeof PUBLISH_LOCKED !== 'undefined' && PUBLISH_LOCKED) || urlParams.get('mode') === 'public') {
    enterPublicMode();
    if (wantAdminLogin && el.adminLoginModal) {
      el.adminLoginModal.classList.remove('hidden');
      setTimeout(() => el.adminLoginPass && el.adminLoginPass.focus(), 100);
    }
  }
})();
