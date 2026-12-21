// Gruppengenerator: teilt Kinder in möglichst ausgeglichene Gruppen ein (reine Funktionen, ohne Oberfläche und Speicher).
//
// Eingaben: die anwesenden Kinder, ihre Stärke von 1 (braucht viel Unterstützung) bis 5 (sehr stark), Regeln
// ("nicht zusammen", "immer zusammen") und bisherige Gruppen, damit sich die Partner abwechseln.
//
// Ziel in dieser Reihenfolge:
//   1. Regeln einhalten (Rangfolge vor allem anderen; ist eine Regel nicht erfüllbar, wird das gemeldet).
//   2. Maximal ausgeglichen: die Stärke jeder Gruppe liegt so nah wie möglich am Durchschnitt der Klasse, und jede Gruppe hat
//      möglichst die gleiche Mischung aus starken und schwächeren Kindern.
//   3. Unter allen gleich ausgeglichenen Einteilungen entscheidet der Zufall, mit Vorrang für Paare, die lange nicht zusammen waren.

export const LEVELS = [1, 2, 3, 4, 5];
export const DEFAULT_STRENGTH = 3;
export const STRENGTH_TEXT = {
  1: 'braucht viel Unterstützung',
  2: 'braucht manchmal Unterstützung',
  3: 'arbeitet sicher',
  4: 'arbeitet stark',
  5: 'sehr stark, kann andere unterstützen',
};
export const MAX_PROFILES = 20;
export const MAX_RULES = 60;
export const MAX_HISTORY = 12;
export const HISTORY_WEIGHT_COUNT = 6; // so viele zuletzt gemerkte Einteilungen zählen beim Partnerwechsel mit

const MIX_WEIGHT = 0.3; // Gewicht der gleichen Mischung gegenüber der gleichen Summe
const RULE_COST = 1e7;
const BALANCE_SCALE = 1e4;
const EPS = 1e-6;

/** Mischt mit einem Zufallsgenerator, der die Reihenfolge deterministisch macht (für Tests). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clampStrength = (v) => (Number.isFinite(v) ? Math.min(5, Math.max(1, Math.round(v))) : DEFAULT_STRENGTH);

/** n Kinder auf k Gruppen: die Größen unterscheiden sich um höchstens 1, z. B. 11 auf 3 → [4, 4, 3]. */
export function groupSizes(n, k) {
  const count = Math.max(1, Math.min(Math.floor(k) || 1, Math.max(n, 1)));
  const base = Math.floor(n / count);
  const extra = n % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Wie viele Gruppen bei einer gewünschten Gruppengröße entstehen (gerundet, mindestens 1). */
export const groupCountForSize = (n, size) => Math.max(1, Math.min(Math.max(n, 1), Math.round(n / Math.max(1, size))));

export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Gewichtete Paar-Häufigkeiten aus gemerkten Einteilungen (neueste zuerst). */
export function pairHistory(history) {
  const map = new Map();
  for (const entry of (history || []).slice(0, HISTORY_WEIGHT_COUNT)) {
    for (const group of entry.groups || []) {
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const key = pairKey(group[i], group[j]);
          map.set(key, (map.get(key) || 0) + 1);
        }
      }
    }
  }
  return map;
}

/** Regeln, die nur anwesende Kinder betreffen. "nicht zusammen" und "immer zusammen" brauchen mindestens zwei Kinder. */
export function activeRules(rules, presentIds) {
  const present = new Set(presentIds);
  const out = [];
  for (const rule of rules || []) {
    if (!rule || (rule.type !== 'apart' && rule.type !== 'together')) continue;
    const ids = [...new Set((rule.ids || []).filter((id) => present.has(id)))];
    if (ids.length >= 2) out.push({ id: rule.id, type: rule.type, ids });
  }
  return out;
}

/** Verletzte Regeln einer Einteilung: [{ rule, kind: 'apart'|'together', ids: betroffene Kinder }] */
export function checkRules(groups, rules) {
  const where = new Map();
  groups.forEach((g, gi) => g.forEach((id) => where.set(id, gi)));
  const out = [];
  for (const rule of activeRules(rules, [...where.keys()])) {
    if (rule.type === 'apart') {
      const byGroup = new Map();
      for (const id of rule.ids) byGroup.set(where.get(id), [...(byGroup.get(where.get(id)) || []), id]);
      for (const ids of byGroup.values()) if (ids.length >= 2) out.push({ rule, kind: 'apart', ids });
    } else if (new Set(rule.ids.map((id) => where.get(id))).size > 1) {
      out.push({ rule, kind: 'together', ids: rule.ids });
    }
  }
  return out;
}

/** Kennzahlen einer Einteilung: Durchschnitt je Gruppe, größte Abweichung vom Klassendurchschnitt und der Wert, den die Suche kleiner macht. */
export function evaluate(groups, strengths = {}) {
  const val = (id) => clampStrength(strengths[id]);
  const all = groups.flat();
  const n = all.length;
  const mu = n ? all.reduce((s, id) => s + val(id), 0) / n : 0;
  const p = LEVELS.map((l) => (n ? all.filter((id) => val(id) === l).length / n : 0));
  const means = groups.map((g) => (g.length ? g.reduce((s, id) => s + val(id), 0) / g.length : 0));
  let cost = 0;
  groups.forEach((g) => {
    const dev = g.reduce((s, id) => s + val(id), 0) - g.length * mu;
    cost += dev * dev;
    LEVELS.forEach((l, li) => {
      const d = g.filter((id) => val(id) === l).length - g.length * p[li];
      cost += MIX_WEIGHT * d * d;
    });
  });
  const maxDev = means.reduce((m, x) => Math.max(m, Math.abs(x - mu)), 0);
  return { mean: mu, means, maxDev, spread: means.length ? Math.max(...means) - Math.min(...means) : 0, cost };
}

/** Ein Wort für die Ausgeglichenheit (nur für die Lehrkraft gedacht). */
export function balanceLabel(maxDev) {
  if (maxDev <= 0.26) return 'sehr ausgeglichen';
  if (maxDev <= 0.55) return 'ausgeglichen';
  return 'nur teilweise ausgeglichen';
}

/**
 * Teilt die Kinder ein.
 * opts: { ids, strengths: {id: 1–5}, groupCount, rules, history: Map (pairHistory), rng, restarts, rounds }
 * Rückgabe: { groups: [[id]], violations, ...evaluate }
 */
export function generateGroups(opts) {
  const { ids, strengths = {}, groupCount, rules = [], history = new Map(), rng = Math.random, restarts = 6, rounds = 24 } = opts;
  const n = ids.length;
  if (n === 0) return { groups: [], violations: [], mean: 0, means: [], maxDev: 0, spread: 0, cost: 0 };
  const sizes = groupSizes(n, groupCount);
  const k = sizes.length;
  const val = ids.map((id) => clampStrength(strengths[id]));
  const index = new Map(ids.map((id, i) => [id, i]));
  const mu = val.reduce((a, b) => a + b, 0) / n;
  const p = LEVELS.map((l) => val.filter((v) => v === l).length / n);

  // Regeln in Zahlen
  const rs = activeRules(rules, ids);
  const apart = Array.from({ length: n }, () => new Uint8Array(n));
  const together = [];
  const inTogether = new Uint8Array(n);
  for (const r of rs) {
    const m = r.ids.map((id) => index.get(id));
    if (r.type === 'apart') {
      for (let a = 0; a < m.length; a += 1) for (let b = a + 1; b < m.length; b += 1) { apart[m[a]][m[b]] = 1; apart[m[b]][m[a]] = 1; }
    } else {
      together.push(m);
      for (const i of m) inTogether[i] = 1;
    }
  }
  // Bisherige Partner (nur ein kleiner Vorzug, der nie die Ausgeglichenheit überstimmt)
  const hist = Array.from({ length: n }, () => new Float64Array(n));
  let histTotal = 0;
  for (const [key, w] of history) {
    const [a, b] = key.split('|');
    if (index.has(a) && index.has(b)) { hist[index.get(a)][index.get(b)] = w; hist[index.get(b)][index.get(a)] = w; histTotal += w; }
  }
  const repScale = 1 / (1 + histTotal);
  const trivial = !together.length && !rs.length && histTotal === 0;

  // Zustand
  const gOf = new Int32Array(n);
  const members = Array.from({ length: k }, () => []);
  const sum = new Float64Array(k);
  const cnt = Array.from({ length: k }, () => new Int32Array(6));
  const gCost = new Float64Array(k);
  let tCost = 0;

  const groupCost = (gi) => {
    const m = members[gi];
    const dev = sum[gi] - sizes[gi] * mu;
    let c = BALANCE_SCALE * dev * dev;
    for (let li = 0; li < 5; li += 1) {
      const d = cnt[gi][li + 1] - sizes[gi] * p[li];
      c += BALANCE_SCALE * MIX_WEIGHT * d * d;
    }
    for (let a = 0; a < m.length; a += 1) {
      for (let b = a + 1; b < m.length; b += 1) {
        if (apart[m[a]][m[b]]) c += RULE_COST;
        c += hist[m[a]][m[b]] * repScale;
      }
    }
    return c;
  };
  const togetherCost = () => {
    let c = 0;
    for (const m of together) {
      const tally = new Map();
      for (const i of m) tally.set(gOf[i], (tally.get(gOf[i]) || 0) + 1);
      c += RULE_COST * (m.length - Math.max(...tally.values()));
    }
    return c;
  };
  const rebuild = () => {
    for (let gi = 0; gi < k; gi += 1) { members[gi].length = 0; sum[gi] = 0; cnt[gi].fill(0); }
    for (let i = 0; i < n; i += 1) { members[gOf[i]].push(i); sum[gOf[i]] += val[i]; cnt[gOf[i]][val[i]] += 1; }
    for (let gi = 0; gi < k; gi += 1) gCost[gi] = groupCost(gi);
    tCost = together.length ? togetherCost() : 0;
  };
  const total = () => tCost + gCost.reduce((a, b) => a + b, 0);
  const shuffleArr = (arr) => { for (let i = arr.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

  const swap = (i, j) => { // tauscht zwei Kinder aus verschiedenen Gruppen
    const a = gOf[i];
    const b = gOf[j];
    members[a][members[a].indexOf(i)] = j;
    members[b][members[b].indexOf(j)] = i;
    sum[a] += val[j] - val[i]; sum[b] += val[i] - val[j];
    cnt[a][val[i]] -= 1; cnt[a][val[j]] += 1; cnt[b][val[j]] -= 1; cnt[b][val[i]] += 1;
    gOf[i] = b; gOf[j] = a;
  };
  /** Tauscht und behält den Tausch, wenn er nicht schlechter ist (accept: erlaubte Verschlechterung). Gibt die Änderung zurück oder null. */
  const trySwap = (i, j, accept) => {
    const a = gOf[i];
    const b = gOf[j];
    const before = gCost[a] + gCost[b] + tCost;
    swap(i, j);
    const na = groupCost(a);
    const nb = groupCost(b);
    const nt = together.length && (inTogether[i] || inTogether[j]) ? togetherCost() : tCost;
    const delta = na + nb + nt - before;
    if (delta <= accept) { gCost[a] = na; gCost[b] = nb; tCost = nt; return delta; }
    swap(i, j); // zurück
    return null;
  };
  const pairs = [];
  for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) pairs.push([i, j]);
  const descend = () => {
    let improved = true;
    while (improved) {
      improved = false;
      shuffleArr(pairs);
      for (const [i, j] of pairs) {
        if (gOf[i] === gOf[j] || (trivial && val[i] === val[j])) continue; // gleich starke Kinder tauschen bringt ohne Regeln und Verlauf nichts
        const d = trySwap(i, j, -EPS);
        if (d !== null) improved = true;
      }
    }
  };

  const solutions = [];
  let bestCost = Infinity;
  const record = () => {
    const c = total();
    if (c < bestCost - EPS) { bestCost = c; solutions.length = 0; }
    if (c <= bestCost + EPS) solutions.push({ c, groups: members.map((m) => m.map((i) => ids[i])) });
  };
  for (let r = 0; r < restarts; r += 1) {
    const order = shuffleArr([...Array(n).keys()]);
    let pos = 0;
    shuffleArr(sizes); // welche Gruppe etwas größer ist, entscheidet der Zufall
    sizes.forEach((size, gi) => { for (let t = 0; t < size; t += 1) gOf[order[pos++]] = gi; });
    rebuild();
    descend();
    record();
    for (let round = 0; round < rounds && n > 1 && k > 1; round += 1) {
      // Stoß: ein paar zufällige Tausche, dann wieder bergab. Ein schlechteres Ergebnis wird sofort verworfen.
      const saved = Int32Array.from(gOf);
      const savedCost = total();
      const kicks = 1 + Math.floor(rng() * 3);
      for (let t = 0; t < kicks; t += 1) {
        const i = Math.floor(rng() * n);
        const j = Math.floor(rng() * n);
        if (gOf[i] !== gOf[j]) trySwap(i, j, Infinity);
      }
      descend();
      if (total() > savedCost + EPS) { gOf.set(saved); rebuild(); } else record();
    }
  }
  const pick = solutions[Math.floor(rng() * solutions.length)];
  // Reihenfolge der Gruppen und der Kinder zufällig, damit nichts nach Stärke sortiert aussieht
  const groups = shuffleArr(pick.groups.map((g) => shuffleArr([...g])));
  return { groups, violations: checkRules(groups, rules), ...evaluate(groups, strengths) };
}

// ------------------------------------------------------------------ Gespeicherte Daten (bereinigen, z. B. beim Einlesen einer Sicherung)

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const idText = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : '');
const idList = (a, max) => [...new Set((Array.isArray(a) ? a : []).map(idText).filter(Boolean))].slice(0, max);
const intIn = (v, min, max, dflt) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt);

export const emptyGroupRecord = (classId) => ({
  classId, profiles: [], rules: [], history: [],
  opts: { mode: 'count', count: 4, size: 4, avoidRepeat: true, profileId: '' },
});

/** Ein Eintrag je Klasse: Stärkenprofile, Regeln, gemerkte Einteilungen und die zuletzt gewählten Einstellungen. */
export function cleanGroupRecord(raw) {
  const classId = raw ? idText(raw.classId) : '';
  if (!classId) return null;
  const seen = new Set();
  const unique = (id) => { if (!id || seen.has(id)) return false; seen.add(id); return true; };
  const profiles = (Array.isArray(raw.profiles) ? raw.profiles : []).slice(0, MAX_PROFILES).map((p) => {
    const id = idText(p && p.id);
    if (!unique(id)) return null;
    const strengths = {};
    for (const [sid, v] of Object.entries(p.strengths && typeof p.strengths === 'object' ? p.strengths : {})) {
      if (idText(sid) && Number.isFinite(v) && v >= 1 && v <= 5) strengths[sid] = Math.round(v);
    }
    return { id, name: text(p.name, 40) || 'Profil', strengths };
  }).filter(Boolean);
  const rules = (Array.isArray(raw.rules) ? raw.rules : []).slice(0, MAX_RULES).map((r) => {
    const id = idText(r && r.id);
    const ids = idList(r && r.ids, 30);
    if ((r && r.type !== 'apart' && r.type !== 'together') || ids.length < 2 || !unique(id)) return null;
    return { id, type: r.type, ids };
  }).filter(Boolean);
  const history = (Array.isArray(raw.history) ? raw.history : []).slice(0, MAX_HISTORY).map((e) => {
    const id = idText(e && e.id);
    if (!unique(id)) return null;
    const groups = (Array.isArray(e.groups) ? e.groups : []).slice(0, 40).map((g) => idList(g, 60)).filter((g) => g.length);
    if (!groups.length) return null;
    return { id, ts: Number.isFinite(e.ts) ? e.ts : 0, title: text(e.title, 60), groups };
  }).filter(Boolean);
  const o = raw.opts && typeof raw.opts === 'object' ? raw.opts : {};
  const profileId = idText(o.profileId);
  return {
    classId, profiles, rules, history,
    opts: {
      mode: o.mode === 'size' ? 'size' : 'count',
      count: intIn(o.count, 1, 30, 4),
      size: intIn(o.size, 2, 30, 4),
      avoidRepeat: o.avoidRepeat !== false,
      profileId: profiles.some((p) => p.id === profileId) ? profileId : '',
    },
  };
}

/** Prüft die Einträge einer Sicherungsdatei. classIds: Klassen, die in der Sicherung vorkommen. */
export function cleanGroupRecords(list, classIds, students = null) {
  const kids = new Map(); // Klasse → Kinder, die es in der Sicherung wirklich gibt
  for (const s of students || []) { if (!kids.has(s.classId)) kids.set(s.classId, new Set()); kids.get(s.classId).add(s.id); }
  return (Array.isArray(list) ? list : []).map(cleanGroupRecord).filter((r) => r && classIds.has(r.classId)).map((r) => {
    if (!students) return r;
    let out = r;
    const known = kids.get(r.classId) || new Set();
    const ids = new Set([...r.profiles.flatMap((p) => Object.keys(p.strengths)), ...r.rules.flatMap((x) => x.ids), ...r.history.flatMap((e) => e.groups.flat())]);
    for (const id of ids) if (!known.has(id)) out = withoutStudent(out, id);
    return out;
  });
}

/** Entfernt ein Kind überall (Stärken, Regeln, gemerkte Einteilungen). Regeln mit weniger als zwei Kindern entfallen. */
export function withoutStudent(rec, studentId) {
  const profiles = rec.profiles.map((p) => { const { [studentId]: _gone, ...rest } = p.strengths; return { ...p, strengths: rest }; });
  const rules = rec.rules.map((r) => ({ ...r, ids: r.ids.filter((id) => id !== studentId) })).filter((r) => r.ids.length >= 2);
  const history = rec.history.map((e) => ({ ...e, groups: e.groups.map((g) => g.filter((id) => id !== studentId)).filter((g) => g.length) })).filter((e) => e.groups.length);
  return { ...rec, profiles, rules, history };
}

/** Namen für Regeltexte: "Anna", "Anna und Ben", "Anna, Ben und Cem". */
export function joinNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}
