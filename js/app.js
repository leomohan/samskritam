/* Sanskrit Unveiled — Interactive Learning App
   Data is provided by data/data.js (window.BOOK). */
'use strict';

const BOOK = window.BOOK;
const LESSONS = BOOK.lessons;
const WEEKS = groupByWeek();
const LS_KEY = 'sanskrit-unveiled-v1';

/* ---------------- state ---------------- */
function loadState() {
  const d = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY));
    if (saved) {
      Object.assign(d, saved);
      d.settings = Object.assign({ voice: '', rate: 0.75 }, saved.settings || {});
    }
  } catch (e) { /* keep defaults */ }
  return d;
}
function defaultState() { return { lessons: {}, cards: {}, last: null, settings: { voice: '', rate: 0.75 } }; }
let state = loadState();
function saveState() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }

function lessonState(id) {
  if (!state.lessons[id]) state.lessons[id] = { quizDone: false, best: null, lastScore: null, read: false };
  return state.lessons[id];
}
function completedCount() {
  return LESSONS.filter(l => { const s = state.lessons[l.id]; return s && s.quizDone; }).length;
}

/* ---------------- helpers ---------------- */
const $ = sel => document.querySelector(sel);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Render a paragraph, bolding a short "Lead-in:" label when present (e.g. "Simplified Grammar: ...") */
function leadBold(text) {
  const m = String(text).match(/^([^:.]{3,60}):\s+(\S.*)$/);
  if (m && !/^https?/i.test(m[1])) return `<strong>${esc(m[1])}:</strong> ${esc(m[2])}`;
  return esc(text);
}
function groupByWeek() {
  const w = {};
  for (const l of LESSONS) (w[l.week] = w[l.week] || []).push(l);
  return w;
}
function lessonById(id) { return LESSONS.find(l => l.id === id); }

let voices = [];
function canSpeak() { return typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined'; }
function loadVoices() {
  if (canSpeak()) voices = (window.speechSynthesis.getVoices() || []).filter(v => v.lang && v.name);
}
if (canSpeak()) { loadVoices(); window.speechSynthesis.onvoiceschanged = () => { loadVoices(); renderVoiceSettings(); }; }

function renderVoiceSettings() {
  const box = document.getElementById('voiceBox');
  if (!box) return;
  if (!canSpeak()) { box.innerHTML = ''; return; }
  const opts = voices.map(v => {
    const val = v.lang + '--' + v.name;
    const tag = /^sa\b/i.test(v.lang) ? ' · Sanskrit' : /^hi/i.test(v.lang) ? ' · Hindi' : '';
    return `<option value="${esc(val)}" ${state.settings.voice === val ? 'selected' : ''}>${esc(v.name)}${tag}</option>`;
  }).join('');
  const bv = bestVoice();
  const hint = (!bv || voiceScore(bv) < 75)
    ? `<div class="vb-note">💡 Tip: install the <strong>Lekha</strong> Hindi voice for much better pronunciation — System Settings → Accessibility → Spoken Content → System Voice → Manage Voices → Hindi.</div>`
    : `<div class="vb-note">Using: ${esc(bv.name)}</div>`;
  box.innerHTML = `
    <div class="vb-title">🔊 Audio</div>
    <div class="vb-note" style="margin:0 0 6px">Most words use studio-quality recorded audio (neural TTS). This voice is the fallback for anything unrecorded.</div>
    <select id="voiceSel" class="vb-select">
      <option value="">Auto — best available${bv ? ' (' + esc(bv.name.split(' ').slice(0, 2).join(' ')) + ')' : ''}</option>
      ${opts}
    </select>
    <label class="vb-rate">Speed
      <input type="range" id="rateSel" min="0.5" max="1.2" step="0.05" value="${state.settings.rate}">
      <span id="rateVal">${Math.round(state.settings.rate * 100)}%</span>
    </label>
    ${hint}`;
  $('#voiceSel').onchange = e => { state.settings.voice = e.target.value; saveState(); renderVoiceSettings(); };
  $('#rateSel').oninput = e => { state.settings.rate = parseFloat(e.target.value); $('#rateVal').textContent = Math.round(state.settings.rate * 100) + '%'; saveState(); };
}

/* Rank installed voices for Sanskrit/Devanagari reading */
const GOOD_VOICE_RE = /(lekha|kalpana|swara|madhur|swara|neerja|prabhat|kajal|hemant|salli|google.*हिन्दी|google.*hindi)/i;
function voiceScore(v) {
  const lang = (v.lang || '').toLowerCase();
  const name = (v.name || '').toLowerCase();
  let s = -100;
  if (/^sa\b|^sa-/.test(lang)) s = 100;                       // actual Sanskrit voice
  else if (/^hi\b|^hi-/.test(lang)) s = 60;                   // Hindi
  else if (/^(mr|ne|bn|ta|te|kn|ml|gu|pa)\b/.test(lang)) s = 20; // other Indic
  else if (/devanagari|sanskrit/i.test(name)) s = 50;
  if (GOOD_VOICE_RE.test(name)) s += 30;                      // known natural voices
  if (/enhanced|premium/i.test(name)) s += 15;
  if (/compact|eloquence|espeak/i.test(name)) s -= 25;
  return s;
}
function bestVoice() {
  if (!voices.length) return null;
  const chosen = state.settings.voice; // user override: lang--name hash
  const override = chosen && voices.find(v => v.lang + '--' + v.name === chosen);
  if (override) return override;
  return voices.slice().sort((a, b) => voiceScore(b) - voiceScore(a))[0];
}

/* Pre-generated neural audio: Indic-Speak (Aryaman) first, Edge-TTS next,
   live speech-synthesis as the last fallback. Manifests fill in progressively
   as new clips are generated — missing entries simply fall through. */
const AUDIO = window.AUDIO_MANIFEST || {};
const AUDIO_ISPEAK = window.AUDIO_MANIFEST_ISPEAK || {};
let currentAudio = null;
function speak(text) {
  const t = String(text || '').trim();
  const file = AUDIO_ISPEAK[t] || AUDIO[t];
  if (file) {
    if (currentAudio) { currentAudio.pause(); }
    currentAudio = new Audio(file);
    currentAudio.play().catch(() => { speakViaTTS(t); });
    return;
  }
  speakViaTTS(t);
}
function speakViaTTS(text) {
  if (!canSpeak()) { toast('Speech is not supported in this browser'); return; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = bestVoice();
  if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'hi-IN'; }
  u.rate = state.settings.rate;
  window.speechSynthesis.speak(u);
}
function speakBtn(text) {
  return `<button class="speak" title="Listen" aria-label="Listen" onclick="speak(${JSON.stringify(text).replace(/"/g, '&quot;')})">🔊</button>`;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function nextLesson() {
  return LESSONS.find(l => { const s = state.lessons[l.id]; return !(s && s.quizDone); }) || LESSONS[LESSONS.length - 1];
}

/* ---------------- block rendering ---------------- */
function renderBlocks(blocks) {
  return blocks.map(b => {
    switch (b.type) {
      case 'h': return `<div class="block-h">${esc(b.text)}</div>`;
      case 'tagline': return `<div class="tagline">${esc(b.text)}</div>`;
      case 'list': return `<ul class="block-list">${b.items.map(it => `<li>${leadBold(it)}</li>`).join('')}</ul>`;
      case 'para': {
        const note = /^(Note|Grammar Note|Culture Note|Tip)/i.test(b.text) && b.text.length < 400;
        return `<p class="${note ? 'block-note' : 'block-p'}">${leadBold(b.text)}</p>`;
      }
      case 'table': return renderTable(b);
      case 'phrase': {
        const parts = [];
        parts.push(`<span class="pdev">${esc(b.dev)}</span>`);
        if (b.tr) parts.push(`<span class="ptr">${esc(b.tr)}</span>`);
        if (b.en) parts.push(`<span class="pen">— ${esc(b.en)}</span>`);
        return `<div class="phrase-row">${parts.join(' ')} ${speakBtn(b.dev)}</div>`;
      }
      case 'dialog': return renderDialog(b);
      default: return '';
    }
  }).join('');
}
function renderTable(b) {
  const devIdx = b.headers.findIndex(h => /^Devanagari|^Sanskrit/i.test(h));
  const rows = b.rows.map(r => '<tr>' + r.map((c, i) => `<td class="${i === devIdx ? 'devcell' : ''}" data-label="${esc(b.headers[i])}">${esc(c)}</td>`).join('') + '</tr>').join('');
  return `<table class="wordtable${b.headers.length > 3 ? ' many' : ''}"><thead><tr>${b.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}
function renderDialog(b) {
  let dev = '', tr = '', en = '';
  let text = b.text;
  const m = text.match(/^(.+?)\s*\((.+?)\)\s*(?:-\s*(.*))?$/);
  if (m && /[\u0900-\u097F]/.test(m[1])) {
    dev = m[1]; tr = m[2]; en = m[3] || '';
  } else {
    en = text;
  }
  return `<div class="dlg-line">
    <div class="dlg-ava ${b.speaker === 'B' ? 'b' : ''}">${esc(b.speaker)}</div>
    <div class="dlg-text">
      ${dev ? `<div class="devline">${esc(dev)} ${speakBtn(dev)}</div>` : ''}
      ${tr ? `<div class="trline">${esc(tr)}</div>` : ''}
      ${en ? `<div class="enline">${esc(en)}</div>` : ''}
    </div>
  </div>`;
}

/* ---------------- views ---------------- */
const main = $('#main');

function viewDashboard() {
  const done = completedCount();
  const next = nextLesson();
  const cardsSeen = Object.keys(state.cards).length;
  const cardsKnown = Object.values(state.cards).filter(c => c.box >= 3).length;
  const avgScore = (() => {
    const scores = Object.values(state.lessons).filter(s => s.lastScore != null).map(s => s.lastScore);
    return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  })();
  main.innerHTML = `
    <div class="pagehead">
      <h1>🙏 नमस्ते! Welcome to your Sanskrit journey</h1>
      <p class="sub">Based on <em>“Sanskrit Unveiled: A Rapid 4-Week Journey for English Learners”</em> by Mohan Krishnamurthy — 28 days of reading, conversation and practice, made interactive.</p>
    </div>
    <div class="stat-grid">
      <div class="stat"><div class="num">${done}<span style="font-size:15px;color:var(--muted)">/28</span></div><div class="lbl">Days complete</div></div>
      <div class="stat"><div class="num">${avgScore == null ? '—' : avgScore + '%'}</div><div class="lbl">Avg quiz score</div></div>
      <div class="stat"><div class="num">${cardsSeen}</div><div class="lbl">Cards in review</div></div>
      <div class="stat"><div class="num">${cardsKnown}</div><div class="lbl">Cards mastered</div></div>
    </div>
    <div class="card continue" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
      <img src="assets/logo-small.png" alt="" style="width:84px;height:84px;border-radius:50%;flex-shrink:0">
      <div style="flex:1;min-width:220px">
        <h2 style="margin:0 0 4px">Continue where you left off</h2>
        <p class="block-p" style="margin-bottom:12px">${done >= 28 ? '🎉 You have completed the course — review any day or keep your flashcards warm!' :
        `Next up: <strong>Week ${next.week}, Day ${next.day} — ${esc(next.title)}</strong>`}</p>
        <a class="btn" href="#/lesson/${next.id}">${done ? 'Continue →' : 'Start Day 1 →'}</a>
        <a class="btn secondary" href="#/flashcards" style="margin-left:8px">Practice flashcards</a>
      </div>
    </div>
    <h2>The 4-week path</h2>
    ${[1, 2, 3, 4].map(w => `
      <div style="margin-bottom:16px">
        <div style="font-weight:700;color:var(--deep);margin-bottom:6px">Week ${w} ${weekName(w)}</div>
        <div class="week-strip">${WEEKS[w].map(l => {
          const st = state.lessons[l.id];
          const isNext = next.id === l.id && !(st && st.quizDone);
          return `<a href="#/lesson/${l.id}" class="${st && st.quizDone ? 'done' : ''} ${isNext ? 'next' : ''}">
            <span class="d">${l.id.replace('d', 'Day ')}</span>${esc(l.title.slice(0, 22))}</a>`;
        }).join('')}</div>
      </div>`).join('')}
  `;
}
function weekName(w) {
  return ['· First Steps', '· Actions & Time', '· People & Questions', '· The Living Language'][w - 1] || '';
}

function viewCourse() {
  main.innerHTML = `
    <div class="pagehead"><h1>📚 The 28-Day Course</h1>
    <p class="sub">Each day has three parts — Simple Reading, Simple Conversation, and Exercises. Finish the exercises to mark the day complete.</p></div>
    ${[1, 2, 3, 4].map(w => `
      <div class="week-section">
        <div class="week-title"><h2>Week ${w}</h2><span style="color:var(--muted)">${weekName(w)}</span></div>
        <div class="lesson-grid">${WEEKS[w].map(l => {
          const st = state.lessons[l.id];
          return `<a class="lesson-tile ${st && st.quizDone ? 'done' : ''}" href="#/lesson/${l.id}">
            <div class="lt-day">Week ${l.week} · Day ${l.day}</div>
            <div class="lt-title">${esc(l.title)}</div>
            ${l.translit ? `<div class="lt-tr">${esc(l.translit)}</div>` : ''}
            <div class="lt-status">${st && st.quizDone
              ? `<span class="badge done">✓ Done</span> ${st.lastScore != null ? `<span class="badge score">Best ${st.lastScore}%</span>` : ''}`
              : `<span style="color:var(--muted)">Not started</span>`}</div>
          </a>`;
        }).join('')}</div>
      </div>`).join('')}
  `;
}

/* ---------- lesson view ---------- */
let quiz = null; // active quiz session
function viewLesson(id) {
  const l = lessonById(id);
  if (!l) { main.innerHTML = '<div class="card">Lesson not found.</div>'; return; }
  state.last = id; saveState();
  const st = lessonState(id);
  const tab = quiz && quiz.lessonId === id ? 'practice' : (st.read ? 'practice' : 'learn');
  renderLesson(l, tab);
}
function renderLesson(l, tab) {
  const st = lessonState(l.id);
  main.innerHTML = `
    <div class="crumb"><a href="#/course">Course</a> › Week ${l.week} › Day ${l.day}</div>
    <div class="pagehead">
      <h1>Day ${l.day}: ${esc(l.title)} ${l.translit ? `<span style="color:var(--muted);font-weight:500">(${esc(l.translit)})</span>` : ''}</h1>
      ${l.tagline ? `<div class="tagline">${esc(l.tagline)}</div>` : ''}
    </div>
    <div class="qheader" style="margin-bottom:18px">
      <div class="lesson-tabs" style="display:flex;gap:8px">
        <button class="btn ${tab === 'learn' ? '' : 'ghost'}" id="tabLearn">📖 Learn</button>
        <button class="btn ${tab === 'practice' ? '' : 'ghost'}" id="tabPractice">✍️ Practice</button>
        <a class="btn ghost" href="#/flashcards/${l.id}">🎴 Flashcards</a>
      </div>
      <div style="font-size:13.5px;color:var(--muted)">${st.quizDone
        ? `<span class="badge done">✓ Complete</span> ${st.lastScore != null ? `<span class="badge score">Best ${st.lastScore}%</span>` : ''}` : ''}</div>
    </div>
    <div id="lessonBody"></div>
  `;
  $('#tabLearn').onclick = () => { lessonState(l.id).read = true; saveState(); renderLesson(l, 'learn'); };
  $('#tabPractice').onclick = () => renderLesson(l, 'practice');
  const body = $('#lessonBody');
  if (tab === 'learn') {
    body.innerHTML = `
      ${l.intro.length ? `<div class="card">${renderBlocks(l.intro)}</div>` : ''}
      <div class="card"><h2 style="margin-top:0">Part I · Simple Reading</h2>${renderBlocks(l.part1)}</div>
      <div class="card"><h2 style="margin-top:0">Part II · Simple Conversation</h2>${renderBlocks(l.part2)}</div>
      <div class="card" style="text-align:center">
        <p style="margin-bottom:14px">Ready to test yourself? The exercises come straight from the book — with the book's own answer key.</p>
        <button class="btn" id="goQuiz">Start exercises ✍️</button>
      </div>`;
    $('#goQuiz').onclick = () => { lessonState(l.id).read = true; saveState(); renderLesson(l, 'practice'); };
  } else {
    startQuiz(l);
  }
}

/* ---------- quiz engine ---------- */
function buildQuizItems(l) {
  const items = [];
  l.exercises.tf.forEach((q, i) => {
    const a = l.tf[i];
    if (!a || a.val == null) return;
    items.push({ kind: 'tf', sa: q.sa, en: q.en, answer: a.val, note: a.note });
  });
  l.exercises.fill.forEach((q, i) => {
    const a = l.fill[i];
    if (!a) return;
    items.push({ kind: 'fill', sentence: q.sentence, options: q.options, answer: a.replace(/\s*\(.*\)\s*$/, '').trim(), rawAnswer: a });
  });
  l.exercises.mcq.forEach((q, i) => {
    const a = l.mcq[i];
    if (!a || !a.letter) return;
    const idx = a.letter.charCodeAt(0) - 97;
    if (idx < 0 || idx >= q.options.length) return;
    items.push({ kind: 'mcq', q: q.q, options: q.options, answerIdx: idx, answerText: q.options[idx] });
  });
  l.exercises.compose.forEach((q, i) => {
    const a = l.compose[i];
    items.push({ kind: 'compose', prompt: q.prompt, model: a || '' });
  });
  return items;
}

function startQuiz(l) {
  const items = buildQuizItems(l);
  quiz = { lessonId: l.id, items: shuffle(items).map(it => ({ ...it, done: false, correct: null })), idx: 0, correctCount: 0, answered: 0 };
  if (!quiz.items.length) {
    $('#lessonBody').innerHTML = '<div class="card">No exercises parsed for this day.</div>';
    return;
  }
  renderQuizItem();
}

function renderQuizItem() {
  const q = quiz.items[quiz.idx];
  const graded = quiz.items.filter(i => i.done).length;
  const body = $('#lessonBody');
  if (!q) { return; }
  const pct = Math.round((graded / quiz.items.length) * 100);
  let inner = '';
  if (q.kind === 'tf') {
    const claim = q.en ? `<span class="dev">${esc(q.sa)}</span><div class="q-en">means “${esc(q.en)}”</div>`
      : `<span class="dev">${esc(q.sa)}</span>`;
    inner = `<div class="q-main">${claim} ${speakBtn(q.sa)}</div>
      <div class="q-actions">
        <button class="chip" data-v="true">✔ True (सत्यम्)</button>
        <button class="chip" data-v="false">✘ False (असत्यम्)</button>
      </div>`;
  } else if (q.kind === 'fill') {
    inner = `<div class="q-main dev">${esc(q.sentence).replace(/_{3,}/g, '<u style="text-decoration-style:dotted">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u>')}</div>
      <div class="q-actions">${shuffle(q.options).map(o => `<button class="chip devchip" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  } else if (q.kind === 'mcq') {
    inner = `<div class="q-main">${esc(q.q)}</div>
      <div class="q-actions">${shuffle(q.options.map((o, i) => ({ o, i }))).map(x =>
        `<button class="chip devchip" data-v="${x.i}">${esc(x.o)}</button>`).join('')}</div>`;
  } else if (q.kind === 'compose') {
    inner = `<div class="q-main">Translate into Sanskrit:</div>
      <div class="q-en" style="font-size:16px;color:var(--ink);margin-top:4px">“${esc(q.prompt)}”</div>
      <div class="q-actions"><button class="chip" id="revealModel">Show model answer</button></div>
      <div class="model-answer" id="modelBox"><span class="devline">${esc(q.model)}</span></div>`;
  }
  body.innerHTML = `
    <div class="card quiz-section">
      <div class="qheader">
        <div style="font-weight:700;color:var(--deep)">Question ${Math.min(quiz.idx + 1, quiz.items.length)} of ${quiz.items.length}</div>
        <div class="progress-track"><div style="width:${pct}%"></div></div>
        <div style="font-size:13px;color:var(--muted)">${quiz.correctCount} correct</div>
      </div>
      <div class="q-item" style="box-shadow:none;border:none;padding:0;margin:0">
        <div class="qnum">${q.kind === 'tf' ? 'True or False' : q.kind === 'fill' ? 'Fill in the blank' : q.kind === 'mcq' ? 'Multiple choice' : 'Composition'}</div>
        ${inner}
        <div class="feedback" id="fb"></div>
        <div class="q-actions" id="nextRow" style="display:none">
          <button class="btn" id="nextBtn">Next →</button>
        </div>
      </div>
    </div>
    <div style="text-align:center"><button class="btn ghost small" id="quitQuiz">End session &amp; see score</button></div>
  `;
  const fb = $('#fb');
  const chips = body.querySelectorAll('.chip[data-v]');
  chips.forEach(ch => ch.onclick = () => {
    if (q.done) return;
    let ok = false;
    if (q.kind === 'tf') ok = (ch.dataset.v === 'true') === q.answer;
    else if (q.kind === 'fill') ok = ch.dataset.v === q.answer;
    else if (q.kind === 'mcq') ok = parseInt(ch.dataset.v, 10) === q.answerIdx;
    q.done = true; q.correct = ok; quiz.answered++;
    if (ok) quiz.correctCount++;
    chips.forEach(c => {
      c.disabled = true;
      const isAnswer = (q.kind === 'mcq') ? parseInt(c.dataset.v, 10) === q.answerIdx
        : (q.kind === 'tf') ? (c.dataset.v === 'true') === q.answer
        : c.dataset.v === q.answer;
      if (isAnswer) c.classList.add('correct');
      else if (c === ch) c.classList.add('wrong');
    });
    fb.className = 'feedback ' + (ok ? 'ok' : 'bad');
    let note = '';
    if (!ok) {
      if (q.kind === 'tf') note = q.answer ? 'Correct answer: True' + (q.note ? ` — ${esc(q.note)}` : '') : 'Correct answer: False' + (q.note ? ` — ${esc(q.note)}` : '');
      else if (q.kind === 'fill') note = `Correct answer: ${esc(q.answer)}`;
      else if (q.kind === 'mcq') note = `Correct answer: ${esc(q.answerText)}`;
    } else if (q.kind === 'tf' && q.note) note = esc(q.note);
    fb.innerHTML = (ok ? '✓ Correct!' : '✗ Not quite.') + (note ? `<span class="fnote">${note}</span>` : '');
    $('#nextRow').style.display = 'flex';
    $('#nextBtn').focus();
  });
  const reveal = $('#revealModel');
  if (reveal) reveal.onclick = () => {
    $('#modelBox').style.display = 'block';
    reveal.disabled = true;
    q.done = true; q.correct = null; quiz.answered++;
    $('#nextRow').style.display = 'flex';
  };
  const nb = $('#nextBtn');
  if (nb) nb.onclick = () => {
    quiz.idx++;
    if (quiz.idx < quiz.items.length) renderQuizItem();
    else finishQuiz();
  };
  $('#quitQuiz').onclick = finishQuiz;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function finishQuiz() {
  const l = lessonById(quiz.lessonId);
  const graded = quiz.items.filter(i => i.done && i.correct != null);
  const score = graded.length ? Math.round(100 * quiz.correctCount / graded.length) : null;
  const st = lessonState(l.id);
  st.lastScore = score;
  st.quizDone = true;
  if (score != null && (st.best == null || score > st.best)) st.best = score;
  saveState();
  const msg = score == null ? 'Session complete!' :
    score >= 90 ? 'Outstanding! उत्तमम्!' : score >= 70 ? 'Well done! शोभनम्!' : score >= 50 ? 'Good effort — review and retry!' : 'Keep practising — revisit the lesson and try again.';
  $('#lessonBody').innerHTML = `
    <div class="card quiz-result">
      <div class="big">${score == null ? '—' : score + '%'}</div>
      <div class="msg">${quiz.correctCount} of ${graded.length} graded questions correct · ${msg}</div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn" id="retryQuiz">↻ Retry exercises</button>
        <a class="btn secondary" href="#/flashcards/${l.id}">🎴 Flashcards for this day</a>
        <a class="btn ghost" href="#/course">Back to course</a>
      </div>
    </div>`;
  $('#retryQuiz').onclick = () => startQuiz(l);
  toast(score >= 70 ? 'Day marked complete! 🎉' : 'Session saved — you can retry anytime.');
  updateSidebar();
  quiz = null;
}

/* ---------- flashcards ---------- */
let fc = null;
function allCards() {
  const seen = new Set(); const out = [];
  for (const l of LESSONS) {
    for (const c of l.cards) {
      const k = c.dev + '|' + c.en;
      if (!seen.has(k)) { seen.add(k); out.push({ ...c, lessonId: l.id, key: k }); }
    }
  }
  return out;
}
function viewFlashcards(lessonId) {
  const cards = lessonId ? allCards().filter(c => c.lessonId === lessonId)
    : allCards().filter(c => { const s = state.cards[c.key]; return !s || s.box < 3; });
  const deck = shuffle(cards);
  fc = { deck, idx: 0, flipped: false, lessonId: lessonId || null };
  renderFlashcard();
}
function renderFlashcard() {
  const lessonOptions = LESSONS.map(l => `<option value="${l.id}" ${fc.lessonId === l.id ? 'selected' : ''}>Day ${l.day}: ${esc(l.title)}</option>`).join('');
  if (!fc.deck.length) {
    main.innerHTML = `
      <div class="pagehead"><h1>🎴 Flashcards</h1></div>
      <div class="card quiz-result">
        <div class="big">🎉</div>
        <div class="msg">${fc.lessonId ? 'No flashcards for this selection.' : 'All caught up! Every card is mastered (box 3+). Shuffle everything for a full review.'}</div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <button class="btn" id="allCardsBtn">Review all ${allCards().length} cards</button>
        </div>
        <div style="margin-top:16px;max-width:340px;margin-left:auto;margin-right:auto">
          <select id="fcLesson" class="aid-search" style="margin:0"><option value="">— Pick a day —</option>${lessonOptions}</select>
        </div>
      </div>`;
    $('#allCardsBtn').onclick = () => { fc = { deck: shuffle(allCards()), idx: 0, flipped: false, lessonId: null }; renderFlashcard(); };
    $('#fcLesson').onchange = e => viewFlashcards(e.target.value || null);
    return;
  }
  const c = fc.deck[fc.idx];
  const cs = state.cards[c.key] || { box: 0 };
  main.innerHTML = `
    <div class="pagehead" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div><h1>🎴 Flashcards</h1><p class="sub">Tap the card to flip. Be honest — cards you “know” advance, cards you miss come back around.</p></div>
      <select id="fcLesson" class="aid-search" style="margin:0;width:auto">
        <option value="">All upcoming cards</option>${lessonOptions}
      </select>
    </div>
    <div class="fc-stage">
      <div class="fc-card ${fc.flipped ? 'flipped' : ''}" id="fcCard">
        <div class="fc-face front">
          <div class="fc-dev">${esc(c.dev)}</div>
          <button class="speak" onclick="event.stopPropagation();speak(${JSON.stringify(c.dev).replace(/"/g, '&quot;')})" title="Listen">🔊</button>
          <div class="fc-hint">tap to reveal meaning</div>
        </div>
        <div class="fc-face back">
          <div class="fc-tr">${esc(c.tr)}</div>
          <div class="fc-en">${esc(c.en)}</div>
          <div class="fc-hint">from Day ${lessonById(c.lessonId).day} · box ${cs.box}/3</div>
        </div>
      </div>
    </div>
    <div class="fc-controls" id="fcControls" style="visibility:hidden">
      <button class="btn ghost" id="fcAgain">✗ Still learning</button>
      <button class="btn green" id="fcKnow">✓ I know it</button>
    </div>
    <div class="fc-meta">Card ${fc.idx + 1} of ${fc.deck.length} · mastered: ${Object.values(state.cards).filter(x => x.box >= 3).length}</div>
  `;
  $('#fcLesson').onchange = e => viewFlashcards(e.target.value || null);
  $('#fcCard').onclick = () => {
    fc.flipped = !fc.flipped;
    $('#fcCard').classList.toggle('flipped', fc.flipped);
    $('#fcControls').style.visibility = fc.flipped ? 'visible' : 'hidden';
  };
  $('#fcAgain').onclick = () => { state.cards[c.key] = { box: 0 }; saveState(); advanceCard(); };
  $('#fcKnow').onclick = () => { state.cards[c.key] = { box: Math.min(3, cs.box + 1) }; saveState(); advanceCard(); };
  function advanceCard() {
    fc.idx++;
    if (fc.idx >= fc.deck.length) {
      main.innerHTML = `<div class="card quiz-result"><div class="big">धन्यवादः!</div>
        <div class="msg">Deck complete. Cards you marked “still learning” will reappear next time.</div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <a class="btn" href="#/flashcards">Next deck</a><a class="btn ghost" href="#/dashboard">Dashboard</a></div></div>`;
      return;
    }
    fc.flipped = false;
    renderFlashcard();
  }
}

/* ---------- script & pronunciation (chapter 2) ---------- */
function viewScript() {
  const ch = BOOK.chapters[1];
  main.innerHTML = `<div class="pagehead"><h1>🔤 The Devanagari Script &amp; Pronunciation</h1>
    <p class="sub">Your permanent reference from Chapter 2 of the book. Tap any letter to hear it.</p></div>
    <div id="ch2body">${renderBlocks(ch.blocks)}</div>`;
  // make script tables interactive: convert cells to clickable
  document.querySelectorAll('#ch2body .wordtable td.devcell').forEach(td => {
    td.style.cursor = 'pointer';
    td.onclick = () => speak(td.textContent.trim());
    td.title = 'Tap to listen';
  });
  document.querySelectorAll('#ch2body .phrase-row .pdev').forEach(el => {
    el.style.cursor = 'pointer';
    el.onclick = () => speak(el.textContent.trim());
  });
}

/* ---------- aid boxes ---------- */
function viewAidBoxes() {
  const boxes = BOOK.aidBoxes;
  main.innerHTML = `
    <div class="pagehead"><h1>📦 Aid Boxes</h1>
    <p class="sub">The book's quick-reference vocabulary companions. Search across all boxes.</p></div>
    <input class="aid-search" id="aidSearch" type="search" placeholder="Search: water, फलम्, phalam, color, teacher…">
    <div class="aid-jump" role="group" aria-label="Jump to a box">${boxes.map(b => `<button type="button" class="chip" data-jump="${esc(b.id)}">${esc(b.title.replace(/\s*\(.*$/, ''))}</button>`).join('')}</div>
    <div id="aidBody"></div>`;
  const render = q => {
    const query = (q || '').trim().toLowerCase();
    $('#aidBody').innerHTML = boxes.map(box => {
      const showBox = !query || box.title.toLowerCase().includes(query) ||
        (box.intro || '').toLowerCase().includes(query) ||
        box.tables.some(t => (t.caption || '').toLowerCase().includes(query) || t.rows.some(r => r.some(c => c.toLowerCase().includes(query))));
      if (!showBox) return '';
      return `<div class="card" id="box-${esc(box.id)}"><h2 style="margin-top:0">${esc(box.title)}</h2>
        ${box.intro ? `<p class="block-p" style="color:var(--muted);font-size:14px">${esc(box.intro)}</p>` : ''}
        ${box.tables.map(t => highlightTable(t, query)).join('')}</div>`;
    }).join('') || '<div class="card">No matches found.</div>';
  };
  render('');
  $('#aidSearch').oninput = e => render(e.target.value);
  document.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => {
    if ($('#aidSearch').value) { $('#aidSearch').value = ''; render(''); }
    document.getElementById('box-' + b.dataset.jump).scrollIntoView({ behavior: 'instant' });
  });
}
function highlightTable(t, q) {
  const hi = s => q && s.toLowerCase().includes(q) ? `<span class="search-hit">${esc(s)}</span>` : esc(s);
  const rows = t.rows.map(r => '<tr>' + r.map(c => `<td>${hi(c)}</td>`).join('') + '</tr>').join('');
  const top = (t.caption ? `<div class="block-h">${hi(t.caption)}</div>` : '') + (t.note ? `<p class="block-p">${esc(t.note)}</p>` : '');
  return top + `<table class="wordtable"><thead><tr>${t.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

/* ---------- about ---------- */
function viewAbout() {
  const ch = BOOK.chapters[0];
  main.innerHTML = `<div class="pagehead"><h1>📖 About the Method</h1>
    <p class="sub">Why this course works — straight from the book's introduction.</p></div>
    <div class="card">${renderBlocks(ch.blocks)}</div>
    <div class="card">
      <h2 style="margin-top:0">The 28 days at a glance</h2>
      <table class="wordtable"><thead><tr><th>Week</th><th>Days</th><th>Focus</th></tr></thead><tbody>
      ${LESSONS.map(l => `<tr><td>W${l.week}</td><td>Day ${l.day}</td><td>${esc(l.title)}</td></tr>`).join('')}
      </tbody></table>
    </div>`;
}

/* ---------------- mobile, tablet and desktop views (layout is in css/views.css) ---------------- */
function initViews() {
  const sw = $('#viewSwitch'), V = window.SAMSKRITAM_VIEW, btns = [...document.querySelectorAll('[data-view-choice]')];
  const sidebar = $('#sidebar'), panelBtn = $('#panelBtn');
  const setPanel = open => { sidebar.classList.toggle('open', open); panelBtn.setAttribute('aria-expanded', String(open)); };
  const place = () => {
    const v = document.documentElement.dataset.view, focused = document.activeElement;
    // desktop: top right of the page; mobile and tablet: inside the top bar
    if (v === 'desktop') $('#content').prepend(sw); else sidebar.insertBefore(sw, $('#nav'));
    if (sw.contains(focused)) focused.focus();
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.viewChoice === v)));
    setPanel(false);
  };
  btns.forEach(b => b.onclick = () => { V.set(b.dataset.viewChoice); window.scrollTo(0, 0); });
  document.addEventListener('samskritam:view', place);
  panelBtn.onclick = () => setPanel(!sidebar.classList.contains('open'));
  document.addEventListener('click', e => { if (e.target.isConnected && !e.target.closest('#sidebar')) setPanel(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setPanel(false); });
  window.addEventListener('hashchange', () => setPanel(false));
  place();
}

/* ---------------- router ---------------- */
function updateSidebar() {
  const done = completedCount();
  const fill = $('#spFill'), txt = $('#spText');
  if (fill) fill.style.width = (100 * done / 28) + '%';
  if (txt) txt.textContent = `${done} of 28 days complete`;
}
function route() {
  const hash = location.hash.replace(/^#\//, '') || 'dashboard';
  const [view, arg] = hash.split('/');
  document.querySelectorAll('#nav a').forEach(a => {
    const on = a.dataset.view === (view === 'lesson' ? 'course' : view);
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (view === 'lesson') viewLesson(arg);
  else if (view === 'course') viewCourse();
  else if (view === 'flashcards') viewFlashcards(arg || null);
  else if (view === 'script') viewScript();
  else if (view === 'aidboxes') viewAidBoxes();
  else if (view === 'about') viewAbout();
  else viewDashboard();
  updateSidebar();
}
window.addEventListener('hashchange', () => { route(); window.scrollTo({ top: 0, behavior: 'instant' }); });
window.__app = { route, speak, get quiz() { return quiz; }, lessonById, lessonState, lessonAll: () => LESSONS };
initViews();
route();
renderVoiceSettings();
