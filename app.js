/* CUA Exam Simulator – exam engine, timer, grading, review and knowledge base. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- config
  var EXAM_SIZE = 50;
  var PASS_PERCENT = 70;                       // 35 of 50
  var TIMER_MINUTES = 75;                      // 1.5 min per question
  var SCENARIO_SHARE = 0.3;                    // ~30% application questions
  var STORE_SESSION = 'cua-sim:session';
  var STORE_HISTORY = 'cua-sim:history';
  var STORE_SEEN = 'cua-sim:seen';             // { questionId: timesShown }

  var MODULES = {
    UXF: { code: 'UXF', name: 'User Experience Foundation' },
    UCA: { code: 'UCA', name: 'User-Centered Analysis & Conceptual Design' },
    DES: { code: 'DES', name: 'The Science and Art of Effective Web and App Design' },
    UT: { code: 'UT', name: 'Practical Usability Testing' },
    AI: { code: 'AI', name: 'AI for UX' }
  };
  var MODULE_ORDER = ['UXF', 'UCA', 'DES', 'UT', 'AI'];

  var EXAMS = [
    { id: 'UXF', title: 'CUA - User Experience Foundation (UXF)', blurb: 'Vision, intellect, memory, motor and the research behind UX.', mix: { UXF: 50 } },
    { id: 'UCA', title: 'CUA - User-Centered Analysis & Conceptual Design (UCA)', blurb: 'Strategy, personas, field studies, task analysis and IA.', mix: { UCA: 50 } },
    { id: 'DES', title: 'CUA - The Science and Art of Effective Web and App Design (DES)', blurb: 'Navigation, presentation, content, interaction, accessibility.', mix: { DES: 50 } },
    { id: 'UT', title: 'CUA - Practical Usability Testing (UT)', blurb: 'Planning, running, analysing and reporting usability tests.', mix: { UT: 50 } },
    { id: 'AI', title: 'AI for UX', blurb: 'AI foundations, human-centred and agentic AI, AI tools for UX.', mix: { AI: 50 } },
    { id: 'ALL', title: 'All of the above', sub: 'Comprehensive CUA Mock Exam', blurb: 'Weighted like the real CUA exam.', mix: { UXF: 5, UCA: 13, DES: 19, UT: 13 } }
  ];

  var DATA = window.CUA_DATA || { questions: [], kb: [] };
  var QUESTIONS = {};
  DATA.questions.forEach(function (q) { QUESTIONS[q.id] = q; });

  // ---------------------------------------------------------------- helpers
  var app = document.getElementById('app');
  var timerHandle = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function save(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* storage unavailable – app still works for this page load */ }
  }
  function clock(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    s = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function examById(id) {
    return EXAMS.filter(function (e) { return e.id === id; })[0];
  }
  function poolFor(module) {
    return DATA.questions.filter(function (q) { return q.module === module; });
  }
  function letter(i) { return 'ABCD'.charAt(i); }

  // ---------------------------------------------------------------- state
  var session = load(STORE_SESSION);           // in-progress or last submitted exam
  // Drop a saved session that points at questions no longer in the bank (e.g. after a rebuild).
  if (session && !(session.items || []).every(function (it) { return QUESTIONS[it.id]; })) session = null;
  var selectedExam = null;                     // card chosen on the landing page
  function persist() { save(STORE_SESSION, session); }

  function seenMap() { return load(STORE_SEEN) || {}; }
  function unseenCount(exam) {
    var seen = seenMap();
    var ids = [];
    Object.keys(exam.mix).forEach(function (m) { ids = ids.concat(poolFor(m).map(function (q) { return q.id; })); });
    return { fresh: ids.filter(function (id) { return !seen[id]; }).length, total: ids.length };
  }

  /* Least-shown questions first; random among equals. Array.sort is stable, so shuffling first
     gives a random order inside each "times shown" group. */
  function leastSeenFirst(list, seen) {
    return shuffle(list).sort(function (a, b) { return (seen[a.id] || 0) - (seen[b.id] || 0); });
  }

  /* Pick n questions from one module: unseen questions first, aiming for a 70/30 factual/scenario
     split. Once every question has been shown, the least-shown ones come back first. */
  function pick(module, n, seen) {
    var pool = poolFor(module);
    var scenarios = leastSeenFirst(pool.filter(function (q) { return q.type === 'scenario'; }), seen);
    var factual = leastSeenFirst(pool.filter(function (q) { return q.type !== 'scenario'; }), seen);
    var wantScenario = Math.min(Math.round(n * SCENARIO_SHARE), scenarios.length);
    var wantFactual = Math.min(n - wantScenario, factual.length);
    var chosen = scenarios.slice(0, wantScenario).concat(factual.slice(0, wantFactual));
    var rest = leastSeenFirst(scenarios.slice(wantScenario).concat(factual.slice(wantFactual)), seen);
    while (chosen.length < n && rest.length) chosen.push(rest.shift());
    return chosen;
  }

  function startExam(examId, timed) {
    var exam = examById(examId);
    var picked = [];
    var seen = seenMap();
    Object.keys(exam.mix).forEach(function (m) { picked = picked.concat(pick(m, exam.mix[m], seen)); });
    picked.forEach(function (q) { seen[q.id] = (seen[q.id] || 0) + 1; });
    save(STORE_SEEN, seen);
    var now = Date.now();
    session = {
      examId: examId,
      items: shuffle(picked).map(function (q) { return { id: q.id, order: shuffle([0, 1, 2, 3]) }; }),
      answers: picked.map(function () { return null; }),   // original option index, or null
      flags: picked.map(function () { return false; }),
      current: 0,
      timed: !!timed,
      startedAt: now,
      endsAt: timed ? now + TIMER_MINUTES * 60000 : null,
      submittedAt: null,
      autoSubmitted: false
    };
    persist();
    go('#/exam');
  }

  function grade(s) {
    var rows = s.items.map(function (item, i) {
      var q = QUESTIONS[item.id];
      var chosen = s.answers[i];
      return { n: i + 1, q: q, order: item.order, chosen: chosen, correct: chosen === q.answer, flagged: s.flags[i] };
    });
    var score = rows.filter(function (r) { return r.correct; }).length;
    var total = rows.length;
    var passMark = Math.ceil(total * PASS_PERCENT / 100);
    return {
      rows: rows, score: score, total: total, passMark: passMark,
      percent: total ? Math.round(score / total * 1000) / 10 : 0,
      passed: score >= passMark,
      unanswered: rows.filter(function (r) { return r.chosen == null; }).length
    };
  }

  function submitExam(auto) {
    if (!session || session.submittedAt) return;
    stopTimer();
    session.submittedAt = Date.now();
    session.autoSubmitted = !!auto;
    persist();
    var g = grade(session);
    var history = load(STORE_HISTORY) || [];
    history.unshift({ examId: session.examId, at: session.submittedAt, score: g.score, total: g.total, passed: g.passed });
    save(STORE_HISTORY, history.slice(0, 20));
    go('#/results');
  }

  // ---------------------------------------------------------------- router
  function go(hash) {
    if (location.hash === hash) render(); else location.hash = hash;
  }
  function render() {
    stopTimer();
    var route = (location.hash || '#/').replace(/^#\/?/, '').split('/')[0] || 'home';
    var inExam = session && !session.submittedAt;
    if (route === 'exam' && !inExam) route = session ? 'results' : 'home';
    if ((route === 'results' || route === 'review') && (!session || !session.submittedAt)) route = inExam ? 'exam' : 'home';

    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var on = a.getAttribute('data-nav') === (route === 'kb' ? 'kb' : 'home');
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.className = 'route-' + route;

    if (!DATA.questions.length) return renderEmpty();
    if (route === 'exam') renderExam();
    else if (route === 'results') renderResults();
    else if (route === 'review') renderReview();
    else if (route === 'kb') renderKb();
    else renderHome();
    window.scrollTo(0, 0);
  }

  function renderEmpty() {
    app.innerHTML = '<section class="panel narrow"><h1>Question bank not built yet</h1>' +
      '<p>Run <code>node build.js</code> in this folder to bundle the JSON question files into <code>data/bank.js</code>, then reload.</p></section>';
  }

  // ---------------------------------------------------------------- landing
  function mixLine(exam) {
    var keys = Object.keys(exam.mix);
    if (keys.length === 1) return EXAM_SIZE + ' questions from ' + keys[0];
    return keys.map(function (m) {
      return exam.mix[m] + ' ' + m + ' (' + Math.round(exam.mix[m] / EXAM_SIZE * 100) + '%)';
    }).join(' · ');
  }
  function freshLine(exam) {
    var c = unseenCount(exam);
    if (c.fresh === c.total) return c.total + ' questions in bank, all new';
    if (c.fresh === 0) return 'All ' + c.total + ' seen – least-seen come back first';
    return c.fresh + ' of ' + c.total + ' not yet seen';
  }
  function available(exam) {
    return Object.keys(exam.mix).every(function (m) { return poolFor(m).length >= exam.mix[m]; });
  }

  function renderHome() {
    var history = load(STORE_HISTORY) || [];
    var resume = session && !session.submittedAt;
    var html = '';
    if (resume) {
      var answered = session.answers.filter(function (a) { return a != null; }).length;
      html += '<div class="banner"><div><strong>Exam in progress:</strong> ' + esc(examById(session.examId).title) +
        ' – ' + answered + ' of ' + session.items.length + ' answered' +
        (session.timed ? ', ' + clock(session.endsAt - Date.now()) + ' left (timer keeps running)' : '') + '.</div>' +
        '<div class="banner-actions"><a class="btn primary" href="#/exam">Resume</a>' +
        '<button class="btn ghost" id="discard">Discard</button></div></div>';
    }
    html += '<section class="hero"><p class="eyebrow">HFI Certified Usability Analyst – mock exams</p>' +
      '<h1 id="pick-title">Which examination would you like to take?</h1>' +
      '<p class="lede">' + EXAM_SIZE + ' multiple-choice questions, one mark each, no negative marking. ' +
      PASS_PERCENT + '% (' + Math.ceil(EXAM_SIZE * PASS_PERCENT / 100) + ' of ' + EXAM_SIZE + ') to pass.</p></section>';

    html += '<div class="cards" role="radiogroup" aria-labelledby="pick-title">';
    EXAMS.forEach(function (exam, i) {
      var last = history.filter(function (h) { return h.examId === exam.id; })[0];
      var on = selectedExam === exam.id;
      html += '<button type="button" class="card' + (exam.id === 'ALL' ? ' card-all' : '') + '" role="radio" aria-checked="' + on +
        '" data-exam="' + exam.id + '">' +
        '<span class="card-num">' + (i + 1) + '</span>' +
        '<span class="card-title">' + esc(exam.title) + '</span>' +
        (exam.sub ? '<span class="card-sub">' + esc(exam.sub) + '</span>' : '') +
        '<span class="card-blurb">' + esc(exam.blurb) + '</span>' +
        '<span class="card-meta">' + esc(mixLine(exam)) + '</span>' +
        '<span class="card-fresh">' + freshLine(exam) + '</span>' +
        (last ? '<span class="card-last ' + (last.passed ? 'ok' : 'no') + '">Last attempt: ' + last.score + '/' + last.total +
          ' · ' + (last.passed ? 'Pass' : 'Fail') + '</span>' : '') +
        '</button>';
    });
    html += '</div>';
    if (Object.keys(seenMap()).length) {
      html += '<p class="reset-row muted">Each attempt shows questions you haven\'t seen yet first. ' +
        '<button type="button" class="btn link" id="reset-seen">Reset question history</button></p>';
    }
    html += '<div id="setup" aria-live="polite"></div>';
    app.innerHTML = html;
    var reset = document.getElementById('reset-seen');
    if (reset) reset.addEventListener('click', function () {
      if (confirm('Forget which questions you have already seen? Past scores are kept.')) { save(STORE_SEEN, null); render(); }
    });

    app.querySelectorAll('.card').forEach(function (card) {
      card.addEventListener('click', function () {
        selectedExam = card.getAttribute('data-exam');
        app.querySelectorAll('.card').forEach(function (c) { c.setAttribute('aria-checked', String(c === card)); });
        renderSetup(true);
      });
    });
    var discard = document.getElementById('discard');
    if (discard) discard.addEventListener('click', function () { session = null; persist(); render(); });
    if (selectedExam) renderSetup(false);
  }

  function renderSetup(scroll) {
    var exam = examById(selectedExam);
    var box = document.getElementById('setup');
    var ok = available(exam);
    var short = Object.keys(exam.mix).filter(function (m) { return poolFor(m).length < exam.mix[m]; });
    box.innerHTML = '<section class="panel setup"><h2>' + esc(exam.title) + (exam.sub ? ' – ' + esc(exam.sub) : '') + '</h2>' +
      '<ul class="facts"><li><strong>' + EXAM_SIZE + '</strong> questions</li><li><strong>4</strong> options, 1 correct</li>' +
      '<li>Pass at <strong>' + PASS_PERCENT + '%</strong></li><li>' + esc(mixLine(exam)) + '</li></ul>' +
      '<label class="switch"><input type="checkbox" id="timed" checked> <span><strong>' + TIMER_MINUTES + '-minute countdown</strong>' +
      '<small>Real exam pace: 1.5 minutes per question. Exam auto-submits at zero. Untick to practise untimed.</small></span></label>' +
      (ok ? '' : '<p class="warn">Not enough questions in the bank for: ' + short.join(', ') + '. Add more to data/questions and run build.js.</p>') +
      (session && !session.submittedAt ? '<p class="warn">Starting a new exam discards the one in progress.</p>' : '') +
      '<button class="btn primary big" id="start"' + (ok ? '' : ' disabled') + '>Start exam</button></section>';
    document.getElementById('start').addEventListener('click', function () {
      startExam(exam.id, document.getElementById('timed').checked);
    });
    if (scroll) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------------------------------------------------------------- exam
  function renderExam() {
    var exam = examById(session.examId);
    app.innerHTML =
      '<div class="exam-head"><div><p class="eyebrow">' + esc(exam.sub || 'Mock exam') + '</p><h1>' + esc(exam.title) + '</h1></div>' +
      '<div class="timer" id="timer" role="timer" aria-label="' + (session.timed ? 'Time remaining' : 'Time elapsed') + '">' +
      '<span class="timer-label">' + (session.timed ? 'Time left' : 'Elapsed') + '</span><span class="timer-value" id="timer-value">--:--</span></div></div>' +
      '<div class="progress" aria-hidden="true"><div class="progress-bar" id="bar"></div></div>' +
      '<div class="exam-grid"><section class="panel question" id="question" aria-live="polite"></section>' +
      '<aside class="panel side" aria-label="Question navigator"><h2>Questions</h2><p class="counts" id="counts"></p>' +
      '<div class="palette" id="palette"></div>' +
      '<ul class="legend"><li><i class="sw answered"></i>Answered</li><li><i class="sw flagged"></i>Flagged</li><li><i class="sw"></i>Not answered</li></ul>' +
      '<button class="btn primary wide" id="submit">Submit exam</button>' +
      '<p class="hint">Keys: 1–4 or A–D answer · ← → move · F flag</p></aside></div>' +
      '<p class="sr-only" id="announce" aria-live="assertive"></p>';

    document.getElementById('submit').addEventListener('click', askSubmit);
    document.getElementById('palette').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]');
      if (b) goTo(Number(b.getAttribute('data-i')));
    });
    renderQuestion();
    renderPalette();
    startTimer();
  }

  function renderQuestion() {
    var i = session.current;
    var item = session.items[i];
    var q = QUESTIONS[item.id];
    var total = session.items.length;
    var html = '<div class="q-top"><span class="q-num">Question ' + (i + 1) + ' of ' + total + '</span>' +
      '<span class="tag">' + esc(q.module) + '</span></div>' +
      '<h2 class="q-text" id="q-text" tabindex="-1">' + esc(q.question) + '</h2>' +
      '<div class="options" role="radiogroup" aria-labelledby="q-text">';
    item.order.forEach(function (orig, pos) {
      var checked = session.answers[i] === orig;
      html += '<label class="option"><input type="radio" name="opt" value="' + orig + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="opt-letter">' + letter(pos) + '</span><span class="opt-text">' + esc(q.options[orig]) + '</span></label>';
    });
    html += '</div><div class="q-actions">' +
      '<button class="btn ghost" id="prev"' + (i === 0 ? ' disabled' : '') + '>← Previous</button>' +
      '<button class="btn flag" id="flag" aria-pressed="' + session.flags[i] + '">' +
      (session.flags[i] ? '⚑ Flagged for review' : '⚐ Flag for review') + '</button>' +
      (session.answers[i] != null ? '<button class="btn link" id="clear">Clear answer</button>' : '') +
      (i === total - 1
        ? '<button class="btn primary" id="finish">Review &amp; submit</button>'
        : '<button class="btn primary" id="next">Next →</button>') + '</div>';
    var box = document.getElementById('question');
    box.innerHTML = html;

    box.querySelectorAll('input[name=opt]').forEach(function (input) {
      input.addEventListener('change', function () { answer(Number(input.value), false); });
    });
    document.getElementById('prev').addEventListener('click', function () { goTo(i - 1); });
    document.getElementById('flag').addEventListener('click', toggleFlag);
    var next = document.getElementById('next');
    if (next) next.addEventListener('click', function () { goTo(i + 1); });
    var finish = document.getElementById('finish');
    if (finish) finish.addEventListener('click', askSubmit);
    var clear = document.getElementById('clear');
    if (clear) clear.addEventListener('click', function () { answer(null, true); });
  }

  function renderPalette() {
    var html = '';
    session.items.forEach(function (item, i) {
      var cls = [];
      var label = 'Question ' + (i + 1);
      if (session.answers[i] != null) { cls.push('answered'); label += ', answered'; } else label += ', not answered';
      if (session.flags[i]) { cls.push('flagged'); label += ', flagged'; }
      if (i === session.current) cls.push('current');
      html += '<button type="button" data-i="' + i + '" class="' + cls.join(' ') + '" aria-label="' + label + '"' +
        (i === session.current ? ' aria-current="true"' : '') + '>' + (i + 1) + '</button>';
    });
    document.getElementById('palette').innerHTML = html;
    var answered = session.answers.filter(function (a) { return a != null; }).length;
    var flagged = session.flags.filter(Boolean).length;
    document.getElementById('counts').textContent = answered + ' of ' + session.items.length + ' answered · ' + flagged + ' flagged';
    document.getElementById('bar').style.width = (answered / session.items.length * 100) + '%';
  }

  function answer(orig, rerender) {
    var had = session.answers[session.current] != null;
    session.answers[session.current] = orig;
    persist();
    renderPalette();
    // Re-render only when the "Clear answer" control has to appear or disappear, keeping radio focus otherwise.
    if (rerender || had !== (orig != null)) {
      renderQuestion();
      var sel = document.querySelector('input[name=opt]:checked');
      if (sel) sel.focus();
    }
  }
  function toggleFlag() {
    session.flags[session.current] = !session.flags[session.current];
    persist();
    renderQuestion();
    renderPalette();
    document.getElementById('flag').focus();
  }
  function goTo(i) {
    if (i < 0 || i >= session.items.length) return;
    session.current = i;
    persist();
    renderQuestion();
    renderPalette();
    document.getElementById('q-text').focus({ preventScroll: true });
  }

  function startTimer() {
    var value = document.getElementById('timer-value');
    var box = document.getElementById('timer');
    var warned = false;
    function tick() {
      if (!session || session.submittedAt) return stopTimer();
      if (!session.timed) { value.textContent = clock(Date.now() - session.startedAt); return; }
      var left = session.endsAt - Date.now();
      value.textContent = clock(left);
      if (left <= 5 * 60000) {
        box.classList.add('low');
        if (!warned) { warned = true; document.getElementById('announce').textContent = 'Five minutes remaining.'; }
      }
      if (left <= 0) submitExam(true);
    }
    tick();
    timerHandle = setInterval(tick, 500);
  }
  function stopTimer() {
    if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
  }

  function askSubmit() {
    var unanswered = [];
    var flagged = [];
    session.items.forEach(function (_, i) {
      if (session.answers[i] == null) unanswered.push(i);
      if (session.flags[i]) flagged.push(i);
    });
    var dlg = document.getElementById('confirm');
    document.getElementById('confirm-title').textContent = 'Submit exam?';
    function chips(list) {
      return '<div class="chips">' + list.map(function (i) {
        return '<button type="button" class="chip" data-jump="' + i + '">' + (i + 1) + '</button>';
      }).join('') + '</div>';
    }
    var body = '';
    if (unanswered.length) body += '<p><strong>' + unanswered.length + ' unanswered</strong> – these score zero. No negative marking, so a guess never hurts.</p>' + chips(unanswered);
    if (flagged.length) body += '<p><strong>' + flagged.length + ' flagged for review</strong></p>' + chips(flagged);
    if (!body) body = '<p>All ' + session.items.length + ' questions answered, none flagged.</p>';
    body += '<p class="muted">You cannot change answers after submitting.</p>';
    document.getElementById('confirm-body').innerHTML = body;
    dlg.showModal();
  }

  // ---------------------------------------------------------------- results
  function breakdown(rows, keyFn) {
    var map = {};
    var order = [];
    rows.forEach(function (r) {
      var k = keyFn(r);
      if (!map[k]) { map[k] = { label: k, right: 0, total: 0 }; order.push(k); }
      map[k].total++;
      if (r.correct) map[k].right++;
    });
    return order.map(function (k) { return map[k]; });
  }
  function bars(title, groups) {
    var html = '<section class="panel"><h2>' + title + '</h2><table class="bars"><tbody>';
    groups.forEach(function (g) {
      var pct = Math.round(g.right / g.total * 100);
      html += '<tr><th scope="row">' + esc(g.label) + '</th><td class="bar-cell"><div class="bar"><div class="bar-fill ' +
        (pct >= PASS_PERCENT ? 'ok' : 'no') + '" style="width:' + pct + '%"></div></div></td>' +
        '<td class="num">' + g.right + '/' + g.total + '</td><td class="num">' + pct + '%</td></tr>';
    });
    return html + '</tbody></table></section>';
  }

  function renderResults() {
    var g = grade(session);
    var exam = examById(session.examId);
    var wrong = g.total - g.score;
    var used = session.submittedAt - session.startedAt;
    var html = '<section class="result ' + (g.passed ? 'pass' : 'fail') + '">' +
      '<p class="eyebrow">' + esc(exam.title) + (exam.sub ? ' – ' + esc(exam.sub) : '') + '</p>' +
      '<h1 class="sr-only">Exam results</h1>' +
      '<div class="result-main"><div class="verdict" role="status">' + (g.passed ? 'PASS' : 'FAIL') + '</div>' +
      '<div class="score"><span class="score-big">' + g.score + '<span class="score-of">/' + g.total + '</span></span>' +
      '<span class="score-pct">' + g.percent + '%</span></div></div>' +
      '<p class="result-note">' + (g.passed
        ? 'You cleared the ' + PASS_PERCENT + '% pass mark (' + g.passMark + ' of ' + g.total + ') by ' + (g.score - g.passMark) + '.'
        : 'Pass mark is ' + PASS_PERCENT + '% (' + g.passMark + ' of ' + g.total + '). You were ' + (g.passMark - g.score) + ' short.') + '</p>' +
      '<ul class="facts"><li><strong>' + g.score + '</strong> correct</li><li><strong>' + (wrong - g.unanswered) + '</strong> incorrect</li>' +
      '<li><strong>' + g.unanswered + '</strong> unanswered</li><li>Time used <strong>' + clock(used) + '</strong>' +
      (session.timed ? ' of ' + TIMER_MINUTES + ':00' : ' (untimed)') + '</li></ul>' +
      (session.autoSubmitted ? '<p class="warn">Time ran out – the exam was submitted automatically.</p>' : '') +
      '<div class="result-actions">' +
      (wrong ? '<a class="btn primary big" href="#/review">Review Incorrect Answers (' + wrong + ')</a>' : '<span class="perfect">Perfect score – nothing to review.</span>') +
      '<button class="btn ghost" id="retake">Retake this exam</button><a class="btn ghost" href="#/">Choose another exam</a></div></section>';

    if (Object.keys(exam.mix).length > 1) {
      html += bars('Score by module', breakdown(g.rows, function (r) { return r.q.module + ' – ' + MODULES[r.q.module].name; }));
    }
    html += bars('Score by section', breakdown(g.rows, function (r) {
      return (Object.keys(exam.mix).length > 1 ? r.q.module + ' · ' : '') + r.q.section;
    }));
    html += bars('Score by question type', breakdown(g.rows, function (r) {
      return r.q.type === 'scenario' ? 'Application / scenario' : 'Factual';
    }));
    app.innerHTML = html;
    document.getElementById('retake').addEventListener('click', function () { startExam(session.examId, session.timed); });
  }

  // ---------------------------------------------------------------- review
  function renderReview() {
    var g = grade(session);
    var showAll = location.hash.indexOf('/all') !== -1;
    var rows = showAll ? g.rows : g.rows.filter(function (r) { return !r.correct; });
    var html = '<div class="review-head"><div><p class="eyebrow">' + g.score + '/' + g.total + ' · ' + g.percent + '% · ' +
      (g.passed ? 'Pass' : 'Fail') + '</p><h1>' + (showAll ? 'All questions' : 'Review incorrect answers') + '</h1></div>' +
      '<div class="review-actions"><a class="btn ghost" href="#/results">← Back to results</a>' +
      '<a class="btn ghost" href="' + (showAll ? '#/review' : '#/review/all') + '">' +
      (showAll ? 'Show incorrect only' : 'Show all ' + g.total) + '</a></div></div>';
    if (!rows.length) html += '<section class="panel"><p>No incorrect answers.</p></section>';

    rows.forEach(function (r) {
      var q = r.q;
      var chosenPos = r.chosen == null ? -1 : r.order.indexOf(r.chosen);
      var correctPos = r.order.indexOf(q.answer);
      html += '<article class="panel rev ' + (r.correct ? 'right' : 'wrong') + '">' +
        '<div class="q-top"><span class="q-num">Question ' + r.n + '</span><span class="tag">' + esc(q.module) + '</span>' +
        '<span class="tag soft">' + esc(q.section) + '</span><span class="tag soft">' + (q.type === 'scenario' ? 'Scenario' : 'Factual') + '</span>' +
        (r.flagged ? '<span class="tag flagtag">⚑ Flagged</span>' : '') + '</div>' +
        '<h2 class="q-text">' + esc(q.question) + '</h2><ol class="rev-options">';
      r.order.forEach(function (orig, pos) {
        var cls = orig === q.answer ? 'is-correct' : (orig === r.chosen ? 'is-chosen' : '');
        var mark = orig === q.answer ? (orig === r.chosen ? 'Your answer – correct' : 'Correct answer') : (orig === r.chosen ? 'Your answer' : '');
        html += '<li class="' + cls + '"><span class="opt-letter">' + letter(pos) + '</span><span class="opt-text">' + esc(q.options[orig]) + '</span>' +
          (mark ? '<span class="mark">' + mark + '</span>' : '') + '</li>';
      });
      html += '</ol>';
      if (!r.correct) {
        html += '<div class="verdict-row"><div class="yours"><h3>You selected</h3><p>' +
          (r.chosen == null ? '<em>Not answered</em>' : '<strong>' + letter(chosenPos) + '.</strong> ' + esc(q.options[r.chosen])) + '</p></div>' +
          '<div class="theirs"><h3>Correct option</h3><p><strong>' + letter(correctPos) + '.</strong> ' + esc(q.options[q.answer]) + '</p></div></div>';
      }
      html += '<div class="explain"><h3>Why ' + letter(correctPos) + ' is right</h3><p>' + esc(q.explanation) + '</p>';
      if (!r.correct && r.chosen != null && q.distractorNotes[r.chosen]) {
        html += '<h3>Why ' + letter(chosenPos) + ' is wrong</h3><p>' + esc(q.distractorNotes[r.chosen]) + '</p>';
      }
      var others = r.order.filter(function (orig) { return orig !== q.answer && orig !== r.chosen && q.distractorNotes[orig]; });
      if (others.length) {
        html += '<details><summary>Why the other options are wrong</summary><ul>';
        others.forEach(function (orig) {
          html += '<li><strong>' + letter(r.order.indexOf(orig)) + '.</strong> ' + esc(q.distractorNotes[orig]) + '</li>';
        });
        html += '</ul></details>';
      }
      html += '<p class="source">Source: ' + esc(q.source.doc) + ', p. ' + esc(q.source.pages) + '</p></div></article>';
    });
    app.innerHTML = html;
  }

  // ---------------------------------------------------------------- knowledge base
  var kbTab = null;
  var kbQuery = '';

  function hit(text, q) { return !q || String(text || '').toLowerCase().indexOf(q) !== -1; }
  function mark(text, q) {
    var safe = esc(text);
    if (!q) return safe;
    var re = new RegExp('(' + esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    return safe.replace(re, '<mark>$1</mark>');
  }

  function renderKb() {
    if (!DATA.kb.length) {
      app.innerHTML = '<section class="panel narrow"><h1>Study Materials / Knowledge Base</h1><p>No knowledge-base files found in data/kb.</p></section>';
      return;
    }
    if (!kbTab) kbTab = DATA.kb[0].module;
    var html = '<section class="hero"><p class="eyebrow">Quick-reference notebook</p><h1>Study Materials / Knowledge Base</h1>' +
      '<p class="lede">Core concepts, principles, methods and glossary for each course, with page references to your manuals.</p></section>' +
      '<div class="kb-bar"><div class="tabs" role="tablist" aria-label="Course">';
    DATA.kb.forEach(function (k) {
      html += '<button role="tab" type="button" aria-selected="' + (kbTab === k.module) + '" data-tab="' + k.module + '">' + esc(k.module) + '</button>';
    });
    html += '<button role="tab" type="button" aria-selected="' + (kbTab === 'GLOSSARY') + '" data-tab="GLOSSARY">Glossary A–Z</button></div>' +
      '<label class="search"><span class="sr-only">Search the knowledge base</span>' +
      '<input type="search" id="kb-q" placeholder="Search concepts and terms…" value="' + esc(kbQuery) + '"></label></div>' +
      '<div id="kb-body"></div>';
    app.innerHTML = html;

    app.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { kbTab = b.getAttribute('data-tab'); renderKb(); });
    });
    var input = document.getElementById('kb-q');
    input.addEventListener('input', function () { kbQuery = input.value; renderKbBody(); });
    renderKbBody();
  }

  function renderKbBody() {
    var q = kbQuery.trim().toLowerCase();
    var box = document.getElementById('kb-body');
    box.innerHTML = kbTab === 'GLOSSARY' ? glossaryHtml(q) : moduleHtml(DATA.kb.filter(function (k) { return k.module === kbTab; })[0], q);
  }

  function glossaryHtml(q) {
    var terms = [];
    DATA.kb.forEach(function (k) {
      (k.glossary || []).forEach(function (t) { terms.push({ term: t.term, definition: t.definition, module: k.module }); });
    });
    terms.sort(function (a, b) { return a.term.localeCompare(b.term); });
    terms = terms.filter(function (t) { return hit(t.term, q) || hit(t.definition, q); });
    if (!terms.length) return '<section class="panel"><p>No terms match “' + esc(kbQuery) + '”.</p></section>';
    var html = '<section class="panel"><p class="muted">' + terms.length + ' terms</p><dl class="glossary">';
    var last = '';
    terms.forEach(function (t) {
      var first = t.term.charAt(0).toUpperCase();
      if (first !== last) { html += '<div class="gl-letter" aria-hidden="true">' + esc(first) + '</div>'; last = first; }
      html += '<div class="gl-row"><dt>' + mark(t.term, q) + ' <span class="tag soft">' + t.module + '</span></dt><dd>' + mark(t.definition, q) + '</dd></div>';
    });
    return html + '</dl></section>';
  }

  function moduleHtml(k, q) {
    var html = '<section class="panel kb-intro"><h2>' + esc(k.module) + ' – ' + esc(k.title || MODULES[k.module].name) + '</h2><p>' + esc(k.summary || '') + '</p>' +
      '<p class="muted">' + poolFor(k.module).length + ' practice questions in the bank for this course.</p></section>';
    var any = false;
    k.sections.forEach(function (s, idx) {
      var concepts = (s.concepts || []).filter(function (c) { return hit(c.name, q) || hit(c.detail, q); });
      var principles = (s.principles || []).filter(function (p) { return hit(p, q); });
      var methods = (s.methods || []).filter(function (m) { return hit(m.name, q) || hit(m.when, q) || hit((m.steps || []).join(' '), q); });
      if (q && !concepts.length && !principles.length && !methods.length) return;
      any = true;
      html += '<details class="panel kb-section"' + (q || idx === 0 ? ' open' : '') + '><summary><h3>' + esc(s.title) + '</h3>' +
        '<span class="muted">' + concepts.length + ' concepts · ' + principles.length + ' principles' + (methods.length ? ' · ' + methods.length + ' methods' : '') + '</span></summary>' +
        (s.overview && !q ? '<p class="overview">' + esc(s.overview) + '</p>' : '');
      if (concepts.length) {
        html += '<h4>Core concepts</h4><dl class="concepts">';
        concepts.forEach(function (c) {
          html += '<div><dt>' + mark(c.name, q) + (c.pages ? ' <span class="pg">p. ' + esc(c.pages) + '</span>' : '') + '</dt><dd>' + mark(c.detail, q) + '</dd></div>';
        });
        html += '</dl>';
      }
      if (principles.length) {
        html += '<h4>Principles &amp; rules of thumb</h4><ul class="principles">';
        principles.forEach(function (p) { html += '<li>' + mark(p, q) + '</li>'; });
        html += '</ul>';
      }
      if (methods.length) {
        html += '<h4>Methods</h4><div class="methods">';
        methods.forEach(function (m) {
          html += '<div class="method"><h5>' + mark(m.name, q) + (m.pages ? ' <span class="pg">p. ' + esc(m.pages) + '</span>' : '') + '</h5>' +
            (m.when ? '<p><strong>When:</strong> ' + mark(m.when, q) + '</p>' : '') +
            (m.steps && m.steps.length ? '<ol>' + m.steps.map(function (st) { return '<li>' + mark(st, q) + '</li>'; }).join('') + '</ol>' : '') + '</div>';
        });
        html += '</div>';
      }
      html += '</details>';
    });
    var terms = (k.glossary || []).filter(function (t) { return hit(t.term, q) || hit(t.definition, q); });
    if (terms.length) {
      any = true;
      html += '<details class="panel kb-section"' + (q ? ' open' : '') + '><summary><h3>Glossary – ' + esc(k.module) + '</h3><span class="muted">' + terms.length + ' terms</span></summary><dl class="glossary">';
      terms.forEach(function (t) { html += '<div class="gl-row"><dt>' + mark(t.term, q) + '</dt><dd>' + mark(t.definition, q) + '</dd></div>'; });
      html += '</dl></details>';
    }
    if (!any) html += '<section class="panel"><p>Nothing in ' + esc(k.module) + ' matches “' + esc(kbQuery) + '”. Try the Glossary A–Z tab or another course.</p></section>';
    return html;
  }

  // ---------------------------------------------------------------- global events
  var dlg = document.getElementById('confirm');
  document.getElementById('confirm-cancel').addEventListener('click', function () { dlg.close(); });
  document.getElementById('confirm-ok').addEventListener('click', function () { dlg.close(); submitExam(false); });
  document.getElementById('confirm-body').addEventListener('click', function (e) {
    var b = e.target.closest('[data-jump]');
    if (b) { dlg.close(); goTo(Number(b.getAttribute('data-jump'))); }
  });

  document.addEventListener('keydown', function (e) {
    if (!session || session.submittedAt || !document.body.classList.contains('route-exam')) return;
    if (dlg.open || e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key.toLowerCase();
    var pos = '1234'.indexOf(k) !== -1 ? '1234'.indexOf(k) : 'abcd'.indexOf(k);
    if (k.length === 1 && pos !== -1) {
      answer(session.items[session.current].order[pos], true);
      e.preventDefault();
    } else if (k === 'f') {
      toggleFlag();
    } else if (e.key === 'ArrowRight' && e.target.type !== 'radio') {
      goTo(session.current + 1);
    } else if (e.key === 'ArrowLeft' && e.target.type !== 'radio') {
      goTo(session.current - 1);
    }
  });

  window.addEventListener('beforeunload', function (e) {
    // Progress is saved, but a timed exam keeps counting down while the tab is closed.
    if (session && !session.submittedAt && session.timed && document.body.classList.contains('route-exam')) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  window.addEventListener('hashchange', render);
  render();
})();
