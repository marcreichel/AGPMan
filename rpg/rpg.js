// Fortschritt: Level, Skills, Quests, Gespräche, Spielstand. Reine Daten und Rechnungen, keine Grafik.

export const LEVELS = [0, 300, 700, 1200, 1800, 2500];   // XP ab Level 1 bis 6
export const levelOf = xp => LEVELS.filter(x => xp >= x).length;
export const SKILLS = {
  shield: { name: 'Schutzschild', text: 'Ein Schild mehr' },
  capacity: { name: 'Kapazität', text: '+25 Kapazität' },
  espresso: { name: 'Espresso', text: 'Kapazität lädt doppelt so schnell' },
  triple: { name: 'Dreifach-Haken', text: 'Ein Wurf trifft bis zu drei Gegner' },
  stomp: { name: 'Schwerer Tritt', text: 'Draufspringen macht doppelten Schaden' },
};
export const pointsOf = w => levelOf(w.xp) - 1 - Object.keys(w.skills).length;

// Handlung: 0 Start, 1 Quest 1, 2 Quest 1 abgegeben, 3 Quest 2, 4 Boss, 5 Testat
export const LAST_STAGE = 5;
export const QUESTS = {
  1: { title: 'Bugfix-Freitag', npc: 'kim', goal: { bug: 5, vuln: 3 }, xp: 300 },
  3: { title: 'Offene Punkte', npc: 'toni', goal: { checklist: 3, finding: 2 }, xp: 300 },
};
const GOALS = { bug: 'Software-Bugs behoben', vuln: 'Schwachstellen gepatcht', checklist: 'Checklisten abgehakt', finding: 'Feststellungen behoben' };
export const NPCS = { kim: { name: 'Kim', role: 'Entwicklung' }, toni: { name: 'Toni', role: 'Interne Revision' } };

export function questDone(w) {
  const q = QUESTS[w.stage];
  return !!q && Object.entries(q.goal).every(([k, n]) => (w.kills[k] || 0) >= n);
}
// Zählt einen besiegten Gegner, falls die laufende Quest ihn braucht
export function countKill(w, kind) {
  const need = QUESTS[w.stage]?.goal[kind];
  if (!need || (w.kills[kind] || 0) >= need) return false;
  w.kills[kind] = (w.kills[kind] || 0) + 1;
  return true;
}
// Wer hat etwas Neues zu sagen?
export const newsFrom = w => w.stage === 0 || (w.stage === 1 && questDone(w)) ? 'kim' : w.stage === 2 || (w.stage === 3 && questDone(w)) ? 'toni' : null;

// Titel und Zeilen für die Anzeige am Rand
export function tracker(w) {
  const q = QUESTS[w.stage];
  if (q && !questDone(w)) return { title: q.title, lines: Object.entries(q.goal).map(([k, n]) => `${w.kills[k] || 0}/${n} ${GOALS[k]}`) };
  if (q) return { title: q.title, lines: ['Erledigt! Zurück zu ' + NPCS[q.npc].name + ' in die Lobby'] };
  return {
    0: { title: 'Erster Arbeitstag', lines: ['Sprich mit Kim in der Lobby'] },
    2: { title: 'Die Revision ruft', lines: ['Sprich mit Toni in der Lobby'] },
    4: { title: 'Alle Systeme brennen', lines: ['Besiege den Major Incident in der Arena'] },
    5: { title: 'Testat erteilt', lines: ['Keine offenen Feststellungen'] },
  }[w.stage];
}

// Gespräche je Handlungsstand. next = Stand danach, done = Text bei erfüllter Quest
const TALK = {
  kim: [
    { next: 1, lines: ['AGPMan! Gut, dass du da bist. Im Großraumbüro laufen Software-Bugs frei herum, und jemand hat die Schwachstellen offen gelassen.',
      'Behebe 5 Bugs und patche 3 Schwachstellen. Draufspringen hilft, Haken werfen auch.',
      'Ich schließe dir das Großraumbüro auf, links durch die Tür. Und bitte kein Deployment am Freitag.'] },
    { lines: ['Da krabbelt noch was. Ohne saubere Liste gibt es kein Release.'],
      next: 2, done: ['Alles behoben, alles gepatcht. Das geht heute noch raus. Also, morgen.', 'Toni aus der Revision sucht dich schon. Steht gleich da drüben.'] },
    { lines: ['Toni wartet auf dich, gleich gegenüber.'] },
    { lines: ['Im Archiv war ich zuletzt 2019. Viel Glück.'] },
    { lines: ['Das Monitoring ist komplett rot. Das kommt aus der Arena.'] },
    { lines: ['Ein Testat! Das hänge ich neben die Kaffeemaschine.'] },
  ],
  toni: [
    { lines: ['Erst zu Kim, bitte. Alles in der richtigen Reihenfolge.'] },
    { lines: ['Ich habe da noch offene Punkte. Aber erst die Bugs.'] },
    { next: 3, lines: ['Endlich. Im Archiv liegen 3 Checklisten, die niemand abgehakt hat, und 2 Revisionsfeststellungen laufen dort herum.',
      'Checklisten brauchen drei Treffer. Die Feststellungen werfen mit Mängelzetteln, also bleib in Bewegung.',
      'Das Archiv ist offen, rechts durch die Tür. Vorsicht, dort brennt es ab und zu.'] },
    { lines: ['Offene Punkte bleiben offen, bis sie jemand schließt.'],
      next: 4, done: ['Alles dokumentiert, alles abgehakt. Ich bin fast gerührt.',
        'Eins noch: In der Arena brennt der Major Incident. Der rote Ring zeigt, wo er landet. Nach einem Tritt sofort weg von ihm.',
        'Besiege ihn, dann bekommst du dein Testat. Geradeaus durch die Tür.'] },
    { lines: ['Der Incident brennt noch. Geradeaus durch die Tür.'] },
    { lines: ['Testat erteilt, keine Feststellungen. Das schreibe ich mir in den Kalender.'] },
  ],
};
// Text eines Gesprächs und, falls es die Handlung weiterbringt, der neue Stand
export function conversation(w, npc) {
  const t = TALK[npc][w.stage];
  if (t.done) return questDone(w) ? { lines: t.done, next: t.next } : { lines: t.lines };
  return { lines: t.lines, next: t.next };
}

export const freshProgress = () => ({ xp: 0, skills: {}, stage: 0, kills: {} });
export const saveOf = w => JSON.stringify({ v: 1, xp: w.xp, skills: Object.keys(w.skills), stage: w.stage, kills: w.kills });
// Einstellungen: Vorgabe und erlaubter Bereich, 1 heißt 100 %
const RANGE = { music: [0, 1], sound: [0, 1], speed: [0.3, 2], shake: [0, 1] };
export const freshOptions = calm => ({ music: 1, sound: 1, speed: 1, shake: calm ? 0 : 1, flip: false, buzz: true, muted: false });
export function readOptions(text, calm) {
  const o = freshOptions(calm);
  let s;
  try { s = JSON.parse(text); } catch { return o; }
  for (const k of Object.keys(o)) {
    if (RANGE[k] ? Number.isFinite(s?.[k]) : typeof s?.[k] === 'boolean') o[k] = RANGE[k] ? Math.min(RANGE[k][1], Math.max(RANGE[k][0], s[k])) : s[k];
  }
  return o;
}
// Liest einen Spielstand. Kaputtes oder Unmögliches ergibt null oder wird auf gültige Werte begrenzt.
export function readSave(text) {
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  if (!s || s.v !== 1 || !Number.isInteger(s.xp) || s.xp < 0 || !Number.isInteger(s.stage) || s.stage < 0 || s.stage > LAST_STAGE) return null;
  const ids = Array.isArray(s.skills) ? [...new Set(s.skills)].filter(id => Object.hasOwn(SKILLS, id)).slice(0, levelOf(s.xp) - 1) : [];
  const kills = {};
  for (const [k, n] of Object.entries(QUESTS[s.stage]?.goal || {})) {
    if (Number.isInteger(s.kills?.[k])) kills[k] = Math.min(n, Math.max(0, s.kills[k]));
  }
  return { xp: s.xp, skills: Object.fromEntries(ids.map(id => [id, true])), stage: s.stage, kills };
}
