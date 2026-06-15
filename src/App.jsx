import { useState, useEffect, useRef } from "react";

/* ------------------------------------------------------------------ */
/*  APEX — a sleek, premium fitness tracker                            */
/*  Standalone build. App data persists in localStorage; progress      */
/*  photos persist in IndexedDB. Fully offline, no network calls.      */
/* ------------------------------------------------------------------ */

const STORE_KEY = "apex-state";

const uid = () => Math.random().toString(36).slice(2, 9);

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
};

const freshToday = () => ({
  date: todayStr(),
  caloriesBurned: 0,
  activeMinutes: 0,
  water: 0,
  food: [],
});

const DEFAULT_STATE = {
  settings: {
    name: "Athlete",
    calorieGoal: 600,
    macroTargets: { calories: 2200, protein: 160, carbs: 220, fat: 70 },
    unit: "lbs",
    restDuration: 90,
    bottleSize: 24,
    waterGoal: 100,
    calc: { sex: "male", age: "", height: "", weight: "", goalWeight: "", weeks: "12", activity: 1.55 },
    split: { days: [], index: 0 },
  },
  today: freshToday(),
  history: [], // newest first
  photos: [], // [{ id, date, note }] — image data lives under apex-photo:<id>
};

/* merge a loaded blob with defaults so shape changes never crash */
function mergeDefaults(loaded) {
  if (!loaded || typeof loaded !== "object") return structuredClone(DEFAULT_STATE);
  return {
    settings: {
      ...DEFAULT_STATE.settings,
      ...(loaded.settings || {}),
      macroTargets: {
        ...DEFAULT_STATE.settings.macroTargets,
        ...((loaded.settings && loaded.settings.macroTargets) || {}),
      },
      calc: {
        ...DEFAULT_STATE.settings.calc,
        ...((loaded.settings && loaded.settings.calc) || {}),
      },
      split: (() => {
        const raw = (loaded.settings && loaded.settings.split) || {};
        const days = Array.isArray(raw.days) ? raw.days : [];
        const index = days.length ? Math.min(Math.max(0, raw.index || 0), days.length - 1) : 0;
        return { days, index };
      })(),
    },
    today: { ...freshToday(), ...(loaded.today || {}) },
    history: Array.isArray(loaded.history) ? loaded.history : [],
    photos: Array.isArray(loaded.photos) ? loaded.photos : [],
  };
}

/* ----- persistence: localStorage for app data ----- */
async function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function persistState(state) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    /* quota or private mode — stay in-memory for the session */
  }
}

/* ----- photos: IndexedDB (proper home for image blobs on a phone) ----- */
const PHOTO_DB = "apex-db";
const PHOTO_STORE = "photos";
function openPhotoDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PHOTO_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(PHOTO_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function savePhoto(id, dataUrl) {
  try {
    const db = await openPhotoDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(PHOTO_STORE, "readwrite");
      tx.objectStore(PHOTO_STORE).put(dataUrl, id);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    /* ignore */
  }
}
async function loadPhoto(id) {
  try {
    const db = await openPhotoDB();
    return await new Promise((res, rej) => {
      const tx = db.transaction(PHOTO_STORE, "readonly");
      const rq = tx.objectStore(PHOTO_STORE).get(id);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => rej(rq.error);
    });
  } catch {
    return null;
  }
}
async function deletePhotoBlob(id) {
  try {
    const db = await openPhotoDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(PHOTO_STORE, "readwrite");
      tx.objectStore(PHOTO_STORE).delete(id);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    /* ignore */
  }
}

/* downscale + compress an image file to a small JPEG data URL */
function compressImage(file, maxDim = 760, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width >= height && width > maxDim) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else if (height > maxDim) {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = reject;
    img.src = url;
  });
}

/* ------------------------------ icons ----------------------------- */
const I = {
  dash: (
    <polyline points="3 12 7 12 10 5 14 19 17 12 21 12" />
  ),
  workout: (
    <g>
      <line x1="2" y1="12" x2="5" y2="12" />
      <rect x="5" y="8" width="3" height="8" rx="1" />
      <line x1="8" y1="12" x2="16" y2="12" />
      <rect x="16" y="8" width="3" height="8" rx="1" />
      <line x1="19" y1="12" x2="22" y2="12" />
    </g>
  ),
  history: (
    <g>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 16 14" />
    </g>
  ),
  nutrition: (
    <path d="M12 3c.4 2.4 2 3.4 3.2 5C16.4 9.6 17 11 17 13a5 5 0 0 1-10 0c0-1.6.7-2.8 1.6-3.6.2 1 .9 1.7 1.6 2C10.4 9 9.5 6.6 12 3z" />
  ),
  settings: (
    <g>
      <line x1="4" y1="8" x2="20" y2="8" />
      <circle cx="9" cy="8" r="2.2" />
      <line x1="4" y1="16" x2="20" y2="16" />
      <circle cx="15" cy="16" r="2.2" />
    </g>
  ),
  plus: <g><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></g>,
  check: <polyline points="20 6 9 17 4 12" />,
  drop: <path d="M12 3c4 5 6 7.4 6 11a6 6 0 0 1-12 0c0-3.6 2-6 6-11z" />,
  x: <g><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></g>,
  chevron: <polyline points="6 9 12 15 18 9" />,
  camera: (
    <g>
      <path d="M4 7h3l1.8-2h6.4L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.2" />
    </g>
  ),
  trash: (
    <g>
      <polyline points="4 7 20 7" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M9 7V4h6v3" />
    </g>
  ),
};

function Icon({ name, size = 22, fill = "none", strokeWidth = 2, style }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={fill}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden="true"
    >
      {I[name]}
    </svg>
  );
}

/* --------------------------- small parts -------------------------- */
function StatCard({ label, value, unit, accent }) {
  return (
    <div className="card stat">
      <div className="stat-top">
        <span className="dot" style={{ background: accent }} />
        <span className="stat-label">{label}</span>
      </div>
      <div className="stat-value">
        {value}
        {unit && <span className="stat-unit">{unit}</span>}
      </div>
    </div>
  );
}

function Bar({ value, target, color, label, unit }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span className="bar-label">{label}</span>
        <span className="bar-nums">
          <b>{Math.round(value)}</b>
          <span className="bar-target">
            {" "}/ {target}{unit}
          </span>
        </span>
      </div>
      <div className="bar-track">
        <div
          className="bar-fill"
          style={{ width: `${pct}%`, background: color, boxShadow: `0 0 12px ${color}55` }}
        />
      </div>
    </div>
  );
}

function Ring({ pct, label, sub }) {
  const R = 78;
  const C = 2 * Math.PI * R;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = C - (clamped / 100) * C;
  return (
    <div className="ring-wrap">
      <svg viewBox="0 0 200 200" className="ring" width="200" height="200">
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r={R} className="ring-track" />
        <circle
          cx="100"
          cy="100"
          r={R}
          className="ring-prog"
          stroke="url(#ringGrad)"
          strokeDasharray={C}
          strokeDashoffset={offset}
          transform="rotate(-90 100 100)"
        />
      </svg>
      <div className="ring-center">
        <div className="ring-pct">{Math.round(clamped)}%</div>
        <div className="ring-label">{label}</div>
        {sub && <div className="ring-sub">{sub}</div>}
      </div>
    </div>
  );
}

/* ============================== APP ============================== */
export default function App() {
  const [state, setState] = useState(DEFAULT_STATE);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState("dashboard");

  // live workout session (in memory until saved)
  const [session, setSession] = useState(null);
  const timerRef = useRef(null);

  // rest timer
  const [rest, setRest] = useState(null);
  const restRef = useRef(null);

  const { settings } = state;

  /* ---- load on mount ---- */
  useEffect(() => {
    (async () => {
      const raw = await loadState();
      let merged = mergeDefaults(raw);
      if (merged.today.date !== todayStr()) merged.today = freshToday();
      setState(merged);
      setLoaded(true);
    })();
  }, []);

  /* ---- debounced persist ---- */
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => persistState(state), 400);
    return () => clearTimeout(t);
  }, [state, loaded]);

  /* ---- live session timer ---- */
  useEffect(() => {
    if (!session) return;
    timerRef.current = setInterval(
      () => setSession((s) => (s ? { ...s, elapsed: s.elapsed + 1 } : s)),
      1000
    );
    return () => clearInterval(timerRef.current);
  }, [session?.startedAt]);

  /* ---- rest timer ---- */
  function startRest() {
    const dur = settings.restDuration;
    setRest({ remaining: dur, total: dur });
    clearInterval(restRef.current);
    restRef.current = setInterval(() => {
      setRest((r) => {
        if (!r) return r;
        if (r.remaining <= 1) {
          clearInterval(restRef.current);
          return null;
        }
        return { ...r, remaining: r.remaining - 1 };
      });
    }, 1000);
  }
  function stopRest() {
    clearInterval(restRef.current);
    setRest(null);
  }
  useEffect(() => () => {
    clearInterval(restRef.current);
    clearInterval(timerRef.current);
  }, []);

  /* ---- derived ---- */
  const todayHistory = state.history.filter((h) => h.date === todayStr());
  const todayVolume = todayHistory.reduce((t, h) => t + h.totalVolume, 0);
  const calPct = settings.calorieGoal > 0 ? (state.today.caloriesBurned / settings.calorieGoal) * 100 : 0;

  const consumed = state.today.food.reduce(
    (a, f) => ({
      calories: a.calories + (f.calories || 0),
      protein: a.protein + (f.protein || 0),
      carbs: a.carbs + (f.carbs || 0),
      fat: a.fat + (f.fat || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  function lastExercise(name) {
    const key = name.trim().toLowerCase();
    for (const h of state.history) {
      const m = h.exercises.find((e) => e.name.toLowerCase() === key);
      if (m) return m;
    }
    return null;
  }

  /* ---- split rotation ---- */
  const splitDays = settings.split.days;
  const splitIdx = splitDays.length ? settings.split.index % splitDays.length : 0;
  const currentDay = splitDays.length ? splitDays[splitIdx] : null;
  // the next actual training focus, skipping any rest entries
  function nextTrainingFocus() {
    if (!splitDays.length) return null;
    for (let i = 0; i < splitDays.length; i++) {
      const d = splitDays[(splitIdx + i) % splitDays.length];
      if (!d.rest) return d.label;
    }
    return null;
  }
  function advanceSplit() {
    setState((st) => {
      const days = st.settings.split.days;
      if (!days.length) return st;
      return {
        ...st,
        settings: {
          ...st.settings,
          split: { ...st.settings.split, index: (st.settings.split.index + 1) % days.length },
        },
      };
    });
  }

  /* ---- session actions ---- */
  function startSession(focus) {
    const f = focus != null ? focus : currentDay && !currentDay.rest ? currentDay.label : null;
    if (!session) setSession({ startedAt: Date.now(), elapsed: 0, exercises: [], focus: f || null });
    setTab("workout");
  }
  function addExercise(name) {
    const n = name.trim();
    if (!n) return;
    setSession((s) => ({
      ...s,
      exercises: [...s.exercises, { id: uid(), name: n, sets: [] }],
    }));
  }
  function removeExercise(id) {
    setSession((s) => ({ ...s, exercises: s.exercises.filter((e) => e.id !== id) }));
  }
  function addSet(exId) {
    setSession((s) => ({
      ...s,
      exercises: s.exercises.map((e) => {
        if (e.id !== exId) return e;
        const last = e.sets[e.sets.length - 1];
        return {
          ...e,
          sets: [
            ...e.sets,
            { id: uid(), reps: last ? last.reps : "", weight: last ? last.weight : "", done: false },
          ],
        };
      }),
    }));
  }
  function updateSet(exId, setId, field, val) {
    setSession((s) => ({
      ...s,
      exercises: s.exercises.map((e) =>
        e.id !== exId
          ? e
          : { ...e, sets: e.sets.map((st) => (st.id !== setId ? st : { ...st, [field]: val })) }
      ),
    }));
  }
  function toggleSet(exId, setId) {
    let nowDone = false;
    setSession((s) => ({
      ...s,
      exercises: s.exercises.map((e) =>
        e.id !== exId
          ? e
          : {
              ...e,
              sets: e.sets.map((st) => {
                if (st.id !== setId) return st;
                nowDone = !st.done;
                return { ...st, done: !st.done };
              }),
            }
      ),
    }));
    setTimeout(() => {
      if (nowDone) startRest();
    }, 0);
  }
  function removeSet(exId, setId) {
    setSession((s) => ({
      ...s,
      exercises: s.exercises.map((e) =>
        e.id !== exId ? e : { ...e, sets: e.sets.filter((st) => st.id !== setId) }
      ),
    }));
  }
  function endSession() {
    if (!session) return;
    const exercises = session.exercises
      .filter((e) => e.sets.length > 0)
      .map((e) => ({
        name: e.name,
        sets: e.sets.map((s) => ({
          reps: Number(s.reps) || 0,
          weight: Number(s.weight) || 0,
          done: !!s.done,
        })),
      }));
    if (exercises.length === 0) {
      setSession(null);
      stopRest();
      return;
    }
    const totalVolume = exercises.reduce(
      (t, e) => t + e.sets.reduce((x, s) => x + s.reps * s.weight, 0),
      0
    );
    const minutes = Math.max(1, Math.round(session.elapsed / 60));
    const entry = {
      id: uid(),
      date: todayStr(),
      durationSec: session.elapsed,
      exercises,
      totalVolume,
      focus: session.focus || null,
    };
    setState((st) => {
      const days = st.settings.split.days;
      const nextIndex = days.length ? (st.settings.split.index + 1) % days.length : st.settings.split.index;
      return {
        ...st,
        history: [entry, ...st.history],
        today: {
          ...st.today,
          activeMinutes: st.today.activeMinutes + minutes,
          caloriesBurned: st.today.caloriesBurned + Math.round(minutes * 7),
        },
        settings: { ...st.settings, split: { ...st.settings.split, index: nextIndex } },
      };
    });
    setSession(null);
    stopRest();
  }

  /* ---- nutrition / water ---- */
  function addFood(food) {
    setState((st) => ({ ...st, today: { ...st.today, food: [{ id: uid(), ...food }, ...st.today.food] } }));
  }
  function removeFood(id) {
    setState((st) => ({ ...st, today: { ...st.today, food: st.today.food.filter((f) => f.id !== id) } }));
  }
  function addWater(d) {
    setState((st) => ({ ...st, today: { ...st.today, water: Math.max(0, st.today.water + d) } }));
  }

  function updateSettings(patch) {
    setState((st) => ({ ...st, settings: { ...st.settings, ...patch } }));
  }

  /* ---- progress photos ---- */
  async function addPhoto(dataUrl) {
    const id = uid();
    await savePhoto(id, dataUrl);
    setState((st) => ({
      ...st,
      photos: [{ id, date: todayStr(), note: "" }, ...st.photos],
    }));
  }
  function updatePhoto(id, patch) {
    setState((st) => ({
      ...st,
      photos: st.photos.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }
  async function removePhoto(id) {
    await deletePhotoBlob(id);
    setState((st) => ({ ...st, photos: st.photos.filter((p) => p.id !== id) }));
  }

  const hr = new Date().getHours();
  const greet = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const dateLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  if (!loaded) {
    return (
      <>
        <Styles />
        <div className="phone center-screen">
          <div className="splash">APEX</div>
        </div>
      </>
    );
  }

  return (
    <>
      <Styles />
      <div className="phone">
        <div key={tab} className="page">
          {tab === "dashboard" && (
            <Dashboard
              greet={greet}
              name={settings.name}
              dateLabel={dateLabel}
              calPct={calPct}
              today={state.today}
              goal={settings.calorieGoal}
              volume={todayVolume}
              unit={settings.unit}
              session={session}
              onStart={startSession}
              currentDay={currentDay}
              nextFocus={nextTrainingFocus()}
              onAdvanceRest={advanceSplit}
              hasSplit={splitDays.length > 0}
            />
          )}
          {tab === "workout" && (
            <Workout
              session={session}
              unit={settings.unit}
              rest={rest}
              onStart={startSession}
              nextFocus={nextTrainingFocus()}
              onAddExercise={addExercise}
              onRemoveExercise={removeExercise}
              onAddSet={addSet}
              onUpdateSet={updateSet}
              onToggleSet={toggleSet}
              onRemoveSet={removeSet}
              onEnd={endSession}
              lastExercise={lastExercise}
              restDuration={settings.restDuration}
              onSetRest={(d) => updateSettings({ restDuration: d })}
            />
          )}
          {tab === "history" && <History history={state.history} unit={settings.unit} />}
          {tab === "progress" && (
            <Progress
              photos={state.photos}
              onAdd={addPhoto}
              onUpdate={updatePhoto}
              onRemove={removePhoto}
            />
          )}
          {tab === "nutrition" && (
            <Nutrition
              targets={settings.macroTargets}
              consumed={consumed}
              food={state.today.food}
              water={state.today.water}
              bottleSize={settings.bottleSize}
              waterGoal={settings.waterGoal}
              onAdd={addFood}
              onRemove={removeFood}
              onWater={addWater}
              onSetBottle={(v) => updateSettings({ bottleSize: v })}
            />
          )}
          {tab === "settings" && (
            <Settings settings={settings} onChange={updateSettings} />
          )}
        </div>

        {/* floating rest pill */}
        {rest && (
          <div className="rest-pill">
            <span className="rest-dot" />
            <span className="rest-time">{fmt(rest.remaining)}</span>
            <span className="rest-label">REST</span>
            <button className="rest-skip" onClick={stopRest}>
              Skip
            </button>
          </div>
        )}

        <nav className="nav">
          {[
            ["dashboard", "dash", "Home"],
            ["workout", "workout", "Train"],
            ["history", "history", "History"],
            ["progress", "camera", "Progress"],
            ["nutrition", "nutrition", "Fuel"],
            ["settings", "settings", "Settings"],
          ].map(([key, icon, label]) => (
            <button
              key={key}
              className={`nav-btn ${tab === key ? "active" : ""}`}
              onClick={() => setTab(key)}
              aria-label={label}
              aria-current={tab === key}
            >
              <Icon name={icon} size={22} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>
    </>
  );
}

/* ------------------------- DASHBOARD ------------------------- */
function Dashboard({
  greet,
  name,
  dateLabel,
  calPct,
  today,
  goal,
  volume,
  unit,
  session,
  onStart,
  currentDay,
  nextFocus,
  onAdvanceRest,
  hasSplit,
}) {
  const isRest = hasSplit && currentDay && currentDay.rest;
  return (
    <div className="stack">
      <header className="head">
        <p className="eyebrow">{dateLabel}</p>
        <h1>
          {greet},<br />
          <span className="grad">{name}</span>
        </h1>
      </header>

      <section className="card ring-card">
        <Ring
          pct={calPct}
          label="of daily goal"
          sub={`${today.caloriesBurned} / ${goal} kcal burned`}
        />
      </section>

      <div className="grid2">
        <StatCard label="Calories Burned" value={today.caloriesBurned} unit="kcal" accent="#7C3AED" />
        <StatCard label="Volume Lifted" value={volume.toLocaleString()} unit={unit} accent="#06B6D4" />
        <StatCard label="Water" value={today.water} unit="oz" accent="#22D3EE" />
        <StatCard label="Active" value={today.activeMinutes} unit="min" accent="#F59E0B" />
      </div>

      {/* up next / today's focus */}
      <section className="card focus-card">
        {session ? (
          <>
            <div>
              <p className="eyebrow">In progress{session.focus ? ` · ${session.focus}` : ""}</p>
              <p className="focus-title">
                {session.exercises.length} exercise{session.exercises.length === 1 ? "" : "s"} · {fmt(session.elapsed)}
              </p>
            </div>
            <button className="btn primary" onClick={() => onStart()}>
              Resume
            </button>
          </>
        ) : !hasSplit ? (
          <>
            <div>
              <p className="eyebrow">Today's workout</p>
              <p className="focus-title sm">Ready when you are</p>
              <p className="focus-hint">Set a split in Settings to get a daily suggestion.</p>
            </div>
            <button className="btn primary" onClick={() => onStart()}>
              Start
            </button>
          </>
        ) : isRest ? (
          <>
            <div>
              <p className="eyebrow">Up next</p>
              <p className="focus-title">Rest day</p>
              <p className="focus-hint">Then: {nextFocus || "—"}</p>
            </div>
            <div className="focus-actions">
              <button className="btn primary" onClick={onAdvanceRest}>
                Log rest
              </button>
              <button className="btn ghost-btn" onClick={() => onStart(nextFocus)}>
                Train anyway
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="eyebrow">Up next</p>
              <p className="focus-title grad">{currentDay.label}</p>
              <p className="focus-hint">Based on your last session</p>
            </div>
            <button className="btn primary" onClick={() => onStart(currentDay.label)}>
              Start
            </button>
          </>
        )}
      </section>
    </div>
  );
}

/* -------------------------- WORKOUT -------------------------- */
function Workout({
  session,
  unit,
  rest,
  onStart,
  nextFocus,
  onAddExercise,
  onRemoveExercise,
  onAddSet,
  onUpdateSet,
  onToggleSet,
  onRemoveSet,
  onEnd,
  lastExercise,
  restDuration,
  onSetRest,
}) {
  const [nameInput, setNameInput] = useState("");

  if (!session) {
    return (
      <div className="stack">
        <header className="head">
          <p className="eyebrow">Workout</p>
          <h1>Start training</h1>
        </header>
        <div className="empty card">
          <Icon name="workout" size={40} style={{ opacity: 0.5 }} />
          {nextFocus ? (
            <p>
              Up next: <strong style={{ color: "var(--text)" }}>{nextFocus}</strong>
            </p>
          ) : (
            <p>No active session.</p>
          )}
          <button className="btn primary wide" onClick={() => onStart()}>
            {nextFocus ? `Start ${nextFocus}` : "Start a workout"}
          </button>
        </div>
      </div>
    );
  }

  const submit = () => {
    onAddExercise(nameInput);
    setNameInput("");
  };

  return (
    <div className="stack">
      <header className="head session-head">
        <div>
          <p className="eyebrow">{session.focus ? `In session · ${session.focus}` : "In session"}</p>
          <h1 className="timer">{fmt(session.elapsed)}</h1>
        </div>
        <button className="btn danger" onClick={onEnd}>
          Finish
        </button>
      </header>

      <div className="rest-config card">
        <span className="rest-config-label">Rest timer</span>
        <div className="seg">
          {[60, 90, 120].map((d) => (
            <button
              key={d}
              className={`seg-btn ${restDuration === d ? "active" : ""}`}
              onClick={() => onSetRest(d)}
            >
              {d}s
            </button>
          ))}
        </div>
      </div>

      {session.exercises.map((ex) => {
        const prev = lastExercise(ex.name);
        const vol = ex.sets.reduce(
          (t, s) => t + (Number(s.reps) || 0) * (Number(s.weight) || 0),
          0
        );
        return (
          <div className="card exercise" key={ex.id}>
            <div className="ex-head">
              <h3>{ex.name}</h3>
              <button className="icon-btn" onClick={() => onRemoveExercise(ex.id)} aria-label="Remove exercise">
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="set-grid set-grid-head">
              <span>SET</span>
              <span>PREV</span>
              <span>{unit.toUpperCase()}</span>
              <span>REPS</span>
              <span />
            </div>

            {ex.sets.map((s, i) => {
              const ghost = prev && prev.sets[i];
              return (
                <div className={`set-grid set-row ${s.done ? "done" : ""}`} key={s.id}>
                  <span className="set-idx">{i + 1}</span>
                  <span className="ghost">
                    {ghost ? `${ghost.reps}×${ghost.weight}` : "—"}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={s.weight}
                    placeholder={ghost ? String(ghost.weight) : "0"}
                    onChange={(e) => onUpdateSet(ex.id, s.id, "weight", e.target.value)}
                  />
                  <input
                    type="number"
                    inputMode="numeric"
                    value={s.reps}
                    placeholder={ghost ? String(ghost.reps) : "0"}
                    onChange={(e) => onUpdateSet(ex.id, s.id, "reps", e.target.value)}
                  />
                  <div className="set-actions">
                    <button
                      className={`check ${s.done ? "on" : ""}`}
                      onClick={() => onToggleSet(ex.id, s.id)}
                      aria-label="Mark set done"
                    >
                      <Icon name="check" size={14} strokeWidth={3} />
                    </button>
                    <button className="icon-btn sm" onClick={() => onRemoveSet(ex.id, s.id)} aria-label="Remove set">
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="ex-foot">
              <button className="btn ghost-btn" onClick={() => onAddSet(ex.id)}>
                <Icon name="plus" size={14} /> Add set
              </button>
              <span className="ex-vol">
                {vol.toLocaleString()} <em>{unit}</em>
              </span>
            </div>
          </div>
        );
      })}

      <div className="card add-ex">
        <input
          value={nameInput}
          placeholder="Add exercise (e.g. Bench Press)"
          onChange={(e) => setNameInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <button className="btn primary" onClick={submit}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </div>
  );
}

/* -------------------------- HISTORY -------------------------- */
function History({ history, unit }) {
  const [open, setOpen] = useState(null);

  // weekly volume: last 7 days
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
    const vol = history.filter((h) => h.date === key).reduce((t, h) => t + h.totalVolume, 0);
    days.push({ key, vol, label: d.toLocaleDateString(undefined, { weekday: "narrow" }) });
  }
  const maxVol = Math.max(1, ...days.map((d) => d.vol));

  return (
    <div className="stack">
      <header className="head">
        <p className="eyebrow">History</p>
        <h1>Your work</h1>
      </header>

      <section className="card chart-card">
        <p className="eyebrow">Weekly volume</p>
        <div className="chart">
          {days.map((d, i) => (
            <div className="chart-col" key={d.key}>
              <div className="chart-bar-track">
                <div
                  className="chart-bar"
                  style={{ height: `${(d.vol / maxVol) * 100}%` }}
                  title={`${d.vol.toLocaleString()} ${unit}`}
                />
              </div>
              <span className="chart-x">{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      {history.length === 0 && (
        <div className="empty card">
          <Icon name="history" size={40} style={{ opacity: 0.5 }} />
          <p>No workouts logged yet.</p>
        </div>
      )}

      {history.map((h) => {
        const isOpen = open === h.id;
        const d = new Date(h.date + "T00:00:00");
        return (
          <div className="card session-card" key={h.id}>
            <button className="session-row" onClick={() => setOpen(isOpen ? null : h.id)}>
              <div>
                <p className="session-date">
                  {h.focus ? <span className="focus-chip">{h.focus}</span> : null}
                  {d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                </p>
                <p className="session-meta">
                  {fmt(h.durationSec)} · {h.totalVolume.toLocaleString()} {unit}
                </p>
              </div>
              <Icon name="chevron" size={18} style={{ transform: isOpen ? "rotate(180deg)" : "none", transition: "transform .25s" }} />
            </button>
            {isOpen && (
              <div className="session-detail">
                {h.exercises.map((e, i) => (
                  <div className="detail-ex" key={i}>
                    <p className="detail-name">{e.name}</p>
                    <div className="detail-sets">
                      {e.sets.map((s, j) => (
                        <span className="pill" key={j}>
                          {s.reps} × {s.weight}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------- PROGRESS -------------------------- */
function Progress({ photos, onAdd, onUpdate, onRemove }) {
  const fileRef = useRef(null);
  const [imgs, setImgs] = useState({}); // id -> dataUrl
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);

  // lazy-load image blobs for any photo we don't have yet
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const p of photos) {
        if (imgs[p.id] === undefined) {
          const data = await loadPhoto(p.id);
          if (cancelled) return;
          setImgs((m) => ({ ...m, [p.id]: data || null }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [photos]);

  const pick = () => fileRef.current && fileRef.current.click();

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImage(file);
      await onAdd(dataUrl);
    } catch {
      /* ignore bad files */
    } finally {
      setBusy(false);
    }
  };

  const open = openId ? photos.find((p) => p.id === openId) : null;
  const niceDate = (d) =>
    new Date(d + "T00:00:00").toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });

  return (
    <div className="stack">
      <header className="head">
        <p className="eyebrow">Progress</p>
        <h1>Your changes</h1>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={onFile}
        style={{ display: "none" }}
      />

      <button className="btn primary wide" onClick={pick} disabled={busy}>
        {busy ? "Adding…" : (
          <>
            <Icon name="camera" size={18} /> Add progress photo
          </>
        )}
      </button>

      {photos.length === 0 ? (
        <div className="empty card">
          <Icon name="camera" size={40} style={{ opacity: 0.5 }} />
          <p>No photos yet. Snap one after a workout — they'll be tagged with today's date.</p>
        </div>
      ) : (
        <div className="photo-grid">
          {photos.map((p) => (
            <button className="photo-cell" key={p.id} onClick={() => setOpenId(p.id)}>
              {imgs[p.id] ? (
                <img src={imgs[p.id]} alt={`Progress ${p.date}`} />
              ) : (
                <div className="photo-loading" />
              )}
              <span className="photo-date">{niceDate(p.date)}</span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className="modal-overlay" onClick={() => setOpenId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setOpenId(null)} aria-label="Close">
              <Icon name="x" size={20} />
            </button>
            {imgs[open.id] && <img className="modal-img" src={imgs[open.id]} alt={`Progress ${open.date}`} />}
            <div className="modal-body">
              <label className="field">
                <span className="field-label">Date taken</span>
                <input
                  type="date"
                  value={open.date}
                  onChange={(e) => onUpdate(open.id, { date: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Note (optional)</span>
                <input
                  placeholder="e.g. 182 lbs, week 6"
                  value={open.note || ""}
                  onChange={(e) => onUpdate(open.id, { note: e.target.value })}
                />
              </label>
              <button
                className="btn danger wide"
                onClick={() => {
                  onRemove(open.id);
                  setOpenId(null);
                }}
              >
                <Icon name="trash" size={16} /> Delete photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------- NUTRITION ------------------------- */
const MEALS = ["Breakfast", "Lunch", "Dinner", "Snack"];

function Nutrition({ targets, consumed, food, water, bottleSize, waterGoal, onAdd, onRemove, onWater, onSetBottle }) {
  const [form, setForm] = useState({ name: "", meal: "Breakfast", calories: "", protein: "", carbs: "", fat: "" });

  const submit = () => {
    if (!form.name.trim()) return;
    onAdd({
      name: form.name.trim(),
      meal: form.meal,
      calories: Number(form.calories) || 0,
      protein: Number(form.protein) || 0,
      carbs: Number(form.carbs) || 0,
      fat: Number(form.fat) || 0,
    });
    setForm({ name: "", meal: form.meal, calories: "", protein: "", carbs: "", fat: "" });
  };

  const calRemaining = Math.max(0, targets.calories - consumed.calories);

  return (
    <div className="stack">
      <header className="head">
        <p className="eyebrow">Nutrition</p>
        <h1>Fuel</h1>
      </header>

      <section className="card cal-card">
        <div className="cal-big">
          <span className="cal-num">{Math.round(consumed.calories)}</span>
          <span className="cal-sep">/ {targets.calories} kcal</span>
        </div>
        <p className="cal-remain">{calRemaining} kcal remaining</p>
        <div className="bar-track tall">
          <div
            className="bar-fill"
            style={{
              width: `${Math.min(100, (consumed.calories / (targets.calories || 1)) * 100)}%`,
              background: "linear-gradient(90deg,#7C3AED,#06B6D4)",
            }}
          />
        </div>
        <div className="macro-bars">
          <Bar value={consumed.protein} target={targets.protein} color="#06B6D4" label="Protein" unit="g" />
          <Bar value={consumed.carbs} target={targets.carbs} color="#7C3AED" label="Carbs" unit="g" />
          <Bar value={consumed.fat} target={targets.fat} color="#F59E0B" label="Fat" unit="g" />
        </div>
      </section>

      <section className="card water-card">
        <div className="water-head">
          <div>
            <p className="eyebrow">Hydration</p>
            <div className="water-total">
              <span className="water-num">{water}</span>
              <span className="water-goal">/ {waterGoal} oz</span>
            </div>
          </div>
          <div className="water-btns">
            <button className="round-btn" onClick={() => onWater(-bottleSize)} aria-label="Remove a bottle">
              <Icon name="x" size={14} />
            </button>
            <button className="round-btn fill" onClick={() => onWater(bottleSize)} aria-label="Add a bottle">
              <Icon name="plus" size={16} />
            </button>
          </div>
        </div>

        <div className="bar-track tall water-bar">
          <div
            className="bar-fill"
            style={{
              width: `${Math.min(100, (water / (waterGoal || 1)) * 100)}%`,
              background: "linear-gradient(90deg,#06B6D4,#22D3EE)",
              boxShadow: "0 0 12px rgba(6,182,212,.45)",
            }}
          />
        </div>

        <div className="water-meta">
          <span className="water-bottles">
            <Icon name="drop" size={14} fill="#06B6D4" />
            {bottleSize > 0 ? (water / bottleSize).toFixed(1) : 0} bottles
          </span>
          <label className="bottle-input">
            <span>Bottle</span>
            <input
              type="number"
              inputMode="numeric"
              value={bottleSize}
              onChange={(e) => onSetBottle(Number(e.target.value) || 0)}
            />
            <span>oz</span>
          </label>
        </div>

        <div className="water-quick">
          {[8, 12, 16].map((q) => (
            <button key={q} className="quick-btn" onClick={() => onWater(q)}>
              +{q}
            </button>
          ))}
        </div>
      </section>

      <section className="card food-form">
        <input
          className="food-name"
          placeholder="Food name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <div className="seg meal-seg">
          {MEALS.map((m) => (
            <button
              key={m}
              className={`seg-btn ${form.meal === m ? "active" : ""}`}
              onClick={() => setForm({ ...form, meal: m })}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="macro-inputs">
          {[
            ["calories", "Cal"],
            ["protein", "P"],
            ["carbs", "C"],
            ["fat", "F"],
          ].map(([k, lbl]) => (
            <label key={k} className="mi">
              <span>{lbl}</span>
              <input
                type="number"
                inputMode="numeric"
                value={form[k]}
                placeholder="0"
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <button className="btn primary wide" onClick={submit}>
          Log food
        </button>
      </section>

      {MEALS.filter((m) => food.some((f) => f.meal === m)).map((m) => (
        <section className="meal-group" key={m}>
          <p className="meal-title">{m}</p>
          {food
            .filter((f) => f.meal === m)
            .map((f) => (
              <div className="card food-item" key={f.id}>
                <div>
                  <p className="food-item-name">{f.name}</p>
                  <p className="food-item-macros">
                    {Math.round(f.calories)} kcal · {f.protein}P {f.carbs}C {f.fat}F
                  </p>
                </div>
                <button className="icon-btn" onClick={() => onRemove(f.id)} aria-label="Remove food">
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
        </section>
      ))}
    </div>
  );
}

/* -------------------------- SETTINGS ------------------------- */
function Settings({ settings, onChange }) {
  const t = settings.macroTargets;
  const setMacro = (k, v) =>
    onChange({ macroTargets: { ...t, [k]: Number(v) || 0 } });

  return (
    <div className="stack">
      <header className="head">
        <p className="eyebrow">Settings</p>
        <h1>Your profile</h1>
      </header>

      <section className="card setting-group">
        <Field label="Name">
          <input value={settings.name} onChange={(e) => onChange({ name: e.target.value })} />
        </Field>
        <Field label="Daily calorie burn goal">
          <input
            type="number"
            value={settings.calorieGoal}
            onChange={(e) => onChange({ calorieGoal: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="Weight unit">
          <div className="seg">
            {["lbs", "kg"].map((u) => (
              <button
                key={u}
                className={`seg-btn ${settings.unit === u ? "active" : ""}`}
                onClick={() => onChange({ unit: u })}
              >
                {u}
              </button>
            ))}
          </div>
        </Field>
      </section>

      <SplitEditor
        split={settings.split}
        onChange={(split) => onChange({ split })}
      />

      <section className="card setting-group">
        <p className="group-title">Hydration</p>
        <Field label="Daily water goal (oz)">
          <input
            type="number"
            value={settings.waterGoal}
            onChange={(e) => onChange({ waterGoal: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="Bottle size (oz)">
          <input
            type="number"
            value={settings.bottleSize}
            onChange={(e) => onChange({ bottleSize: Number(e.target.value) || 0 })}
          />
        </Field>
      </section>

      <MacroCalculator
        calc={settings.calc}
        unit={settings.unit}
        onChangeCalc={(patch) => onChange({ calc: { ...settings.calc, ...patch } })}
        onApply={(m) => onChange({ macroTargets: m })}
      />

      <section className="card setting-group">
        <p className="group-title">Macro targets</p>
        <Field label="Calories (kcal)">
          <input type="number" value={t.calories} onChange={(e) => setMacro("calories", e.target.value)} />
        </Field>
        <Field label="Protein (g)">
          <input type="number" value={t.protein} onChange={(e) => setMacro("protein", e.target.value)} />
        </Field>
        <Field label="Carbs (g)">
          <input type="number" value={t.carbs} onChange={(e) => setMacro("carbs", e.target.value)} />
        </Field>
        <Field label="Fat (g)">
          <input type="number" value={t.fat} onChange={(e) => setMacro("fat", e.target.value)} />
        </Field>
      </section>

      <p className="footnote">APEX · data saved to this device</p>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

/* ----------------------- macro calculator -------------------- */
const ACTIVITY = [
  ["Sedentary", 1.2],
  ["Light", 1.375],
  ["Moderate", 1.55],
  ["Active", 1.725],
  ["Athlete", 1.9],
];

function computeMacros(calc, unit) {
  const age = Number(calc.age) || 0;
  const weightRaw = Number(calc.weight) || 0;
  const goalRaw = Number(calc.goalWeight) || 0;
  const weeks = Math.max(1, Number(calc.weeks) || 1);
  const activity = Number(calc.activity) || 1.55;
  const heightRaw = Number(calc.height) || 0;

  // normalise to metric for the formula
  const lbToKg = 0.453592;
  const weightKg = unit === "lbs" ? weightRaw * lbToKg : weightRaw;
  const goalKg = unit === "lbs" ? goalRaw * lbToKg : goalRaw;
  const weightLb = unit === "lbs" ? weightRaw : weightRaw / lbToKg;
  const heightCm = unit === "lbs" ? heightRaw * 2.54 : heightRaw; // inches vs cm

  if (!age || !weightKg || !goalKg || !heightCm) return null;

  // Mifflin–St Jeor BMR
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + (calc.sex === "female" ? -161 : 5);
  const tdee = bmr * activity;

  const weeklyChangeKg = (goalKg - weightKg) / weeks; // negative = losing
  const dailyAdjust = (weeklyChangeKg * 7700) / 7; // ~7700 kcal per kg
  let calories = tdee + dailyAdjust;

  const phase =
    goalKg < weightKg - 0.1 ? "Cutting" : goalKg > weightKg + 0.1 ? "Bulking" : "Maintaining";

  // safe floor: never recommend below this
  const floor = Math.max(calc.sex === "female" ? 1200 : 1500, Math.round(bmr));
  const floored = calories < floor;
  if (floored) calories = floor;

  // protein scaled to phase, fat at 25% kcal, carbs fill the rest
  const proteinPerLb = phase === "Cutting" ? 1.1 : phase === "Bulking" ? 0.9 : 1.0;
  const protein = proteinPerLb * weightLb;
  const fat = (calories * 0.25) / 9;
  const carbs = Math.max(0, (calories - protein * 4 - fat * 9) / 4);

  const weeklyChangeDisplay = unit === "lbs" ? weeklyChangeKg / lbToKg : weeklyChangeKg;
  const pctPerWeek = Math.abs(weeklyChangeKg) / weightKg; // fraction of bodyweight
  const aggressive = pctPerWeek > 0.0125; // >~1.25%/wk

  return {
    tdee: Math.round(tdee),
    calories: Math.round(calories),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    phase,
    floored,
    aggressive,
    weeklyChange: weeklyChangeDisplay,
  };
}

function MacroCalculator({ calc, unit, onChangeCalc, onApply }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [tried, setTried] = useState(false);
  const wUnit = unit; // lbs or kg
  const hUnit = unit === "lbs" ? "in" : "cm";

  const set = (k) => (e) => onChangeCalc({ [k]: e.target.value });

  const run = () => {
    setTried(true);
    setResult(computeMacros(calc, unit));
  };

  const apply = () => {
    if (!result) return;
    onApply({
      calories: result.calories,
      protein: result.protein,
      carbs: result.carbs,
      fat: result.fat,
    });
  };

  return (
    <section className="card setting-group calc-card">
      <button className="calc-toggle" onClick={() => setOpen((o) => !o)}>
        <span className="group-title">Macro calculator</span>
        <Icon
          name="chevron"
          size={18}
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .25s" }}
        />
      </button>

      {open && (
        <>
          <p className="calc-intro">
            Enter your stats and your goal weight by a deadline. APEX estimates the calories and macros to aim for.
          </p>

          <Field label="Sex (for metabolic estimate)">
            <div className="seg">
              {["male", "female"].map((s) => (
                <button
                  key={s}
                  className={`seg-btn ${calc.sex === s ? "active" : ""}`}
                  onClick={() => onChangeCalc({ sex: s })}
                >
                  {s[0].toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>
          </Field>

          <div className="calc-row">
            <Field label="Age">
              <input type="number" inputMode="numeric" value={calc.age} onChange={set("age")} placeholder="30" />
            </Field>
            <Field label={`Height (${hUnit})`}>
              <input type="number" inputMode="numeric" value={calc.height} onChange={set("height")} placeholder={hUnit === "in" ? "70" : "178"} />
            </Field>
          </div>

          <div className="calc-row">
            <Field label={`Current (${wUnit})`}>
              <input type="number" inputMode="decimal" value={calc.weight} onChange={set("weight")} placeholder={unit === "lbs" ? "180" : "82"} />
            </Field>
            <Field label={`Goal (${wUnit})`}>
              <input type="number" inputMode="decimal" value={calc.goalWeight} onChange={set("goalWeight")} placeholder={unit === "lbs" ? "170" : "77"} />
            </Field>
          </div>

          <Field label="Timeframe (weeks)">
            <input type="number" inputMode="numeric" value={calc.weeks} onChange={set("weeks")} placeholder="12" />
          </Field>

          <Field label="Activity level">
            <div className="seg seg-wrap">
              {ACTIVITY.map(([label, val]) => (
                <button
                  key={label}
                  className={`seg-btn ${Number(calc.activity) === val ? "active" : ""}`}
                  onClick={() => onChangeCalc({ activity: val })}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>

          <button className="btn primary wide" onClick={run}>
            Calculate
          </button>

          {tried && result === null && (
            <p className="est-error">Fill in age, height, current & goal weight to calculate.</p>
          )}

          {result && (
            <div className="calc-result">
              <div className="calc-phase">
                <span className={`phase-tag ${result.phase.toLowerCase()}`}>{result.phase}</span>
                <span className="calc-rate">
                  {result.weeklyChange >= 0 ? "+" : ""}
                  {result.weeklyChange.toFixed(2)} {wUnit}/wk · maintenance ≈ {result.tdee} kcal
                </span>
              </div>

              <div className="calc-cal">
                <span className="calc-cal-num">{result.calories}</span>
                <span className="calc-cal-label">target kcal / day</span>
              </div>

              <div className="calc-macros">
                <div className="calc-macro" style={{ "--c": "#06B6D4" }}>
                  <span>{result.protein}g</span>
                  <small>Protein</small>
                </div>
                <div className="calc-macro" style={{ "--c": "#7C3AED" }}>
                  <span>{result.carbs}g</span>
                  <small>Carbs</small>
                </div>
                <div className="calc-macro" style={{ "--c": "#F59E0B" }}>
                  <span>{result.fat}g</span>
                  <small>Fat</small>
                </div>
              </div>

              {result.aggressive && (
                <p className="calc-warn">
                  That pace is on the aggressive side. A slower timeframe is usually easier to sustain and protects muscle.
                </p>
              )}
              {result.floored && (
                <p className="calc-warn">
                  Your goal would push calories below a healthy floor, so we've set them to a safe minimum. Consider a longer timeframe.
                </p>
              )}

              <button className="btn primary wide" onClick={apply}>
                Apply to my targets
              </button>
              <p className="calc-disclaimer">Estimates from the Mifflin–St Jeor equation — a starting point, not medical advice.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ------------------------- split editor ---------------------- */
const SPLIT_PRESETS = {
  "Push / Pull / Legs": ["Push", "Pull", "Legs"],
  "PPL ×2": ["Push", "Pull", "Legs", "Push", "Pull", "Legs"],
  "PPL × Upper/Lower": ["Push", "Pull", "Legs", "Upper", "Lower"],
  "Upper / Lower": ["Upper", "Lower"],
  Arnold: ["Chest & Back", "Shoulders & Arms", "Legs"],
  "Bro Split": ["Chest", "Back", "Shoulders", "Arms", "Legs"],
};

function SplitEditor({ split, onChange }) {
  const [open, setOpen] = useState(false);
  const days = split.days;

  const commit = (nextDays, nextIndex) => {
    const idx =
      nextIndex != null
        ? nextIndex
        : nextDays.length
        ? Math.min(split.index, nextDays.length - 1)
        : 0;
    onChange({ days: nextDays, index: nextDays.length ? idx % nextDays.length : 0 });
  };

  const applyPreset = (labels) =>
    commit(labels.map((label) => ({ id: uid(), label, rest: false })), 0);
  const addDay = (rest = false) =>
    commit([...days, { id: uid(), label: rest ? "Rest" : "New day", rest }]);
  const removeDay = (id) => commit(days.filter((d) => d.id !== id));
  const rename = (id, label) => commit(days.map((d) => (d.id === id ? { ...d, label } : d)));
  const toggleRest = (id) =>
    commit(days.map((d) => (d.id === id ? { ...d, rest: !d.rest } : d)));
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= days.length) return;
    const copy = [...days];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    commit(copy);
  };
  const setNext = (i) => onChange({ days, index: i });

  return (
    <section className="card setting-group calc-card">
      <button className="calc-toggle" onClick={() => setOpen((o) => !o)}>
        <span className="group-title">Workout split</span>
        <Icon
          name="chevron"
          size={18}
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .25s" }}
        />
      </button>

      {open && (
        <>
          <p className="calc-intro">
            Build a rotation. Each finished workout advances it, so the dashboard always shows what's next. Tap the dot to set which day comes next.
          </p>

          <div className="preset-row">
            {Object.entries(SPLIT_PRESETS).map(([name, labels]) => (
              <button key={name} className="preset-chip" onClick={() => applyPreset(labels)}>
                {name}
              </button>
            ))}
          </div>

          {days.length === 0 && (
            <p className="focus-hint" style={{ textAlign: "center", padding: "8px 0" }}>
              No split yet — pick a preset above or add days below.
            </p>
          )}

          <div className="split-list">
            {days.map((d, i) => (
              <div key={d.id} className={`split-day ${d.rest ? "rest" : ""} ${i === split.index ? "next" : ""}`}>
                <button
                  className={`next-dot ${i === split.index ? "on" : ""}`}
                  onClick={() => setNext(i)}
                  aria-label="Set as next"
                  title="Set as next up"
                />
                <div className="split-order">
                  <button className="ord-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                    ▲
                  </button>
                  <button className="ord-btn" onClick={() => move(i, 1)} disabled={i === days.length - 1} aria-label="Move down">
                    ▼
                  </button>
                </div>
                <input
                  className="split-name"
                  value={d.label}
                  onChange={(e) => rename(d.id, e.target.value)}
                />
                <button
                  className={`rest-toggle ${d.rest ? "on" : ""}`}
                  onClick={() => toggleRest(d.id)}
                  title="Toggle rest day"
                >
                  Rest
                </button>
                <button className="icon-btn" onClick={() => removeDay(d.id)} aria-label="Remove day">
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
          </div>

          <div className="split-add">
            <button className="btn ghost-btn" onClick={() => addDay(false)}>
              <Icon name="plus" size={14} /> Day
            </button>
            <button className="btn ghost-btn" onClick={() => addDay(true)}>
              <Icon name="plus" size={14} /> Rest
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/* -------------------------- helpers -------------------------- */
function fmt(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

/* --------------------------- styles -------------------------- */
function Styles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap');

      :root{
        --bg:#0A0A0F; --surface:#12121A; --surface2:#1A1A24;
        --violet:#7C3AED; --cyan:#06B6D4; --amber:#F59E0B;
        --border:rgba(255,255,255,0.07); --border2:rgba(255,255,255,0.12);
        --text:#F4F4F7; --dim:#8A8A99;
        --r:16px;
      }
      *{box-sizing:border-box; margin:0; padding:0;}
      .phone{
        max-width:460px; margin:0 auto; min-height:100vh; position:relative;
        background:
          radial-gradient(120% 60% at 50% -10%, rgba(124,58,237,0.18), transparent 60%),
          radial-gradient(80% 40% at 90% 10%, rgba(6,182,212,0.10), transparent 60%),
          var(--bg);
        color:var(--text);
        font-family:'Inter',system-ui,sans-serif;
        padding:0 18px 110px; overflow-x:hidden;
      }
      .center-screen{display:flex;align-items:center;justify-content:center;}
      .splash{font-family:'Barlow Condensed';font-weight:700;font-size:72px;letter-spacing:6px;
        background:linear-gradient(120deg,var(--violet),var(--cyan));-webkit-background-clip:text;background-clip:text;color:transparent;
        animation:pulse 1.4s ease-in-out infinite;}
      @keyframes pulse{0%,100%{opacity:.4}50%{opacity:1}}

      .page{animation:fadeUp .35s ease both;}
      @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
      .stack{display:flex;flex-direction:column;gap:14px;padding-top:26px;}

      .head h1{font-family:'Barlow Condensed';font-weight:700;font-size:38px;line-height:.98;letter-spacing:.5px;text-transform:uppercase;}
      .eyebrow{font-family:'Barlow Condensed';font-weight:600;font-size:13px;letter-spacing:2.5px;text-transform:uppercase;color:var(--dim);margin-bottom:4px;}
      .grad{background:linear-gradient(120deg,var(--violet),var(--cyan));-webkit-background-clip:text;background-clip:text;color:transparent;}

      .card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:18px;}

      .ring-card{display:flex;justify-content:center;padding:24px;}
      .ring-wrap{position:relative;width:200px;height:200px;}
      .ring-track{fill:none;stroke:rgba(255,255,255,0.06);stroke-width:14;}
      .ring-prog{fill:none;stroke-width:14;stroke-linecap:round;transition:stroke-dashoffset 1s cubic-bezier(.4,0,.2,1);filter:drop-shadow(0 0 8px rgba(124,58,237,.5));}
      .ring-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;}
      .ring-pct{font-family:'Barlow Condensed';font-weight:700;font-size:52px;line-height:1;}
      .ring-label{font-size:12px;color:var(--dim);letter-spacing:.5px;}
      .ring-sub{font-size:11px;color:var(--dim);margin-top:6px;}

      .grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
      .stat-top{display:flex;align-items:center;gap:7px;margin-bottom:10px;}
      .dot{width:7px;height:7px;border-radius:50%;}
      .stat-label{font-size:11px;letter-spacing:1px;text-transform:uppercase;color:var(--dim);font-weight:600;}
      .stat-value{font-family:'Barlow Condensed';font-weight:700;font-size:34px;line-height:1;}
      .stat-unit{font-family:'Inter';font-size:13px;font-weight:500;color:var(--dim);margin-left:5px;}

      .today-card{display:flex;align-items:center;justify-content:space-between;gap:12px;}
      .today-title{font-family:'Barlow Condensed';font-weight:600;font-size:22px;margin-top:2px;}
      .focus-card{display:flex;align-items:center;justify-content:space-between;gap:14px;}
      .focus-title{font-family:'Barlow Condensed';font-weight:700;font-size:30px;line-height:1;text-transform:uppercase;letter-spacing:.5px;margin-top:3px;}
      .focus-title.sm{font-size:22px;font-weight:600;text-transform:none;letter-spacing:0;}
      .focus-hint{font-size:12px;color:var(--dim);margin-top:6px;}
      .focus-actions{display:flex;flex-direction:column;gap:8px;flex:0 0 auto;}
      .focus-actions .btn{padding:9px 16px;}
      .focus-chip{display:inline-block;font-family:'Barlow Condensed';font-weight:600;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:var(--cyan);background:rgba(6,182,212,.12);border:1px solid rgba(6,182,212,.3);border-radius:6px;padding:2px 7px;margin-right:8px;vertical-align:middle;}

      /* split editor */
      .preset-row{display:flex;flex-wrap:wrap;gap:7px;}
      .preset-chip{background:var(--surface2);border:1px solid var(--border2);color:var(--text);border-radius:999px;padding:7px 13px;font-size:12px;font-weight:600;cursor:pointer;transition:.2s;}
      .preset-chip:hover{border-color:var(--violet);color:#a78bfa;}
      .preset-chip:active{transform:scale(.96);}
      .split-list{display:flex;flex-direction:column;gap:8px;}
      .split-day{display:flex;align-items:center;gap:8px;background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:8px 10px;transition:.2s;}
      .split-day.next{border-color:var(--violet);box-shadow:0 0 0 1px var(--violet) inset,0 0 14px rgba(124,58,237,.25);}
      .split-day.rest{opacity:.75;}
      .next-dot{flex:0 0 auto;width:13px;height:13px;border-radius:50%;border:2px solid var(--border2);background:transparent;cursor:pointer;padding:0;transition:.2s;}
      .next-dot.on{background:linear-gradient(120deg,var(--violet),var(--cyan));border-color:transparent;box-shadow:0 0 8px rgba(124,58,237,.6);}
      .split-order{display:flex;flex-direction:column;gap:1px;}
      .ord-btn{background:transparent;border:none;color:var(--dim);font-size:9px;line-height:1;cursor:pointer;padding:2px;}
      .ord-btn:hover:not(:disabled){color:var(--text);}
      .ord-btn:disabled{opacity:.25;cursor:default;}
      .split-name{flex:1;background:transparent;border:none;color:var(--text);font-family:'Inter';font-size:15px;font-weight:600;padding:6px 4px;min-width:0;}
      .split-name:focus{outline:none;border-bottom:1px solid var(--violet);}
      .split-day.rest .split-name{color:var(--dim);}
      .rest-toggle{flex:0 0 auto;background:transparent;border:1px solid var(--border2);color:var(--dim);border-radius:8px;padding:5px 10px;font-size:11px;font-weight:600;letter-spacing:.5px;text-transform:uppercase;cursor:pointer;transition:.2s;}
      .rest-toggle.on{background:rgba(245,158,11,.15);color:var(--amber);border-color:rgba(245,158,11,.4);}
      .split-add{display:flex;gap:10px;}
      .split-add .btn{flex:1;}

      .btn{font-family:'Barlow Condensed';font-weight:600;letter-spacing:1px;text-transform:uppercase;font-size:15px;
        border:none;border-radius:12px;padding:11px 20px;color:var(--text);cursor:pointer;display:inline-flex;align-items:center;gap:7px;justify-content:center;
        transition:transform .12s,filter .2s,background .2s;}
      .btn:active{transform:scale(.96);}
      .btn.primary{background:linear-gradient(120deg,var(--violet),#9333EA);box-shadow:0 6px 20px rgba(124,58,237,.35);}
      .btn.primary:hover{filter:brightness(1.1);}
      .btn.danger{background:rgba(239,68,68,.15);color:#FCA5A5;border:1px solid rgba(239,68,68,.3);}
      .btn.wide{width:100%;padding:13px;}
      .btn.ghost-btn{background:var(--surface2);border:1px solid var(--border2);font-size:13px;padding:8px 14px;}

      .empty{display:flex;flex-direction:column;align-items:center;gap:14px;padding:40px 20px;text-align:center;color:var(--dim);}

      /* workout */
      .session-head{display:flex;align-items:flex-end;justify-content:space-between;}
      .timer{font-variant-numeric:tabular-nums;color:var(--cyan);}
      .rest-config{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;}
      .rest-config-label{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:var(--dim);font-weight:600;}
      .seg{display:flex;background:var(--surface2);border-radius:10px;padding:3px;gap:3px;}
      .seg-btn{border:none;background:transparent;color:var(--dim);font-family:'Inter';font-size:13px;font-weight:600;padding:6px 12px;border-radius:8px;cursor:pointer;transition:.2s;}
      .seg-btn.active{background:var(--violet);color:#fff;}

      .exercise{padding:16px;}
      .ex-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;}
      .ex-head h3{font-family:'Barlow Condensed';font-weight:600;font-size:21px;letter-spacing:.5px;}
      .set-grid{display:grid;grid-template-columns:34px 1fr 1.1fr 1.1fr 64px;gap:8px;align-items:center;}
      .set-grid-head span{font-size:10px;letter-spacing:1px;color:var(--dim);font-weight:600;text-align:center;}
      .set-grid-head{margin-bottom:8px;padding:0 2px;}
      .set-row{padding:5px 0;border-top:1px solid var(--border);}
      .set-row.done{opacity:.92;}
      .set-idx{font-family:'Barlow Condensed';font-weight:600;font-size:16px;text-align:center;color:var(--dim);}
      .set-row.done .set-idx{color:var(--cyan);}
      .ghost{font-size:11px;color:var(--dim);text-align:center;}
      .set-row input{width:100%;background:var(--surface2);border:1px solid var(--border);border-radius:9px;
        color:var(--text);text-align:center;padding:9px 4px;font-family:'Inter';font-size:15px;font-weight:600;}
      .set-row input:focus{outline:2px solid var(--violet);outline-offset:0;border-color:transparent;}
      .set-actions{display:flex;align-items:center;gap:4px;justify-content:flex-end;}
      .check{width:30px;height:30px;border-radius:8px;border:1px solid var(--border2);background:var(--surface2);color:var(--dim);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:.2s;}
      .check.on{background:linear-gradient(120deg,var(--violet),var(--cyan));color:#fff;border-color:transparent;}
      .icon-btn{background:transparent;border:none;color:var(--dim);cursor:pointer;display:flex;padding:6px;border-radius:8px;transition:.2s;}
      .icon-btn:hover{color:var(--text);background:var(--surface2);}
      .icon-btn.sm{padding:3px;}
      .ex-foot{display:flex;align-items:center;justify-content:space-between;margin-top:12px;}
      .ex-vol{font-family:'Barlow Condensed';font-weight:600;font-size:17px;color:var(--cyan);}
      .ex-vol em{font-style:normal;font-size:12px;color:var(--dim);}

      .add-ex{display:flex;gap:10px;padding:12px;}
      .add-ex input{flex:1;background:var(--surface2);border:1px solid var(--border);border-radius:11px;color:var(--text);padding:12px 14px;font-family:'Inter';font-size:15px;}
      .add-ex input:focus{outline:2px solid var(--violet);border-color:transparent;}
      .add-ex .btn{padding:11px 16px;}

      /* rest pill */
      .rest-pill{position:fixed;left:50%;transform:translateX(-50%);bottom:96px;z-index:30;
        display:flex;align-items:center;gap:10px;background:rgba(18,18,26,.92);backdrop-filter:blur(14px);
        border:1px solid var(--border2);border-radius:999px;padding:8px 8px 8px 16px;box-shadow:0 10px 30px rgba(0,0,0,.5);
        animation:fadeUp .3s ease both;}
      .rest-dot{width:8px;height:8px;border-radius:50%;background:var(--cyan);animation:blink 1s infinite;}
      @keyframes blink{50%{opacity:.3}}
      .rest-time{font-family:'Barlow Condensed';font-weight:700;font-size:20px;font-variant-numeric:tabular-nums;}
      .rest-label{font-size:10px;letter-spacing:2px;color:var(--dim);font-weight:600;}
      .rest-skip{background:var(--surface2);border:1px solid var(--border2);color:var(--text);border-radius:999px;padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer;}

      /* history */
      .chart-card{padding:18px 16px;}
      .chart{display:flex;align-items:flex-end;gap:8px;height:120px;margin-top:14px;}
      .chart-col{flex:1;display:flex;flex-direction:column;align-items:center;gap:7px;height:100%;}
      .chart-bar-track{flex:1;width:100%;display:flex;align-items:flex-end;}
      .chart-bar{width:100%;border-radius:6px 6px 3px 3px;background:linear-gradient(180deg,var(--violet),var(--cyan));min-height:3px;transition:height .6s cubic-bezier(.4,0,.2,1);}
      .chart-x{font-size:11px;color:var(--dim);font-weight:600;}

      .session-card{padding:0;overflow:hidden;}
      .session-row{width:100%;display:flex;align-items:center;justify-content:space-between;background:transparent;border:none;color:var(--text);padding:16px 18px;cursor:pointer;text-align:left;}
      .session-date{font-family:'Barlow Condensed';font-weight:600;font-size:18px;}
      .session-meta{font-size:12px;color:var(--dim);margin-top:2px;}
      .session-detail{padding:0 18px 16px;border-top:1px solid var(--border);}
      .detail-ex{padding:12px 0;border-bottom:1px solid var(--border);}
      .detail-ex:last-child{border-bottom:none;}
      .detail-name{font-weight:600;font-size:14px;margin-bottom:8px;}
      .detail-sets{display:flex;flex-wrap:wrap;gap:6px;}
      .pill{background:var(--surface2);border:1px solid var(--border);border-radius:7px;padding:4px 9px;font-size:12px;color:var(--dim);font-weight:600;}

      /* progress photos */
      .photo-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
      .photo-cell{position:relative;aspect-ratio:3/4;border:1px solid var(--border);border-radius:14px;overflow:hidden;background:var(--surface);padding:0;cursor:pointer;}
      .photo-cell img{width:100%;height:100%;object-fit:cover;display:block;}
      .photo-loading{width:100%;height:100%;background:linear-gradient(110deg,var(--surface) 30%,var(--surface2) 50%,var(--surface) 70%);background-size:200% 100%;animation:shimmer 1.4s infinite;}
      @keyframes shimmer{to{background-position:-200% 0}}
      .photo-date{position:absolute;left:0;right:0;bottom:0;padding:18px 10px 8px;font-size:11px;font-weight:600;color:#fff;text-align:left;background:linear-gradient(180deg,transparent,rgba(0,0,0,.75));}
      .modal-overlay{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.8);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:18px;animation:fadeUp .25s ease both;}
      .modal{background:var(--surface);border:1px solid var(--border2);border-radius:18px;max-width:420px;width:100%;max-height:90vh;overflow:auto;position:relative;}
      .modal-close{position:absolute;top:10px;right:10px;z-index:2;width:36px;height:36px;border-radius:50%;border:none;background:rgba(0,0,0,.5);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;}
      .modal-img{width:100%;display:block;max-height:62vh;object-fit:contain;background:#000;border-radius:18px 18px 0 0;}
      .modal-body{padding:16px;display:flex;flex-direction:column;gap:14px;}
      .modal-body input{background:var(--surface2);border:1px solid var(--border);border-radius:11px;color:var(--text);padding:12px 14px;font-family:'Inter';font-size:15px;}
      .modal-body input:focus{outline:2px solid var(--violet);border-color:transparent;}
      .btn.danger.wide{justify-content:center;}

      /* nutrition */
      .cal-card{padding:20px;}
      .cal-big{display:flex;align-items:baseline;gap:8px;}
      .cal-num{font-family:'Barlow Condensed';font-weight:700;font-size:44px;line-height:1;}
      .cal-sep{font-size:14px;color:var(--dim);font-weight:500;}
      .cal-remain{font-size:12px;color:var(--cyan);margin:4px 0 14px;font-weight:600;}
      .bar-track{height:8px;background:var(--surface2);border-radius:999px;overflow:hidden;}
      .bar-track.tall{height:10px;}
      .bar-fill{height:100%;border-radius:999px;transition:width .6s cubic-bezier(.4,0,.2,1);}
      .macro-bars{display:flex;flex-direction:column;gap:13px;margin-top:18px;}
      .bar-row{display:flex;flex-direction:column;gap:6px;}
      .bar-head{display:flex;align-items:center;justify-content:space-between;}
      .bar-label{font-size:12px;letter-spacing:.5px;text-transform:uppercase;color:var(--dim);font-weight:600;}
      .bar-nums{font-size:13px;}
      .bar-nums b{font-family:'Barlow Condensed';font-weight:700;font-size:16px;}
      .bar-target{color:var(--dim);font-size:12px;}

      .water-card .water-head{display:flex;align-items:center;justify-content:space-between;}
      .water-total{display:flex;align-items:baseline;gap:7px;margin-top:2px;}
      .water-num{font-family:'Barlow Condensed';font-weight:700;font-size:38px;line-height:1;}
      .water-goal{font-size:13px;color:var(--dim);font-weight:500;}
      .water-btns{display:flex;gap:8px;}
      .round-btn{width:38px;height:38px;border-radius:50%;border:1px solid var(--border2);background:var(--surface2);color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:.2s;}
      .round-btn.fill{background:var(--cyan);border-color:transparent;color:#04222b;}
      .round-btn:active{transform:scale(.92);}
      .water-bar{margin-top:14px;}
      .water-meta{display:flex;align-items:center;justify-content:space-between;margin-top:12px;}
      .water-bottles{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--dim);font-weight:600;}
      .bottle-input{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dim);font-weight:600;}
      .bottle-input input{width:58px;background:var(--surface2);border:1px solid var(--border);border-radius:9px;color:var(--text);text-align:center;padding:7px 4px;font-family:'Inter';font-size:14px;font-weight:600;}
      .bottle-input input:focus{outline:2px solid var(--cyan);border-color:transparent;}
      .water-quick{display:flex;gap:8px;margin-top:12px;}
      .quick-btn{flex:1;background:var(--surface2);border:1px solid var(--border);border-radius:10px;color:var(--text);padding:9px;font-family:'Inter';font-size:13px;font-weight:600;cursor:pointer;transition:.2s;}
      .quick-btn:hover{border-color:var(--cyan);color:var(--cyan);}
      .quick-btn:active{transform:scale(.96);}

      /* macro calculator */
      .calc-toggle{width:100%;display:flex;align-items:center;justify-content:space-between;background:transparent;border:none;color:var(--text);cursor:pointer;padding:0;}
      .calc-intro{font-size:13px;color:var(--dim);line-height:1.5;}
      .calc-row{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
      .seg-wrap{flex-wrap:wrap;}
      .seg-wrap .seg-btn{flex:1;min-width:62px;}
      .calc-result{display:flex;flex-direction:column;gap:14px;margin-top:4px;padding-top:16px;border-top:1px solid var(--border);}
      .calc-phase{display:flex;flex-direction:column;gap:5px;}
      .phase-tag{align-self:flex-start;font-family:'Barlow Condensed';font-weight:600;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;padding:4px 12px;border-radius:999px;}
      .phase-tag.cutting{background:rgba(6,182,212,.15);color:var(--cyan);border:1px solid rgba(6,182,212,.3);}
      .phase-tag.bulking{background:rgba(124,58,237,.15);color:#a78bfa;border:1px solid rgba(124,58,237,.3);}
      .phase-tag.maintaining{background:rgba(245,158,11,.15);color:var(--amber);border:1px solid rgba(245,158,11,.3);}
      .calc-rate{font-size:12px;color:var(--dim);}
      .calc-cal{display:flex;align-items:baseline;gap:8px;}
      .calc-cal-num{font-family:'Barlow Condensed';font-weight:700;font-size:48px;line-height:1;background:linear-gradient(120deg,var(--violet),var(--cyan));-webkit-background-clip:text;background-clip:text;color:transparent;}
      .calc-cal-label{font-size:12px;color:var(--dim);text-transform:uppercase;letter-spacing:1px;font-weight:600;}
      .calc-macros{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
      .calc-macro{background:var(--surface2);border:1px solid var(--border);border-top:2px solid var(--c);border-radius:12px;padding:14px 10px;text-align:center;}
      .calc-macro span{display:block;font-family:'Barlow Condensed';font-weight:700;font-size:24px;color:var(--c);}
      .calc-macro small{font-size:11px;color:var(--dim);letter-spacing:.5px;text-transform:uppercase;font-weight:600;}
      .calc-warn{font-size:12px;color:var(--amber);line-height:1.5;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.2);border-radius:10px;padding:10px 12px;}
      .calc-disclaimer{font-size:11px;color:var(--dim);text-align:center;line-height:1.4;}
      .est-error{font-size:12px;color:#FCA5A5;font-weight:500;}

      .food-form{display:flex;flex-direction:column;gap:12px;}
      .food-form input{background:var(--surface2);border:1px solid var(--border);border-radius:11px;color:var(--text);padding:12px 14px;font-family:'Inter';font-size:15px;width:100%;}
      .food-form input:focus{outline:2px solid var(--violet);border-color:transparent;}
      .meal-seg{flex-wrap:wrap;}
      .macro-inputs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}
      .mi{display:flex;flex-direction:column;gap:5px;}
      .mi span{font-size:11px;color:var(--dim);font-weight:600;text-align:center;letter-spacing:.5px;}
      .mi input{text-align:center;padding:10px 4px;}

      .meal-group{display:flex;flex-direction:column;gap:8px;}
      .meal-title{font-family:'Barlow Condensed';font-weight:600;font-size:15px;letter-spacing:2px;text-transform:uppercase;color:var(--dim);padding-left:4px;margin-top:4px;}
      .food-item{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;}
      .food-item-name{font-weight:600;font-size:15px;}
      .food-item-macros{font-size:12px;color:var(--dim);margin-top:2px;}

      /* settings */
      .setting-group{display:flex;flex-direction:column;gap:16px;}
      .group-title{font-family:'Barlow Condensed';font-weight:600;font-size:16px;letter-spacing:1.5px;text-transform:uppercase;color:var(--dim);}
      .field{display:flex;flex-direction:column;gap:7px;}
      .field-label{font-size:13px;color:var(--dim);font-weight:500;}
      .field input{background:var(--surface2);border:1px solid var(--border);border-radius:11px;color:var(--text);padding:12px 14px;font-family:'Inter';font-size:15px;font-weight:500;}
      .field input:focus{outline:2px solid var(--violet);border-color:transparent;}
      .footnote{text-align:center;font-size:11px;color:var(--dim);letter-spacing:1px;margin-top:6px;}

      /* nav */
      .nav{position:fixed;left:50%;transform:translateX(-50%);bottom:0;width:100%;max-width:460px;z-index:20;
        display:flex;justify-content:space-around;align-items:center;
        background:rgba(10,10,15,.82);backdrop-filter:blur(18px);border-top:1px solid var(--border);
        padding:10px 6px calc(10px + env(safe-area-inset-bottom,0));}
      .nav-btn{flex:1;min-width:0;background:transparent;border:none;color:var(--dim);display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;padding:6px 1px;transition:color .2s;}
      .nav-btn span{font-size:9px;font-weight:600;letter-spacing:.2px;white-space:nowrap;}
      .nav-btn.active{color:var(--text);}
      .nav-btn.active svg{filter:drop-shadow(0 0 8px rgba(124,58,237,.7));color:var(--violet);}

      input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0;}
      input[type=number]{-moz-appearance:textfield;}
      button:focus-visible,input:focus-visible{outline:2px solid var(--cyan);outline-offset:2px;}

      @media (prefers-reduced-motion:reduce){
        *{animation:none!important;transition:none!important;}
      }
    `}</style>
  );
}
