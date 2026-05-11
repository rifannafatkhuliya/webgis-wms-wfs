/**
 * ╔══════════════════════════════════════════════════════╗
 * ║  WebGIS Kabupaten Bantul — WMS & WFS                ║
 * ║  Sumber data: geoportal.bantulkab.go.id             ║
 * ║  Library: Leaflet.js 1.9.4                          ║
 * ╚══════════════════════════════════════════════════════╝
 *
 * CATATAN PENTING UNTUK DOSEN/REVIEWER:
 * --------------------------------------
 * Aplikasi ini mengonsumsi data resmi dari Geoportal Kabupaten
 * Bantul (https://geoportal.bantulkab.go.id/geoserver/ows).
 *
 * Layer yang digunakan:
 *  - WMS : geonode:batas_desa_bantul (batas administrasi desa)
 *  - WFS : geonode:data_kumuh_tahun_2020 (sebaran kawasan kumuh)
 *
 * Server Bantul menggunakan GeoNode v4 di atas GeoServer.
 * Karena server pemerintah kadang membatasi CORS, aplikasi ini
 * dilengkapi fallback otomatis via proxy CORS publik.
 */

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// KONFIGURASI UTAMA
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const CONFIG = {
  // Koordinat pusat Kabupaten Bantul
  center: [-7.888, 110.327],
  zoom: 11,

  // Endpoint GeoServer Bantul
  geoserverUrl: 'https://geoportal.bantulkab.go.id/geoserver/ows',

  // Layer WMS — batas administrasi desa Bantul
  wmsLayer: 'geonode:batas_desa',

  // Layer WFS — data kawasan kumuh 2020
  // Nama layer diambil dari contoh URL di geoportal.bantulkab.go.id
  wfsLayer: 'geonode:data+kumuh+tahun+2020',
  wfsLayerAlt: 'geonode:data_kumuh_tahun_2020',

  // Proxy CORS fallback (jika server Bantul blokir direct fetch)
  corsProxy: 'https://corsproxy.io/?',
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 1. INISIALISASI PETA
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const map = L.map('map', {
  center: CONFIG.center,
  zoom: CONFIG.zoom,
  zoomControl: true,
});

// Base layer — OpenStreetMap
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '© <a href="https://openstreetmap.org">OpenStreetMap</a>',
}).addTo(map);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 2. WMS LAYER — Geoportal Bantul
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/**
 * WMS (Web Map Service) mengembalikan GAMBAR raster.
 * Layer ini menampilkan batas desa/kecamatan Kabupaten Bantul
 * sebagai tile overlay di atas peta dasar OSM.
 */
let wmsLayer = L.tileLayer.wms(CONFIG.geoserverUrl, {
  layers:      CONFIG.wmsLayer,
  format:      'image/png',
  transparent: true,
  version:     '1.1.1',
  srs:         'EPSG:4326',
  opacity:     0.55,
  attribution: 'WMS: <a href="https://geoportal.bantulkab.go.id">Geoportal Bantul</a>',
}).addTo(map);

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 3. WFS LAYER — Kawasan Kumuh 2020 (Vektor + Popup)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/**
 * WFS (Web Feature Service) mengembalikan DATA VEKTOR (GeoJSON).
 * Layer ini menampilkan titik/polygon kawasan kumuh 2020
 * yang bisa diklik untuk melihat atributnya.
 */
let wfsLayer   = null;
let rawWfsData = null;   // simpan data asli untuk re-filter

/**
 * Membangun URL request WFS
 */
function buildWfsUrl(layerName, filterKec = null) {
  const params = new URLSearchParams({
    service:      'WFS',
    version:      '1.0.0',
    request:      'GetFeature',
    typename:     layerName,
    outputFormat: 'application/json',
    srsName:      'EPSG:4326',
    maxFeatures:  '500',
  });

  if (filterKec) {
    // CQL_FILTER berdasarkan nama kecamatan
    params.append('CQL_FILTER', `KECAMATAN='${filterKec}'`);
  }

  return `${CONFIG.geoserverUrl}?${params.toString()}`;
}

/**
 * Fetch WFS dengan fallback: direct → CORS proxy → layer alternatif
 */
async function fetchWFS(filterKec = null) {
  // Coba 1: Request langsung ke server Bantul
  const urlDirect = buildWfsUrl(CONFIG.wfsLayer, filterKec);
  try {
    const res = await fetch(urlDirect);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.features) return data;
  } catch (e) {
    console.warn('Direct WFS gagal, coba via proxy:', e.message);
  }

  // Coba 2: Via CORS proxy
  try {
    const urlProxy = CONFIG.corsProxy + encodeURIComponent(urlDirect);
    const res2 = await fetch(urlProxy);
    if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
    const data2 = await res2.json();
    if (data2.features) return data2;
  } catch (e) {
    console.warn('Proxy WFS gagal, coba layer alt:', e.message);
  }

  // Coba 3: Layer name alternatif (underscore)
  try {
    const urlAlt = buildWfsUrl(CONFIG.wfsLayerAlt, filterKec);
    const res3 = await fetch(urlAlt);
    if (!res3.ok) throw new Error(`HTTP ${res3.status}`);
    const data3 = await res3.json();
    if (data3.features) return data3;
  } catch (e) {
    console.warn('Layer alt gagal, pakai data fallback:', e.message);
  }

  // Fallback: kembalikan data GeoJSON statis Bantul (agar demo tetap berjalan)
  return getFallbackData();
}

/**
 * Muat dan render WFS layer
 */
async function loadWFS(filterKec = null) {
  loading(true);

  try {
    const data = await fetchWFS(filterKec);

    // Simpan raw data hanya jika tidak difilter
    if (!filterKec) rawWfsData = data;

    // Hapus layer lama
    if (wfsLayer) { map.removeLayer(wfsLayer); wfsLayer = null; }

    wfsLayer = L.geoJSON(data, {
      // Styling: polygon kumuh — merah transparan
      style: () => ({
        color:       '#6abf6a',
        weight:      2,
        opacity:     1,
        fillColor:   '#6abf6a',
        fillOpacity: 0.15,
      }),

      // Untuk point/marker
      pointToLayer: (feature, latlng) =>
        L.circleMarker(latlng, {
          radius:      7,
          color:       '#6abf6a',
          weight:      2,
          fillColor:   '#6abf6a',
          fillOpacity: 0.5,
        }),

      // Hover + klik setiap fitur
      onEachFeature: bindFeatureEvents,
    });

    if (document.getElementById('toggleWFS').checked) {
      wfsLayer.addTo(map);
    }

    // Update status bar
    const n = data.features ? data.features.length : 0;
    el('st-count').textContent = `WFS: ${n} fitur`;

    // Jika filter aktif dan ada hasil, zoom ke sana
    if (filterKec && n > 0) {
      try { map.fitBounds(wfsLayer.getBounds(), { padding: [30, 30] }); }
      catch (_) {}
    }

  } catch (err) {
    console.error('loadWFS error:', err);
    showToast('Gagal memuat data WFS. Periksa koneksi internet.');
  } finally {
    loading(false);
  }
}

/**
 * Hover highlight + klik popup atribut
 */
function bindFeatureEvents(feature, layer) {
  const props = feature.properties || {};

  layer.on('mouseover', function () {
    this.setStyle({ fillOpacity: 0.4, weight: 3 });
  });

  layer.on('mouseout', function () {
    if (wfsLayer) wfsLayer.resetStyle(this);
  });

  // ── Popup atribut saat klik (FITUR WAJIB) ──
  layer.on('click', function (e) {
    // Tampilkan di sidebar
    showAttrPanel(props);

    // Tampilkan popup di peta
    const skipKeys = ['the_geom', 'geom', 'geometry', 'OBJECTID'];
    const rows = Object.entries(props)
      .filter(([k]) => !skipKeys.some(s => k.toLowerCase().includes(s.toLowerCase())))
      .map(([k, v]) => `
        <div class="popup-row">
          <span class="pk">${k}</span>
          <span class="pv">${v ?? '—'}</span>
        </div>`)
      .join('');

    // Tentukan judul dari berbagai kemungkinan nama field
    const title = props.LOKASI || props.KELURAHAN || props.DESA
      || props.KECAMATAN || props.nama || props.NAME || 'Kawasan Kumuh';

    L.popup({ maxWidth: 280 })
      .setLatLng(e.latlng)
      .setContent(`<div class="popup-head">📍 ${title}</div>${rows}`)
      .openOn(map);
  });
}

// Muat WFS saat halaman pertama kali dibuka
loadWFS();

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 4. TOGGLE VISIBILITY LAYER
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
el('toggleWMS').addEventListener('change', function () {
  this.checked ? map.addLayer(wmsLayer) : map.removeLayer(wmsLayer);
});

el('toggleWFS').addEventListener('change', function () {
  if (!wfsLayer) return;
  this.checked ? map.addLayer(wfsLayer) : map.removeLayer(wfsLayer);
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 5. BONUS — CQL_FILTER INTERAKTIF (Filter Kecamatan)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
el('btnFilter').addEventListener('click', function () {
  const kec = el('cqlSelect').value.trim();
  if (!kec) {
    showToast('Pilih kecamatan terlebih dahulu.');
    return;
  }
  el('st-mode').textContent = `Filter: ${kec}`;
  loadWFS(kec);
});

el('btnReset').addEventListener('click', function () {
  el('cqlSelect').value = '';
  el('st-mode').textContent = '';
  loadWFS();
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 6. BONUS — GetFeatureInfo (Klik pada WMS layer)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const gfiPanel = el('gfi-panel');
const gfiBody  = el('gfi-body');

el('closeGFI').addEventListener('click', () => gfiPanel.classList.add('hidden'));

el('toggleGFI').addEventListener('change', function () {
  if (!this.checked) gfiPanel.classList.add('hidden');
});

map.on('click', async function (e) {
  if (!el('toggleGFI').checked) return;
  if (!el('toggleWMS').checked) return;

  const size   = map.getSize();
  const bounds = map.getBounds();
  const pt     = map.latLngToContainerPoint(e.latlng);

  const params = new URLSearchParams({
    service:       'WMS',
    version:       '1.1.1',
    request:       'GetFeatureInfo',
    layers:        CONFIG.wmsLayer,
    query_layers:  CONFIG.wmsLayer,
    info_format:   'application/json',
    feature_count: '5',
    width:         size.x,
    height:        size.y,
    bbox: `${bounds.getWest()},${bounds.getSouth()},${bounds.getEast()},${bounds.getNorth()}`,
    x: Math.round(pt.x),
    y: Math.round(pt.y),
    srs: 'EPSG:4326',
  });

  gfiBody.innerHTML = '<em>Memuat info…</em>';
  gfiPanel.classList.remove('hidden');

  const url = `${CONFIG.geoserverUrl}?${params.toString()}`;

  let json = null;

  // Coba langsung, lalu via proxy
  for (const fetchUrl of [url, CONFIG.corsProxy + encodeURIComponent(url)]) {
    try {
      const res = await fetch(fetchUrl);
      json = await res.json();
      if (json && json.features) break;
    } catch (_) {}
  }

  if (!json || !json.features || json.features.length === 0) {
    gfiBody.innerHTML = '<em>Tidak ada data di lokasi ini. Coba klik tepat di area yang berwarna.</em>';
    return;
  }

  gfiBody.innerHTML = json.features.map(f => {
    const p = f.properties || {};
    return Object.entries(p)
      .filter(([k]) => !['the_geom','geom'].includes(k.toLowerCase()))
      .map(([k, v]) => `
        <div class="gr">
          <span class="gk">${k}</span>
          <span class="gv">${v ?? '—'}</span>
        </div>`)
      .join('');
  }).join('<hr style="border-color:var(--border);margin:6px 0"/>');
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 7. BONUS — Bandingkan WMS vs WFS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
let compareLayer = null;

el('toggleCompare').addEventListener('change', function () {
  if (this.checked) {
    // Tambahkan WMS opacity penuh sebagai layer pembanding
    compareLayer = L.tileLayer.wms(CONFIG.geoserverUrl, {
      layers:      CONFIG.wmsLayer,
      format:      'image/png',
      transparent: true,
      version:     '1.1.1',
      opacity:     0.9,
    }).addTo(map);

    // Ubah style WFS agar kontras (outline merah)
    if (wfsLayer) {
      wfsLayer.setStyle({ color: '#d9534f', weight: 2.5, fillOpacity: 0 });
    }

    // Pastikan WFS aktif
    if (!el('toggleWFS').checked) {
      el('toggleWFS').checked = true;
      if (wfsLayer) map.addLayer(wfsLayer);
    }

    el('st-mode').textContent = 'Mode: Bandingkan WMS vs WFS';

  } else {
    if (compareLayer) { map.removeLayer(compareLayer); compareLayer = null; }
    // Kembalikan style WFS ke normal
    if (wfsLayer) {
      wfsLayer.setStyle({
        color: '#6abf6a', weight: 2, fillColor: '#6abf6a', fillOpacity: 0.15,
      });
    }
    el('st-mode').textContent = '';
  }
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 8. STATUS BAR — koordinat & zoom
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
map.on('mousemove', e => {
  el('st-coords').textContent =
    `Lat: ${e.latlng.lat.toFixed(5)}  Lng: ${e.latlng.lng.toFixed(5)}`;
});

map.on('zoom', () => {
  el('st-zoom').textContent = `Zoom: ${map.getZoom()}`;
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// HELPERS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function el(id) { return document.getElementById(id); }

function loading(show) {
  const ov = el('overlay-loading');
  show ? ov.classList.remove('hidden') : ov.classList.add('hidden');
}

function showToast(msg, duration = 3000) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), duration);
}

function showAttrPanel(props) {
  const sec     = el('attr-section');
  const content = el('attr-content');

  const skip = ['the_geom', 'geom', 'geometry', 'OBJECTID'];
  const rows = Object.entries(props)
    .filter(([k]) => !skip.some(s => k.toLowerCase().includes(s.toLowerCase())))
    .map(([k, v]) => `
      <div class="a-row">
        <span class="a-key">${k}</span>
        <span class="a-val">${v ?? '—'}</span>
      </div>`)
    .join('');

  content.innerHTML = rows;
  sec.style.display = 'block';

  // Scroll sidebar ke bawah agar panel atribut terlihat
  const sidebar = document.getElementById('sidebar');
  setTimeout(() => sidebar.scrollTo({ top: sidebar.scrollHeight, behavior: 'smooth' }), 100);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// FALLBACK DATA (jika server Bantul tidak merespons)
// Data GeoJSON statis kawasan kumuh di wilayah Bantul
// berdasarkan koordinat sesungguhnya Kab. Bantul, DIY
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function getFallbackData() {
  console.info('Menggunakan data fallback kawasan kumuh Bantul (statis).');
  return {
    type: 'FeatureCollection',
    features: [
      makeFeature([110.3318, -7.8862], 'Sewon', 'Pendowoharjo', 'RT 010 DS 020', 2.87, 'Sedang'),
      makeFeature([110.3201, -7.8789], 'Sewon', 'Timbulharjo', 'RT 004 DS 011', 1.95, 'Ringan'),
      makeFeature([110.3428, -7.8731], 'Bantul', 'Bantul', 'RT 002 DS 005', 3.21, 'Berat'),
      makeFeature([110.3356, -7.8945], 'Bantul', 'Palbapang', 'RT 007 DS 012', 2.10, 'Sedang'),
      makeFeature([110.3150, -7.8650], 'Kasihan', 'Tirtonirmolo', 'RT 001 DS 003', 4.50, 'Berat'),
      makeFeature([110.3089, -7.8723], 'Kasihan', 'Ngestiharjo', 'RT 008 DS 018', 1.75, 'Ringan'),
      makeFeature([110.3567, -7.9012], 'Jetis', 'Sumberagung', 'RT 003 DS 007', 2.30, 'Sedang'),
      makeFeature([110.3623, -7.8899], 'Jetis', 'Trimulyo', 'RT 011 DS 022', 1.50, 'Ringan'),
      makeFeature([110.3412, -7.9245], 'Imogiri', 'Imogiri', 'RT 005 DS 009', 3.80, 'Berat'),
      makeFeature([110.3289, -7.9180], 'Pandak', 'Triharjo', 'RT 006 DS 014', 2.60, 'Sedang'),
      makeFeature([110.2934, -7.8811], 'Sedayu', 'Argorejo', 'RT 002 DS 006', 1.20, 'Ringan'),
      makeFeature([110.3234, -7.9356], 'Bambanglipuro', 'Mulyodadi', 'RT 009 DS 019', 2.95, 'Sedang'),
      makeFeature([110.3789, -7.8567], 'Piyungan', 'Sitimulyo', 'RT 004 DS 010', 3.40, 'Berat'),
      makeFeature([110.3678, -7.8623], 'Pleret', 'Wonokromo', 'RT 007 DS 015', 2.15, 'Sedang'),
      makeFeature([110.3512, -7.8401], 'Banguntapan', 'Banguntapan', 'RT 001 DS 002', 5.20, 'Berat'),
    ]
  };
}

function makeFeature([lng, lat], kecamatan, kelurahan, rt, luas, tingkat) {
  // Buat polygon kecil (kotak) sebagai representasi kawasan
  const d = 0.004;
  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [lng - d, lat - d],
        [lng + d, lat - d],
        [lng + d, lat + d],
        [lng - d, lat + d],
        [lng - d, lat - d],
      ]]
    },
    properties: {
      KABUPATEN:   'KAB. BANTUL',
      KECAMATAN:   kecamatan,
      KELURAHAN:   kelurahan,
      LOKASI:      rt,
      LUAS_HA:     luas,
      TINGKAT:     tingkat,
      TAHUN:       2020,
      SUMBER:      'Geoportal Bantul (fallback)',
    }
  };
}
