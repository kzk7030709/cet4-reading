/* 阅读十题 · CET-4 Reading — 无依赖前端逻辑
 * 十篇完整仔细阅读（每篇 5 小题）：首页选择 → 作答整篇 → 提交后进入双栏解析模式
 * （左：带依据标注的完整原文 + 翻译开关；右：答案与逐题解析）
 */
(function () {
  "use strict";

  var DATA = window.READING_DATA;
  var main = document.getElementById("main");
  if (!DATA || !main) return;

  var STORAGE_KEY = "cet4-reading-progress-v2";
  var passages = Array.isArray(DATA.passages) ? DATA.passages : [];
  var passageById = {};
  passages.forEach(function (p) {
    passageById[p.id] = p;
  });
  var totalQuestions = passages.reduce(function (n, p) {
    return n + p.questions.length;
  }, 0);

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

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /* ------------------------------------------------------------------ *
   * 进度存取：localStorage 不可用时退回内存
   * 结构：{ "<passageId>": { selected: { "46": "A", ... }, submitted: true } }
   * ------------------------------------------------------------------ */

  function getRawProgress() {
    if (!storageOK) return memoryProgress;
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (err) {
      storageOK = false;
      return memoryProgress;
    }
  }

  function readProgress() {
    var raw = getRawProgress();
    var clean = {};
    passages.forEach(function (p) {
      var entry = raw[p.id];
      if (!entry || typeof entry !== "object") return;
      var sel = entry.selected && typeof entry.selected === "object" ? entry.selected : {};
      var cleanSel = {};
      p.questions.forEach(function (q) {
        var k = String(q.qno);
        var v = sel[k];
        if (typeof v === "string" && q.options.some(function (o) { return o.key === v; })) {
          cleanSel[k] = v;
        }
      });
      var allAnswered = p.questions.every(function (q) {
        return !!cleanSel[String(q.qno)];
      });
      var submitted = !!entry.submitted && allAnswered;
      if (!submitted && !Object.keys(cleanSel).length) return;
      clean[p.id] = { selected: cleanSel, submitted: submitted };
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

  function persistCurrent() {
    if (!current) return;
    var progress = readProgress();
    progress[current.pid] = {
      selected: current.selected,
      submitted: !!current.submitted,
    };
    writeProgress(progress);
  }

  /* ------------------------------------------------------------------ *
   * 文本标注渲染
   * ------------------------------------------------------------------ */

  function markSignals(text, signals) {
    text = String(text == null ? "" : text);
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

  /**
   * Render a paragraph with the evidence ranges of the active question.
   * @param {string} text
   * @param {Array} ranges [{start,end,ev,evIdx,qno}]
   * @param {"en"|"zh"} lang
   */
  function renderTextWithEvidence(text, ranges, lang) {
    text = String(text == null ? "" : text);
    if (!ranges || !ranges.length) return esc(text);

    ranges = ranges.slice().sort(function (a, b) {
      return a.start - b.start;
    });

    var html = "";
    var cursor = 0;
    ranges.forEach(function (range) {
      if (range.start < cursor) return;
      var cls = (range.evIdx % 3) + 1;
      var inner =
        lang === "en"
          ? markSignals(range.ev.quote, range.ev.signals)
          : markSignals(range.ev.quoteZh, range.ev.signalsZh);
      html += esc(text.slice(cursor, range.start));
      html +=
        '<mark class="ev-quote ev-' +
        cls +
        '" title="第 ' +
        range.qno +
        " 题 · 依据 " +
        (range.evIdx + 1) +
        '" data-ev="' +
        range.qno +
        "-" +
        range.evIdx +
        '" data-lang="' +
        lang +
        ">" +
        inner +
        "</mark>" +
        '<sup class="ev-badge ev-' +
        cls +
        '" aria-label="第 ' +
        range.qno +
        " 题依据 " +
        (range.evIdx + 1) +
        '">' +
        (range.evIdx + 1) +
        "</sup>";
      cursor = range.end;
    });
    html += esc(text.slice(cursor));
    return html;
  }

  function renderLeftBody(passage, activeQ) {
    var enRanges = {};
    var zhRanges = {};
    if (activeQ && activeQ.evidence && activeQ.evidence.length) {
      activeQ.evidence.forEach(function (ev, idx) {
        passage.paragraphs.forEach(function (paragraph, pi) {
          var start = paragraph.indexOf(ev.quote);
          if (start !== -1) {
            if (!enRanges[pi]) enRanges[pi] = [];
            enRanges[pi].push({
              start: start,
              end: start + ev.quote.length,
              ev: ev,
              evIdx: idx,
              qno: activeQ.qno,
            });
          }
        });
        (passage.translations || []).forEach(function (trans, ti) {
          var start = trans.indexOf(ev.quoteZh);
          if (start !== -1) {
            if (!zhRanges[ti]) zhRanges[ti] = [];
            zhRanges[ti].push({
              start: start,
              end: start + ev.quoteZh.length,
              ev: ev,
              evIdx: idx,
              qno: activeQ.qno,
            });
          }
        });
      });
    }

    var html = "";
    passage.paragraphs.forEach(function (paragraph, pi) {
      html +=
        '<div class="para-pair">' +
        '<p class="para-en" lang="en"><span class="para-n" aria-hidden="true">' +
        (pi + 1) +
        "</span>" +
        renderTextWithEvidence(paragraph, enRanges[pi] || [], "en") +
        "</p>";
      var zh = (passage.translations || [])[pi] || "";
      html +=
        '<p class="para-zh" lang="zh-CN"><span class="para-n para-n-zh" aria-hidden="true">译</span>' +
        renderTextWithEvidence(zh, zhRanges[pi] || [], "zh") +
        "</p>" +
        "</div>";
    });
    return html;
  }

  function renderPlainPassage(passage) {
    return passage.paragraphs
      .map(function (paragraph, pi) {
        return (
          '<p class="para-en" lang="en"><span class="para-n" aria-hidden="true">' +
          (pi + 1) +
          "</span>" +
          esc(paragraph) +
          "</p>"
        );
      })
      .join("");
  }

  /* ------------------------------------------------------------------ *
   * 首页：十篇完整阅读的入口
   * ------------------------------------------------------------------ */

  function passageStatus(p, entry) {
    var total = p.questions.length;
    if (!entry) {
      return { cls: "status-todo", text: "未开始", answered: 0 };
    }
    if (entry.submitted) {
      var correct = p.questions.filter(function (q) {
        return entry.selected[String(q.qno)] === q.answer;
      }).length;
      return {
        cls: correct === total ? "status-correct" : "status-wrong",
        text: "已完成 · 答对 " + correct + " / " + total,
        answered: total,
        correct: correct,
      };
    }
    var answered = p.questions.filter(function (q) {
      return !!entry.selected[String(q.qno)];
    }).length;
    return { cls: "status-progress", text: "进行中 · 已答 " + answered + " / " + total, answered: answered };
  }

  function renderHome() {
    current = null;
    document.body.classList.remove("in-analysis", "in-practice");
    document.title = DATA.meta.title + " | " + DATA.meta.subtitle;

    var progress = readProgress();
    var completed = 0;
    var submittedQuestions = 0;
    var correctQuestions = 0;
    passages.forEach(function (p) {
      var entry = progress[p.id];
      if (entry && entry.submitted) {
        completed += 1;
        p.questions.forEach(function (q) {
          submittedQuestions += 1;
          if (entry.selected[String(q.qno)] === q.answer) correctQuestions += 1;
        });
      }
    });

    var pct = totalQuestions ? Math.round((submittedQuestions / totalQuestions) * 100) : 0;
    var summaryStrong = "已完成 " + completed + " / " + passages.length + " 篇";
    var summaryText;
    if (completed === 0) {
      summaryText =
        "还没有提交记录。请从下面选择一篇，读完原文并答完该篇全部 " +
        passages[0].questions.length +
        " 道小题后提交，即可进入双栏解析模式。";
    } else {
      var accuracy = submittedQuestions ? Math.round((correctQuestions / submittedQuestions) * 100) : 0;
      summaryText =
        "累计答对 " +
        submittedQuestions +
        " 题中的 " +
        correctQuestions +
        " 题 · 正确率 " +
        accuracy +
        "%。可以继续下一篇，或点击已完成篇目回看双栏解析。";
    }

    var cards = passages
      .map(function (p) {
        var entry = progress[p.id];
        var status = passageStatus(p, entry);
        return (
          '<li><a class="p-card" href="#/p/' +
          esc(p.id) +
          '" data-pid="' +
          esc(p.id) +
          '" aria-label="第 ' +
          p.index +
          " 篇：" +
          esc(p.topic) +
          "，难度" +
          esc(p.difficultyLabel) +
          "，" +
          esc(p.sourceShort) +
          "，共 " +
          p.questions.length +
          " 道小题，" +
          esc(status.text) +
          '">' +
          '<span class="p-index" aria-hidden="true">' +
          pad2(p.index) +
          "</span>" +
          '<span class="p-main">' +
          '<span class="p-top">' +
          '<span class="chip diff-' +
          p.difficulty +
          '">' +
          esc(p.difficultyLabel) +
          "</span>" +
          '<span class="p-status ' +
          status.cls +
          '">' +
          esc(status.text) +
          "</span>" +
          "</span>" +
          '<span class="p-topic">' +
          esc(p.topic) +
          "</span>" +
          '<span class="p-en-title" lang="en">' +
          esc(p.englishTitle) +
          "</span>" +
          '<span class="p-meta">' +
          esc(p.sourceShort) +
          " · " +
          p.wordCount +
          " 词 · " +
          p.questions.length +
          " 道小题</span>" +
          "</span>" +
          '<span class="p-arrow" aria-hidden="true">→</span>' +
          "</a></li>"
        );
      })
      .join("");

    main.innerHTML =
      '<div class="home-page">' +
      '<section class="home-hero" aria-labelledby="homeTitle">' +
      '<p class="eyebrow">CET-4 · Reading Practice</p>' +
      '<h1 id="homeTitle">阅读十题</h1>' +
      '<p class="lead">十篇大学英语四级仔细阅读真题，每一篇都是一道完整的阅读题：左栏读原文、右栏完成该篇全部 ' +
      passages[0].questions.length +
      ' 道小题再提交。解析模式下左栏是带依据标注的完整原文、右栏展示每道题的题目、完整选项、答案与逐题解析，原文还可一键切换逐段中英对照。</p>' +
      '<div class="hero-meta" aria-label="内容概要">' +
      "<span>" +
      passages.length +
      " 篇完整阅读</span><span>每篇 " +
      passages[0].questions.length +
      " 小题 · 共 " +
      totalQuestions +
      " 题</span><span>4 档难度</span><span>中英对照 · 依据标注</span>" +
      "</div>" +
      "</section>" +
      '<section class="progress-panel" aria-label="练习进度">' +
      '<div class="progress-copy"><strong>' +
      esc(summaryStrong) +
      "</strong><p>" +
      esc(summaryText) +
      "</p></div>" +
      '<div class="progress-side">' +
      '<div class="progress-track" role="progressbar" aria-label="已完成题目" aria-valuemin="0" aria-valuemax="' +
      totalQuestions +
      '" aria-valuenow="' +
      submittedQuestions +
      '"><div class="progress-fill" style="width:' +
      pct +
      '%"></div></div>' +
      '<span class="progress-num" aria-hidden="true">' +
      submittedQuestions +
      " / " +
      totalQuestions +
      " 题</span>" +
      "</div>" +
      "</section>" +
      '<div class="list-head">' +
      "<h2>选择一篇开始练习</h2>" +
      '<div class="diff-legend" aria-label="难度梯度">' +
      '<span class="legend-label">难度梯度</span>' +
      '<span class="chip diff-1">入门</span>' +
      '<span class="chip diff-2">基础</span>' +
      '<span class="chip diff-3">进阶</span>' +
      '<span class="chip diff-4">挑战</span>' +
      "</div>" +
      "</div>" +
      '<p class="list-tip">每篇都是独立入口；进入后请先退出本篇、回到这里，再选择另一篇。</p>' +
      '<ol class="p-grid" id="passageList">' +
      cards +
      "</ol>" +
      "</div>";

    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------ *
   * 入口：根据进度决定作答模式或解析模式
   * ------------------------------------------------------------------ */

  function renderPassageView(pid) {
    var p = passageById[pid];
    if (!p) {
      renderHome();
      return;
    }
    var saved = readProgress()[pid] || null;
    var mode = saved && saved.submitted ? "analysis" : "practice";
    var selected = {};
    if (saved) {
      Object.keys(saved.selected).forEach(function (k) {
        selected[k] = saved.selected[k];
      });
    }

    current = {
      pid: pid,
      passage: p,
      mode: mode,
      selected: selected,
      submitted: mode === "analysis",
      activeQno: null,
      expanded: {},
      showTranslation: false,
    };

    if (mode === "analysis") {
      p.questions.forEach(function (q) {
        var k = String(q.qno);
        current.expanded[k] = selected[k] !== q.answer;
      });
      var firstWrong = p.questions.filter(function (q) {
        return selected[String(q.qno)] !== q.answer;
      })[0];
      current.activeQno = firstWrong ? String(firstWrong.qno) : null;
      document.body.classList.add("in-analysis");
      document.title = "解析 · " + p.topic + " | 阅读十题";
      window.scrollTo(0, 0);
      renderAnalysisView();
    } else {
      document.body.classList.remove("in-analysis");
      document.body.classList.add("in-practice");
      document.title = "第 " + pad2(p.index) + " 篇 · " + p.topic + " | 阅读十题";
      window.scrollTo(0, 0);
      renderPracticeView();
    }
  }

  /* ------------------------------------------------------------------ *
   * 作答模式（单栏：完整原文 + 该篇全部小题）
   * ------------------------------------------------------------------ */

  function renderPracticeOptions(q, selectedLetter) {
    return q.options
      .map(function (opt) {
        var checked = selectedLetter === opt.key;
        return (
          '<label class="option' +
          (checked ? " is-selected" : "") +
          '" data-key="' +
          esc(opt.key) +
          '">' +
          '<input class="option-input" type="radio" name="q-' +
          q.qno +
          '" value="' +
          esc(opt.key) +
          '"' +
          (checked ? " checked" : "") +
          ">" +
          '<span class="opt-key">' +
          esc(opt.key) +
          "</span>" +
          '<span class="opt-text" lang="en">' +
          esc(opt.text) +
          "</span>" +
          "</label>"
        );
      })
      .join("");
  }

  function renderPracticeView() {
    var p = current.passage;
    var total = p.questions.length;
    var answered = p.questions.filter(function (q) {
      return !!current.selected[String(q.qno)];
    }).length;

    var qblocks = p.questions
      .map(function (q, qi) {
        var key = String(q.qno);
        return (
          '<section class="q-block" id="q-' +
          key +
          '" data-qno="' +
          key +
          '" aria-labelledby="stem-' +
          key +
          '">' +
          '<div class="q-block-head"><span class="q-no-badge">' +
          q.qno +
          '</span><span class="q-block-label">第 ' +
          (qi + 1) +
          " 小题 · " +
          esc(q.skill) +
          "</span></div>" +
          '<p class="q-stem" id="stem-' +
          key +
          '" lang="en">' +
          '<span class="q-no">' +
          q.qno +
          ".</span> " +
          esc(q.stem) +
          "</p>" +
          '<div class="options" role="radiogroup" aria-labelledby="stem-' +
          key +
          '">' +
          renderPracticeOptions(q, current.selected[key] || null) +
          "</div>" +
          "</section>"
        );
      })
      .join("");

    main.innerHTML =
      '<article class="passage-page practice-page">' +
      '<header class="analysis-topbar practice-topbar">' +
      '<div class="at-left">' +
      '<a class="btn btn-ghost btn-small" href="#/" data-action="exit">← 退出本篇</a>' +
      '<span class="at-title">第 ' +
      pad2(p.index) +
      " / " +
      passages.length +
      " 篇 · " +
      esc(p.topic) +
      "</span>" +
      "</div>" +
      '<div class="at-right">' +
      '<span class="meta-pill">' +
      total +
      " 道小题</span>" +
      '<span class="chip diff-' +
      p.difficulty +
      '">' +
      esc(p.difficultyLabel) +
      "</span>" +
      "</div>" +
      "</header>" +
      '<div class="split practice-split" id="practiceSplit">' +
      '<section class="pane pane-left practice-pane practice-pane-passage" aria-label="阅读原文">' +
      '<div class="pane-toolbar pane-toolbar-left">' +
      '<span class="pane-label">阅读原文</span>' +
      '<span class="pane-summary">Reading Passage · 全文共 ' +
      p.paragraphs.length +
      " 段</span>" +
      "</div>" +
      '<div class="pane-scroll" id="practiceLeftScroll">' +
      '<header class="p-head">' +
      '<p class="eyebrow">' +
      esc(p.source) +
      "</p>" +
      "<h1>" +
      esc(p.topic) +
      "</h1>" +
      '<p class="p-en-title" lang="en">' +
      esc(p.englishTitle) +
      "</p>" +
      '<div class="p-head-meta">' +
      '<span class="meta-pill">' +
      p.wordCount +
      " 词</span>" +
      '<span class="meta-pill">' +
      total +
      " 道小题</span>" +
      '<span class="meta-pill">' +
      p.paragraphs.length +
      " 个段落</span>" +
      "</div>" +
      "</header>" +
      '<section class="read-card passage" aria-labelledby="practicePassageTitle">' +
      '<div class="section-kicker">Reading Passage <span>' +
      esc(p.exam) +
      " · " +
      esc(p.setLabel) +
      " · " +
      esc(p.label) +
      "</span></div>" +
      '<h2 class="passage-title" id="practicePassageTitle">' +
      esc(p.englishTitle) +
      "</h2>" +
      '<p class="passage-hint">原文各段已按顺序编号 1–' +
      p.paragraphs.length +
      "。请先通读左侧全文，再在右栏完成全部 " +
      total +
      " 道小题；提交后才会显示批阅、解析与原文标注。</p>" +
      '<div class="passage-body" id="practicePassageBody">' +
      renderPlainPassage(p) +
      "</div>" +
      "</section>" +
      "</div>" +
      "</section>" +
      '<section class="pane pane-right practice-pane practice-pane-quiz" aria-label="题目与作答">' +
      '<div class="pane-toolbar pane-toolbar-right">' +
      '<span class="pane-label">题目</span>' +
      '<span class="pane-summary">共 ' +
      total +
      " 小题 · 全部作答后提交</span>" +
      "</div>" +
      '<div class="pane-scroll" id="practiceRightScroll">' +
      '<section class="quiz-list" id="quizList" aria-label="本篇题目">' +
      '<div class="quiz-list-head"><h2>Questions · 共 ' +
      total +
      " 小题</h2>" +
      '<p class="quiz-list-tip">请完成右栏全部 ' +
      total +
      " 道小题，再点击下方「提交答案」，即可查看批阅结果并进入双栏解析模式。</p>" +
      "</div>" +
      qblocks +
      "</section>" +
      '<div class="bottom-exit"><a class="btn btn-ghost btn-small" href="#/" data-action="exit">← 退出本篇，返回题目列表</a></div>' +
      "</div>" +
      '<div class="submit-dock" id="submitDock">' +
      '<p class="form-hint" id="submitHint" role="alert" hidden></p>' +
      '<div class="submit-bar" id="submitBar">' +
      '<div class="submit-progress">已作答 <b id="answeredCount">' +
      answered +
      "</b> / " +
      total +
      ' <span id="unansweredNote" class="unanswered-note"></span></div>' +
      '<button type="button" class="btn btn-primary btn-lg" data-action="submit-passage">提交答案，查看批阅与解析</button>' +
      "</div>" +
      "</div>" +
      "</section>" +
      "</div>" +
      "</article>";

    updateSubmitBar();
  }

  function updateSubmitBar() {
    if (!current || current.mode !== "practice") return;
    var p = current.passage;
    var total = p.questions.length;
    var answered = p.questions.filter(function (q) {
      return !!current.selected[String(q.qno)];
    }).length;
    var countEl = document.getElementById("answeredCount");
    if (countEl) countEl.textContent = String(answered);
    var note = document.getElementById("unansweredNote");
    if (note) {
      note.textContent =
        answered === total ? "已全部作答，可以提交" : "还剩 " + (total - answered) + " 题未作答";
      note.classList.toggle("is-ready", answered === total);
    }
  }

  function handleSubmitPassage() {
    if (!current || current.mode !== "practice") return;
    var p = current.passage;
    var missing = p.questions.filter(function (q) {
      return !current.selected[String(q.qno)];
    });
    var hint = document.getElementById("submitHint");
    if (missing.length) {
      if (hint) {
        hint.textContent =
          "还有 " +
          missing.length +
          " 道小题未作答（" +
          missing
            .map(function (q) {
              return "第 " + q.qno + " 题";
            })
            .join("、") +
          "）。请完成该篇全部 " +
          p.questions.length +
          " 道小题后再提交。";
        hint.hidden = false;
      }
      var first = document.getElementById("q-" + missing[0].qno);
      if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    current.submitted = true;
    current.mode = "analysis";
    current.expanded = {};
    p.questions.forEach(function (q) {
      var k = String(q.qno);
      current.expanded[k] = current.selected[k] !== q.answer;
    });
    var firstWrong = p.questions.filter(function (q) {
      return current.selected[String(q.qno)] !== q.answer;
    })[0];
    current.activeQno = firstWrong ? String(firstWrong.qno) : null;
    persistCurrent();

    document.body.classList.remove("in-practice");
    document.body.classList.add("in-analysis");
    document.title = "解析 · " + p.topic + " | 阅读十题";
    window.scrollTo(0, 0);
    renderAnalysisView();
  }

  /* ------------------------------------------------------------------ *
   * 解析模式（双栏：左原文标注 / 右答案解析）
   * ------------------------------------------------------------------ */

  function buildEvidenceCard(q, ev, ei, passage) {
    var cls = (ei % 3) + 1;
    var paraIndex = -1;
    for (var i = 0; i < passage.paragraphs.length; i += 1) {
      if (passage.paragraphs[i].indexOf(ev.quote) !== -1) {
        paraIndex = i;
        break;
      }
    }
    var key = String(q.qno);
    return (
      '<div class="evidence-card ev-' +
      cls +
      '">' +
      '<div class="ev-head">' +
      '<span class="ev-num"><span class="ev-dot" aria-hidden="true">' +
      (ei + 1) +
      "</span>依据 " +
      (ei + 1) +
      (paraIndex >= 0 ? " · 第 " + (paraIndex + 1) + " 段" : "") +
      "</span>" +
      '<button type="button" class="ev-locate" data-action="locate-evidence" data-qno="' +
      key +
      '" data-ev="' +
      ei +
      '">定位原文 ↑</button>' +
      "</div>" +
      '<blockquote class="ev-quote-text" lang="en">' +
      markSignals(ev.quote, ev.signals) +
      "</blockquote>" +
      '<p class="ev-explain">' +
      esc(ev.note) +
      "</p>" +
      "</div>"
    );
  }

  function buildAnalysisBody(q, key) {
    var p = current.passage;
    var correctOpt = null;
    q.options.forEach(function (opt) {
      if (opt.key === q.answer) correctOpt = opt;
    });
    var selected = current.selected[key];
    var isCorrect = selected === q.answer;

    var evidenceHTML = q.evidence
      .map(function (ev, ei) {
        return buildEvidenceCard(q, ev, ei, p);
      })
      .join("");

    var chainHTML =
      '<div class="chain">' +
      '<div class="chain-step"><span class="chain-label">原文依据</span><p lang="en">' +
      esc(q.chain[0]) +
      "</p></div>" +
      '<span class="chain-arrow" aria-hidden="true">→</span>' +
      '<div class="chain-step"><span class="chain-label">同义转述 / 推理</span><p lang="en">' +
      esc(q.chain[1]) +
      "</p></div>" +
      '<span class="chain-arrow" aria-hidden="true">→</span>' +
      '<div class="chain-step chain-answer"><span class="chain-label">结论</span><p lang="en">' +
      esc(q.chain[2]) +
      "</p></div>" +
      "</div>";

    var optionsHTML = q.options
      .map(function (opt) {
        var ok = opt.key === q.answer;
        var userWrong = selected === opt.key && !ok;
        var cls = ok ? " is-correct" : userWrong ? " is-wrong" : "";
        var pills = "";
        if (ok) pills += '<span class="oa-pill">正确答案</span>';
        if (userWrong) pills += '<span class="oa-pill">你的选择</span>';
        pills += '<span class="oa-pill oa-tag">' + esc(q.optionTags[opt.key] || "选项辨析") + "</span>";
        return (
          '<div class="oa-item' +
          cls +
          '">' +
          '<div class="oa-head">' +
          '<span class="oa-key">' +
          esc(opt.key) +
          "</span>" +
          '<span class="oa-text" lang="en">' +
          esc(opt.text) +
          "</span>" +
          '<span class="oa-pills">' +
          pills +
          "</span>" +
          "</div>" +
          '<p class="oa-note">' +
          esc(q.optionNotes[opt.key] || "") +
          "</p>" +
          "</div>"
        );
      })
      .join("");

    return (
      '<div class="aq-answerline">' +
      '<div class="answer-main"><span class="ans-label">正确答案</span><span class="ans-key">' +
      esc(q.answer) +
      '</span><span class="ans-text" lang="en">' +
      esc(correctOpt ? correctOpt.text : "") +
      "</span></div>" +
      (isCorrect
        ? '<span class="aq-userflag ok">你的答案 ' + esc(selected) + " · 回答正确</span>"
        : '<span class="aq-userflag bad">你的答案 ' + esc(selected) + " · 回答有误</span>") +
      "</div>" +
      '<div class="analysis-block">' +
      '<h3><span class="block-no">01</span>原文依据<span class="block-tip">左侧原文已用同色标注定位</span></h3>' +
      '<div class="ev-list">' +
      evidenceHTML +
      "</div>" +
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
      "</div>"
    );
  }

  /**
   * Full question paper shown on every analysis card: stem + all four options.
   * Correct option and the user's own choice are highlighted.
   */
  function buildAnalysisQuestion(q) {
    var key = String(q.qno);
    var selected = current.selected[key];
    var optionsHTML = q.options
      .map(function (opt) {
        var ok = opt.key === q.answer;
        var picked = selected === opt.key;
        var cls =
          "aq-opt" +
          (ok ? " is-correct" : "") +
          (picked && !ok ? " is-wrong" : "") +
          (picked ? " is-picked" : "");
        var tags = "";
        if (ok) tags += '<span class="aq-opt-tag is-correct">正确答案</span>';
        if (picked) {
          tags +=
            '<span class="aq-opt-tag ' +
            (ok ? "is-picked" : "is-wrong") +
            '">你的选择</span>';
        }
        return (
          '<li class="' +
          cls +
          '">' +
          '<span class="aq-opt-key">' +
          esc(opt.key) +
          "</span>" +
          '<span class="aq-opt-text" lang="en">' +
          esc(opt.text) +
          "</span>" +
          (tags ? '<span class="aq-opt-tags">' + tags + "</span>" : "") +
          "</li>"
        );
      })
      .join("");

    return (
      '<div class="aq-question">' +
      '<p class="aq-stem" lang="en"><span class="aq-stem-no">' +
      key +
      ".</span> " +
      esc(q.stem) +
      "</p>" +
      '<ul class="aq-options" aria-label="第 ' +
      key +
      ' 题的完整选项">' +
      optionsHTML +
      "</ul>" +
      "</div>"
    );
  }

  function buildAnalysisCard(q, qi) {
    var key = String(q.qno);
    var selected = current.selected[key];
    var ok = selected === q.answer;
    var open = !!current.expanded[key];
    var active = current.activeQno === key;
    var cls =
      "aq-card " +
      (ok ? "is-correct" : "is-wrong") +
      (open ? " is-open" : "") +
      (active ? " is-active" : "");

    return (
      '<section class="' +
      cls +
      '" data-qno="' +
      key +
      '" aria-labelledby="aq-title-' +
      key +
      '">' +
      '<button type="button" class="aq-head" data-action="toggle-question" data-qno="' +
      key +
      '" aria-expanded="' +
      (open ? "true" : "false") +
      '" aria-controls="aq-body-' +
      key +
      '">' +
      '<span class="aq-no" aria-hidden="true">' +
      key +
      "</span>" +
      '<span class="aq-headmain">' +
      '<span class="aq-title" id="aq-title-' +
      key +
      '">第 ' +
      (qi + 1) +
      " 小题 · " +
      esc(q.title) +
      "</span>" +
      '<span class="aq-meta">' +
      '<span class="aq-ans">答案 <b>' +
      esc(q.answer) +
      "</b></span>" +
      '<span class="aq-yours">你的答案 <b>' +
      esc(selected) +
      "</b></span>" +
      '<span class="aq-verdict ' +
      (ok ? "ok" : "bad") +
      '">' +
      (ok ? "✓ 答对" : "✗ 答错") +
      "</span>" +
      '<span class="aq-skill">' +
      esc(q.skill) +
      "</span>" +
      "</span>" +
      "</span>" +
      '<span class="aq-toggle-hint" data-role="toggle-hint">' +
      (open ? "收起解析" : "查看解析") +
      "</span>" +
      '<span class="aq-chevron" aria-hidden="true">' +
      (open ? "▴" : "▾") +
      "</span>" +
      "</button>" +
      buildAnalysisQuestion(q) +
      '<div class="aq-body" id="aq-body-' +
      key +
      '"' +
      (open ? "" : " hidden") +
      ">" +
      buildAnalysisBody(q, key) +
      "</div>" +
      "</section>"
    );
  }

  function renderAnalysisView() {
    var p = current.passage;
    var total = p.questions.length;
    var correctCount = p.questions.filter(function (q) {
      return current.selected[String(q.qno)] === q.answer;
    }).length;
    var wrongCount = total - correctCount;
    var allCorrect = wrongCount === 0;

    main.innerHTML =
      '<article class="analysis-page">' +
      '<header class="analysis-topbar">' +
      '<div class="at-left">' +
      '<a class="btn btn-ghost btn-small" href="#/" data-action="exit">← 退出本篇</a>' +
      '<span class="at-title">第 ' +
      pad2(p.index) +
      " / " +
      passages.length +
      " 篇 · " +
      esc(p.topic) +
      "</span>" +
      "</div>" +
      '<div class="at-right">' +
      '<span class="score-chip' +
      (allCorrect ? " is-perfect" : "") +
      '">答对 <b>' +
      correctCount +
      "</b> / " +
      total +
      "</span>" +
      '<button type="button" class="btn btn-ghost btn-small" data-action="redo-passage">重做本篇</button>' +
      "</div>" +
      "</header>" +
      '<div class="split" id="split">' +
      '<section class="pane pane-left" aria-label="完整原文与依据标注">' +
      '<div class="pane-toolbar pane-toolbar-left">' +
      '<button type="button" class="translate-toggle" id="translateToggle" data-action="toggle-translation" aria-pressed="' +
      (current.showTranslation ? "true" : "false") +
      '" aria-label="翻译开关：开启后显示逐段中英对照">' +
      '<span class="switch" aria-hidden="true"><span class="switch-thumb"></span></span>' +
      '<span class="tt-label">翻译</span>' +
      '<span class="tt-state" id="ttState">' +
      (current.showTranslation ? "开" : "关") +
      "</span>" +
      "</button>" +
      '<span class="toolbar-note">开启后显示逐段中英对照</span>' +
      "</div>" +
      '<div class="pane-scroll" id="leftScroll">' +
      '<header class="left-head">' +
      '<p class="left-eyebrow">' +
      esc(p.source) +
      "</p>" +
      '<h2 class="left-title">' +
      esc(p.topic) +
      "</h2>" +
      '<p class="left-en-title" lang="en">' +
      esc(p.englishTitle) +
      "</p>" +
      '<p class="annotation-status" id="annotationStatus"></p>' +
      "</header>" +
      '<div class="passage-body" id="leftBody"></div>' +
      "</div>" +
      "</section>" +
      '<section class="pane pane-right" aria-label="答案与解析">' +
      '<div class="pane-toolbar pane-toolbar-right">' +
      '<span class="pane-label">答案与解析</span>' +
      '<span class="pane-summary">' +
      (allCorrect ? "全部答对" : "答错 " + wrongCount + " 题已自动展开") +
      "</span>" +
      "</div>" +
      '<div class="pane-scroll" id="rightScroll">' +
      '<div class="result-strip ' +
      (allCorrect ? "perfect" : "mixed") +
      '">' +
      "<strong>本篇共 " +
      total +
      " 小题，答对 " +
      correctCount +
      " 题</strong>" +
      "<span>" +
      (allCorrect
        ? "全部答对！点击任一题目的「查看解析」，左侧原文会同步标出该题的做题依据。"
        : "答错的题目已自动展开完整解析，答对的题目可点击「查看解析」。点击任一题目，左侧原文会同步标出该题的做题依据。") +
      "</span>" +
      "</div>" +
      '<div class="aq-list" id="aqList">' +
      p.questions
        .map(function (q, qi) {
          return buildAnalysisCard(q, qi);
        })
        .join("") +
      "</div>" +
      '<div class="right-foot"><a class="btn btn-ghost btn-small" href="#/" data-action="exit">← 退出本篇，返回题目列表</a></div>' +
      "</div>" +
      "</section>" +
      "</div>" +
      "</article>";

    applyLeftState(false);
  }

  function syncAnalysisCards() {
    if (!current) return;
    var cards = main.querySelectorAll(".aq-card");
    Array.prototype.forEach.call(cards, function (card) {
      var key = card.getAttribute("data-qno");
      var open = !!current.expanded[key];
      var active = current.activeQno === key;
      card.classList.toggle("is-open", open);
      card.classList.toggle("is-active", active);
      var head = card.querySelector(".aq-head");
      if (head) head.setAttribute("aria-expanded", open ? "true" : "false");
      var body = card.querySelector(".aq-body");
      if (body) body.hidden = !open;
      var hint = card.querySelector('[data-role="toggle-hint"]');
      if (hint) hint.textContent = open ? "收起解析" : "查看解析";
      var chev = card.querySelector(".aq-chevron");
      if (chev) chev.textContent = open ? "▴" : "▾";
    });
  }

  /**
   * Re-render the left pane for the active question and sync right cards.
   * @param {boolean} scrollFirst scroll the left pane to the first evidence mark
   */
  function applyLeftState(scrollFirst) {
    if (!current || current.mode !== "analysis") return;
    var p = current.passage;
    var activeQ = null;
    if (current.activeQno) {
      p.questions.forEach(function (q) {
        if (String(q.qno) === current.activeQno) activeQ = q;
      });
    }
    var body = document.getElementById("leftBody");
    var scroll = document.getElementById("leftScroll");
    var keepTop = scroll ? scroll.scrollTop : 0;
    if (body) {
      body.innerHTML = renderLeftBody(p, activeQ);
      body.classList.toggle("show-translation", !!current.showTranslation);
    }
    if (scroll && !scrollFirst) scroll.scrollTop = keepTop;

    var status = document.getElementById("annotationStatus");
    if (status) {
      if (activeQ) {
        var labels = activeQ.evidence
          .map(function (_, i) {
            return "依据 " + (i + 1);
          })
          .join(" / ");
        status.innerHTML =
          '<span class="ann-label">当前标注</span>第 ' +
          activeQ.qno +
          " 题 · " +
          esc(labels) +
          '<span class="ann-tip">（颜色与右侧解析中的证据卡一致）</span>';
        status.className = "annotation-status is-active";
      } else {
        status.textContent = "点击右侧任一题目的「查看解析」，左侧原文会同步标出该题的做题依据。";
        status.className = "annotation-status";
      }
    }

    syncAnalysisCards();

    if (scrollFirst && activeQ) {
      window.setTimeout(function () {
        var el = document.querySelector('#leftBody .para-en .ev-quote[data-ev="' + activeQ.qno + '-0"]');
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }, 30);
    }
  }

  function handleToggleQuestion(qno) {
    if (!current || current.mode !== "analysis") return;
    var wasOpen = !!current.expanded[qno];
    if (!wasOpen) {
      current.expanded[qno] = true;
      current.activeQno = qno;
      applyLeftState(true);
    } else if (current.activeQno !== qno) {
      current.activeQno = qno;
      applyLeftState(true);
    } else {
      current.expanded[qno] = false;
      var next = null;
      current.passage.questions.forEach(function (q) {
        var k = String(q.qno);
        if (current.expanded[k] && !next) next = k;
      });
      current.activeQno = next;
      applyLeftState(false);
    }
  }

  function handleToggleTranslation() {
    if (!current || current.mode !== "analysis") return;
    current.showTranslation = !current.showTranslation;
    var btn = document.getElementById("translateToggle");
    if (btn) btn.setAttribute("aria-pressed", current.showTranslation ? "true" : "false");
    var st = document.getElementById("ttState");
    if (st) st.textContent = current.showTranslation ? "开" : "关";
    var body = document.getElementById("leftBody");
    if (body) body.classList.toggle("show-translation", !!current.showTranslation);
  }

  function handleLocateEvidence(trigger) {
    if (!current || current.mode !== "analysis") return;
    var qno = trigger.getAttribute("data-qno");
    var evIdx = trigger.getAttribute("data-ev");
    if (!current.expanded[qno] || current.activeQno !== qno) {
      current.expanded[qno] = true;
      current.activeQno = qno;
      applyLeftState(false);
    }
    var el = document.querySelector('#leftBody .para-en .ev-quote[data-ev="' + qno + "-" + evIdx + '"]');
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    el.classList.add("ev-flash");
    window.setTimeout(function () {
      el.classList.remove("ev-flash");
    }, 1400);
  }

  function handleRedoPassage() {
    if (!current) return;
    var pid = current.pid;
    var progress = readProgress();
    delete progress[pid];
    writeProgress(progress);
    renderPassageView(pid);
  }

  /* ------------------------------------------------------------------ *
   * 事件
   * ------------------------------------------------------------------ */

  main.addEventListener("change", function (event) {
    var target = event.target;
    if (!target || !target.name) return;
    var m = /^q-(\d+)$/.exec(target.name);
    if (!m || !current || current.mode !== "practice") return;
    var qno = m[1];
    var value = target.value;
    if (!value) return;
    current.selected[qno] = value;
    var hint = document.getElementById("submitHint");
    if (hint) hint.hidden = true;
    var block = document.getElementById("q-" + qno);
    if (block) {
      var labels = block.querySelectorAll(".option");
      Array.prototype.forEach.call(labels, function (label) {
        label.classList.toggle("is-selected", label.getAttribute("data-key") === value);
      });
    }
    updateSubmitBar();
    persistCurrent();
  });

  main.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var trigger = target.closest("[data-action]");
    if (!trigger || !main.contains(trigger)) return;
    var action = trigger.getAttribute("data-action");
    if (action === "submit-passage") {
      handleSubmitPassage();
    } else if (action === "toggle-question") {
      handleToggleQuestion(trigger.getAttribute("data-qno"));
    } else if (action === "toggle-translation") {
      handleToggleTranslation();
    } else if (action === "locate-evidence") {
      handleLocateEvidence(trigger);
    } else if (action === "redo-passage") {
      handleRedoPassage();
    }
    /* "exit" 是普通链接（href="#/"），由 hashchange 回到首页 */
  });

  /* ------------------------------------------------------------------ *
   * 路由：#/ 首页；#/p/<passageId> 进入指定篇目
   * ------------------------------------------------------------------ */

  function renderRoute() {
    var raw = (window.location.hash || "").replace(/^#\/?/, "");
    var parts = raw.split("/").filter(Boolean);
    if (parts[0] === "p" && parts[1] && has(passageById, parts[1])) {
      renderPassageView(parts[1]);
    } else {
      renderHome();
    }
  }

  window.addEventListener("hashchange", renderRoute);
  renderRoute();
})();
