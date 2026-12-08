// Fly World browser client
import { useEffect, useRef, useState } from 'react';
import {
  Viewer, Cartesian3, Cartographic, Math as CesiumMath,
  createWorldTerrainAsync, createOsmBuildingsAsync, CustomShader, LightingModel, UniformType, VaryingType,
  UrlTemplateImageryProvider, ScreenSpaceEventHandler,
  ScreenSpaceEventType, ClockRange, JulianDate,
  sampleTerrainMostDetailed, IonImageryProvider,
} from 'cesium';
import { io, Socket } from 'socket.io-client';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const TOKEN_KEY = 'fly_world_token';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const WEATHER_LAYERS = new Set(['clouds_new', 'precipitation_new', 'pressure_new', 'temp_new', 'wind_new']);

function nightFactor(date: Date, longitude: number, latitude: number) {
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000);
  const declination = 23.44 * Math.PI / 180 * Math.sin((2 * Math.PI / 365) * (day - 81));
  const solarHour = (date.getUTCHours() + date.getUTCMinutes() / 60 + longitude / 15 + 24) % 24;
  const hourAngle = (solarHour - 12) * 15 * Math.PI / 180;
  const lat = latitude * Math.PI / 180;
  const elevation = Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle)) * 180 / Math.PI;
  return 1 - Math.max(0, Math.min(1, (elevation + 5) / 12));
}

function createBuildingWindowShader() {
  return new CustomShader({
    lightingModel: LightingModel.PBR,
    uniforms: { u_night: { type: UniformType.FLOAT, value: 0.0 } },
    varyings: { v_buildingPosition: VaryingType.VEC3, v_buildingNormal: VaryingType.VEC3 },
    vertexShaderText: `
      void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput) {
        v_buildingPosition = vsOutput.positionMC;
        v_buildingNormal = vsInput.attributes.normal;
      }
    `,
    fragmentShaderText: `
      void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
        vec3 n = normalize(v_buildingNormal);
        float wall = 1.0 - smoothstep(0.18, 0.48, abs(n.z));
        vec2 facade = abs(n.x) > abs(n.y)
          ? vec2(v_buildingPosition.y, v_buildingPosition.z)
          : vec2(v_buildingPosition.x, v_buildingPosition.z);
        vec2 cell = facade * vec2(0.82, 0.72);
        vec2 local = fract(cell);
        vec2 id = floor(cell);
        float windowShape = step(0.12, local.x) * step(local.x, 0.84)
                          * step(0.13, local.y) * step(local.y, 0.82);
        float randomValue = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);
        float lit = step(0.38, randomValue);
        float glow = wall * windowShape * lit * u_night;
        material.emissive += vec3(1.0, 0.53, 0.19) * glow * 2.2;
      }
    `
  });
}
type AuthUser = { id: string; nickname: string; profile?: { modelId?: string } };

export default function App() {
  const globe = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const socket = useRef<Socket | null>(null);
  const position = useRef({ lat: 55.7539, lon: 37.6208, height: 120, heading: 0 });
  const weatherLayerRef = useRef<any>(null);
  const layerRequestRef = useRef(0);
  const opacityRef = useRef(0.65);
  const buildingShaderRef = useRef<CustomShader | null>(null);
  const groundHeightRef = useRef(0);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [token, setToken] = useState(localStorage.getItem(TOKEN_KEY) || '');
  const [weather, setWeather] = useState('none');
  const [opacity, setOpacity] = useState(0.65);
  const [map, setMap] = useState('ion');
  const [clock, setClock] = useState('12:00');
  const [search, setSearch] = useState('');
  const [chat, setChat] = useState('');
  const [chatLog, setChatLog] = useState<string[]>([]);
  const [online, setOnline] = useState<any[]>([]);
  const [speed, setSpeed] = useState(80);
  const [notice, setNotice] = useState('');

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const h = new Headers(init.headers || {});
    if (init.body) h.set('Content-Type', 'application/json');
    if (token) h.set('Authorization', `Bearer ${token}`);
    const r = await fetch(API + path, { ...init, headers: h });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  useEffect(() => {
    if (!token) return;
    request<AuthUser>('/api/profile/me').then(setUser).catch(() => {
      localStorage.removeItem(TOKEN_KEY);
      setToken('');
    });
  }, [token]);

  useEffect(() => {
    if (!user || !globe.current || viewer.current) return;
    let alive = true;
    let frameId = 0;
    let handler: ScreenSpaceEventHandler | null = null;
    let buildingShader: CustomShader | null = null;
    let keyDown: ((e: KeyboardEvent) => void) | null = null;
    let keyUp: ((e: KeyboardEvent) => void) | null = null;
    const keys = new Set<string>();

    const sampleGround = async (v: Viewer, lat: number, lon: number) => {
      const sampled = await sampleTerrainMostDetailed(
        v.terrainProvider,
        [Cartographic.fromDegrees(lon, lat)],
      );
      const height = sampled[0]?.height;
      return Number.isFinite(height) ? height as number : 0;
    };

    (async () => {
      try {
        const v = new Viewer(globe.current!, {
          animation: false, timeline: false, baseLayerPicker: false,
          geocoder: false, homeButton: true, sceneModePicker: true,
          navigationHelpButton: true, fullscreenButton: true,
          infoBox: false, selectionIndicator: false, shouldAnimate: true,
        });
        if (!alive) { v.destroy(); return; }
        viewer.current = v;
        v.scene.globe.enableLighting = true;
        v.scene.globe.showWaterEffect = true;
        v.scene.globe.depthTestAgainstTerrain = true;
        v.clock.clockRange = ClockRange.UNBOUNDED;

        const ionToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
        if (ionToken) {
          const { Ion } = await import('cesium');
          Ion.defaultAccessToken = ionToken;
          try {
            v.terrainProvider = await createWorldTerrainAsync({
              requestWaterMask: true,
              requestVertexNormals: true,
            });
            v.scene.globe.showWaterEffect = true;
            setNotice('Реальный рельеф, нормали и маска воды загружены.');
          } catch (terrainError) {
            console.error('Cesium World Terrain:', terrainError);
            setNotice('World Terrain не загрузился. Проверьте Cesium Ion token и доступ к World Terrain.');
          }
          try {
            v.scene.primitives.add(await createOsmBuildingsAsync());
          } catch (buildingError) {
            console.warn('OSM buildings unavailable:', buildingError);
            setNotice('3D-здания недоступны; проверьте доступ Cesium Ion.');
          }
        } else {
          setNotice('Добавьте VITE_CESIUM_ION_TOKEN в Render Static Site Environment.');
        }

        // Spawn with the player's eye 1.7 m above the sampled ground.
        try {
          const initialGround = await sampleGround(v, position.current.lat, position.current.lon);
          groundHeightRef.current = initialGround;
          position.current.height = initialGround + 1.7;
        } catch (terrainError) {
          console.warn('Initial terrain sample failed:', terrainError);
          position.current.height = 3;
        }

        v.camera.flyTo({
          destination: Cartesian3.fromDegrees(position.current.lon, position.current.lat, position.current.height),
          orientation: { heading: 0, pitch: -0.12, roll: 0 },
          duration: 0,
        });

        handler = new ScreenSpaceEventHandler(v.scene.canvas);
        handler.setInputAction(async (event: any) => {
          const ray = v.camera.getPickRay(event.position);
          if (!ray) return;
          const hit = v.scene.globe.pick(ray, v.scene);
          if (!hit) return;
          const c = Cartographic.fromCartesian(hit);
          const lat = CesiumMath.toDegrees(c.latitude);
          const lon = CesiumMath.toDegrees(c.longitude);
          setNotice('Загружаю точную высоту рельефа и перемещаю персонажа…');
          try {
            const ground = await sampleGround(v, lat, lon);
            if (!alive) return;
            groundHeightRef.current = ground;
            position.current.lat = lat;
            position.current.lon = lon;
            position.current.height = ground + 1.7;
            position.current.heading = v.camera.heading;
            v.camera.flyTo({
              destination: Cartesian3.fromDegrees(lon, lat, ground + 1.7),
              orientation: { heading: v.camera.heading, pitch: -0.12, roll: 0 },
              duration: 1.2,
            });
            setNotice(`Персонаж перемещён. Высота поверхности: ${ground.toFixed(1)} м; камера от первого лица.`);
          } catch (terrainError) {
            console.error('Terrain point sample failed:', terrainError);
            setNotice('Не удалось получить высоту этой точки. Проверьте подключение к Cesium World Terrain.');
          }
        }, ScreenSpaceEventType.LEFT_CLICK);

        v.clock.onTick.addEventListener(() => {
          setClock(JulianDate.toDate(v.clock.currentTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        });

        keyDown = (event: KeyboardEvent) => {
          const key = event.key.toLowerCase();
          if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(key)) {
            event.preventDefault();
            keys.add(key);
          }
        };
        keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
        window.addEventListener('keydown', keyDown);
        window.addEventListener('keyup', keyUp);

        let last = performance.now();
        let lastTerrainCheck = 0;
        let terrainCheckInFlight = false;
        const move = (now: number) => {
          if (!alive || v.isDestroyed()) return;
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          const p = position.current;
          const forward = (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
            (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
          const right = (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
            (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
          const heading = v.camera.heading;
          const step = speed * dt / 111320;
          const north = Math.cos(heading) * forward - Math.sin(heading) * right;
          const east = Math.sin(heading) * forward + Math.cos(heading) * right;
          let moved = false;

          if (forward || right) {
            p.lat += north * step;
            p.lon += east * step / Math.max(0.1, Math.cos(p.lat * Math.PI / 180));
            moved = true;
          }
          if (keys.has(' ')) { p.height += speed * dt * 2; moved = true; }
          if (keys.has('shift')) { p.height -= speed * dt * 2; moved = true; }

          if (moved) {
            p.lat = Math.max(-89.9, Math.min(89.9, p.lat));
            p.lon = ((p.lon + 180) % 360 + 360) % 360 - 180;
            const loadedGround = v.scene.globe.getHeight(Cartographic.fromDegrees(p.lon, p.lat));
            if (Number.isFinite(loadedGround)) groundHeightRef.current = loadedGround as number;
            p.height = Math.max(p.height, groundHeightRef.current + 1.7);
            p.heading = heading;
            v.camera.setView({
              destination: Cartesian3.fromDegrees(p.lon, p.lat, p.height),
              orientation: { heading, pitch: v.camera.pitch, roll: 0 },
            });
            socket.current?.emit('player:move', p);

            // Refine collision height from the real terrain periodically, not every frame.
            if (now - lastTerrainCheck > 900 && !terrainCheckInFlight) {
              lastTerrainCheck = now;
              terrainCheckInFlight = true;
              sampleGround(v, p.lat, p.lon).then((ground) => {
                if (!alive) return;
                groundHeightRef.current = ground;
                p.height = Math.max(p.height, ground + 1.7);
              }).catch((terrainError) => {
                console.warn('Terrain collision sample failed:', terrainError);
              }).finally(() => { terrainCheckInFlight = false; });
            }
          }
          frameId = requestAnimationFrame(move);
        };
        frameId = requestAnimationFrame(move);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Cesium initialization failed');
      }
    })();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      if (keyDown) window.removeEventListener('keydown', keyDown);
      if (keyUp) window.removeEventListener('keyup', keyUp);
      handler?.destroy();
      socket.current?.disconnect();
      if (viewer.current && !viewer.current.isDestroyed()) viewer.current.destroy();
      viewer.current = null;
      weatherLayerRef.current = null;
    };
  }, [user]);

  useEffect(() => {
    if (!user || socket.current) return;
    const s = io(API, { auth: { token } });
    socket.current = s;
    s.on('connect_error', e => setError('Realtime: ' + e.message));
    s.on('presence:list', setOnline);
    s.on('chat:message', (m: any) => setChatLog(v => [...v, `${m.nickname}: ${m.body}`]));
    s.on('player:moved', (p: any) => setOnline(v => {
      const rest = v.filter(x => x.id !== p.id);
      return [...rest, p];
    }));
    return () => { s.disconnect(); socket.current = null; };
  }, [user, token]);

  async function auth() {
    setError('');
    try {
      const r = await request<{ token: string; user: AuthUser }>(`/api/auth/${register ? 'register' : 'login'}`, {
        method: 'POST', body: JSON.stringify({ nickname, password }),
      });
      localStorage.setItem(TOKEN_KEY, r.token);
      setToken(r.token);
      setUser(r.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Authentication failed');
    }
  }

  async function find() {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(search)}`);
      const a = await r.json();
      if (!a[0]) throw new Error('Место не найдено');
      const lat = Number(a[0].lat), lon = Number(a[0].lon);
      const v = viewer.current;
      if (!v) return;
      const sampled = await sampleTerrainMostDetailed(v.terrainProvider, [Cartographic.fromDegrees(lon, lat)]);
      const ground = Number.isFinite(sampled[0]?.height) ? sampled[0].height : 0;
      groundHeightRef.current = ground;
      position.current.lat = lat;
      position.current.lon = lon;
      position.current.height = ground + 1.7;
      v.camera.flyTo({
        destination: Cartesian3.fromDegrees(lon, lat, ground + 1.7),
        orientation: { heading: v.camera.heading, pitch: -0.12, roll: 0 },
        duration: 1.5,
      });
      setNotice(`Найдено место. Высота поверхности: ${ground.toFixed(1)} м; вид от первого лица.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
    }
  }

  async function setWeatherLayer(layer: string, mapChoice = map) {
    setWeather(layer);
    const v = viewer.current;
    if (!v) return;
    const requestId = ++layerRequestRef.current;
    weatherLayerRef.current = null;
    v.imageryLayers.removeAll();

    try {
      if (mapChoice === 'ion' && import.meta.env.VITE_CESIUM_ION_TOKEN) {
        try {
          const provider = await IonImageryProvider.fromAssetId(2);
          if (requestId !== layerRequestRef.current) return;
          v.imageryLayers.addImageryProvider(provider);
        } catch (ionError) {
          console.warn('Ion imagery unavailable, falling back to OSM:', ionError);
          v.imageryLayers.addImageryProvider(new UrlTemplateImageryProvider({
            url: OSM_URL, credit: '© OpenStreetMap contributors',
          }));
          setNotice('Cesium Ion imagery недоступна; включена базовая карта OpenStreetMap.');
        }
      } else {
        v.imageryLayers.addImageryProvider(new UrlTemplateImageryProvider({
          url: OSM_URL, credit: '© OpenStreetMap contributors',
        }));
      }

      if (layer === 'none') {
        if (requestId === layerRequestRef.current) setNotice('Базовая карта загружена.');
        return;
      }
      if (!WEATHER_LAYERS.has(layer)) return;
      const key = import.meta.env.VITE_OPENWEATHER_API_KEY;
      if (!key) {
        setNotice('Добавьте VITE_OPENWEATHER_API_KEY в Environment Variables сервиса fly-world-web на Render и пересоберите сайт.');
        return;
      }
      const provider = new UrlTemplateImageryProvider({
        url: `https://tile.openweathermap.org/map/${layer}/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`,
        credit: 'Weather data © OpenWeather',
        maximumLevel: 18,
      });
      if (requestId !== layerRequestRef.current) return;
      const weatherImagery = v.imageryLayers.addImageryProvider(provider);
      weatherImagery.alpha = opacityRef.current;
      weatherLayerRef.current = weatherImagery;
      setNotice(`Слой OpenWeather «${layer}» включён.`);
    } catch (e) {
      console.error('Weather imagery layer failed:', e);
      setNotice('Не удалось загрузить слой карты. Проверьте API key OpenWeather и доступность тайлов.');
    }
  }

  function sendChat() {
    if (!chat.trim()) return;
    socket.current?.emit('chat:send', { body: chat });
    setChat('');
  }

  if (!user) return <main className="auth"><div className="authbox">
    <div className="eyebrow">ONLINE WORLD</div><h1>Fly World</h1>
    <input placeholder="Никнейм" value={nickname} onChange={e => setNickname(e.target.value)} />
    <input placeholder="Пароль" type="password" value={password} onChange={e => setPassword(e.target.value)} />
    <button onClick={auth}>{register ? 'Создать аккаунт' : 'Войти'}</button>
    <a onClick={() => setRegister(!register)}>{register ? 'Уже есть аккаунт?' : 'Регистрация'}</a>
    {error && <p className="error">{error}</p>}
  </div></main>;

  return <main className="game">
    <div ref={globe} className="globe" />
    <header><div><b>FLY WORLD</b><small>Игрок: {user.nickname} · Онлайн: {online.length}</small></div>
      <button onClick={() => { localStorage.removeItem(TOKEN_KEY); setUser(null); setToken(''); }}>Выйти</button>
    </header>
    <aside className="toolbar">
      <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && find()} placeholder="Найти место или координаты" />
      <button onClick={find}>Найти</button>
      <label>Карта<select value={map} onChange={e => { setMap(e.target.value); void setWeatherLayer(weather, e.target.value); }}>
        <option value="ion">Cesium Ion</option><option value="osm">OpenStreetMap</option>
      </select></label>
      <label>Погода<select value={weather} onChange={e => void setWeatherLayer(e.target.value)}>
        <option value="none">Нет</option><option value="clouds_new">Облака</option>
        <option value="precipitation_new">Осадки</option><option value="pressure_new">Давление</option>
        <option value="temp_new">Температура</option><option value="wind_new">Ветер</option>
      </select></label>
      <label>Прозрачность<input type="range" min="0" max="1" step=".05" value={opacity} onChange={e => {
        const value = Number(e.target.value);
        setOpacity(value);
        opacityRef.current = value;
        if (weatherLayerRef.current) weatherLayerRef.current.alpha = value;
      }} /></label>
      <label>Скорость<input type="range" min="5" max="300" value={speed} onChange={e => setSpeed(Number(e.target.value))} /></label>
      <div className="hint">WASD / стрелки — движение относительно направления камеры · Space / Shift — вверх / вниз · клик по Земле — перейти на точку</div>
      <b>Местное время: {clock}</b>{notice && <small>{notice}</small>}{error && <small className="error">{error}</small>}
    </aside>
    <section className="chatbox">
      <div className="chatlog">{chatLog.slice(-6).map((x, i) => <p key={i}>{x}</p>)}</div>
      <div><input value={chat} onChange={e => setChat(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChat()} placeholder="Сообщение всем игрокам" /><button onClick={sendChat}>➤</button></div>
    </section>
  </main>;
}
