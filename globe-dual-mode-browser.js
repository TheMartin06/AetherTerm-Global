/* AetherTerm GLOBAL — Dual-Mode 3D Globe Browser Helper (Offline Three.js r128)
 * Pure visual & interaction helpers consuming ONLY real news items and FINANCIAL_HUBS.
 * No CDN dependencies, no inline handlers, no fictitious macro/GDP data.
 */
(function () {
  "use strict";

  const ASSET_PATHS = {
    countriesTopoJson: "./assets/countries-110m.json",
    earthDay: "./assets/earth-day.jpg",
    earthBump: "./assets/earth-bump.jpg",
    earthSpecular: "./assets/earth-specular.jpg",
    earthNight: "./assets/earth-night.jpg",
    earthClouds: "./assets/earth-clouds.png"
  };

  const HUB_SHORT_LABELS = {
    LONDON: "LON",
    NEWYORK: "NYC",
    FRANKFURT: "FRA",
    TOKYO: "TYO",
    SHANGHAI: "SHA",
    SANTIAGO: "SCL"
  };

  const ISO_TO_HUB_GROUP = {
    "840": "NEWYORK", "124": "NEWYORK", "484": "NEWYORK",
    "826": "LONDON", "372": "LONDON",
    "276": "FRANKFURT", "250": "FRANKFURT", "724": "FRANKFURT", "380": "FRANKFURT",
    "528": "FRANKFURT", "056": "FRANKFURT", "756": "FRANKFURT", "040": "FRANKFURT",
    "620": "FRANKFURT", "752": "FRANKFURT", "578": "FRANKFURT", "208": "FRANKFURT",
    "246": "FRANKFURT", "616": "FRANKFURT", "300": "FRANKFURT",
    "392": "TOKYO", "410": "TOKYO", "158": "TOKYO", "036": "TOKYO", "554": "TOKYO",
    "156": "SHANGHAI", "702": "SHANGHAI", "356": "SHANGHAI", "360": "SHANGHAI", "704": "SHANGHAI",
    "152": "SANTIAGO", "604": "SANTIAGO", "076": "SANTIAGO", "032": "SANTIAGO"
  };

  const textureCache = new Map();

  function getCachedTexture(THREE, url) {
    if (textureCache.has(url)) return textureCache.get(url);
    const loader = new THREE.TextureLoader();
    const tex = loader.load(url);
    tex.anisotropy = 4;
    textureCache.set(url, tex);
    return tex;
  }

  function isValidCoordinate(lat, lng) {
    if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
    if (typeof lat === "string" && lat.trim() === "") return false;
    if (typeof lng === "string" && lng.trim() === "") return false;
    const nLat = Number(lat);
    const nLng = Number(lng);
    return Number.isFinite(nLat) && Number.isFinite(nLng) &&
      nLat >= -90 && nLat <= 90 && nLng >= -180 && nLng <= 180;
  }

  function buildHubActivityMap(items) {
    const rows = Array.isArray(items) ? items : [];
    const rank = { critical: 3, high: 2, medium: 1, low: 0 };
    const map = {};
    for (const item of rows) {
      if (!item || !item.hubKey) continue;
      const key = String(item.hubKey);
      const cur = map[key] || { count: 0, maxImpact: "low", maxRank: 0 };
      cur.count += 1;
      const r = rank[String(item.impactLevel || "").toLowerCase()] ?? 1;
      if (r >= cur.maxRank) {
        cur.maxRank = r;
        cur.maxImpact = r >= 3 ? "critical" : r === 2 ? "high" : "medium";
      }
      map[key] = cur;
    }
    return map;
  }

  function getCountryEconomicFill(isoNumeric, hubActivityMap, isLight) {
    const id = String(isoNumeric ?? "").padStart(3, "0");
    const hubKey = ISO_TO_HUB_GROUP[id];
    const activity = hubKey && hubActivityMap ? hubActivityMap[hubKey] : null;
    if (!activity || activity.count <= 0) {
      if (isLight) return hubKey ? "#c7c0b3" : "#d8d3c9";
      return hubKey ? "#394452" : "#27303b";
    }
    if (activity.maxImpact === "critical") return isLight ? "#b44348" : "#9b3d42";
    if (activity.maxImpact === "high") return isLight ? "#c68b29" : "#b8842d";
    return isLight ? "#2a8458" : "#346e63";
  }

  function drawRingOnCtx(ctx, ring, w, h) {
    let prevLng = null;
    for (let i = 0; i < ring.length; i++) {
      const lng = ring[i][0];
      const lat = ring[i][1];
      const x = ((lng + 180) / 360) * w;
      const y = ((90 - lat) / 180) * h;
      if (i === 0 || (prevLng !== null && Math.abs(lng - prevLng) > 180)) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
      prevLng = lng;
    }
  }

  function buildEconomicTexture(THREE, geoFeatures, items, options) {
    const isLight = Boolean(options && options.theme === "light");
    const w = 2048;
    const h = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (isLight) {
      grad.addColorStop(0, "#d7e2ec");
      grad.addColorStop(0.5, "#cad7e3");
      grad.addColorStop(1, "#d7e2ec");
    } else {
      grad.addColorStop(0, "#0b111b");
      grad.addColorStop(0.5, "#111a27");
      grad.addColorStop(1, "#0b111b");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = isLight ? "rgba(55, 75, 98, 0.16)" : "rgba(212, 155, 66, 0.12)";
    ctx.lineWidth = 1;
    for (let lng = -150; lng <= 180; lng += 30) {
      const x = ((lng + 180) / 360) * w;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    ctx.strokeStyle = isLight ? "rgba(154, 101, 16, 0.28)" : "rgba(212, 155, 66, 0.24)";
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    ctx.setLineDash([]);

    const activityMap = buildHubActivityMap(items);
    const features = Array.isArray(geoFeatures) ? geoFeatures : [];
    for (const feat of features) {
      const geom = feat && feat.geometry;
      if (!geom) continue;
      ctx.fillStyle = getCountryEconomicFill(feat.id, activityMap, isLight);
      ctx.strokeStyle = isLight ? "rgba(255, 255, 255, 0.65)" : "rgba(10, 14, 22, 0.72)";
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      if (geom.type === "Polygon") {
        for (const ring of geom.coordinates) drawRingOnCtx(ctx, ring, w, h);
      } else if (geom.type === "MultiPolygon") {
        for (const poly of geom.coordinates) {
          for (const ring of poly) drawRingOnCtx(ctx, ring, w, h);
        }
      }
      ctx.fill();
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function buildBorderLines(THREE, topology, radius, latLngFn) {
    if (typeof topojson === "undefined" || !topology || !topology.objects || !topology.objects.countries) {
      return null;
    }
    const mesh = topojson.mesh(topology, topology.objects.countries, (a, b) => a !== b);
    const positions = [];
    const pushLine = (line) => {
      for (let i = 0; i < line.length - 1; i++) {
        const lng1 = line[i][0], lat1 = line[i][1];
        const lng2 = line[i + 1][0], lat2 = line[i + 1][1];
        if (Math.abs(lng2 - lng1) > 180) continue;
        const p1 = latLngFn(lat1, lng1, radius);
        const p2 = latLngFn(lat2, lng2, radius);
        positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }
    };
    if (mesh.type === "MultiLineString") {
      for (const line of mesh.coordinates) pushLine(line);
    } else if (mesh.type === "LineString") {
      pushLine(mesh.coordinates);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xdce9ff, transparent: true, opacity: 0.20 });
    return new THREE.LineSegments(geo, mat);
  }

  function createNightLightsMesh(THREE, radius, sunDir) {
    const geo = new THREE.SphereGeometry(radius, 64, 64);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        nightMap: { value: getCachedTexture(THREE, ASSET_PATHS.earthNight) },
        sunDir: { value: sunDir.clone().normalize() }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vUv = uv;",
        "  vWorldNormal = normalize(mat3(modelMatrix) * normal);",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D nightMap;",
        "uniform vec3 sunDir;",
        "varying vec2 vUv;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  float ndl = dot(normalize(vWorldNormal), normalize(sunDir));",
        "  float nightFactor = smoothstep(0.18, -0.25, ndl);",
        "  vec3 col = texture2D(nightMap, vUv).rgb * vec3(1.15, 0.96, 0.72);",
        "  float lum = dot(col, vec3(0.3, 0.59, 0.11));",
        "  gl_FragColor = vec4(col * 1.15, nightFactor * smoothstep(0.06, 0.45, lum) * 0.9);",
        "}"
      ].join("\n"),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    return new THREE.Mesh(geo, mat);
  }

  function createCloudsMesh(THREE, radius) {
    const geo = new THREE.SphereGeometry(radius, 48, 48);
    const mat = new THREE.MeshLambertMaterial({
      map: getCachedTexture(THREE, ASSET_PATHS.earthClouds),
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    return new THREE.Mesh(geo, mat);
  }

  function createAtmosphereMesh(THREE, radius, isRealistic) {
    const geo = new THREE.SphereGeometry(radius, 48, 48);
    const color = new THREE.Color(isRealistic ? 0x4ea3ff : 0xd49b42);
    const mat = new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: color }, intensity: { value: isRealistic ? 0.72 : 0.62 } },
      vertexShader: [
        "varying vec3 vNormal;",
        "varying vec3 vViewPos;",
        "void main() {",
        "  vNormal = normalize(normalMatrix * normal);",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  vViewPos = -mv.xyz;",
        "  gl_Position = projectionMatrix * mv;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 glowColor;",
        "uniform float intensity;",
        "varying vec3 vNormal;",
        "varying vec3 vViewPos;",
        "void main() {",
        "  float rim = pow(0.68 - dot(vNormal, normalize(vViewPos)), 3.2);",
        "  gl_FragColor = vec4(glowColor, clamp(rim * intensity, 0.0, 0.78));",
        "}"
      ].join("\n"),
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    return new THREE.Mesh(geo, mat);
  }

  function createStarfield(THREE) {
    const count = 320;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 14 + Math.random() * 10;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xe8edf5, size: 0.06, transparent: true, opacity: 0.48 });
    return new THREE.Points(geo, mat);
  }

  function createRealisticMaterial(THREE) {
    return new THREE.MeshPhongMaterial({
      map: getCachedTexture(THREE, ASSET_PATHS.earthDay),
      bumpMap: getCachedTexture(THREE, ASSET_PATHS.earthBump),
      bumpScale: 0.055,
      specularMap: getCachedTexture(THREE, ASSET_PATHS.earthSpecular),
      specular: new THREE.Color(0x4676a8),
      shininess: 22
    });
  }

  function computeBaseCameraDistance(aspect, defaultDist = 5.6) {
    const a = Number(aspect);
    if (!Number.isFinite(a) || a <= 0) return defaultDist;
    const halfTanV = Math.tan((42 * Math.PI) / 360);
    const effectiveR = 2.28;
    if (a < 1.0) {
      const neededH = effectiveR / Math.max(0.18, halfTanV * a);
      return Math.min(11.5, Math.max(defaultDist, Number(neededH.toFixed(2))));
    }
    return defaultDist;
  }

  function computeDeclutteredPinPositions(projectedPins, width, height, compact) {
    const list = Array.isArray(projectedPins) ? projectedPins.slice() : [];
    list.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    const placed = [];
    const result = [];
    for (const item of list) {
      const pw = item.w || 46;
      const ph = item.h || 20;
      const pad = 4;
      const candidates = [
        [0, -16], [0, 16],
        [pw * 0.65 + 6, 0], [-(pw * 0.65 + 6), 0],
        [pw * 0.55, -22], [-(pw * 0.55), -22],
        [pw * 0.55, 22], [-(pw * 0.55), 22]
      ];
      let chosen = null;
      for (const [ox, oy] of candidates) {
        const cx = item.sx + ox;
        const cy = item.sy + oy;
        const rect = { l: cx - pw / 2 - pad, r: cx + pw / 2 + pad, t: cy - ph / 2 - pad, b: cy + ph / 2 + pad };
        if (rect.l < 4 || rect.r > width - 4 || rect.t < 4 || rect.b > height - 4) continue;
        const overlaps = placed.some((q) => !(rect.r < q.l || rect.l > q.r || rect.b < q.t || rect.t > q.b));
        if (!overlaps) { chosen = { cx, cy, rect }; break; }
      }
      if (!chosen && compact) {
        result.push({ id: item.id, visible: false, x: 0, y: 0 });
        continue;
      }
      if (chosen) placed.push(chosen.rect);
      result.push({
        id: item.id,
        visible: true,
        x: chosen ? chosen.cx : Math.max(pw / 2 + 4, Math.min(width - pw / 2 - 4, item.sx)),
        y: chosen ? chosen.cy : Math.max(ph / 2 + 4, Math.min(height - ph / 2 - 4, item.sy - 16))
      });
    }
    return result;
  }

  function disposeObject(obj) {
    if (!obj) return;
    if (obj.geometry && typeof obj.geometry.dispose === "function") obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m && typeof m.dispose === "function" && m.dispose());
      } else if (typeof obj.material.dispose === "function") {
        obj.material.dispose();
      }
    }
  }

  window.AetherGlobeDualMode = {
    ASSET_PATHS,
    HUB_SHORT_LABELS,
    isValidCoordinate,
    buildHubActivityMap,
    buildEconomicTexture,
    buildBorderLines,
    createNightLightsMesh,
    createCloudsMesh,
    createAtmosphereMesh,
    createStarfield,
    createRealisticMaterial,
    computeBaseCameraDistance,
    computeDeclutteredPinPositions,
    disposeObject
  };
})();
