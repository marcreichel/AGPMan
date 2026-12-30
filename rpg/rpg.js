// Fortschritt: Level, Skills, Quests, Gespräche, Spielstand. Reine Daten und Rechnungen, keine Grafik.

export const LEVELS = [0, 300, 700, 1200, 1800, 2500, 4500, 6500, 9000];   // XP ab Level 1 bis 9
export const levelOf = xp => LEVELS.filter(x => xp >= x).length;
export const SKILLS = {
  shield: { name: 'Schutzschild', text: 'Ein Schild mehr' },
  capacity: { name: 'Kapazität', text: '+25 Kapazität' },
  espresso: { name: 'Espresso', text: 'Kapazität lädt doppelt so schnell' },
  triple: { name: 'Dreifach-Haken', text: 'Ein Wurf trifft bis zu drei Gegner' },
  stomp: { name: 'Schwerer Tritt', text: 'Draufspringen macht doppelten Schaden' },
  double: { name: 'Doppelsprung', text: 'In der Luft noch einmal springen' },
  reflect: { name: 'Rücksendung', text: 'Abgefangene Geschosse treffen den Absender' },
  magnet: { name: 'Magnet', text: 'Punkte und Kaffee fliegen dir zu' },
};
export const pointsOf = w => levelOf(w.xp) - 1 - Object.keys(w.skills).length;

// Handlung: 0 Start, 1 Quest 1, 2 Quest 1 abgegeben, 3 Quest 2, 4 Major Incident, 5 Testat, 6 Quest 3, 7 Zero-Day, 8 Ende
export const LAST_STAGE = 8;
export const QUESTS = {
  1: { title: 'Bugfix-Freitag', npc: 'kim', goal: { bug: 5, vuln: 3 }, xp: 300 },
  3: { title: 'Offene Punkte', npc: 'toni', goal: { checklist: 3, finding: 2 }, xp: 300 },
  6: { title: 'Neustart', npc: 'mika', goal: { switch: 4, phish: 4 }, xp: 400 },
};
const GOALS = {
  bug: 'Software-Bugs behoben', vuln: 'Schwachstellen gepatcht', checklist: 'Checklisten abgehakt', finding: 'Feststellungen behoben',
  switch: 'Server neu gestartet', phish: 'Phishing-Mails aussortiert',
};
export const NPCS = { kim: { name: 'Kim', role: 'Entwicklung' }, toni: { name: 'Toni', role: 'Interne Revision' }, mika: { name: 'Mika', role: 'IT-Sicherheit' } };

// Nebenquests, eine je Person, ab dem Handlungsstand from. w.side[id] zählt: fehlt = nicht angenommen, goal = erledigt, goal + 1 = abgegeben
export const SIDE = {
  chain: { npc: 'kim', from: 2, title: 'Zwei auf einen Streich', goal: 3, unit: 'Doppeltreffer', xp: 300,
    ask: ['Kleine Wette: Schaffst du zwei Gegner in einem Sprung, ohne dazwischen zu landen? Dreimal, dann glaube ich es.',
      'Halt beim Treffer die Sprungtaste gedrückt, dann federst du höher ab.'],
    open: 'Und die Wette? Zwei Gegner, ein Sprung, dreimal.',
    done: ['Dreimal, ich habe mitgezählt. Der nächste Kaffee geht auf mich.'] },
  file: { npc: 'toni', from: 3, title: 'Verlorene Akten', goal: 6, unit: 'Akten gefunden', xp: 300,
    ask: ['Noch etwas, ganz inoffiziell: Bei der Inventur fehlten 6 rote Akten. Zwei liegen im Großraumbüro, drei im Archiv und eine hier in der Lobby.',
      'Alle liegen oben auf Möbeln. Frag nicht, wie sie da hingekommen sind.'],
    open: 'Die roten Akten fehlen übrigens immer noch.',
    done: ['Alle 6, und keine einzige Rückfrage. So jemanden könnten wir in der Revision gebrauchen.'] },
  catch: { npc: 'mika', from: 3, title: 'Annahme verweigert', goal: 5, unit: 'Geschosse abgefangen', xp: 300,
    ask: ['Wusstest du, dass du Mängelzettel mit dem Haken aus der Luft holen kannst? Fang 5 Stück ab. Exploits zählen auch.'],
    open: 'Denk an die Geschosse: mit dem Haken abfangen, nicht mit dem Gesicht.',
    done: ['Fünf abgefangen, null angekommen. Das ist die beste Firewall, die wir je hatten.'] },
};
const sideOpen = (w, id) => w.side[id] >= 0 && w.side[id] <= SIDE[id].goal;

export function questDone(w) {
  const q = QUESTS[w.stage];
  return !!q && Object.entries(q.goal).every(([k, n]) => (w.kills[k] || 0) >= n);
}
// Zählt einen besiegten Gegner oder gestarteten Server, falls die laufende Quest ihn braucht
export function countKill(w, kind) {
  const need = QUESTS[w.stage]?.goal[kind];
  if (!need || (w.kills[kind] || 0) >= need) return false;
  w.kills[kind] = (w.kills[kind] || 0) + 1;
  return true;
}
export function countSide(w, id) {
  if (!(w.side[id] < SIDE[id].goal)) return false;
  w.side[id]++;
  return true;
}

// Titel und Zeilen für die Anzeige am Rand
export function tracker(w) {
  const q = QUESTS[w.stage];
  if (q && !questDone(w)) return { title: q.title, lines: Object.entries(q.goal).map(([k, n]) => `${w.kills[k] || 0}/${n} ${GOALS[k]}`) };
  if (q) return { title: q.title, lines: ['Erledigt! Zurück zu ' + NPCS[q.npc].name + ' in die Lobby'] };
  return {
    0: { title: 'Erster Arbeitstag', lines: ['Sprich mit Kim in der Lobby'] },
    2: { title: 'Die Revision ruft', lines: ['Sprich mit Toni in der Lobby'] },
    4: { title: 'Alle Systeme brennen', lines: ['Besiege den Major Incident in der Arena'] },
    5: { title: 'Testat erteilt', lines: ['Mika wartet an der Kaffeebar in der Lobby'] },
    7: { title: 'Zero-Day', lines: ['Besiege ihn im Quellcode, hinten im Rechenzentrum'] },
    8: { title: 'Alles gepatcht', lines: ['Keine offenen Feststellungen'] },
  }[w.stage];
}
export const sideTrackers = w => Object.keys(SIDE).filter(id => sideOpen(w, id)).map(id => {
  const q = SIDE[id];
  return { title: q.title, lines: [w.side[id] < q.goal ? `${w.side[id]}/${q.goal} ${q.unit}` : 'Erledigt! Zurück zu ' + NPCS[q.npc].name] };
});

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
    { lines: ['Vom Rechenzentrum kenne ich nur die Stromrechnung.'] },
    { lines: ['Der Zero-Day sitzt in meinem Code? Das war bestimmt schon vorher so.'] },
    { lines: ['Der Quellcode ist sauber. Mindestens bis Freitag.'] },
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
    { lines: ['Vier Server ausgefallen, und niemand hat ein Ticket geschrieben.'] },
    { lines: ['Ein Zero-Day. Dafür habe ich noch nicht einmal ein Formular.'] },
    { lines: ['Keine offenen Punkte. Was mache ich jetzt mit dem Rest des Tages?'] },
  ],
  mika: [
    { lines: ['Hi, ich bin Mika aus der IT-Sicherheit. Sprich erst mit Kim, da ist es gerade dringender.'] },
    { lines: ['Schwachstellen fliegen auf und ab. Warte, bis sie tief sind, und spring dann drauf.'] },
    { lines: ['Toni hat schon zweimal nach dir gefragt.'] },
    { lines: ['Die Feststellungen heben den Arm, bevor sie werfen. Dann hast du kurz Zeit.'] },
    { lines: ['Nach einem Tritt glüht der Major Incident. Spring dann nicht gleich noch mal drauf.'] },
    { next: 6, lines: ['Glückwunsch zum Testat. Leider war der Major Incident nur die Ablenkung.',
      'Im Rechenzentrum sind 4 Server ausgefallen, und in den Gängen fliegen Phishing-Mails. Starte die Server neu und sortiere 4 Mails aus.',
      'Eine Mail zittert, bevor sie sich auf dich stürzt. Geh dann einen Schritt zur Seite.',
      'Die Tür zur Brücke ist offen, zwischen den beiden Fenstern.'] },
    { lines: ['Solange nicht alle 4 Server laufen und die Mails weg sind, sehe ich nicht, was da drin passiert.'],
      next: 7, done: ['Alles wieder grün. Und jetzt sehe ich auch, wer das war: Im Quellcode sitzt ein Zero-Day.',
        'Er wechselt ständig den Platz. Ein Kreis am Boden zeigt, wo er auftaucht. Ab halber Energie schickt er Kopien vor, aber nur das Original schießt.',
        'Die Tür ist ganz hinten im Rechenzentrum. Patch ihn.'] },
    { lines: ['Der Zero-Day sitzt noch im Quellcode, ganz hinten durch das Rechenzentrum.'] },
    { lines: ['Gepatcht, bevor es jemand gemerkt hat. Ich schreibe trotzdem einen Bericht.'] },
  ],
};
// Bringt dieses Gespräch die Handlung weiter?
const moves = (w, npc) => { const t = TALK[npc][w.stage]; return t.next !== undefined && (!t.done || questDone(w)); };
const sideOf = npc => Object.keys(SIDE).find(id => SIDE[id].npc === npc);
// Wer hat etwas Neues zu sagen? Handlung, neue Nebenquest oder Belohnung
export function hasNews(w, npc) {
  const id = sideOf(npc), n = w.side[id];
  return moves(w, npc) || (n === undefined ? w.stage >= SIDE[id].from : n === SIDE[id].goal);
}
// Text eines Gesprächs. next: neuer Handlungsstand, ask: nimmt diese Nebenquest an, pay: gibt sie ab
export function conversation(w, npc) {
  const t = TALK[npc][w.stage], id = sideOf(npc), q = SIDE[id], n = w.side[id];
  if (moves(w, npc)) return { lines: t.done || t.lines, next: t.next };
  if (n === q.goal) return { lines: q.done, pay: id };
  if (n === undefined && w.stage >= q.from) return { lines: q.ask, ask: id };
  return { lines: n < q.goal ? [...t.lines, q.open] : t.lines };
}

export const freshProgress = () => ({ xp: 0, skills: {}, stage: 0, kills: {}, side: {} });
export const saveOf = w => JSON.stringify({ v: 1, xp: w.xp, skills: Object.keys(w.skills), stage: w.stage, kills: w.kills, side: w.side });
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
  const side = {};
  for (const id in SIDE) if (Number.isInteger(s.side?.[id]) && s.stage >= SIDE[id].from) side[id] = Math.min(SIDE[id].goal + 1, Math.max(0, s.side[id]));
  return { xp: s.xp, skills: Object.fromEntries(ids.map(id => [id, true])), stage: s.stage, kills, side };
}
