import fs from 'node:fs';
import path from 'node:path';
import type { PluginBundlePayload, PluginManifest } from '../../src/types/workbench';

const FLASHCARDS_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>艾宾浩斯闪卡</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      min-height: 100%;
      background: var(--bg-app, #f7f8fa);
      color-scheme: inherit;
    }
    body {
      font-family: Inter, 'Microsoft YaHei UI', system-ui, sans-serif;
      background: var(--bg-app, #f7f8fa);
      color: var(--text-primary, #171a23);
      padding: 20px;
      line-height: 1.5;
    }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-thumb { background: var(--border-strong, #d0d5dd); border-radius: 999px; }
    ::-webkit-scrollbar-track { background: var(--bg-app, #f7f8fa); }
    .wrap { max-width: 920px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .card {
      background: var(--bg-card, #fff);
      border: 1px solid var(--border-subtle, #e6e8ee);
      border-radius: 16px;
      padding: 18px;
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .stat-num { font-size: 26px; font-weight: 700; color: var(--accent, #4f46e5); margin-top: 4px; }
    .muted { color: var(--text-muted, #8a94a6); font-size: 12px; }
    .btn {
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-card, #fff);
      color: var(--text-primary, #171a23);
      padding: 8px 14px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease, opacity .15s ease;
    }
    .btn:hover { background: var(--bg-hover, #eef1f6); }
    .btn-primary { background: var(--accent, #4f46e5); color: #fff; border-color: var(--accent, #4f46e5); }
    .btn-primary:hover { filter: brightness(1.06); background: var(--accent, #4f46e5); }
    .btn-danger { color: #ef4444; border-color: rgba(239,68,68,.3); background: rgba(239,68,68,.08); }
    .btn-warn { color: #d97706; border-color: rgba(245,158,11,.35); background: rgba(245,158,11,.1); }
    .btn-ok { color: #059669; border-color: rgba(16,185,129,.35); background: rgba(16,185,129,.1); }
    input, textarea {
      width: 100%;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7);
      color: var(--text-primary, #171a23);
      font-size: 13px;
      outline: none;
      font-family: inherit;
    }
    input:focus, textarea:focus { border-color: var(--accent, #4f46e5); }
    .flash-stage {
      min-height: 190px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      cursor: pointer;
      border: 1.5px dashed var(--border-subtle, #e6e8ee);
      border-radius: 14px;
      padding: 28px;
      background: var(--bg-elevated, #f2f4f7);
      transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease, opacity .2s ease;
    }
    .flash-stage:hover { border-color: var(--accent, #4f46e5); }
    .flash-text { font-size: 20px; font-weight: 600; max-width: 640px; white-space: pre-wrap; }
    .pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      background: var(--accent-soft, #eef2ff);
      color: var(--accent, #4f46e5);
      margin-bottom: 10px;
      font-weight: 600;
    }
    .list { display: flex; flex-direction: column; gap: 8px; max-height: 260px; overflow-y: auto; }
    .list-item {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding: 10px 12px; border-radius: 10px; background: var(--bg-elevated, #f2f4f7);
      font-size: 13px;
    }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
    @media (max-width: 640px) { .stats, .form-grid { grid-template-columns: 1fr; } }
    html[data-desksill-mode="widget"],
    html[data-desksill-mode="widget"] body { background: var(--bg-card, #ffffff) !important; }
    html[data-desksill-mode="widget"] ::-webkit-scrollbar-track { background: transparent; }
    html[data-desksill-mode="widget"] body { padding: 0; }
    html[data-desksill-mode="widget"] .wrap { max-width: none; gap: 8px; }
    html[data-desksill-mode="widget"] .fc-header,
    html[data-desksill-mode="widget"] .stats,
    html[data-desksill-mode="widget"] #addBox,
    html[data-desksill-mode="widget"] .fc-all-card,
    html[data-desksill-mode="widget"] .fc-review-head { display: none !important; }
    html[data-desksill-mode="widget"] .fc-review-card { border: none; padding: 0; background: transparent; border-radius: 0; }
    html[data-desksill-mode="widget"] .flash-stage { min-height: 112px; padding: 14px; border-radius: 12px; }
    html[data-desksill-mode="widget"] .flash-text { font-size: 14px; }
    html[data-desksill-mode="widget"] .pill { margin-bottom: 6px; font-size: 11px; }
    html[data-desksill-mode="widget"] #rateBar { margin-top: 8px !important; gap: 6px; flex-wrap: nowrap; }
    html[data-desksill-mode="widget"] #rateBar .btn { flex: 1; padding: 6px 8px; font-size: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="row fc-header">
      <div>
        <h2 style="font-size:18px;font-weight:700;">🃏 艾宾浩斯记忆闪卡</h2>
        <div class="muted">按遗忘曲线自动排期复习（1 / 2 / 4 / 7 / 15 天） · 数据自动本地保存</div>
      </div>
      <div class="row">
        <button class="btn" id="btnToggleAdd">+ 新建卡片</button>
        <button class="btn btn-primary" id="btnJumpNotes">查看知识笔记</button>
      </div>
    </div>

    <div class="stats">
      <div class="card"><div class="muted">今日待复习</div><div class="stat-num" id="statDue">0</div></div>
      <div class="card"><div class="muted">卡片总数</div><div class="stat-num" id="statTotal">0</div></div>
      <div class="card"><div class="muted">已稳固掌握 (≥7天间隔)</div><div class="stat-num" id="statMastered">0</div></div>
    </div>

    <div class="card" id="addBox" style="display:none;">
      <div style="font-weight:600;font-size:14px;">添加新记忆卡片</div>
      <div class="form-grid">
        <input id="inpDeck" placeholder="分组/学科（如：数据结构 / 英语）" />
        <input id="inpFront" placeholder="正面：问题 / 单词 / 概念" />
      </div>
      <textarea id="inpBack" rows="2" placeholder="背面：答案 / 释义 / 核心要点" style="margin-top:10px;"></textarea>
      <div class="row" style="margin-top:10px;justify-content:flex-end;">
        <button class="btn" id="btnCancelAdd">取消</button>
        <button class="btn btn-primary" id="btnSaveCard">保存卡片</button>
      </div>
    </div>

    <div class="card fc-review-card">
      <div class="row fc-review-head" style="margin-bottom:12px;">
        <span style="font-weight:600;font-size:14px;">今日复习区</span>
        <span class="muted" id="reviewHint">点击卡片翻转查看答案</span>
      </div>
      <div id="reviewStage" class="flash-stage">
        <div class="muted">加载中…</div>
      </div>
      <div class="row" id="rateBar" style="margin-top:12px;justify-content:center;display:none;">
        <button class="btn btn-danger" data-rate="again">忘记了 (明天再看)</button>
        <button class="btn btn-warn" data-rate="good">有点模糊 (+2天)</button>
        <button class="btn btn-ok" data-rate="easy">牢牢掌握 (拉长间隔)</button>
      </div>
    </div>

    <div class="card fc-all-card">
      <div class="row" style="margin-bottom:10px;">
        <span style="font-weight:600;font-size:14px;">全部卡片</span>
        <span class="muted" id="listCount"></span>
      </div>
      <div class="list" id="cardList"></div>
    </div>
  </div>

  <script>
    const INTERVALS = [1, 2, 4, 7, 15, 30];
    const DEFAULT_CARDS = [
      { id: 'c1', deck: '学习方法', front: '什么是费曼学习法的核心四步？', back: '1. 选择一个概念\\n2. 假装教给初学者\\n3. 卡壳时回头查漏补缺\\n4. 简化并类比复述', stage: 0, dueAt: 0 },
      { id: 'c2', deck: '计算机基础', front: 'TCP 三次握手的目的是什么？', back: '确认双方的发送与接收能力均正常，同步初始序列号（ISN），防止历史失效连接请求误建立连接。', stage: 0, dueAt: 0 },
      { id: 'c3', deck: '专注力', front: '番茄工作法为什么强调中途不切换任务？', back: '上下文切换会产生注意力残留（Attention Residue），单任务 25 分钟能显著提升深度思考质量。', stage: 0, dueAt: 0 },
    ];

    let cards = [];
    let flipped = false;
    let activeCard = null;

    function startOfToday() {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }

    async function load() {
      const saved = await window.DeskSill.storage.get('cards', null);
      if (Array.isArray(saved)) {
        cards = saved;
      } else {
        cards = DEFAULT_CARDS;
        await window.DeskSill.storage.set('cards', cards);
      }
      render();
    }

    async function persist() {
      await window.DeskSill.storage.set('cards', cards);
      render();
    }

    function render() {
      const now = Date.now();
      const dueCards = cards.filter(c => (c.dueAt || 0) <= now);
      const mastered = cards.filter(c => (c.stage || 0) >= 3);

      document.getElementById('statDue').textContent = String(dueCards.length);
      document.getElementById('statTotal').textContent = String(cards.length);
      document.getElementById('statMastered').textContent = String(mastered.length);
      document.getElementById('listCount').textContent = cards.length + ' 张';

      const stage = document.getElementById('reviewStage');
      const rateBar = document.getElementById('rateBar');
      activeCard = dueCards[0] || null;

      if (!activeCard) {
        stage.innerHTML = '<div style="font-size:28px;margin-bottom:8px;">🎉</div><div style="font-weight:600;">今日待复习卡片已全部清空！</div><div class="muted" style="margin-top:4px;">明天再来看看，或点击右上角新建卡片。</div>';
        rateBar.style.display = 'none';
      } else {
        const label = flipped ? '答案 · ' + (activeCard.deck || '默认') : '问题 · ' + (activeCard.deck || '默认');
        const text = flipped ? activeCard.back : activeCard.front;
        stage.innerHTML = '<span class="pill">' + escapeHtml(label) + '</span><div class="flash-text">' + escapeHtml(text) + '</div><div class="muted" style="margin-top:14px;">' + (flipped ? '请选择你的记忆程度' : '点击卡片翻面查看答案') + '</div>';
        rateBar.style.display = flipped ? 'flex' : 'none';
      }

      const listEl = document.getElementById('cardList');
      listEl.innerHTML = cards.map(c => {
        const daysLeft = Math.max(0, Math.ceil(((c.dueAt || 0) - startOfToday()) / 86400000));
        const badge = daysLeft === 0 ? '今日待复习' : daysLeft + ' 天后复习';
        return '<div class="list-item"><div style="min-width:0;flex:1;"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(c.front) + '</div><div class="muted">' + escapeHtml(c.deck || '默认') + ' · ' + badge + ' · 阶段 ' + (c.stage + 1) + '</div></div><button class="btn btn-danger" style="padding:4px 9px;font-size:12px;" data-del="' + escapeHtml(c.id) + '">删除</button></div>';
      }).join('');

      listEl.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del');
          cards = cards.filter(c => c.id !== id);
          flipped = false;
          persist();
        });
      });
    }

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
    }

    document.getElementById('reviewStage').addEventListener('click', () => {
      if (!activeCard) return;
      flipped = !flipped;
      render();
    });

    document.querySelectorAll('[data-rate]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!activeCard) return;
        const rate = btn.getAttribute('data-rate');
        let nextStage = activeCard.stage || 0;
        let nextDays = 1;
        if (rate === 'again') { nextStage = 0; nextDays = 1; }
        else if (rate === 'good') { nextStage = Math.min(INTERVALS.length - 1, nextStage + 1); nextDays = 2; }
        else { nextStage = Math.min(INTERVALS.length - 1, nextStage + 1); nextDays = INTERVALS[nextStage]; }
        cards = cards.map(c => c.id === activeCard.id ? { ...c, stage: nextStage, dueAt: startOfToday() + nextDays * 86400000 } : c);
        flipped = false;
        window.DeskSill.toast('已安排在 ' + nextDays + ' 天后复习', 'success');
        persist();
      });
    });

    document.getElementById('btnToggleAdd').addEventListener('click', () => {
      const box = document.getElementById('addBox');
      box.style.display = box.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('btnCancelAdd').addEventListener('click', () => {
      document.getElementById('addBox').style.display = 'none';
    });
    document.getElementById('btnSaveCard').addEventListener('click', () => {
      const deck = document.getElementById('inpDeck').value.trim() || '默认';
      const front = document.getElementById('inpFront').value.trim();
      const back = document.getElementById('inpBack').value.trim();
      if (!front || !back) {
        window.DeskSill.toast('请填写卡片正面和背面内容', 'error');
        return;
      }
      cards.unshift({ id: 'c_' + Date.now(), deck, front, back, stage: 0, dueAt: 0 });
      document.getElementById('inpFront').value = '';
      document.getElementById('inpBack').value = '';
      document.getElementById('addBox').style.display = 'none';
      window.DeskSill.toast('已添加新闪卡', 'success');
      persist();
    });
    document.getElementById('btnJumpNotes').addEventListener('click', () => {
      window.DeskSill.navigate('notes').catch(() => {});
    });

    load();
  </script>
</body>
</html>`;

const MICRO_HABITS_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>微习惯与喝水</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      min-height: 100%;
      background: var(--bg-app, #f7f8fa);
      color-scheme: inherit;
    }
    body {
      font-family: Inter, 'Microsoft YaHei UI', system-ui, sans-serif;
      background: var(--bg-app, #f7f8fa);
      color: var(--text-primary, #171a23);
      padding: 20px;
    }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-thumb { background: var(--border-strong, #d0d5dd); border-radius: 999px; }
    ::-webkit-scrollbar-track { background: var(--bg-app, #f7f8fa); }
    .wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .card {
      background: var(--bg-card, #fff);
      border: 1px solid var(--border-subtle, #e6e8ee);
      border-radius: 16px;
      padding: 18px;
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .muted { color: var(--text-muted, #8a94a6); font-size: 12px; }
    .btn {
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-card, #fff);
      color: var(--text-primary, #171a23);
      padding: 8px 14px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:hover { background: var(--bg-hover, #eef1f6); }
    .btn-primary { background: var(--accent, #4f46e5); color: #fff; border-color: var(--accent, #4f46e5); }
    .water-ring {
      width: 148px; height: 148px; border-radius: 999px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      margin: 12px auto;
      background: conic-gradient(var(--accent, #4f46e5) var(--pct, 0%), var(--bg-elevated, #f2f4f7) 0);
      position: relative;
    }
    .water-ring::before {
      content: ''; position: absolute; inset: 12px; border-radius: 999px;
      background: var(--bg-card, #fff);
    }
    .water-ring > * { position: relative; z-index: 1; }
    .habit-item {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border-radius: 12px; background: var(--bg-elevated, #f2f4f7);
      margin-bottom: 8px;
    }
    .check {
      width: 22px; height: 22px; border-radius: 7px; border: 1.5px solid var(--border-strong, #d0d5dd);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      background: var(--bg-card, #fff); color: #fff; font-size: 13px;
    }
    .check.done { background: var(--success, #10b981); border-color: var(--success, #10b981); }
    .week-bars { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; margin-top: 12px; }
    .bar-col { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .bar-track { width: 100%; height: 64px; background: var(--bg-elevated, #f2f4f7); border-radius: 8px; display: flex; align-items: flex-end; overflow: hidden; }
    .bar-fill { width: 100%; background: var(--accent, #4f46e5); border-radius: 8px; transition: height .25s ease; }
    input {
      flex: 1; padding: 8px 11px; border-radius: 10px;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7); color: var(--text-primary, #171a23);
      font-size: 13px; outline: none;
    }
    @media (max-width: 680px) { .grid { grid-template-columns: 1fr; } }
    html[data-desksill-mode="widget"],
    html[data-desksill-mode="widget"] body { background: var(--bg-card, #ffffff) !important; }
    html[data-desksill-mode="widget"] ::-webkit-scrollbar-track { background: transparent; }
    html[data-desksill-mode="widget"] body { padding: 0; }
    html[data-desksill-mode="widget"] .wrap { max-width: none; gap: 8px; }
    html[data-desksill-mode="widget"] .mh-header,
    html[data-desksill-mode="widget"] .mh-trend-card,
    html[data-desksill-mode="widget"] .mh-add-row,
    html[data-desksill-mode="widget"] .mh-habit-head,
    html[data-desksill-mode="widget"] .mh-water-title,
    html[data-desksill-mode="widget"] .mh-del-btn { display: none !important; }
    html[data-desksill-mode="widget"] .grid { grid-template-columns: 1fr; gap: 8px; }
    html[data-desksill-mode="widget"] .card { border: none; padding: 0; background: transparent; border-radius: 0; }
    html[data-desksill-mode="widget"] .mh-water-card {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 8px 12px !important; border-radius: 12px !important;
      background: var(--bg-elevated, #f2f4f7) !important; text-align: left !important;
    }
    html[data-desksill-mode="widget"] .water-ring {
      width: auto; height: auto; margin: 0; background: none; flex-direction: row; gap: 6px;
    }
    html[data-desksill-mode="widget"] .water-ring::before { display: none; }
    html[data-desksill-mode="widget"] #waterCount { font-size: 16px !important; color: var(--accent, #0284c7); }
    html[data-desksill-mode="widget"] .mh-water-card .btn { padding: 5px 10px; font-size: 12px; }
    html[data-desksill-mode="widget"] .habit-item { padding: 7px 10px; margin-bottom: 6px; border-radius: 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="mh-header">
      <h2 style="font-size:18px;font-weight:700;">💧 微习惯与喝水打卡</h2>
      <div class="muted">展示如何通过 DeskSill SDK 保存本地数据并跨模块写入「待办清单」</div>
    </div>

    <div class="grid">
      <div class="card mh-water-card" style="text-align:center;">
        <div class="mh-water-title" style="font-weight:600;font-size:14px;">今日饮水进度</div>
        <div class="water-ring" id="waterRing">
          <div style="font-size:28px;font-weight:700;" id="waterCount">0 / 8</div>
          <div class="muted">杯 (每杯 ~250ml)</div>
        </div>
        <div class="row" style="justify-content:center;">
          <button class="btn" id="btnMinusWater">-1 杯</button>
          <button class="btn btn-primary" id="btnAddWater">+1 杯水</button>
        </div>
      </div>

      <div class="card">
        <div class="row mh-habit-head" style="margin-bottom:10px;">
          <span style="font-weight:600;font-size:14px;">今日微习惯</span>
          <button class="btn" style="padding:5px 10px;font-size:12px;" id="btnPushTodos">同步未完成到待办</button>
        </div>
        <div id="habitList"></div>
        <div class="row mh-add-row" style="margin-top:10px;">
          <input id="inpHabit" placeholder="添加新微习惯（如：晚间拉伸 10 分钟）" />
          <button class="btn btn-primary" id="btnAddHabit">添加</button>
        </div>
      </div>
    </div>

    <div class="card mh-trend-card">
      <div class="row">
        <span style="font-weight:600;font-size:14px;">近 7 天喝水趋势</span>
        <span class="muted">每日目标 8 杯</span>
      </div>
      <div class="week-bars" id="weekBars"></div>
    </div>
  </div>

  <script>
    const TARGET = 8;
    const todayKey = () => {
      const d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };
    const DEFAULT_STATE = {
      waterByDate: {},
      habits: [
        { id: 'h1', title: '晨起喝一杯温水', doneDates: [] },
        { id: 'h2', title: '阅读 20 分钟', doneDates: [] },
        { id: 'h3', title: '远离手机专注 1 小时', doneDates: [] },
      ]
    };
    let state = DEFAULT_STATE;

    async function load() {
      const saved = await window.DeskSill.storage.get('state', null);
      state = saved && typeof saved === 'object' ? { ...DEFAULT_STATE, ...saved } : DEFAULT_STATE;
      render();
    }
    async function save() {
      await window.DeskSill.storage.set('state', state);
      render();
    }
    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
    }

    function render() {
      const tk = todayKey();
      const count = state.waterByDate[tk] || 0;
      const pct = Math.min(100, Math.round((count / TARGET) * 100));
      document.getElementById('waterRing').style.setProperty('--pct', pct + '%');
      document.getElementById('waterCount').textContent = count + ' / ' + TARGET;

      const listEl = document.getElementById('habitList');
      listEl.innerHTML = state.habits.map(h => {
        const done = (h.doneDates || []).includes(tk);
        return '<div class="habit-item"><div style="display:flex;align-items:center;gap:10px;min-width:0;"><button class="check ' + (done ? 'done' : '') + '" data-toggle="' + escapeHtml(h.id) + '">' + (done ? '✓' : '') + '</button><span style="font-size:13px;' + (done ? 'text-decoration:line-through;opacity:.55;' : '') + '">' + escapeHtml(h.title) + '</span></div><button class="btn mh-del-btn" style="padding:3px 8px;font-size:11px;opacity:.7;" data-del="' + escapeHtml(h.id) + '">删</button></div>';
      }).join('');

      listEl.querySelectorAll('[data-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-toggle');
          state.habits = state.habits.map(h => {
            if (h.id !== id) return h;
            const set = new Set(h.doneDates || []);
            if (set.has(tk)) set.delete(tk); else set.add(tk);
            return { ...h, doneDates: Array.from(set) };
          });
          save();
        });
      });
      listEl.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del');
          state.habits = state.habits.filter(h => h.id !== id);
          save();
        });
      });

      const bars = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const label = (d.getMonth() + 1) + '/' + d.getDate();
        const val = state.waterByDate[key] || 0;
        const hPct = Math.min(100, Math.round((val / TARGET) * 100));
        bars.push('<div class="bar-col"><div class="bar-track"><div class="bar-fill" style="height:' + hPct + '%;"></div></div><div class="muted">' + label + '</div></div>');
      }
      document.getElementById('weekBars').innerHTML = bars.join('');
    }

    document.getElementById('btnAddWater').addEventListener('click', () => {
      const tk = todayKey();
      const next = (state.waterByDate[tk] || 0) + 1;
      state.waterByDate[tk] = next;
      if (next === TARGET) window.DeskSill.toast('🎉 今日 8 杯饮水目标达成！', 'success');
      save();
    });
    document.getElementById('btnMinusWater').addEventListener('click', () => {
      const tk = todayKey();
      state.waterByDate[tk] = Math.max(0, (state.waterByDate[tk] || 0) - 1);
      save();
    });
    document.getElementById('btnAddHabit').addEventListener('click', () => {
      const inp = document.getElementById('inpHabit');
      const title = inp.value.trim();
      if (!title) return;
      state.habits.push({ id: 'h_' + Date.now(), title, doneDates: [] });
      inp.value = '';
      save();
    });
    document.getElementById('btnPushTodos').addEventListener('click', async () => {
      const tk = todayKey();
      const undone = state.habits.filter(h => !(h.doneDates || []).includes(tk));
      if (!undone.length) {
        window.DeskSill.toast('今天的微习惯都已完成啦！', 'success');
        return;
      }
      try {
        for (const h of undone) {
          await window.DeskSill.todos.create({
            title: '微习惯：' + h.title,
            category: '健康',
            priority: 'low',
            due_date: tk
          });
        }
        window.DeskSill.toast('已将 ' + undone.length + ' 项微习惯添加到工作台待办', 'success');
      } catch (err) {
        window.DeskSill.toast('同步失败：' + (err.message || err), 'error');
      }
    });

    load();
  </script>
</body>
</html>`;

export const BUILTIN_EXAMPLE_PLUGINS: PluginBundlePayload[] = [
  {
    manifest: {
      id: 'ebbinghaus-flashcards',
      name: '艾宾浩斯闪卡',
      version: '1.1.1',
      description: '基于遗忘曲线自动排期的本地记忆卡片插件，零网络依赖',
      author: 'DeskSill Official',
      icon: '🃏',
      entry: 'index.html',
      widget: { defaultSpan: 6, defaultRows: 1 },
      permissions: ['storage', 'toast', 'theme', 'navigate'],
    } satisfies PluginManifest,
    files: {
      'index.html': FLASHCARDS_HTML,
    },
  },
  {
    manifest: {
      id: 'daily-micro-habits',
      name: '微习惯与喝水',
      version: '1.1.1',
      description: '今日饮水圆环、微习惯打卡与一键同步未完成项到工作台待办',
      author: 'DeskSill Official',
      icon: '💧',
      entry: 'index.html',
      widget: { defaultSpan: 6, defaultRows: 1 },
      permissions: ['storage', 'toast', 'theme', 'todos:write'],
    } satisfies PluginManifest,
    files: {
      'index.html': MICRO_HABITS_HTML,
    },
  },
];

export function writePluginBundleToDisk(workspacePath: string, bundle: PluginBundlePayload): string {
  const pluginDir = path.join(workspacePath, 'plugins', bundle.manifest.id);
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(
    path.join(pluginDir, 'manifest.json'),
    JSON.stringify(bundle.manifest, null, 2),
    'utf-8'
  );
  for (const [relPath, content] of Object.entries(bundle.files)) {
    const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..')) continue;
    const target = path.join(pluginDir, cleanRel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf-8');
  }
  return pluginDir;
}

export function seedExamplePluginsIfNeeded(workspacePath: string): void {
  const pluginsRoot = path.join(workspacePath, 'plugins');
  fs.mkdirSync(pluginsRoot, { recursive: true });
  const marker = path.join(pluginsRoot, '.examples-seeded');
  const firstRun = !fs.existsSync(marker);

  for (const example of BUILTIN_EXAMPLE_PLUGINS) {
    const targetDir = path.join(pluginsRoot, example.manifest.id);
    if (firstRun && !fs.existsSync(targetDir)) {
      writePluginBundleToDisk(workspacePath, example);
      continue;
    }
    // Seamlessly upgrade unmodified official v1.0.0 examples to v1.1.0 (adds widget mode; keeps KV data)
    const manifestPath = path.join(targetDir, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Partial<PluginManifest>;
        const isOfficialAuthor =
          existing.author === 'DeskSill Official' || existing.author === 'StudyDesk Official';
        const isUpgradeableVersion =
          !existing.version || existing.version === '1.0.0' || existing.version === '1.1.0';
        if (isOfficialAuthor && isUpgradeableVersion) {
          writePluginBundleToDisk(workspacePath, example);
        }
      } catch {
        // leave user-modified files untouched
      }
    }
  }

  if (firstRun) {
    fs.writeFileSync(marker, new Date().toISOString(), 'utf-8');
  }
}
