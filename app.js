/* 阅读十题 · CET-4 Reading — 无依赖前端逻辑（hash 路由 + 本地进度 + 自动批阅） */
(function () {
  "use strict";

  var DATA = window.READING_DATA;
  var main = document.getElementById("main");
  if (!DATA || !main) return;

  var STORAGE_KEY = "cet4-reading-progress-v1";
  var questions = Array.isArray(DATA.questions) ? DATA.questions : [];
  var passages = DATA.passages || {};
  var memoryProgress = {};
  var storageOK = true;
  var current = null;

  /* ------------------------------------------------------------------ *
   * 基础工具
   * ------------------------------------------------------------------ */

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  /* ------------------------------------------------------------------ *
   * 进度存取：localStorage 不可用时退回内存
   * ------------------------------------------------------------------ */

  function getRawProgress() {
    if (!storageOK) return memoryProgress;
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch (err) {
      storageOK = false;
      return memoryProgress;
    }
  }

  function readProgress() {
    var raw = getRawProgress();
    var clean = {};
    questions.forEach(function (q) {
      var entry = raw[q.id];
      if (
        entry &&
        typeof entry.selected === "string" &&
        q.options.some(function (opt) {
          return opt.key === entry.selected;
        })
      ) {
        clean[q.id] = {
          selected: entry.selected,
          correct: entry.selected === q.answer,
        };
      }
    });
    return clean;
  }

  function writeProgress(progress) {
    memoryProgress = progress;
    if (!storageOK) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (err) {
      storageOK = false;
    }
  }

  function saveAnswer(q, selected) {
    var progress = readProgress();
    progress[q.id] = { selected: selected, correct: selected === q.answer };
    writeProgress(progress);
  }

  function removeAnswer(id) {
    var progress = readProgress();
    delete progress[id];
    writeProgress(progress);
  }

  /* ------------------------------------------------------------------ *
   * 原文高亮
   * ------------------------------------------------------------------ */

  function highlightSignals(text, signals) {
    if (!signals || !signals.length) return esc(text);

    var marks = [];
    signals.forEach(function (sig) {
      if (!sig) return;
      var from = 0;
      var idx;
      while ((idx = text.indexOf(sig, from)) !== -1) {
        marks.push([idx, idx + sig.length]);
        from = idx + sig.length;
      }
    });

    marks.sort(function (a, b) {
      return a[0] - b[0] || b[1] - a[1];
    });

    var html = "";
    var cursor = 0;
    var lastEnd = 0;
    marks.forEach(function (mark) {
      if (mark[0] < lastEnd) return;
      html += esc(text.slice(cursor, mark[0]));
      html += '<span class="ev-signal">' + esc(text.slice(mark[0], mark[1])) + "</span>";
      cursor = mark[1];
      lastEnd = mark[1];
    });
    html += esc(text.slice(cursor));
    return html;
  }

  function renderParagraphWithEvidence(text, ranges) {
    if (!ranges || !ranges.length) return esc(text);

    ranges.sort(function (a, b) {
      return a.start - b.start;
    });

    var html = "";
    var cursor = 0;
    ranges.forEach(function (range) {
      if (range.start < cursor) return;
      html += esc(text.slice(cursor, range.start));
      html +=
        '<mark class="ev-quote ev-' +
        range.evClass +
        '" title="答题依据 ' +
        range.evClass +
        '">' +
        highlightSignals(range.ev.quote, range.ev.signals) +
        "</mark>" +
        '<sup class="ev-badge ev-' +
        range.evClass +
        '" aria-label="答题依据 ' +
        range.evClass +
        '">' +
        range.evClass +
        "</sup>";
      cursor = range.end;
    });
    html += esc(text.slice(cursor));
    return html;
  }

  function renderPassageBody(q, showEvidence) {
    var passage = passages[q.passageId];
    if (!passage || !Array.isArray(passage.paragraphs)) return "";

    var rangesByParagraph = {};
    if (showEvidence) {
      q.evidence.forEach(function (ev, idx) {
        passage.paragraphs.forEach(function (paragraph, pi) {
          var start = paragraph.indexOf(ev.quote);
          if (start !== -1) {
            if (!rangesByParagraph[pi]) rangesByParagraph[pi] = [];
            rangesByParagraph[pi].push({
              start: start,
              end: start + ev.quote.length,
              ev: ev,
              evClass: (idx % 3) + 1,
            });
          }
        });
      });
    }

    return passage.paragraphs
      .map(function (paragraph, pi) {
        return (
          '<p><span class="para-n" aria-hidden="true">' +
          (pi + 1) +
          "</span>" +
          renderParagraphWithEvidence(paragraph, rangesByParagraph[pi] || []) +
          "</p>"
        );
      })
      .join("");
  }

  /* ------------------------------------------------------------------ *
   * 首页
   * ------------------------------------------------------------------ */

  function renderHome() {
    current = null;
    document.title = DATA.meta.title + " | " + DATA.meta.subtitle;

    var progress = readProgress();
    var answered = 0;
    var correct = 0;
    questions.forEach(function (q) {
      var entry = progress[q.id];
      if (entry) {
        answered += 1;
        if (entry.correct) correct += 1;
      }
    });

    var pct = questions.length ? Math.round((answered / questions.length) * 100) : 0;
    var summaryStrong;
    var summaryText;
    if (answered === 0) {
      summaryStrong = "练习进度 0 / " + questions.length;
      summaryText = "还没有提交记录。从下面任意一题开始，提交后会自动批阅。";
    } else {
      var accuracy = Math.round((correct / answered) * 100);
      summaryStrong = "已完成 " + answered + " / " + questions.length + " 题";
      summaryText =
        "已答对 " +
        correct +
        " 题 · 正确率 " +
        accuracy +
        "%（按已作答题目计算）。可以继续下一题，或回看错题解析。";
    }

    var cards = questions
      .map(function (q) {
        var entry = progress[q.id];
        var statusText = "未作答";
        var statusClass = "status-todo";
        if (entry) {
          if (entry.correct) {
            statusText = "已答对";
            statusClass = "status-correct";
          } else {
            statusText = "答错了";
            statusClass = "status-wrong";
          }
        }
        return (
          '<li><a class="q-card" href="#/q/' +
          q.id +
          '" aria-label="第 ' +
          q.id +
          " 题：" +
          esc(q.title) +
          "，难度" +
          esc(q.difficultyLabel) +
          "，" +
          statusText +
          '">' +
          '<span class="q-index" aria-hidden="true">' +
          pad2(q.id) +
          "</span>" +
          '<span class="q-main">' +
          '<span class="q-top">' +
          '<span class="chip diff-' +
          q.difficulty +
          '">' +
          esc(q.difficultyLabel) +
          "</span>" +
          '<span class="q-skill">' +
          esc(q.skill) +
          "</span>" +
          '<span class="q-status ' +
          statusClass +
          '">' +
          statusText +
          "</span>" +
          "</span>" +
          '<span class="q-title">' +
          esc(q.title) +
          "</span>" +
          '<span class="q-source">' +
          esc(q.sourceShort) +
          "</span>" +
          "</span>" +
          '<span class="q-arrow" aria-hidden="true">→</span>' +
          "</a></li>"
        );
      })
      .join("");

    main.innerHTML =
      '<div class="home-page">' +
      '<section class="home-hero" aria-labelledby="homeTitle">' +
      '<p class="eyebrow">CET-4 · Reading Practice</p>' +
      '<h1 id="homeTitle">阅读十题</h1>' +
      '<p class="lead">从 2026 年 6 月大学英语四级真题中精选十道阅读理解，覆盖六篇文章。难度由易到难，逐题读原文、找依据、对答案。</p>' +
      '<div class="hero-meta" aria-label="内容概要">' +
      "<span>2026.06 真题</span><span>6 篇原文</span><span>10 道精讲</span><span>4 档难度</span>" +
      "</div>" +
      "</section>" +
      '<section class="progress-panel" aria-label="练习进度">' +
      '<div class="progress-copy"><strong>' +
      summaryStrong +
      "</strong><p>" +
      summaryText +
      "</p></div>" +
      '<div class="progress-side">' +
      '<div class="progress-track" role="progressbar" aria-label="已完成题目" aria-valuemin="0" aria-valuemax="' +
      questions.length +
      '" aria-valuenow="' +
      answered +
      '"><div class="progress-fill" style="width:' +
      pct +
      '%"></div></div>' +
      '<span aria-hidden="true" style="font-size:.8rem;color:var(--muted);font-variant-numeric:tabular-nums">' +
      answered +
      "/" +
      questions.length +
      "</span>" +
      "</div>" +
      "</section>" +
      '<div class="list-head">' +
      "<h2>逐题练习</h2>" +
      '<div class="diff-legend" aria-label="难度梯度">' +
      '<span class="legend-label">难度梯度</span>' +
      '<span class="chip diff-1">入门</span>' +
      '<span class="chip diff-2">基础</span>' +
      '<span class="chip diff-3">进阶</span>' +
      '<span class="chip diff-4">挑战</span>' +
      "</div>" +
      "</div>" +
      '<ol class="q-grid">' +
      cards +
      "</ol>" +
      "</div>";

    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------ *
   * 题目页
   * ------------------------------------------------------------------ */

  function renderOptions(q, state) {
    return q.options
      .map(function (opt) {
        return (
          '<label class="option" data-key="' +
          esc(opt.key) +
          '">' +
          '<input type="radio" name="answer" value="' +
          esc(opt.key) +
          '"' +
          (state.selected === opt.key ? " checked" : "") +
          (state.submitted ? " disabled" : "") +
          ">" +
          '<span class="opt-key">' +
          esc(opt.key) +
          "</span>" +
          '<span class="opt-text">' +
          esc(opt.text) +
          "</span>" +
          '<span class="opt-flag"></span>' +
          "</label>"
        );
      })
      .join("");
  }

  function renderQuestionView(q, opts) {
    opts = opts || {};
    var saved = readProgress()[q.id] || null;

    current = {
      q: q,
      selected: saved ? saved.selected : null,
      submitted: !!saved,
      showAnalysis: saved ? !saved.correct : false,
      hint: false,
    };

    var idx = questions.indexOf(q);
    var prev = idx > 0 ? questions[idx - 1] : null;
    var next = idx < questions.length - 1 ? questions[idx + 1] : null;
    var passage = passages[q.passageId];

    document.title = "第 " + q.id + " 题 · " + q.title + " | 阅读十题";

    var pager =
      '<nav class="pager" aria-label="题目导航">' +
      (prev
        ? '<a href="#/q/' + prev.id + '" rel="prev">← 上一题</a>'
        : '<span class="pager-spacer" aria-hidden="true">← 上一题</span>') +
      '<a class="pager-home" href="#/">全部题目</a>' +
      (next
        ? '<a href="#/q/' + next.id + '" rel="next">下一题 →</a>'
        : '<span class="pager-spacer" aria-hidden="true">下一题 →</span>') +
      "</nav>";

    main.innerHTML =
      '<article class="question-page">' +
      '<nav class="crumbs" aria-label="面包屑导航">' +
      '<a href="#/">← 返回首页</a>' +
      '<span class="crumb-progress">第 ' +
      q.id +
      " / " +
      questions.length +
      " 题</span>" +
      "</nav>" +
      '<header class="q-head">' +
      '<div class="q-head-meta">' +
      '<span class="chip diff-' +
      q.difficulty +
      '">' +
      esc(q.difficultyLabel) +
      "</span>" +
      '<span class="q-skill">' +
      esc(q.skill) +
      "</span>" +
      "</div>" +
      "<h1>" +
      esc(q.title) +
      "</h1>" +
      '<p class="q-source-full">' +
      esc(q.source) +
      "</p>" +
      "</header>" +
      '<section class="passage" aria-labelledby="passageTitle">' +
      '<div class="section-kicker">Reading Passage <span>' +
      esc(q.setLabel) +
      " · " +
      esc(q.passageLabel) +
      " · " +
      (passage ? passage.wordCount : "") +
      " 词</span></div>" +
      '<h2 class="passage-title" id="passageTitle">' +
      esc(q.englishTitle) +
      "</h2>" +
      '<p class="passage-hint">原文段落已按顺序编号 1–' +
      (passage && passage.paragraphs ? passage.paragraphs.length : "") +
      "。展开答案解析时，答题依据会在这里同步高亮。</p>" +
      '<div class="passage-body" id="passageBody">' +
      renderPassageBody(q, false) +
      "</div>" +
      "</section>" +
      '<section class="quiz" id="quiz" aria-label="作答与解析">' +
      '<p class="stem" id="stem"><span class="q-no">' +
      q.qno +
      ".</span> " +
      esc(q.stem) +
      "</p>" +
      '<div class="options" role="radiogroup" aria-labelledby="stem">' +
      renderOptions(q, current) +
      "</div>" +
      '<div class="quiz-actions"><button type="button" class="btn btn-primary" data-action="submit">提交答案</button></div>' +
      '<p class="form-hint" id="formHint" role="alert" hidden>请先选择一个选项，再提交答案。</p>' +
      '<div class="result-area" id="resultArea" aria-live="polite" hidden></div>' +
      '<div class="analysis-area" id="analysisArea" hidden></div>' +
      "</section>" +
      pager +
      "</article>";

    updateQuizState();
    updateHint();
    applyPassageState();
    renderResultArea();
    renderAnalysisArea();

    if (opts.scrollQuiz) {
      scrollToQuiz();
      var firstInput = main.querySelector('input[name="answer"]');
      if (firstInput) firstInput.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------ *
   * 批阅与解析
   * ------------------------------------------------------------------ */

  function updateHint() {
    var hint = document.getElementById("formHint");
    if (!hint) return;
    var show = !!(current && current.hint && !current.submitted);
    hint.hidden = !show;
  }

  function updateQuizState() {
    var quiz = document.getElementById("quiz");
    if (!quiz || !current) return;

    var q = current.q;
    quiz.classList.toggle("is-submitted", current.submitted);

    var labels = quiz.querySelectorAll(".option");
    Array.prototype.forEach.call(labels, function (label) {
      var key = label.getAttribute("data-key");
      var input = label.querySelector('input[type="radio"]');
      if (!input) return;

      var isCorrect = key === q.answer;
      var isWrongChoice =
        current.submitted && key === current.selected && !isCorrect;

      label.classList.toggle(
        "is-selected",
        !current.submitted && current.selected === key
      );
      label.classList.toggle("is-correct", current.submitted && isCorrect);
      label.classList.toggle("is-wrong", !!isWrongChoice);

      var flag = label.querySelector(".opt-flag");
      if (flag) {
        if (!current.submitted) {
          flag.textContent = "";
        } else if (isCorrect) {
          flag.textContent = "正确答案";
        } else if (isWrongChoice) {
          flag.textContent = "你的选择";
        } else {
          flag.textContent = "";
        }
      }

      input.checked = current.selected === key;
      input.disabled = current.submitted;
    });

    var actions = quiz.querySelector(".quiz-actions");
    if (actions) actions.hidden = current.submitted;
  }

  function applyPassageState() {
    var body = document.getElementById("passageBody");
    if (!body || !current) return;
    body.innerHTML = renderPassageBody(
      current.q,
      current.submitted && current.showAnalysis
    );
  }

  function renderResultArea() {
    var area = document.getElementById("resultArea");
    if (!area) return;

    if (!current || !current.submitted) {
      area.hidden = true;
      area.innerHTML = "";
      return;
    }

    var q = current.q;
    var correct = current.selected === q.answer;
    var tone = correct ? "correct" : "wrong";
    var message = correct
      ? "正确答案是 <b>" +
        esc(q.answer) +
        "</b>，你选择了 <b>" +
        esc(current.selected) +
        "</b>。解析默认收起，需要核对时点击「查看解析」。"
      : "正确答案是 <b>" +
        esc(q.answer) +
        "</b>，你选择了 <b>" +
        esc(current.selected) +
        "</b>。已为你展开完整解析，原文中的依据也已同步高亮。";

    var toggleButton = correct
      ? '<button type="button" class="btn btn-ghost btn-small" data-action="toggle-analysis" aria-expanded="' +
        current.showAnalysis +
        '" aria-controls="analysisArea">' +
        (current.showAnalysis ? "收起解析" : "查看解析") +
        "</button>"
      : "";

    area.hidden = false;
    area.innerHTML =
      '<div class="result-banner ' +
      tone +
      '">' +
      '<span class="result-icon" aria-hidden="true">' +
      (correct ? "✓" : "×") +
      "</span>" +
      '<div class="result-copy"><strong>' +
      (correct ? "回答正确" : "回答有误") +
      "</strong><p>" +
      message +
      "</p></div>" +
      "</div>" +
      '<div class="result-actions">' +
      toggleButton +
      '<button type="button" class="btn btn-ghost btn-small" data-action="redo">重做本题</button>' +
      "</div>";
  }

  function buildAnalysisHTML(q) {
    var passage = passages[q.passageId] || { paragraphs: [] };
    var paragraphs = passage.paragraphs || [];

    var evidenceHTML = q.evidence
      .map(function (ev, i) {
        var cls = (i % 3) + 1;
        var paraIndex = -1;
        for (var p = 0; p < paragraphs.length; p += 1) {
          if (paragraphs[p].indexOf(ev.quote) !== -1) {
            paraIndex = p;
            break;
          }
        }
        var where =
          paraIndex >= 0 ? " · 第 " + (paraIndex + 1) + " 段" : "";
        return (
          '<div class="evidence-card ev-' +
          cls +
          '">' +
          '<div class="ev-head"><span class="ev-num">证据 ' +
          (i + 1) +
          where +
          "</span></div>" +
          '<blockquote class="ev-quote">' +
          highlightSignals(ev.quote, ev.signals) +
          "</blockquote>" +
          '<p class="ev-explain">' +
          esc(ev.note) +
          "</p>" +
          "</div>"
        );
      })
      .join("");

    var chainHTML =
      '<div class="chain">' +
      '<div class="chain-step"><span class="chain-label">原文依据</span><p>' +
      esc(q.chain[0]) +
      "</p></div>" +
      '<span class="chain-arrow" aria-hidden="true">→</span>' +
      '<div class="chain-step"><span class="chain-label">同义转述</span><p>' +
      esc(q.chain[1]) +
      "</p></div>" +
      '<span class="chain-arrow" aria-hidden="true">→</span>' +
      '<div class="chain-step chain-answer"><span class="chain-label">结论</span><p>' +
      esc(q.chain[2]) +
      "</p></div>" +
      "</div>";

    var optionsHTML = q.options
      .map(function (opt) {
        var key = opt.key;
        var isCorrect = key === q.answer;
        var isUserWrong =
          current && current.selected === key && !isCorrect;
        var cls = isCorrect
          ? " is-correct"
          : isUserWrong
            ? " is-wrong"
            : "";

        var pills = "";
        if (isCorrect) pills += '<span class="oa-pill">正确答案</span>';
        if (isUserWrong) pills += '<span class="oa-pill">你的选择</span>';
        pills +=
          '<span class="oa-pill">' +
          esc(q.optionTags[key] || "选项辨析") +
          "</span>";

        return (
          '<div class="oa-item' +
          cls +
          '">' +
          '<div class="oa-head">' +
          '<span class="oa-key">' +
          esc(key) +
          "</span>" +
          '<span class="oa-text">' +
          esc(opt.text) +
          "</span>" +
          '<span class="oa-pills">' +
          pills +
          "</span>" +
          "</div>" +
          '<p class="oa-note">' +
          esc(q.optionNotes[key] || "") +
          "</p>" +
          "</div>"
        );
      })
      .join("");

    return (
      '<section class="analysis" aria-label="答案解析">' +
      '<div class="analysis-head">' +
      "<h2>答案解析</h2>" +
      "<p>正确答案：<b>" +
      esc(q.answer) +
      "</b>。下面按「定位依据 → 推理链条 → 选项辨析 → 方法小结」展开。</p>" +
      "</div>" +
      '<div class="analysis-block">' +
      '<h3><span class="block-no">01</span>定位依据</h3>' +
      evidenceHTML +
      "</div>" +
      '<div class="analysis-block">' +
      '<h3><span class="block-no">02</span>推理链条</h3>' +
      chainHTML +
      "</div>" +
      '<div class="analysis-block">' +
      '<h3><span class="block-no">03</span>选项辨析</h3>' +
      '<div class="oa-list">' +
      optionsHTML +
      "</div>" +
      "</div>" +
      '<div class="analysis-block">' +
      '<h3><span class="block-no">04</span>方法小结</h3>' +
      '<div class="takeaway-box"><p>' +
      esc(q.takeaway) +
      "</p></div>" +
      "</div>" +
      "</section>"
    );
  }

  function renderAnalysisArea() {
    var area = document.getElementById("analysisArea");
    if (!area) return;

    var visible = !!(
      current &&
      current.submitted &&
      current.showAnalysis
    );

    if (!visible) {
      area.hidden = true;
      area.innerHTML = "";
      return;
    }

    area.hidden = false;
    area.innerHTML = buildAnalysisHTML(current.q);
  }

  function scrollToQuiz() {
    var quiz = document.getElementById("quiz");
    if (!quiz) return;
    var header = document.querySelector(".site-header");
    var offset = (header ? header.offsetHeight : 0) + 14;
    var top =
      quiz.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo(0, Math.max(0, top));
  }

  /* ------------------------------------------------------------------ *
   * 事件
   * ------------------------------------------------------------------ */

  function handleSubmit() {
    if (!current || current.submitted) return;
    if (!current.selected) {
      current.hint = true;
      updateHint();
      return;
    }

    var q = current.q;
    current.submitted = true;
    current.hint = false;
    current.showAnalysis = current.selected !== q.answer;

    saveAnswer(q, current.selected);
    updateHint();
    updateQuizState();
    applyPassageState();
    renderResultArea();
    renderAnalysisArea();
  }

  function handleToggleAnalysis() {
    if (!current || !current.submitted) return;
    // 错误题目始终展开解析；这里只处理答对题目的解析开关。
    if (current.selected !== current.q.answer) return;
    current.showAnalysis = !current.showAnalysis;

    var button = main.querySelector('[data-action="toggle-analysis"]');
    if (button) {
      button.textContent = current.showAnalysis ? "收起解析" : "查看解析";
      button.setAttribute("aria-expanded", String(current.showAnalysis));
    }
    applyPassageState();
    renderAnalysisArea();
  }

  function handleRedo() {
    if (!current) return;
    var q = current.q;
    removeAnswer(q.id);
    renderQuestionView(q, { scrollQuiz: true });
  }

  main.addEventListener("change", function (event) {
    var target = event.target;
    if (!target || target.name !== "answer") return;
    if (!current || current.submitted) return;
    current.selected = target.value;
    current.hint = false;
    updateHint();
    updateQuizState();
  });

  main.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var trigger = target.closest("[data-action]");
    if (!trigger || !main.contains(trigger)) return;

    var action = trigger.getAttribute("data-action");
    if (action === "submit") {
      handleSubmit();
    } else if (action === "toggle-analysis") {
      handleToggleAnalysis();
    } else if (action === "redo") {
      handleRedo();
    }
  });

  /* ------------------------------------------------------------------ *
   * 路由
   * ------------------------------------------------------------------ */

  function renderRoute() {
    var raw = (window.location.hash || "").replace(/^#\/?/, "");
    var parts = raw.split("/").filter(Boolean);
    var q = null;

    if (parts[0] === "q" && parts[1] !== undefined) {
      var id = parseInt(parts[1], 10);
      questions.forEach(function (item) {
        if (item.id === id) q = item;
      });
    }

    if (q) {
      renderQuestionView(q, { fromRoute: true });
    } else {
      renderHome();
    }
  }

  window.addEventListener("hashchange", renderRoute);
  renderRoute();
})();
