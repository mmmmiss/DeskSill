export const MICRO_HABITS_HTML = String.raw`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>每日喝水与微习惯</title>
  <style>
    [hidden] { display: none !important; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      min-height: 100%;
      background: var(--bg-app, #f7f8fa);
      color: var(--text-primary, #171a23);
      color-scheme: inherit;
    }
    body {
      font-family: Inter, 'PingFang SC', 'Microsoft YaHei UI', system-ui, sans-serif;
      background: var(--bg-app, #f7f8fa);
      color: var(--text-primary, #171a23);
      padding: 20px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-thumb { background: var(--border-strong, #d0d5dd); border-radius: 999px; }
    ::-webkit-scrollbar-track { background: var(--bg-app, #f7f8fa); }

    .wrap { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .card {
      background: var(--bg-card, #ffffff);
      border: 1px solid var(--border-subtle, #e6e8ee);
      border-radius: 16px;
      padding: 16px 18px;
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .row-tight { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .muted { color: var(--text-muted, #8a94a6); font-size: 12px; }
    .grid { display: grid; grid-template-columns: minmax(290px, 0.92fr) minmax(0, 1.35fr); gap: 14px; align-items: start; }

    .mh-title-row { display: flex; align-items: center; gap: 10px; }
    .mh-logo {
      width: 38px; height: 38px; border-radius: 12px;
      display: grid; place-items: center; font-size: 19px;
      background: var(--accent-soft, #f0f9ff);
      border: 1px solid var(--border-subtle, #e6e8ee);
      flex: none;
    }
    .mh-title { font-size: 18px; font-weight: 750; letter-spacing: -0.01em; }

    .seg {
      display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px;
      background: var(--bg-elevated, #f2f4f7); border: 1px solid var(--border-subtle, #e6e8ee);
    }
    .seg-btn {
      border: 0; background: transparent; color: var(--text-secondary, #4b5563);
      padding: 4px 10px; border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .seg-btn.active { background: var(--bg-card, #ffffff); color: var(--text-primary, #171a23); box-shadow: 0 1px 2px rgba(0,0,0,.08); }

    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-card, #ffffff);
      color: var(--text-primary, #171a23);
      padding: 7px 12px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: transform .14s ease, border-color .14s ease, box-shadow .14s ease, opacity .14s ease;
    }
    .btn:hover { border-color: var(--border-strong, #d0d5dd); opacity: .94; }
    .btn:active { transform: scale(.97); }
    .btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
    .btn-sm { padding: 4px 9px; font-size: 11.5px; border-radius: 8px; }
    .btn-xs { padding: 2px 7px; font-size: 11px; border-radius: 7px; }
    .btn-primary {
      background: var(--accent, #0284c7); color: #ffffff; border-color: var(--accent, #0284c7);
    }
    html.dark .btn-primary { color: #0f172a; }
    .btn-soft {
      background: var(--accent-soft, #f0f9ff); color: var(--accent, #0284c7); border-color: transparent;
    }
    .btn-soft:hover { border-color: var(--accent, #0284c7); }
    .btn-danger { color: #ef4444; border-color: rgba(239,68,68,.3); background: rgba(239,68,68,.08); }
    html.dark .btn-danger { color: #f87171; }

    input {
      width: 100%;
      padding: 8px 11px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7);
      color: var(--text-primary, #171a23);
      font-size: 13px;
      outline: none;
      font-family: inherit;
    }
    input:focus { border-color: var(--accent, #0284c7); box-shadow: 0 0 0 3px var(--accent-soft, rgba(2,132,199,.15)); }

    /* Water card */
    .water-card { text-align: center; display: flex; flex-direction: column; gap: 12px; }
    .goal-pill {
      display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
      padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
      background: var(--bg-elevated, #f2f4f7); color: var(--text-secondary, #4b5563);
      border: 1px solid var(--border-subtle, #e6e8ee);
    }
    .goal-pill:hover { border-color: var(--accent, #0284c7); color: var(--accent, #0284c7); }
    .water-ring {
      width: 152px; height: 152px; border-radius: 999px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      margin: 2px auto;
      background: conic-gradient(var(--accent, #0284c7) var(--pct, 0%), var(--bg-elevated, #f2f4f7) 0);
      position: relative;
    }
    .water-ring::before {
      content: ''; position: absolute; inset: 12px; border-radius: 999px;
      background: var(--bg-card, #ffffff);
    }
    .water-ring > * { position: relative; z-index: 1; }
    .water-ml { font-size: 26px; font-weight: 750; font-variant-numeric: tabular-nums; line-height: 1.15; }
    .water-pct { font-size: 12px; font-weight: 700; color: var(--accent, #0284c7); margin-top: 2px; }
    .water-btns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
    .water-logs {
      display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center;
      padding-top: 8px; border-top: 1px dashed var(--border-subtle, #e6e8ee);
      min-height: 36px; max-height: 76px; overflow-y: auto;
    }
    .log-chip {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 2px 8px; border-radius: 999px; font-size: 11px;
      background: var(--bg-elevated, #f2f4f7); color: var(--text-secondary, #4b5563);
    }
    .log-chip button {
      border: 0; background: transparent; color: var(--text-muted, #8a94a6);
      cursor: pointer; font-size: 12px; line-height: 1; padding: 0 1px;
    }
    .log-chip button:hover { color: var(--danger, #ef4444); }

    /* Habits list */
    .habit-list { display: flex; flex-direction: column; gap: 8px; max-height: 360px; overflow-y: auto; padding-right: 2px; }
    .habit-item {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border-radius: 12px;
      background: var(--bg-elevated, #f2f4f7);
      border: 1px solid transparent;
      transition: transform .14s ease, border-color .14s ease, opacity .14s ease;
    }
    .habit-item:hover { border-color: var(--border-strong, #d0d5dd); }
    .habit-left { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }
    .check {
      width: 22px; height: 22px; flex: none; border-radius: 7px;
      border: 1.5px solid var(--border-strong, #d0d5dd);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      background: var(--bg-card, #ffffff); color: #ffffff; font-size: 13px; font-weight: 700;
      transition: transform .12s ease, border-color .12s ease;
    }
    .check.done { background: var(--success, #10b981); border-color: var(--success, #10b981); }
    html.dark .check.done { color: #0f172a; }
    .habit-info { min-width: 0; flex: 1; }
    .habit-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .habit-title { font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .habit-title.done { text-decoration: line-through; opacity: .56; }
    .habit-sub { display: flex; align-items: center; gap: 8px; margin-top: 3px; font-size: 11px; color: var(--text-muted, #8a94a6); }
    html.dark .habit-sub { color: var(--text-secondary, #b0b7c7); }
    .streak-badge { color: #d97706; font-weight: 700; }
    html.dark .streak-badge { color: #fbbf24; }
    .freq-badge {
      padding: 0 5px; border-radius: 5px; font-size: 10px;
      background: var(--bg-card, #ffffff); border: 1px solid var(--border-subtle, #e6e8ee);
    }
    html.dark .freq-badge { border-color: var(--border-strong, #373f54); color: var(--text-secondary, #b0b7c7); }
    .mini-dots { display: inline-flex; align-items: center; gap: 3px; }
    .mini-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--border-strong, #d0d5dd); opacity: .55; }
    .mini-dot.on { background: var(--success, #10b981); opacity: 1; }
    .habit-actions { display: flex; align-items: center; gap: 3px; opacity: 0.86; flex: none; }
    .habit-item:hover .habit-actions { opacity: 1; }

    /* Trend chart */
    .trend-wrap { position: relative; margin-top: 14px; }
    .trend-plot { position: relative; height: 84px; }
    .goal-line {
      position: absolute; left: 0; right: 0; border-top: 1.5px dashed var(--accent, #0284c7);
      opacity: .72; pointer-events: none; z-index: 2;
    }
    .goal-line span {
      position: absolute; right: 0; top: -18px; font-size: 10px; color: var(--accent, #0284c7);
      font-weight: 700; background: var(--bg-card, #ffffff); padding: 0 5px; border-radius: 4px;
    }
    .bars { display: grid; gap: 6px; height: 100%; }
    .bars-7 { grid-template-columns: repeat(7, minmax(0, 1fr)); }
    .bars-30 { grid-template-columns: repeat(30, minmax(0, 1fr)); gap: 3px; }
    .bar-col { display: flex; flex-direction: column; align-items: center; height: 100%; }
    .bar-track { width: 100%; height: 100%; background: var(--bg-elevated, #f2f4f7); border-radius: 6px; display: flex; align-items: flex-end; overflow: hidden; }
    .bar-fill { width: 100%; background: var(--accent, #0284c7); border-radius: 6px; opacity: .82; }
    .bar-fill.met { background: var(--success, #10b981); opacity: 1; }
    .bar-labels { display: grid; gap: 6px; margin-top: 5px; }
    .bar-labels-7 { grid-template-columns: repeat(7, minmax(0, 1fr)); }
    .bar-labels-30 { display: none; }
    .bar-lbl { font-size: 10.5px; color: var(--text-muted, #8a94a6); text-align: center; white-space: nowrap; }

    /* 14-day matrix */
    .matrix { overflow-x: auto; margin-top: 10px; }
    .matrix-table { width: 100%; border-collapse: separate; border-spacing: 3px; font-size: 11.5px; }
    .matrix-table th { font-weight: 500; color: var(--text-muted, #8a94a6); font-size: 10px; text-align: center; padding-bottom: 4px; }
    .matrix-table th.today-col { color: var(--accent, #0284c7); font-weight: 700; }
    .matrix-name { max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 8px; font-weight: 600; color: var(--text-secondary, #4b5563); }
    .m-cell { width: 18px; height: 18px; border-radius: 5px; background: var(--bg-elevated, #f2f4f7); display: block; margin: 0 auto; cursor: pointer; border: 1px solid transparent; }
    .m-cell.on { background: var(--accent, #0284c7); }
    .m-cell.today-cell { border-color: var(--accent, #0284c7); }

    /* Modal */
    .modal-mask {
      position: fixed; inset: 0; z-index: 100;
      background: rgba(10, 14, 24, .52);
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .modal-mask[hidden] { display: none; }
    .modal {
      width: min(480px, 100%); max-height: 90vh; overflow-y: auto;
      background: var(--bg-card, #ffffff);
      border: 1px solid var(--border-strong, #d0d5dd);
      border-radius: 18px; padding: 20px;
      box-shadow: 0 24px 60px -18px rgba(0,0,0,.45);
      display: flex; flex-direction: column; gap: 12px;
    }
    .field { display: flex; flex-direction: column; gap: 5px; }
    .field label { font-size: 12.5px; font-weight: 650; color: var(--text-secondary, #4b5563); }
    .emoji-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
    .emoji-opt {
      height: 36px; border-radius: 9px; font-size: 17px; cursor: pointer;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7);
    }
    .emoji-opt.active { border-color: var(--accent, #0284c7); background: var(--accent-soft, #f0f9ff); }
    .tpl-pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .tpl-pill {
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7); color: var(--text-secondary, #4b5563);
      border-radius: 999px; padding: 3px 10px; font-size: 11.5px; cursor: pointer;
    }
    .tpl-pill:hover { border-color: var(--accent, #0284c7); color: var(--accent, #0284c7); }

    .undo-bar {
      position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 120;
      display: flex; align-items: center; gap: 12px;
      padding: 9px 14px; border-radius: 12px;
      background: var(--text-primary, #171a23); color: var(--bg-card, #ffffff);
      font-size: 12.5px; font-weight: 600;
      box-shadow: 0 12px 28px -8px rgba(0,0,0,.4);
    }
    .undo-bar[hidden] { display: none; }
    .undo-btn {
      border: 0; border-radius: 7px; padding: 4px 10px; font-size: 12px; font-weight: 700;
      background: var(--accent, #0284c7); color: #ffffff; cursor: pointer;
    }
    html.dark .undo-btn { color: #0f172a; }

    /* Widget-only elements hidden in full mode */
    .mh-w-wrap { display: none; }

    @media (max-width: 740px) {
      body { padding: 14px; }
      .grid { grid-template-columns: 1fr; }
    }

    /* Widget mode hardening for DeskSill v1.3.0+ */
    html[data-desksill-mode="widget"],
    html[data-desksill-mode="widget"] body {
      height: 100%;
      margin: 0;
      overflow-x: hidden;
      background: var(--bg-card, #ffffff) !important;
    }
    html[data-desksill-mode="widget"] ::-webkit-scrollbar-track { background: transparent; }
    html[data-desksill-mode="widget"] body { padding: 0; }
    html[data-desksill-mode="widget"] .wrap { display: none !important; }
    html[data-desksill-mode="widget"] .mh-w-wrap {
      display: flex; flex-direction: column; gap: 8px;
      height: 100vh; width: 100%; padding: 8px 10px; box-sizing: border-box; overflow: hidden;
    }
    .w-water-bar {
      display: flex; align-items: center; gap: 9px; flex: none;
      padding: 8px 10px; border-radius: 11px;
      background: var(--bg-elevated, #f2f4f7);
    }
    .w-water-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .w-water-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; }
    .w-water-track { height: 6px; border-radius: 999px; background: var(--bg-card, #ffffff); overflow: hidden; }
    .w-water-fill { height: 100%; border-radius: 999px; background: var(--accent, #0284c7); }
    .w-water-fill.met { background: var(--success, #10b981); }
    .w-habit-grid {
      flex: 1; min-height: 0;
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
      align-content: center; overflow: hidden;
    }
    .w-pill {
      display: flex; align-items: center; gap: 6px; min-width: 0;
      padding: 7px 9px; border-radius: 10px; cursor: pointer;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-card, #ffffff); color: var(--text-primary, #171a23);
      font-size: 12px; font-weight: 600; text-align: left;
    }
    .w-pill.done { border-color: var(--success, #10b981); background: rgba(16,185,129,.09); }
    html.dark .w-pill.done { background: rgba(52,211,153,.14); }
    .w-pill-lbl { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .w-pill.done .w-pill-lbl { text-decoration: line-through; opacity: .68; }
    .w-more-pill {
      display: flex; align-items: center; justify-content: center;
      padding: 7px 9px; border-radius: 10px; font-size: 11.5px; font-weight: 650;
      background: var(--bg-elevated, #f2f4f7); color: var(--text-muted, #8a94a6);
      border: 1px dashed var(--border-strong, #d0d5dd);
    }
    .w-meta-row {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 11px; color: var(--text-muted, #8a94a6); flex: none;
    }
    .w-2row-list { display: none; flex: 1; min-height: 0; overflow-y: auto; flex-direction: column; gap: 6px; }
    .w-quick-row { display: none; gap: 6px; flex: none; }

    @media (min-height: 260px) {
      html[data-desksill-mode="widget"] .mh-w-wrap { gap: 10px; padding: 10px 12px; }
      html[data-desksill-mode="widget"] #wBtnAdd250 { display: none; }
      html[data-desksill-mode="widget"] .w-habit-grid { display: none; }
      html[data-desksill-mode="widget"] .w-2row-list { display: flex; }
      html[data-desksill-mode="widget"] .w-quick-row { display: grid; grid-template-columns: repeat(3, 1fr); }
    }
  </style>
</head>
<body>
  <!-- Full-page view -->
  <div class="wrap">
    <div class="row">
      <div class="mh-title-row">
        <div class="mh-logo">💧</div>
        <div>
          <div class="mh-title">每日喝水与微习惯</div>
        </div>
      </div>
      <div class="row-tight">
        <div class="seg" id="dateSwitch">
          <button class="seg-btn active" data-day="0" type="button">今天</button>
          <button class="seg-btn" data-day="-1" type="button">补签昨天</button>
        </div>
        <button class="btn btn-sm" id="btnExportJson" type="button">导出备份</button>
        <button class="btn btn-sm" id="btnImportJson" type="button">导入备份</button>
        <input id="inpBackupFile" type="file" accept="application/json,.json" hidden />
      </div>
    </div>

    <div class="grid">
      <!-- Water tracker -->
      <div class="card water-card">
        <div class="row">
          <span style="font-weight:700;font-size:14px;" id="waterCardTitle">今日饮水</span>
          <button class="goal-pill" id="btnOpenGoal" type="button">目标 <span id="goalText">2000</span> ml</button>
        </div>
        <div class="water-ring" id="waterRing">
          <div class="water-ml" id="waterMl">0</div>
          <div class="muted">/ <span id="waterGoalSub">2000</span> ml</div>
          <div class="water-pct" id="waterPct">0%</div>
        </div>
        <div class="water-btns">
          <button class="btn btn-sm" data-ml="150" type="button">+150ml</button>
          <button class="btn btn-sm btn-primary" data-ml="250" type="button">+250ml</button>
          <button class="btn btn-sm" data-ml="500" type="button">+500ml</button>
        </div>
        <div class="row" style="justify-content:center;gap:8px;">
          <button class="btn btn-xs" id="btnUndoWater" type="button">撤回上次</button>
          <span class="muted" id="waterCupHint">约 0 杯</span>
        </div>
        <div class="water-logs" id="waterLogs"></div>
      </div>

      <!-- Habits manager -->
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="row">
          <div class="row-tight">
            <span style="font-weight:700;font-size:14px;" id="habitCardTitle">今日微习惯</span>
            <span class="muted" id="habitProgress">0 / 0</span>
          </div>
          <div class="row-tight">
            <div class="seg" id="habitTab">
              <button class="seg-btn active" data-tab="active" type="button">进行中</button>
              <button class="seg-btn" data-tab="archived" type="button">已归档</button>
            </div>
            <button class="btn btn-sm" id="btnSyncTodos" type="button">同步到待办</button>
            <button class="btn btn-sm btn-primary" id="btnOpenAdd" type="button">+ 新习惯</button>
          </div>
        </div>
        <div class="habit-list" id="habitList"></div>
      </div>
    </div>

    <!-- Water trend -->
    <div class="card">
      <div class="row">
        <div class="row-tight">
          <span style="font-weight:700;font-size:14px;">饮水趋势</span>
          <span class="muted" id="trendSummary"></span>
        </div>
        <div class="seg" id="trendToggle">
          <button class="seg-btn active" data-range="7" type="button">近 7 天</button>
          <button class="seg-btn" data-range="30" type="button">近 30 天</button>
        </div>
      </div>
      <div class="trend-wrap">
        <div class="trend-plot">
          <div class="goal-line" id="goalLine"><span id="goalLineLbl">目标</span></div>
          <div class="bars bars-7" id="trendBars"></div>
        </div>
        <div class="bar-labels bar-labels-7" id="trendLabels"></div>
      </div>
    </div>

    <!-- 14-day matrix -->
    <div class="card">
      <div class="row">
        <span style="font-weight:700;font-size:14px;">近 14 天打卡轨迹</span>
        <span class="muted" id="matrixRate">完成率 0%</span>
      </div>
      <div class="matrix" id="matrixWrap"></div>
    </div>
  </div>

  <!-- Widget view (1-row & 2-row responsive) -->
  <div class="mh-w-wrap">
    <div class="w-water-bar">
      <div class="w-water-info">
        <div class="w-water-top">
          <span id="wWaterText">💧 0 / 2000 ml</span>
          <span class="muted" id="wHabitStat">0/0</span>
        </div>
        <div class="w-water-track"><div class="w-water-fill" id="wWaterFill" style="width:0%"></div></div>
      </div>
      <button class="btn btn-sm btn-primary" id="wBtnAdd250" type="button">+250ml</button>
    </div>
    <div class="w-quick-row">
      <button class="btn btn-xs" data-wml="150" type="button">+150ml</button>
      <button class="btn btn-xs btn-soft" data-wml="250" type="button">+250ml</button>
      <button class="btn btn-xs" data-wml="500" type="button">+500ml</button>
    </div>
    <div class="w-habit-grid" id="wHabitGrid"></div>
    <div class="w-2row-list" id="w2RowList"></div>
  </div>

  <!-- Add / Edit Habit Modal -->
  <div class="modal-mask" id="modalHabit" hidden>
    <div class="modal" role="dialog" aria-modal="true">
      <div class="row">
        <h3 style="font-size:16px;font-weight:700;" id="modalHabitTitle">添加微习惯</h3>
        <button class="btn btn-sm" data-close="modalHabit" type="button">关闭</button>
      </div>
      <div class="field" id="tplField">
        <label>常用微习惯</label>
        <div class="tpl-pills" id="tplPills"></div>
      </div>
      <div class="field">
        <label>图标</label>
        <div class="emoji-grid" id="emojiGrid"></div>
      </div>
      <div class="field">
        <label for="inpHabitTitle">习惯名称</label>
        <input id="inpHabitTitle" maxlength="32" placeholder="如：饭后散步 15 分钟" />
      </div>
      <div class="field">
        <label>频次</label>
        <div class="seg" id="freqSeg" style="width:100%;">
          <button type="button" class="seg-btn active" data-freq="daily" style="flex:1;">每日</button>
          <button type="button" class="seg-btn" data-freq="weekday" style="flex:1;">工作日</button>
        </div>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button class="btn" data-close="modalHabit" type="button">取消</button>
        <button class="btn btn-primary" id="btnSaveHabit" type="button">保存</button>
      </div>
    </div>
  </div>

  <!-- Water Goal Modal -->
  <div class="modal-mask" id="modalGoal" hidden>
    <div class="modal" role="dialog" aria-modal="true">
      <div class="row">
        <h3 style="font-size:16px;font-weight:700;">设置每日饮水目标</h3>
        <button class="btn btn-sm" data-close="modalGoal" type="button">关闭</button>
      </div>
      <div class="row-tight">
        <button class="btn btn-sm" data-goal="1500" type="button">1500 ml</button>
        <button class="btn btn-sm" data-goal="2000" type="button">2000 ml</button>
        <button class="btn btn-sm" data-goal="2500" type="button">2500 ml</button>
        <button class="btn btn-sm" data-goal="3000" type="button">3000 ml</button>
      </div>
      <div class="field">
        <label for="inpGoalMl">自定义目标 ml</label>
        <input id="inpGoalMl" type="number" min="500" max="6000" step="100" />
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button class="btn" data-close="modalGoal" type="button">取消</button>
        <button class="btn btn-primary" id="btnSaveGoal" type="button">保存目标</button>
      </div>
    </div>
  </div>

  <div class="undo-bar" id="undoBar" hidden>
    <span id="undoText">已删除习惯</span>
    <button class="undo-btn" id="btnUndo" type="button">撤销</button>
  </div>

  <script>
    (function () {
      var EMOJIS = ['💧', '👀', '🧘', '📖', '🔤', '📵', '🚶', '✍️', '🎧', '🍎', '🛏️', '💪'];
      var TEMPLATES = [
        { icon: '👀', title: '护眼远眺 20 秒', freq: 'daily' },
        { icon: '🧘', title: '起身拉伸 5 分钟', freq: 'weekday' },
        { icon: '📖', title: '专注阅读 20 分钟', freq: 'daily' },
        { icon: '🔤', title: '背单词 30 个', freq: 'daily' },
        { icon: '📵', title: '睡前不刷手机', freq: 'daily' },
        { icon: '🚶', title: '饭后散步 15 分钟', freq: 'daily' }
      ];

      var DEFAULT_STATE = {
        schemaVersion: 2,
        waterGoalMl: 2000,
        waterByDate: {},
        waterMlByDate: {},
        waterLogsByDate: {},
        syncedTodosByDate: {},
        habits: [
          { id: 'h1', icon: '💧', title: '晨起喝一杯温水', freq: 'daily', archived: false, doneDates: [] },
          { id: 'h2', icon: '📖', title: '阅读 20 分钟', freq: 'daily', archived: false, doneDates: [] },
          { id: 'h3', icon: '📵', title: '远离手机专注 1 小时', freq: 'daily', archived: false, doneDates: [] }
        ]
      };

      var state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      var dayOffset = 0;
      var habitTab = 'active';
      var trendRange = 7;
      var editingHabitId = null;
      var pickedEmoji = '💧';
      var undoFn = null;
      var undoTimer = null;

      function uid(prefix) {
        return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      }
      function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
      }
      function dateKey(offsetDays) {
        var d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + (offsetDays || 0));
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      }
      function isWeekendKey(key) {
        var p = key.split('-');
        var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
        var day = d.getDay();
        return day === 0 || day === 6;
      }
      function nowHm() {
        var d = new Date();
        return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      }
      function guessIcon(title) {
        var t = String(title || '');
        if (/水|饮/.test(t)) return '💧';
        if (/读|书/.test(t)) return '📖';
        if (/单词|英语/.test(t)) return '🔤';
        if (/手机|专注/.test(t)) return '📵';
        if (/拉伸|运动|跑|锻炼/.test(t)) return '🧘';
        if (/走|散步/.test(t)) return '🚶';
        if (/眼|远眺/.test(t)) return '👀';
        if (/睡|早休/.test(t)) return '🛏️';
        if (/写|复盘|日记/.test(t)) return '✍️';
        return '✨';
      }
      function isPlainObj(v) {
        return Boolean(v && typeof v === 'object' && !Array.isArray(v));
      }
      function migrateState(raw) {
        var base = JSON.parse(JSON.stringify(DEFAULT_STATE));
        if (!isPlainObj(raw)) return base;
        var s = Object.assign({}, base);
        s.waterGoalMl = Math.max(500, Math.min(6000, Number(raw.waterGoalMl) || 2000));
        s.waterByDate = {};
        if (isPlainObj(raw.waterByDate)) {
          Object.keys(raw.waterByDate).forEach(function (k) {
            var v = Number(raw.waterByDate[k]);
            if (Number.isFinite(v) && v >= 0) s.waterByDate[k] = v;
          });
        }
        s.waterMlByDate = {};
        if (isPlainObj(raw.waterMlByDate)) {
          Object.keys(raw.waterMlByDate).forEach(function (k) {
            var v = Number(raw.waterMlByDate[k]);
            if (Number.isFinite(v) && v >= 0) s.waterMlByDate[k] = Math.round(v);
          });
        }
        s.waterLogsByDate = {};
        if (isPlainObj(raw.waterLogsByDate)) {
          Object.keys(raw.waterLogsByDate).forEach(function (k) {
            var arr = raw.waterLogsByDate[k];
            if (!Array.isArray(arr)) return;
            var cleaned = arr
              .filter(function (entry) { return isPlainObj(entry); })
              .map(function (entry) {
                var mlVal = Number(entry.ml);
                if (!Number.isFinite(mlVal) || mlVal <= 0) return null;
                return {
                  id: String(entry.id || uid('wl')),
                  ml: Math.round(mlVal),
                  time: String(entry.time || '00:00').slice(0, 16)
                };
              })
              .filter(Boolean);
            if (cleaned.length > 0) s.waterLogsByDate[k] = cleaned;
          });
        }
        s.syncedTodosByDate = {};
        if (isPlainObj(raw.syncedTodosByDate)) {
          Object.keys(raw.syncedTodosByDate).forEach(function (k) {
            var arr = raw.syncedTodosByDate[k];
            if (!Array.isArray(arr)) return;
            s.syncedTodosByDate[k] = Array.from(new Set(arr.filter(function (x) { return typeof x === 'string' && x; })));
          });
        }
        // Migrate v1 cup counts -> ml seamlessly
        Object.keys(s.waterByDate).forEach(function (k) {
          if (s.waterMlByDate[k] == null) {
            s.waterMlByDate[k] = Math.max(0, Math.round((Number(s.waterByDate[k]) || 0) * 250));
          }
        });
        if (Array.isArray(raw.habits)) {
          s.habits = raw.habits
            .filter(function (h) { return isPlainObj(h); })
            .map(function (h) {
              var dates = Array.isArray(h.doneDates)
                ? Array.from(new Set(h.doneDates.filter(function (d) { return typeof d === 'string' && d; })))
                : [];
              return {
                id: String(h.id || uid('h')),
                icon: typeof h.icon === 'string' && h.icon.trim() ? h.icon.trim().slice(0, 8) : guessIcon(h.title),
                title: String(h.title || '').trim(),
                freq: h.freq === 'weekday' ? 'weekday' : 'daily',
                archived: !!h.archived,
                doneDates: dates
              };
            })
            .filter(function (h) { return h.title; });
        }
        s.schemaVersion = 2;
        return s;
      }
      function toast(msg, kind) {
        if (window.DeskSill && window.DeskSill.toast) {
          window.DeskSill.toast(msg, kind || 'info').catch(function () {});
        }
      }
      function getWaterMl(k) {
        return Math.max(0, Number(state.waterMlByDate[k]) || 0);
      }
      function setWaterMl(k, ml) {
        var clamped = Math.max(0, Math.round(ml));
        state.waterMlByDate[k] = clamped;
        state.waterByDate[k] = Math.round((clamped / 250) * 10) / 10;
      }
      function calcStreak(habit) {
        var doneSet = {};
        (habit.doneDates || []).forEach(function (d) { doneSet[d] = true; });
        var offset = doneSet[dateKey(0)] ? 0 : -1;
        var streak = 0;
        for (var i = 0; i < 365; i++) {
          var k = dateKey(offset - i);
          if (doneSet[k]) { streak += 1; continue; }
          if (habit.freq === 'weekday' && isWeekendKey(k)) continue;
          break;
        }
        return streak;
      }
      function activeHabits() {
        return state.habits.filter(function (h) { return !h.archived; });
      }

      async function load() {
        var saved = await window.DeskSill.storage.get('state', null);
        state = migrateState(saved);
        if (!saved || saved.schemaVersion !== 2) {
          await window.DeskSill.storage.set('state', state);
        }
        render();
      }
      async function save() {
        await window.DeskSill.storage.set('state', state);
      }

      function addWater(ml, targetKey) {
        var k = targetKey || dateKey(dayOffset);
        var before = getWaterMl(k);
        var after = before + ml;
        setWaterMl(k, after);
        if (!Array.isArray(state.waterLogsByDate[k])) state.waterLogsByDate[k] = [];
        state.waterLogsByDate[k].push({ id: uid('wl'), ml: ml, time: nowHm() });
        if (before < state.waterGoalMl && after >= state.waterGoalMl) {
          toast('🎉 太棒了！饮水目标 ' + state.waterGoalMl + ' ml 已达成', 'success');
        }
        save();
        render();
      }
      function undoWater(targetKey) {
        var k = targetKey || dateKey(dayOffset);
        var logs = state.waterLogsByDate[k];
        if (Array.isArray(logs) && logs.length > 0) {
          var last = logs.pop();
          setWaterMl(k, getWaterMl(k) - (Number(last.ml) || 0));
          toast('已撤回 ' + last.ml + ' ml', 'info');
        } else if (getWaterMl(k) > 0) {
          setWaterMl(k, Math.max(0, getWaterMl(k) - 250));
          toast('已减少 250 ml', 'info');
        }
        save();
        render();
      }
      function toggleHabitDate(id, k) {
        state.habits = state.habits.map(function (h) {
          if (h.id !== id) return h;
          var set = new Set(h.doneDates || []);
          if (set.has(k)) set.delete(k); else set.add(k);
          return Object.assign({}, h, { doneDates: Array.from(set) });
        });
        save();
        render();
      }
      function showUndo(label, fn) {
        if (undoTimer) clearTimeout(undoTimer);
        undoFn = fn;
        document.getElementById('undoText').textContent = label;
        document.getElementById('undoBar').hidden = false;
        undoTimer = setTimeout(function () {
          undoFn = null;
          document.getElementById('undoBar').hidden = true;
        }, 5000);
      }

      function render() {
        var selKey = dateKey(dayOffset);
        var todayK = dateKey(0);
        var goal = state.waterGoalMl || 2000;
        var ml = getWaterMl(selKey);
        var pct = Math.min(100, Math.round((ml / goal) * 100));

        // Full water card
        document.getElementById('waterCardTitle').textContent = dayOffset === 0 ? '今日饮水' : '昨日饮水补录';
        document.getElementById('goalText').textContent = String(goal);
        document.getElementById('waterGoalSub').textContent = String(goal);
        document.getElementById('waterMl').textContent = String(ml);
        document.getElementById('waterPct').textContent = pct + '%';
        document.getElementById('waterRing').style.setProperty('--pct', pct + '%');
        document.getElementById('waterCupHint').textContent = '约 ' + (Math.round((ml / 250) * 10) / 10) + ' 杯';
        var logs = Array.isArray(state.waterLogsByDate[selKey]) ? state.waterLogsByDate[selKey] : [];
        var logsEl = document.getElementById('waterLogs');
        if (!logs.length) {
          logsEl.innerHTML = '<span class="muted">暂无饮水记录</span>';
        } else {
          logsEl.innerHTML = logs.slice().reverse().map(function (lg) {
            return '<span class="log-chip">' + escapeHtml(lg.time) + ' +' + escapeHtml(String(Number(lg.ml) || 0)) + 'ml <button type="button" data-del-wl="' + escapeHtml(lg.id) + '" aria-label="删除">×</button></span>';
          }).join('');
          logsEl.querySelectorAll('[data-del-wl]').forEach(function (b) {
            b.addEventListener('click', function () {
              var id = b.getAttribute('data-del-wl');
              var target = (state.waterLogsByDate[selKey] || []).find(function (x) { return x.id === id; });
              state.waterLogsByDate[selKey] = (state.waterLogsByDate[selKey] || []).filter(function (x) { return x.id !== id; });
              if (target) setWaterMl(selKey, getWaterMl(selKey) - (Number(target.ml) || 0));
              save();
              render();
            });
          });
        }

        // Full habits list
        var act = activeHabits();
        var doneActCount = act.filter(function (h) { return (h.doneDates || []).indexOf(selKey) >= 0; }).length;
        document.getElementById('habitCardTitle').textContent = dayOffset === 0 ? '今日微习惯' : '昨日微习惯补签';
        document.getElementById('habitProgress').textContent = doneActCount + ' / ' + act.length;

        var showing = state.habits.filter(function (h) { return habitTab === 'archived' ? !!h.archived : !h.archived; });
        var listEl = document.getElementById('habitList');
        if (!showing.length) {
          listEl.innerHTML = '<div class="muted" style="text-align:center;padding:24px 0;">' + (habitTab === 'archived' ? '暂无已归档习惯' : '还没有微习惯，点「+ 新习惯」添加吧') + '</div>';
        } else {
          listEl.innerHTML = showing.map(function (h, idx) {
            var done = (h.doneDates || []).indexOf(selKey) >= 0;
            var streak = calcStreak(h);
            var isRest = h.freq === 'weekday' && isWeekendKey(selKey);
            var dots = '';
            for (var i = 6; i >= 0; i--) {
              var dk = dateKey(-i);
              dots += '<span class="mini-dot ' + ((h.doneDates || []).indexOf(dk) >= 0 ? 'on' : '') + '" title="' + dk + '"></span>';
            }
            return '<div class="habit-item">' +
              '<div class="habit-left">' +
                '<button type="button" class="check ' + (done ? 'done' : '') + '" data-toggle="' + escapeHtml(h.id) + '">' + (done ? '✓' : '') + '</button>' +
                '<div class="habit-info">' +
                  '<div class="habit-name-row"><span style="font-size:15px;flex:none;">' + escapeHtml(h.icon || '✨') + '</span>' +
                  '<span class="habit-title ' + (done ? 'done' : '') + '">' + escapeHtml(h.title) + '</span></div>' +
                  '<div class="habit-sub">' +
                    (streak > 0 ? '<span class="streak-badge">🔥 ' + streak + '天</span>' : '<span>待开启连胜</span>') +
                    '<span class="freq-badge">' + (h.freq === 'weekday' ? (isRest ? '周末休息' : '工作日') : '每日') + '</span>' +
                    '<span class="mini-dots">' + dots + '</span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="habit-actions">' +
                (habitTab === 'active' && idx > 0 ? '<button type="button" class="btn btn-xs" data-up="' + escapeHtml(h.id) + '" title="上移">↑</button>' : '') +
                (habitTab === 'active' && idx < showing.length - 1 ? '<button type="button" class="btn btn-xs" data-dn="' + escapeHtml(h.id) + '" title="下移">↓</button>' : '') +
                '<button type="button" class="btn btn-xs" data-edit="' + escapeHtml(h.id) + '">改</button>' +
                '<button type="button" class="btn btn-xs" data-arch="' + escapeHtml(h.id) + '">' + (h.archived ? '恢复' : '归档') + '</button>' +
                '<button type="button" class="btn btn-xs btn-danger" data-del="' + escapeHtml(h.id) + '">删</button>' +
              '</div>' +
            '</div>';
          }).join('');
          listEl.querySelectorAll('[data-toggle]').forEach(function (b) {
            b.addEventListener('click', function () { toggleHabitDate(b.getAttribute('data-toggle'), selKey); });
          });
          listEl.querySelectorAll('[data-edit]').forEach(function (b) {
            b.addEventListener('click', function () {
              var h = state.habits.find(function (x) { return x.id === b.getAttribute('data-edit'); });
              if (h) openHabitModal(h);
            });
          });
          listEl.querySelectorAll('[data-arch]').forEach(function (b) {
            b.addEventListener('click', function () {
              var id = b.getAttribute('data-arch');
              state.habits = state.habits.map(function (h) { return h.id === id ? Object.assign({}, h, { archived: !h.archived }) : h; });
              save();
              render();
            });
          });
          listEl.querySelectorAll('[data-up],[data-dn]').forEach(function (b) {
            b.addEventListener('click', function () {
              var upId = b.getAttribute('data-up');
              var id = upId || b.getAttribute('data-dn');
              var idx = state.habits.findIndex(function (h) { return h.id === id; });
              if (idx < 0) return;
              var dir = upId ? -1 : 1;
              var target = idx + dir;
              while (target >= 0 && target < state.habits.length && !!state.habits[target].archived !== (habitTab === 'archived')) {
                target += dir;
              }
              if (target < 0 || target >= state.habits.length) return;
              var tmp = state.habits[idx];
              state.habits[idx] = state.habits[target];
              state.habits[target] = tmp;
              save();
              render();
            });
          });
          listEl.querySelectorAll('[data-del]').forEach(function (b) {
            b.addEventListener('click', function () {
              var id = b.getAttribute('data-del');
              var idx = state.habits.findIndex(function (h) { return h.id === id; });
              if (idx < 0) return;
              var removed = state.habits[idx];
              state.habits.splice(idx, 1);
              showUndo('已删除「' + removed.title + '」', function () {
                state.habits.splice(Math.min(idx, state.habits.length), 0, removed);
                save();
                render();
              });
              save();
              render();
            });
          });
        }

        // Trend chart
        var maxVal = goal * 1.25;
        var days = [];
        var metCount = 0;
        var sumMl = 0;
        for (var i = trendRange - 1; i >= 0; i--) {
          var k = dateKey(-i);
          var val = getWaterMl(k);
          sumMl += val;
          if (val >= goal) metCount += 1;
          if (val > maxVal) maxVal = val;
          var p = k.split('-');
          days.push({ key: k, lbl: Number(p[1]) + '/' + Number(p[2]), val: val });
        }
        var goalLinePct = Math.min(92, Math.max(8, (goal / maxVal) * 100));
        document.getElementById('goalLine').style.bottom = goalLinePct.toFixed(1) + '%';
        document.getElementById('goalLineLbl').textContent = '目标 ' + goal + 'ml';
        var barsEl = document.getElementById('trendBars');
        var labelsEl = document.getElementById('trendLabels');
        barsEl.className = 'bars ' + (trendRange === 7 ? 'bars-7' : 'bars-30');
        labelsEl.className = 'bar-labels ' + (trendRange === 7 ? 'bar-labels-7' : 'bar-labels-30');
        barsEl.innerHTML = days.map(function (d) {
          var hPct = Math.min(100, Math.round((d.val / maxVal) * 100));
          var met = d.val >= goal;
          return '<div class="bar-col" title="' + d.key + '：' + d.val + ' ml (' + Math.round((d.val / goal) * 100) + '%)">' +
            '<div class="bar-track"><div class="bar-fill ' + (met ? 'met' : '') + '" style="height:' + hPct + '%"></div></div></div>';
        }).join('');
        labelsEl.innerHTML = days.map(function (d) {
          return '<span class="bar-lbl">' + d.lbl + '</span>';
        }).join('');
        document.getElementById('trendSummary').textContent = '日均 ' + Math.round(sumMl / trendRange) + ' ml · 达标 ' + metCount + ' / ' + trendRange + ' 天';

        // 14-day matrix
        var mWrap = document.getElementById('matrixWrap');
        if (!act.length) {
          mWrap.innerHTML = '<div class="muted" style="padding:12px 0;">暂无进行中的习惯</div>';
          document.getElementById('matrixRate').textContent = '完成率 0%';
        } else {
          var mDays = [];
          for (var d = 13; d >= 0; d--) {
            var dk = dateKey(-d);
            mDays.push({ key: dk, label: String(Number(dk.split('-')[2])), isToday: d === 0 });
          }
          var totalSlots = 0;
          var doneSlots = 0;
          var headHtml = '<tr><th style="text-align:left;">习惯</th>' + mDays.map(function (x) {
            return '<th class="' + (x.isToday ? 'today-col' : '') + '">' + (x.isToday ? '今' : x.label) + '</th>';
          }).join('') + '</tr>';
          var rowsHtml = act.map(function (h) {
            var set = {};
            (h.doneDates || []).forEach(function (dd) { set[dd] = true; });
            var cells = mDays.map(function (x) {
              var on = !!set[x.key];
              if (h.freq !== 'weekday' || !isWeekendKey(x.key)) {
                totalSlots += 1;
                if (on) doneSlots += 1;
              }
              return '<td><button type="button" class="m-cell ' + (on ? 'on' : '') + ' ' + (x.isToday ? 'today-cell' : '') + '" data-mh="' + escapeHtml(h.id) + '" data-md="' + x.key + '" title="' + escapeHtml(h.title) + ' · ' + x.key + '"></button></td>';
            }).join('');
            return '<tr><td class="matrix-name">' + escapeHtml((h.icon || '') + ' ' + h.title) + '</td>' + cells + '</tr>';
          }).join('');
          mWrap.innerHTML = '<table class="matrix-table"><thead>' + headHtml + '</thead><tbody>' + rowsHtml + '</tbody></table>';
          document.getElementById('matrixRate').textContent = '完成率 ' + (totalSlots ? Math.round((doneSlots / totalSlots) * 100) : 0) + '%';
          mWrap.querySelectorAll('[data-mh]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              toggleHabitDate(btn.getAttribute('data-mh'), btn.getAttribute('data-md'));
            });
          });
        }

        // Widget view (always shows TODAY)
        var wMl = getWaterMl(todayK);
        var wPct = Math.min(100, Math.round((wMl / goal) * 100));
        var wDone = act.filter(function (h) { return (h.doneDates || []).indexOf(todayK) >= 0; }).length;
        document.getElementById('wWaterText').textContent = '💧 ' + wMl + ' / ' + goal + ' ml';
        document.getElementById('wHabitStat').textContent = wDone + '/' + act.length;
        var wFill = document.getElementById('wWaterFill');
        wFill.style.width = wPct + '%';
        wFill.className = 'w-water-fill' + (wMl >= goal ? ' met' : '');

        // 1-row grid (max 4 slots: if >4, show first 3 + "+N 项")
        var wGrid = document.getElementById('wHabitGrid');
        if (!act.length) {
          wGrid.innerHTML = '<div class="muted" style="grid-column:1 / -1;text-align:center;padding:12px 0;">暂无习惯，打开完整页添加</div>';
        } else {
          var showMax = act.length > 4 ? 3 : act.length;
          var pillsHtml = act.slice(0, showMax).map(function (h) {
            var done = (h.doneDates || []).indexOf(todayK) >= 0;
            return '<button type="button" class="w-pill ' + (done ? 'done' : '') + '" data-wtoggle="' + escapeHtml(h.id) + '">' +
              '<span>' + escapeHtml(done ? '✓' : (h.icon || '•')) + '</span>' +
              '<span class="w-pill-lbl">' + escapeHtml(h.title) + '</span></button>';
          }).join('');
          if (act.length > 4) {
            pillsHtml += '<div class="w-more-pill">还有 +' + (act.length - 3) + ' 项</div>';
          }
          wGrid.innerHTML = pillsHtml;
          wGrid.querySelectorAll('[data-wtoggle]').forEach(function (b) {
            b.addEventListener('click', function () { toggleHabitDate(b.getAttribute('data-wtoggle'), todayK); });
          });
        }

        // 2-row scrollable list
        var w2 = document.getElementById('w2RowList');
        w2.innerHTML = act.map(function (h) {
          var done = (h.doneDates || []).indexOf(todayK) >= 0;
          var streak = calcStreak(h);
          return '<div class="habit-item" style="padding:7px 10px;">' +
            '<div class="habit-left">' +
              '<button type="button" class="check ' + (done ? 'done' : '') + '" data-w2toggle="' + escapeHtml(h.id) + '">' + (done ? '✓' : '') + '</button>' +
              '<span style="font-size:14px;flex:none;">' + escapeHtml(h.icon || '✨') + '</span>' +
              '<span class="habit-title ' + (done ? 'done' : '') + '" style="font-size:12.5px;">' + escapeHtml(h.title) + '</span>' +
            '</div>' +
            (streak > 0 ? '<span class="streak-badge" style="font-size:11px;flex:none;">🔥 ' + streak + '</span>' : '') +
          '</div>';
        }).join('');
        w2.querySelectorAll('[data-w2toggle]').forEach(function (b) {
          b.addEventListener('click', function () { toggleHabitDate(b.getAttribute('data-w2toggle'), todayK); });
        });
      }

      function renderEmojiPicker() {
        var el = document.getElementById('emojiGrid');
        el.innerHTML = EMOJIS.map(function (em) {
          return '<button type="button" class="emoji-opt ' + (pickedEmoji === em ? 'active' : '') + '" data-em="' + em + '">' + em + '</button>';
        }).join('');
        el.querySelectorAll('[data-em]').forEach(function (b) {
          b.addEventListener('click', function () { pickedEmoji = b.getAttribute('data-em'); renderEmojiPicker(); });
        });
      }
      var pickedFreq = 'daily';
      function syncFreqSeg(val) {
        pickedFreq = val === 'weekday' ? 'weekday' : 'daily';
        document.querySelectorAll('#freqSeg [data-freq]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-freq') === pickedFreq);
        });
      }
      document.querySelectorAll('#freqSeg [data-freq]').forEach(function (b) {
        b.addEventListener('click', function () {
          syncFreqSeg(b.getAttribute('data-freq'));
        });
      });

      function renderTemplates() {
        var el = document.getElementById('tplPills');
        el.innerHTML = TEMPLATES.map(function (t, i) {
          return '<button type="button" class="tpl-pill" data-tpl="' + i + '">' + t.icon + ' ' + escapeHtml(t.title) + '</button>';
        }).join('');
        el.querySelectorAll('[data-tpl]').forEach(function (b) {
          b.addEventListener('click', function () {
            var tpl = TEMPLATES[Number(b.getAttribute('data-tpl'))];
            pickedEmoji = tpl.icon;
            document.getElementById('inpHabitTitle').value = tpl.title;
            syncFreqSeg(tpl.freq);
            renderEmojiPicker();
          });
        });
      }
      function openHabitModal(habit) {
        editingHabitId = habit ? habit.id : null;
        pickedEmoji = habit ? (habit.icon || '💧') : '💧';
        document.getElementById('modalHabitTitle').textContent = habit ? '编辑微习惯' : '添加微习惯';
        document.getElementById('tplField').hidden = !!habit;
        document.getElementById('inpHabitTitle').value = habit ? habit.title : '';
        syncFreqSeg(habit ? (habit.freq || 'daily') : 'daily');
        renderEmojiPicker();
        renderTemplates();
        document.getElementById('modalHabit').hidden = false;
        setTimeout(function () { document.getElementById('inpHabitTitle').focus(); }, 30);
      }

      // Wire events
      document.querySelectorAll('[data-ml]').forEach(function (b) {
        b.addEventListener('click', function () { addWater(Number(b.getAttribute('data-ml'))); });
      });
      document.querySelectorAll('[data-wml]').forEach(function (b) {
        b.addEventListener('click', function () { addWater(Number(b.getAttribute('data-wml')), dateKey(0)); });
      });
      document.getElementById('wBtnAdd250').addEventListener('click', function () { addWater(250, dateKey(0)); });
      document.getElementById('btnUndoWater').addEventListener('click', function () { undoWater(); });

      document.getElementById('btnOpenGoal').addEventListener('click', function () {
        document.getElementById('inpGoalMl').value = String(state.waterGoalMl || 2000);
        document.getElementById('modalGoal').hidden = false;
      });
      document.querySelectorAll('[data-goal]').forEach(function (b) {
        b.addEventListener('click', function () { document.getElementById('inpGoalMl').value = b.getAttribute('data-goal'); });
      });
      document.getElementById('btnSaveGoal').addEventListener('click', function () {
        var val = Math.max(500, Math.min(6000, Math.round(Number(document.getElementById('inpGoalMl').value) || 2000)));
        state.waterGoalMl = val;
        document.getElementById('modalGoal').hidden = true;
        toast('每日饮水目标已设为 ' + val + ' ml', 'success');
        save();
        render();
      });

      document.querySelectorAll('#dateSwitch [data-day]').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('#dateSwitch [data-day]').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          dayOffset = Number(b.getAttribute('data-day')) || 0;
          render();
        });
      });
      document.querySelectorAll('#habitTab [data-tab]').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('#habitTab [data-tab]').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          habitTab = b.getAttribute('data-tab') || 'active';
          render();
        });
      });
      document.querySelectorAll('#trendToggle [data-range]').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('#trendToggle [data-range]').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          trendRange = Number(b.getAttribute('data-range')) || 7;
          render();
        });
      });

      document.getElementById('btnOpenAdd').addEventListener('click', function () { openHabitModal(null); });
      document.getElementById('btnSaveHabit').addEventListener('click', function () {
        var title = document.getElementById('inpHabitTitle').value.trim();
        if (!title) { toast('请输入习惯名称', 'error'); return; }
        var freq = pickedFreq === 'weekday' ? 'weekday' : 'daily';
        if (editingHabitId) {
          state.habits = state.habits.map(function (h) {
            return h.id === editingHabitId ? Object.assign({}, h, { icon: pickedEmoji, title: title, freq: freq }) : h;
          });
          toast('已更新微习惯', 'success');
        } else {
          state.habits.push({ id: uid('h'), icon: pickedEmoji, title: title, freq: freq, archived: false, doneDates: [] });
          toast('已添加微习惯', 'success');
        }
        document.getElementById('modalHabit').hidden = true;
        save();
        render();
      });

      document.getElementById('btnSyncTodos').addEventListener('click', async function () {
        var k = dateKey(dayOffset);
        var syncedIds = Array.isArray(state.syncedTodosByDate[k]) ? state.syncedTodosByDate[k].slice() : [];
        var syncedSet = {};
        syncedIds.forEach(function (id) { syncedSet[id] = true; });
        var undone = activeHabits().filter(function (h) {
          if ((h.doneDates || []).indexOf(k) >= 0) return false;
          if (h.freq === 'weekday' && isWeekendKey(k)) return false;
          return !syncedSet[h.id];
        });
        if (!undone.length) {
          var anyUndone = activeHabits().some(function (h) {
            if (h.freq === 'weekday' && isWeekendKey(k)) return false;
            return (h.doneDates || []).indexOf(k) < 0;
          });
          toast(anyUndone ? '未完成项已同步过，不会重复创建' : '当前日期的微习惯已全部完成！', 'info');
          return;
        }
        var btn = document.getElementById('btnSyncTodos');
        btn.disabled = true;
        var okCount = 0;
        try {
          for (var i = 0; i < undone.length; i++) {
            var h = undone[i];
            await window.DeskSill.todos.create({
              title: (h.icon ? h.icon + ' ' : '') + '微习惯：' + h.title,
              category: '健康',
              priority: 'low',
              due_date: k
            });
            syncedIds.push(h.id);
            okCount += 1;
          }
          toast('已同步 ' + okCount + ' 项未完成习惯到待办', 'success');
        } catch (err) {
          toast((okCount > 0 ? '已同步 ' + okCount + ' 项，其余失败：' : '同步失败：') + (err && err.message || err), 'error');
        } finally {
          if (okCount > 0) {
            state.syncedTodosByDate[k] = Array.from(new Set(syncedIds));
            save();
          }
          btn.disabled = false;
        }
      });

      document.getElementById('btnExportJson').addEventListener('click', function () {
        var blob = new Blob([JSON.stringify({ app: 'desksill-micro-habits', version: 2, exportedAt: new Date().toISOString(), state: state }, null, 2)], { type: 'application/json;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'desksill-habits-' + dateKey(0) + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        toast('已导出备份', 'success');
      });
      document.getElementById('btnImportJson').addEventListener('click', function () { document.getElementById('inpBackupFile').click(); });
      document.getElementById('inpBackupFile').addEventListener('change', function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var parsed = JSON.parse(String(reader.result || '{}'));
            var next = isPlainObj(parsed) && isPlainObj(parsed.state) ? parsed.state : parsed;
            if (
              !isPlainObj(next) ||
              (!Array.isArray(next.habits) && !isPlainObj(next.waterMlByDate) && !isPlainObj(next.waterByDate))
            ) {
              toast('备份文件格式不正确', 'error');
              return;
            }
            if (next.waterLogsByDate != null && !isPlainObj(next.waterLogsByDate)) {
              toast('备份文件中饮水日志格式不正确', 'error');
              return;
            }
            var migrated = migrateState(next);
            if (Array.isArray(next.habits) && next.habits.length > 0 && migrated.habits.length === 0) {
              toast('备份文件中没有有效的习惯数据', 'error');
              return;
            }
            state = migrated;
            save();
            render();
            toast('已恢复饮水与微习惯备份', 'success');
          } catch (err) {
            toast('JSON 解析失败', 'error');
          } finally {
            e.target.value = '';
          }
        };
        reader.readAsText(file, 'utf-8');
      });

      document.getElementById('btnUndo').addEventListener('click', function () {
        if (undoTimer) clearTimeout(undoTimer);
        if (undoFn) { var fn = undoFn; undoFn = null; fn(); }
        document.getElementById('undoBar').hidden = true;
      });
      document.querySelectorAll('[data-close]').forEach(function (b) {
        b.addEventListener('click', function () { document.getElementById(b.getAttribute('data-close')).hidden = true; });
      });
      document.querySelectorAll('.modal-mask').forEach(function (mask) {
        mask.addEventListener('click', function (e) { if (e.target === mask) mask.hidden = true; });
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          document.querySelectorAll('.modal-mask').forEach(function (m) { m.hidden = true; });
        }
      });

      load();
    })();
  </script>
</body>
</html>
`;
