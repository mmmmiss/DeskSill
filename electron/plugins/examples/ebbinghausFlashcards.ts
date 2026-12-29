export const FLASHCARDS_HTML = String.raw`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>艾宾浩斯闪卡</title>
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
    .row-tight { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--text-muted, #8a94a6); font-size: 12px; }
    .sec { color: var(--text-secondary, #4b5563); font-size: 13px; }
    .kbd {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 20px; height: 18px; padding: 0 5px;
      font-size: 10px; font-weight: 700; border-radius: 5px;
      background: var(--bg-elevated, #f2f4f7);
      border: 1px solid var(--border-strong, #d0d5dd);
      color: var(--text-secondary, #4b5563);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }

    .fc-title-row { display: flex; align-items: center; gap: 10px; }
    .fc-logo {
      width: 38px; height: 38px; border-radius: 12px;
      display: grid; place-items: center; font-size: 19px;
      background: var(--accent-soft, #f0f9ff);
      border: 1px solid var(--border-subtle, #e6e8ee);
      flex: none;
    }
    .fc-title { font-size: 18px; font-weight: 750; letter-spacing: -0.01em; }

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
    .btn-primary {
      background: var(--accent, #0284c7); color: #ffffff; border-color: var(--accent, #0284c7);
    }
    .btn-primary:hover { border-color: var(--accent-hover, #0369a1); filter: brightness(1.04); }
    .btn-soft {
      background: var(--accent-soft, #f0f9ff); color: var(--accent, #0284c7);
      border-color: transparent;
    }
    .btn-soft:hover { border-color: var(--accent, #0284c7); }
    .btn-danger { color: #ef4444; border-color: rgba(239,68,68,.32); background: rgba(239,68,68,.08); }
    .btn-hard { color: #d97706; border-color: rgba(245,158,11,.38); background: rgba(245,158,11,.10); }
    .btn-good { color: var(--accent, #0284c7); border-color: var(--accent, #0284c7); background: var(--accent-soft, #f0f9ff); }
    .btn-easy { color: #059669; border-color: rgba(16,185,129,.38); background: rgba(16,185,129,.10); }
    html.dark .btn-hard { color: #fbbf24; }
    html.dark .btn-easy { color: #34d399; }
    html.dark .btn-danger { color: #f87171; }

    input, textarea {
      width: 100%;
      padding: 8px 11px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7);
      color: var(--text-primary, #171a23);
      font-size: 13px;
      outline: none;
      font-family: inherit;
      transition: border-color .14s ease, box-shadow .14s ease;
    }
    input:focus, textarea:focus {
      border-color: var(--accent, #0284c7);
      box-shadow: 0 0 0 3px var(--accent-soft, rgba(2,132,199,.15));
    }
    textarea { resize: vertical; line-height: 1.55; }

    .stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .stat-card { padding: 13px 15px; }
    .stat-num { font-size: 24px; font-weight: 750; color: var(--text-primary, #171a23); margin-top: 2px; font-variant-numeric: tabular-nums; }
    .stat-num.accent { color: var(--accent, #0284c7); }
    .stat-num.ok { color: var(--success, #10b981); }

    .deck-bar { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; }
    .deck-pill {
      display: flex; flex-direction: column; gap: 4px; min-width: 120px; max-width: 210px;
      padding: 9px 12px; border-radius: 12px; cursor: pointer; text-align: left;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-card, #ffffff); color: var(--text-primary, #171a23);
      flex: none;
      transition: transform .14s ease, border-color .14s ease, box-shadow .14s ease;
    }
    .deck-pill:hover { border-color: var(--border-strong, #d0d5dd); }
    .deck-pill.active {
      border-color: var(--accent, #0284c7);
      background: var(--accent-soft, #f0f9ff);
    }
    .deck-pill-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12.5px; font-weight: 650; }
    .deck-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .deck-due {
      font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px;
      background: var(--bg-elevated, #f2f4f7); color: var(--text-muted, #8a94a6); flex: none;
    }
    .deck-due.has-due { background: var(--accent, #0284c7); color: #ffffff; }
    .deck-track { height: 4px; border-radius: 999px; background: var(--bg-elevated, #f2f4f7); overflow: hidden; }
    .deck-fill { height: 100%; border-radius: 999px; background: var(--success, #10b981); }

    .review-card { display: flex; flex-direction: column; gap: 12px; }
    .review-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .review-progress-track { height: 5px; border-radius: 999px; background: var(--bg-elevated, #f2f4f7); overflow: hidden; flex: 1; max-width: 240px; }
    .review-progress-fill { height: 100%; border-radius: 999px; background: var(--accent, #0284c7); }

    .flash-stage {
      min-height: 210px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; cursor: pointer; user-select: none;
      border: 1.5px dashed var(--border-strong, #d0d5dd);
      border-radius: 14px;
      padding: 26px 24px;
      background: var(--bg-elevated, #f2f4f7);
      position: relative;
      transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease;
    }
    .flash-stage:hover { border-color: var(--accent, #0284c7); }
    .flash-stage.is-back { border-style: solid; border-color: var(--accent, #0284c7); background: var(--bg-card, #ffffff); }
    .flash-text {
      font-size: 19px; font-weight: 600; max-width: 680px;
      white-space: pre-wrap; word-break: break-word; line-height: 1.6;
    }
    .flash-sub {
      margin-top: 10px; padding-top: 10px; width: 100%; max-width: 620px;
      border-top: 1px dashed var(--border-subtle, #e6e8ee);
      font-size: 12.5px; color: var(--text-muted, #8a94a6);
      white-space: pre-wrap; word-break: break-word;
    }
    .cloze-blank {
      display: inline-block; padding: 0 9px; margin: 0 2px;
      border-radius: 7px; font-weight: 700; font-size: 0.92em;
      background: var(--accent-soft, #f0f9ff);
      color: var(--accent, #0284c7);
      border: 1px dashed var(--accent, #0284c7);
    }
    .cloze-reveal {
      display: inline-block; padding: 0 7px; margin: 0 2px;
      border-radius: 7px; font-weight: 700;
      background: rgba(16,185,129,.14); color: #059669;
    }
    html.dark .cloze-reveal { color: #34d399; }
    .inline-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.88em; padding: 1px 6px; border-radius: 6px;
      background: var(--bg-card, #ffffff);
      border: 1px solid var(--border-subtle, #e6e8ee);
    }
    .pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 650;
      background: var(--accent-soft, #f0f9ff); color: var(--accent, #0284c7);
      margin-bottom: 10px;
    }
    .pill-requeue { background: rgba(245,158,11,.14); color: #d97706; }
    html.dark .pill-requeue { color: #fbbf24; }
    .pill-practice { background: rgba(16,185,129,.14); color: #059669; }
    html.dark .pill-practice { color: #34d399; }

    .rate-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .rate-btn { flex-direction: column; gap: 2px; padding: 9px 8px; }
    .rate-sub { font-size: 10.5px; font-weight: 500; opacity: .82; }

    .sample-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 14px; border-radius: 12px;
      background: var(--accent-soft, #f0f9ff);
      border: 1px solid var(--border-subtle, #e6e8ee);
      font-size: 12.5px; color: var(--text-secondary, #4b5563);
    }

    .toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
    .search-box { flex: 1; min-width: 180px; }
    .seg {
      display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px;
      background: var(--bg-elevated, #f2f4f7); border: 1px solid var(--border-subtle, #e6e8ee);
    }
    .seg-btn {
      border: 0; background: transparent; color: var(--text-secondary, #4b5563);
      padding: 4px 10px; border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .seg-btn.active { background: var(--bg-card, #ffffff); color: var(--text-primary, #171a23); box-shadow: 0 1px 2px rgba(0,0,0,.08); }

    .list { display: flex; flex-direction: column; gap: 7px; max-height: 300px; overflow-y: auto; padding-right: 2px; }
    .list-item {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border-radius: 11px;
      background: var(--bg-elevated, #f2f4f7);
      border: 1px solid transparent;
      font-size: 13px;
    }
    .list-item:hover { border-color: var(--border-strong, #d0d5dd); }
    .list-main { min-width: 0; flex: 1; }
    .list-front { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .list-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 11.5px; color: var(--text-muted, #8a94a6); margin-top: 2px; }
    .list-actions { display: flex; align-items: center; gap: 5px; flex: none; }

    .tag-due { color: var(--accent, #0284c7); font-weight: 600; }
    .tag-lapse { color: #ef4444; font-weight: 600; }
    html.dark .tag-lapse { color: #f87171; }
    .tag-master { color: var(--success, #10b981); font-weight: 600; }

    .modal-mask {
      position: fixed; inset: 0; z-index: 100;
      background: rgba(10, 14, 24, .52);
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .modal-mask[hidden] { display: none; }
    .modal {
      width: min(560px, 100%); max-height: 90vh; overflow-y: auto;
      background: var(--bg-card, #ffffff);
      border: 1px solid var(--border-strong, #d0d5dd);
      border-radius: 18px; padding: 20px;
      box-shadow: 0 24px 60px -18px rgba(0,0,0,.45);
      display: flex; flex-direction: column; gap: 12px;
    }
    .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .modal-head h3 { font-size: 16px; font-weight: 700; }
    .field { display: flex; flex-direction: column; gap: 5px; }
    .field label { font-size: 12.5px; font-weight: 650; color: var(--text-secondary, #4b5563); }
    .form-2col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }

    .note-list { display: flex; flex-direction: column; gap: 6px; max-height: 200px; overflow-y: auto; }
    .note-item {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 11px; border-radius: 10px; cursor: pointer;
      border: 1px solid var(--border-subtle, #e6e8ee);
      background: var(--bg-elevated, #f2f4f7);
      text-align: left; color: var(--text-primary, #171a23);
    }
    .note-item:hover { border-color: var(--accent, #0284c7); }
    .note-item.active { border-color: var(--accent, #0284c7); background: var(--accent-soft, #f0f9ff); }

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

    .fc-w-bar, .fc-w-foot { display: none; }

    @media (max-width: 720px) {
      body { padding: 14px; }
      .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .rate-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .form-2col { grid-template-columns: 1fr; }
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
    html[data-desksill-mode="widget"] body { padding: 0; display: flex; flex-direction: column; }
    html[data-desksill-mode="widget"] .wrap {
      max-width: none; width: 100%; height: 100vh; padding: 8px 10px; gap: 6px;
      display: flex; flex-direction: column; box-sizing: border-box;
    }
    html[data-desksill-mode="widget"] .fc-header,
    html[data-desksill-mode="widget"] .stats,
    html[data-desksill-mode="widget"] .deck-bar,
    html[data-desksill-mode="widget"] #sampleBanner,
    html[data-desksill-mode="widget"] .fc-all-card,
    html[data-desksill-mode="widget"] .fc-review-head,
    html[data-desksill-mode="widget"] .fc-kbd-hint,
    html[data-desksill-mode="widget"] .fc-stage-tip { display: none !important; }

    html[data-desksill-mode="widget"] .fc-w-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none;
    }
    html[data-desksill-mode="widget"] .fc-w-stat {
      font-size: 11.5px; color: var(--text-muted, #8a94a6); font-weight: 600; white-space: nowrap;
    }
    html[data-desksill-mode="widget"] .fc-w-stat strong { color: var(--accent, #0284c7); font-weight: 700; }
    .fc-w-dd { position: relative; flex: none; }
    .fc-w-dd-btn {
      display: inline-flex; align-items: center; gap: 5px; max-width: 155px; height: 24px;
      padding: 0 8px; border-radius: 7px; font-size: 11px; font-weight: 600; cursor: pointer;
      background: var(--bg-elevated, #f2f4f7); color: var(--text-primary, #171a23);
      border: 1px solid var(--border-subtle, #e6e8ee);
    }
    .fc-w-dd-btn span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fc-w-dd-menu {
      position: absolute; right: 0; top: calc(100% + 4px); min-width: 148px; max-height: 165px;
      overflow-y: auto; z-index: 60; padding: 4px; border-radius: 10px;
      background: var(--bg-card, #ffffff); border: 1px solid var(--border-subtle, #e6e8ee);
      box-shadow: 0 10px 28px rgba(15, 23, 42, .16); display: flex; flex-direction: column; gap: 2px;
    }
    .fc-w-dd-menu[hidden] { display: none !important; }
    .fc-w-dd-opt {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 5px 8px; border-radius: 7px; border: 0; background: transparent; cursor: pointer;
      font-size: 11.5px; color: var(--text-primary, #171a23); text-align: left;
    }
    .fc-w-dd-opt:hover { background: var(--bg-hover, #eef1f6); }
    .fc-w-dd-opt.active { background: var(--accent-soft, #e0f2fe); color: var(--accent, #0284c7); font-weight: 650; }
    .deck-suggest { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 2px; }
    .deck-chip {
      padding: 3px 9px; border-radius: 999px; font-size: 11px; cursor: pointer;
      border: 1px solid var(--border-subtle, #e6e8ee); background: var(--bg-elevated, #f2f4f7);
      color: var(--text-secondary, #4b5563);
    }
    .deck-chip:hover { border-color: var(--accent, #0284c7); color: var(--accent, #0284c7); }
    html[data-desksill-mode="widget"] .review-card {
      flex: 1; min-height: 0; border: 0; padding: 0; background: transparent;
      border-radius: 0; gap: 6px; display: flex; flex-direction: column;
    }
    html[data-desksill-mode="widget"] .flash-stage {
      flex: 1; min-height: 64px; padding: 8px 12px; border-radius: 11px;
      border-width: 1px; overflow: hidden; justify-content: center;
    }
    html[data-desksill-mode="widget"] .pill { margin-bottom: 4px; padding: 1px 7px; font-size: 10px; flex: none; }
    html[data-desksill-mode="widget"] .flash-text {
      font-size: 13.5px; line-height: 1.4;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    html[data-desksill-mode="widget"] .flash-sub { display: none; }
    html[data-desksill-mode="widget"] .rate-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 5px; flex: none;
    }
    html[data-desksill-mode="widget"] .rate-btn { padding: 5px 4px; font-size: 11.5px; border-radius: 8px; }
    html[data-desksill-mode="widget"] .rate-sub { display: none; }
    html[data-desksill-mode="widget"] .fc-w-foot {
      display: none;
    }
    @media (min-height: 260px) {
      html[data-desksill-mode="widget"] .wrap { gap: 10px; padding: 10px 12px; }
      html[data-desksill-mode="widget"] .flash-stage { padding: 18px 16px; min-height: 120px; }
      html[data-desksill-mode="widget"] .flash-text { font-size: 16.5px; -webkit-line-clamp: 6; }
      html[data-desksill-mode="widget"] .rate-btn { padding: 8px 6px; font-size: 12px; }
      html[data-desksill-mode="widget"] .rate-sub { display: block; font-size: 10px; }
      html[data-desksill-mode="widget"] .fc-w-foot {
        display: flex; align-items: center; justify-content: center; font-size: 11px;
        color: var(--text-muted, #8a94a6); flex: none; height: 20px;
      }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="row fc-header">
      <div class="fc-title-row">
        <div class="fc-logo">🃏</div>
        <div>
          <div class="fc-title">艾宾浩斯记忆闪卡</div>
        </div>
      </div>
      <div class="row-tight">
        <button class="btn" id="btnImportBulk" type="button">批量导入</button>
        <button class="btn" id="btnImportNotes" type="button">从笔记导入</button>
        <button class="btn" id="btnExportMenu" type="button">备份/导出</button>
        <button class="btn btn-primary" id="btnOpenAdd" type="button">+ 新建卡片</button>
      </div>
    </div>

    <div class="fc-w-bar">
      <div class="fc-w-stat" id="wStat">待复习 <strong>0</strong> · 已刷 <strong>0</strong></div>
      <div class="fc-w-dd" id="wDeckDd">
        <button class="fc-w-dd-btn" id="wDeckBtn" type="button" aria-label="切换卡组">
          <span id="wDeckLbl">全部卡组</span>
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="fc-w-dd-menu" id="wDeckMenu" hidden></div>
      </div>
    </div>

    <div class="stats">
      <div class="card stat-card"><div class="muted">今日待复习</div><div class="stat-num accent" id="statDue">0</div></div>
      <div class="card stat-card"><div class="muted">今日已刷</div><div class="stat-num" id="statReviewed">0</div></div>
      <div class="card stat-card"><div class="muted">已稳固掌握</div><div class="stat-num ok" id="statMastered">0</div></div>
      <div class="card stat-card"><div class="muted">卡片总数</div><div class="stat-num" id="statTotal">0</div></div>
    </div>

    <div class="sample-banner" id="sampleBanner" hidden>
      <span>内置示例</span>
      <button class="btn btn-sm" id="btnClearSamples" type="button">清空示例</button>
    </div>

    <div class="deck-bar" id="deckBar"></div>

    <div class="card review-card">
      <div class="review-meta-row fc-review-head">
        <div class="row-tight">
          <span style="font-weight:700;font-size:14px;" id="reviewTitle">今日复习</span>
          <span class="muted" id="reviewStreak"></span>
        </div>
        <div class="row-tight">
          <div class="review-progress-track"><div class="review-progress-fill" id="reviewProgFill" style="width:0%"></div></div>
          <button class="btn btn-sm" id="btnEditActive" type="button" hidden>编辑</button>
          <button class="btn btn-sm" id="btnExitPractice" type="button" hidden>退出巩固</button>
        </div>
      </div>

      <div id="reviewStage" class="flash-stage" role="button" tabindex="0" aria-label="记忆闪卡">
        <div class="muted">加载中…</div>
      </div>

      <div class="rate-grid" id="rateBar" hidden>
        <button class="btn btn-danger rate-btn" data-rate="again" type="button"><span>1 重来</span><span class="rate-sub">本轮稍后再考</span></button>
        <button class="btn btn-hard rate-btn" data-rate="hard" type="button"><span>2 困难</span><span class="rate-sub" id="subHard">+1 天</span></button>
        <button class="btn btn-good rate-btn" data-rate="good" type="button"><span>3 良好</span><span class="rate-sub" id="subGood">+2 天</span></button>
        <button class="btn btn-easy rate-btn" data-rate="easy" type="button"><span>4 秒答</span><span class="rate-sub" id="subEasy">+4 天</span></button>
      </div>

      <div class="fc-w-foot" id="wFoot">查看答案</div>

      <div class="row fc-kbd-hint" style="justify-content:center;gap:14px;padding-top:2px;">
        <span class="muted"><span class="kbd">Space</span> 翻面</span>
        <span class="muted"><span class="kbd">1</span>–<span class="kbd">4</span> 评分</span>
        <span class="muted"><span class="kbd">E</span> 编辑</span>
        <span class="muted"><span class="kbd">N</span> 新建</span>
      </div>
    </div>

    <div class="card fc-all-card">
      <div class="row" style="margin-bottom:10px;">
        <div class="row-tight">
          <span style="font-weight:700;font-size:14px;">全部卡片</span>
          <span class="muted" id="listCount">0 张</span>
        </div>
        <div class="row-tight">
          <button class="btn btn-sm btn-soft" id="btnExportWrongNote" type="button">错题存笔记</button>
          <button class="btn btn-sm" id="btnJumpNotes" type="button">打开笔记</button>
        </div>
      </div>

      <div class="toolbar">
        <input class="search-box" id="inpSearch" placeholder="搜索正面、背面或卡组…" />
        <div class="seg" id="statusFilter">
          <button class="seg-btn active" data-st="all" type="button">全部</button>
          <button class="seg-btn" data-st="due" type="button">待复习</button>
          <button class="seg-btn" data-st="learning" type="button">学习中</button>
          <button class="seg-btn" data-st="mastered" type="button">已掌握</button>
        </div>
      </div>

      <div class="list" id="cardList"></div>
    </div>
  </div>

  <!-- Add / Edit Modal -->
  <div class="modal-mask" id="modalCard" hidden>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalCardTitle">
      <div class="modal-head">
        <h3 id="modalCardTitle">新建闪卡</h3>
        <button class="btn btn-sm" data-close="modalCard" type="button">关闭</button>
      </div>
      <div class="field">
        <label for="inpDeck">卡组</label>
        <input id="inpDeck" placeholder="如：英语六级 / 计算机网络" />
        <div class="deck-suggest" id="deckSuggestModal"></div>
      </div>
      <div class="field">
        <div class="row">
          <label for="inpFront">正面</label>
          <button class="btn btn-sm btn-soft" id="btnInsertCloze" type="button">插入 {{挖空}}</button>
        </div>
        <textarea id="inpFront" rows="3" placeholder="例如：TCP 三次握手用于同步双方的 {{初始序列号 ISN}}"></textarea>
      </div>
      <div class="field">
        <label for="inpBack">背面答案</label>
        <textarea id="inpBack" rows="3" placeholder="填写答案、核心要点或例句…"></textarea>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button class="btn" data-close="modalCard" type="button">取消</button>
        <button class="btn btn-primary" id="btnSaveCard" type="button">保存卡片</button>
      </div>
    </div>
  </div>

  <!-- Bulk Import Modal -->
  <div class="modal-mask" id="modalBulk" hidden>
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>批量粘贴导入闪卡</h3>
        <button class="btn btn-sm" data-close="modalBulk" type="button">关闭</button>
      </div>
      <div class="field">
        <label for="bulkDeck">导入到卡组</label>
        <input id="bulkDeck" placeholder="如：批量导入 / 英语高频词" />
        <div class="deck-suggest" id="deckSuggestBulk"></div>
      </div>
      <div class="field">
        <label for="bulkText">卡片内容</label>
        <textarea id="bulkText" rows="7" placeholder="abandon | v. 放弃；抛弃&#10;时间复杂度 O(log n) | 典型代表：二分查找&#10;HTTP 404 | 未找到请求资源"></textarea>
        <div class="muted" id="bulkPreview">已识别 0 张</div>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button class="btn" data-close="modalBulk" type="button">取消</button>
        <button class="btn btn-primary" id="btnDoBulk" type="button">确认导入</button>
      </div>
    </div>
  </div>

  <!-- Import from DeskSill Notes Modal -->
  <div class="modal-mask" id="modalNotes" hidden>
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>从 DeskSill 知识笔记提取闪卡</h3>
        <button class="btn btn-sm" data-close="modalNotes" type="button">关闭</button>
      </div>
      <div class="muted">选择笔记</div>
      <div class="note-list" id="notesList"><div class="muted">正在读取笔记…</div></div>
      <div class="muted" id="notesPreview">请选择一篇笔记</div>
      <div class="row" style="justify-content:flex-end;">
        <button class="btn" data-close="modalNotes" type="button">取消</button>
        <button class="btn btn-primary" id="btnDoImportNotes" type="button" disabled>导入选中笔记</button>
      </div>
    </div>
  </div>

  <!-- Backup / Export Modal -->
  <div class="modal-mask" id="modalBackup" hidden>
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>备份、导出与恢复</h3>
        <button class="btn btn-sm" data-close="modalBackup" type="button">关闭</button>
      </div>
      <div class="row-tight">
        <button class="btn btn-primary" id="btnExportJson" type="button">导出 JSON 完整备份</button>
        <button class="btn" id="btnExportCsv" type="button">导出 CSV</button>
        <button class="btn" id="btnPickJson" type="button">从 JSON 恢复/合并</button>
        <input id="inpJsonFile" type="file" accept="application/json,.json" hidden />
      </div>
      <div class="muted" id="backupMsg"></div>
    </div>
  </div>

  <div class="undo-bar" id="undoBar" hidden>
    <span id="undoText">已删除卡片</span>
    <button class="undo-btn" id="btnUndo" type="button">撤销</button>
  </div>

  <script>
    (function () {
      var INTERVALS = [1, 2, 4, 7, 15, 30];
      var DEFAULT_CARDS = [
        { id: 'sample_1', deck: '学习方法', front: '费曼学习法的核心四步是什么？', back: '1. 选择一个概念\n2. 假装讲给初学者听\n3. 卡壳处回头查漏补缺\n4. 简化并类比复述', stage: 0, dueAt: 0, lapses: 0, reviews: 0 },
        { id: 'sample_2', deck: '计算机基础', front: 'TCP 三次握手用于确认双方的收发能力，并同步 {{初始序列号 ISN}}。', back: '同时防止历史失效连接请求突然到达服务端而误建立连接。', stage: 0, dueAt: 0, lapses: 0, reviews: 0 },
        { id: 'sample_3', deck: '专注力', front: '为什么番茄工作法强调中途不切换任务？', back: '上下文切换会产生注意力残留（Attention Residue），单任务 25 分钟能显著提升深度思考质量。', stage: 0, dueAt: 0, lapses: 0, reviews: 0 },
        { id: 'sample_4', deck: '英语高频', front: 'procrastinate（v.）', back: '拖延；耽搁。搭配：procrastinate on doing sth.\n例句：Stop procrastinating and start with 5 minutes.', stage: 0, dueAt: 0, lapses: 0, reviews: 0 }
      ];

      var cards = [];
      var meta = {
        reviewedTodayDate: '',
        reviewedTodayCount: 0,
        streakDays: 0,
        lastStudyDate: '',
        activeDeck: 'all',
        dismissedSamples: false
      };
      var PAGE_SIZE = 60;
      var pageLimit = PAGE_SIZE;
      var noteLoadSeq = 0;
      var statusFilter = 'all';
      var searchText = '';
      var flipped = false;
      var activeCard = null;
      var sessionRequeue = [];
      var practiceMode = false;
      var practiceQueue = [];
      var editingId = null;
      var undoPayload = null;
      var undoTimer = null;
      var parsedNoteCards = [];
      var selectedNoteTitle = '';

      function todayStr() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      }
      function yesterdayStr() {
        var y = new Date();
        y.setDate(y.getDate() - 1);
        return y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
      }
      function startOfToday() {
        var d = new Date();
        d.setHours(0, 0, 0, 0);
        return d.getTime();
      }
      function futureDayTimestamp(days) {
        var d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + days);
        return d.getTime();
      }
      function isCardDue(c, todayStart) {
        return (c.dueAt || 0) <= todayStart;
      }
      function uid(prefix) {
        return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      }
      function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
      }
      function hasCloze(text) {
        return /\{\{[^}]+\}\}/.test(String(text || ''));
      }
      function formatRich(text, mode) {
        var safe = escapeHtml(text || '');
        safe = safe.replace(/\{\{([^}]+)\}\}/g, function (_, ans) {
          if (mode === 'front') return '<span class="cloze-blank">[ … ]</span>';
          if (mode === 'back') return '<span class="cloze-reveal">' + ans + '</span>';
          return ans;
        });
        safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        safe = safe.replace(/\x60([^\x60]+)\x60/g, '<code class="inline-code">$1</code>');
        return safe;
      }
      function normalizeCard(c) {
        return {
          id: String(c.id || uid('c')),
          deck: String(c.deck || '默认').trim() || '默认',
          front: String(c.front || '').trim(),
          back: String(c.back || '').trim(),
          stage: Math.max(0, Math.min(INTERVALS.length - 1, Number(c.stage) || 0)),
          dueAt: Number(c.dueAt) || 0,
          lapses: Math.max(0, Number(c.lapses) || 0),
          reviews: Math.max(0, Number(c.reviews) || 0),
          createdAt: Number(c.createdAt) || Date.now(),
          updatedAt: Number(c.updatedAt) || Date.now()
        };
      }
      function isSampleCard(c) {
        return String(c.id || '').indexOf('sample_') === 0;
      }
      function toast(msg, kind) {
        if (window.DeskSill && window.DeskSill.toast) {
          window.DeskSill.toast(msg, kind || 'info').catch(function () {});
        }
      }
      function checkMetaRollover() {
        var tk = todayStr();
        if (meta.reviewedTodayDate !== tk) {
          meta.reviewedTodayDate = tk;
          meta.reviewedTodayCount = 0;
        }
        if (meta.lastStudyDate && meta.lastStudyDate !== tk && meta.lastStudyDate !== yesterdayStr()) {
          meta.streakDays = 0;
        }
      }
      function recordReviewStreak() {
        var tk = todayStr();
        checkMetaRollover();
        meta.reviewedTodayCount += 1;
        if (meta.lastStudyDate !== tk) {
          meta.streakDays = meta.lastStudyDate === yesterdayStr() ? (meta.streakDays || 0) + 1 : 1;
          meta.lastStudyDate = tk;
        }
      }

      async function load() {
        var saved = await window.DeskSill.storage.get('cards', null);
        var savedMeta = await window.DeskSill.storage.get('meta', null);
        if (savedMeta && typeof savedMeta === 'object') {
          meta = Object.assign({}, meta, savedMeta);
        }
        checkMetaRollover();
        if (Array.isArray(saved)) {
          cards = saved.map(normalizeCard).filter(function (c) { return c.front; });
        } else {
          cards = DEFAULT_CARDS.map(normalizeCard);
          await window.DeskSill.storage.set('cards', cards);
        }
        render();
      }

      async function persist() {
        await Promise.all([
          window.DeskSill.storage.set('cards', cards),
          window.DeskSill.storage.set('meta', meta)
        ]);
      }

      function getDecks() {
        var map = {};
        var todayStart = startOfToday();
        cards.forEach(function (c) {
          if (!map[c.deck]) map[c.deck] = { name: c.deck, total: 0, due: 0, mastered: 0 };
          map[c.deck].total += 1;
          if (isCardDue(c, todayStart)) map[c.deck].due += 1;
          if ((c.stage || 0) >= 3) map[c.deck].mastered += 1;
        });
        return Object.keys(map).sort().map(function (k) { return map[k]; });
      }

      function getScopedDue() {
        var todayStart = startOfToday();
        return cards.filter(function (c) {
          if (meta.activeDeck !== 'all' && c.deck !== meta.activeDeck) return false;
          return isCardDue(c, todayStart);
        });
      }

      function pickActiveCard(dueCards) {
        if (practiceMode) {
          while (practiceQueue.length > 0) {
            var pid = practiceQueue[0];
            var foundP = cards.find(function (c) { return c.id === pid; });
            if (foundP) return { card: foundP, isRequeue: false };
            practiceQueue.shift();
          }
          practiceMode = false;
        }
        for (var i = 0; i < sessionRequeue.length; i++) {
          var rq = sessionRequeue[i];
          if (rq.wait <= 0) {
            var foundR = dueCards.find(function (c) { return c.id === rq.id; });
            if (foundR) return { card: foundR, isRequeue: true };
            sessionRequeue.splice(i, 1);
            i -= 1;
          }
        }
        var requeueSet = {};
        sessionRequeue.forEach(function (r) { requeueSet[r.id] = true; });
        var fresh = dueCards.find(function (c) { return !requeueSet[c.id]; });
        if (fresh) return { card: fresh, isRequeue: false };
        if (dueCards.length > 0) return { card: dueCards[0], isRequeue: !!requeueSet[dueCards[0].id] };
        return { card: null, isRequeue: false };
      }

      function calcInterval(rate, stage) {
        var s = Math.max(0, Math.min(INTERVALS.length - 1, Number(stage) || 0));
        if (rate === 'again') return { nextStage: 0, nextDays: 0 };
        if (rate === 'hard') return { nextStage: s, nextDays: 1 };
        if (rate === 'good') {
          var gStage = Math.min(INTERVALS.length - 1, s + 1);
          return { nextStage: gStage, nextDays: INTERVALS[gStage] };
        }
        var eStage = Math.min(INTERVALS.length - 1, s + 2);
        return { nextStage: eStage, nextDays: INTERVALS[eStage] };
      }

      function render() {
        checkMetaRollover();
        var todayStart = startOfToday();
        var allDue = cards.filter(function (c) { return isCardDue(c, todayStart); });
        var decks = getDecks();
        if (meta.activeDeck !== 'all' && !decks.some(function (d) { return d.name === meta.activeDeck; })) {
          meta.activeDeck = 'all';
        }
        var scopedDue = getScopedDue();
        var masteredCount = cards.filter(function (c) { return (c.stage || 0) >= 3; }).length;

        document.getElementById('statDue').textContent = String(allDue.length);
        document.getElementById('statReviewed').textContent = String(meta.reviewedTodayCount || 0);
        document.getElementById('statMastered').textContent = String(masteredCount);
        document.getElementById('statTotal').textContent = String(cards.length);
        document.getElementById('wStat').innerHTML = '待复习 <strong>' + scopedDue.length + '</strong> · 已刷 <strong>' + (meta.reviewedTodayCount || 0) + '</strong>';

        // Sample banner
        var hasSamples = cards.length > 0 && cards.every(isSampleCard) && !meta.dismissedSamples;
        document.getElementById('sampleBanner').hidden = !hasSamples;

        // Deck quick chips & custom widget dropdown
        var chipHtml = decks.slice(0, 8).map(function (d) {
          return '<button type="button" class="deck-chip" data-chip-deck="' + escapeHtml(d.name) + '">' + escapeHtml(d.name) + '</button>';
        }).join('');
        var mSug = document.getElementById('deckSuggestModal');
        if (mSug) {
          mSug.innerHTML = chipHtml;
          mSug.querySelectorAll('[data-chip-deck]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              document.getElementById('inpDeck').value = btn.getAttribute('data-chip-deck') || '';
            });
          });
        }
        var bSug = document.getElementById('deckSuggestBulk');
        if (bSug) {
          bSug.innerHTML = chipHtml;
          bSug.querySelectorAll('[data-chip-deck]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              document.getElementById('bulkDeck').value = btn.getAttribute('data-chip-deck') || '';
            });
          });
        }
        var activeDeckObj = decks.find(function (d) { return d.name === meta.activeDeck; });
        var wDeckLbl = document.getElementById('wDeckLbl');
        if (wDeckLbl) {
          wDeckLbl.textContent = meta.activeDeck === 'all'
            ? ('全部卡组 ' + allDue.length)
            : (meta.activeDeck + ' ' + (activeDeckObj ? activeDeckObj.due : 0));
        }
        var wMenu = document.getElementById('wDeckMenu');
        if (wMenu) {
          wMenu.innerHTML =
            '<button type="button" class="fc-w-dd-opt ' + (meta.activeDeck === 'all' ? 'active' : '') + '" data-wdeck="all"><span>全部卡组</span><span>' + allDue.length + '</span></button>' +
            decks.map(function (d) {
              return '<button type="button" class="fc-w-dd-opt ' + (meta.activeDeck === d.name ? 'active' : '') + '" data-wdeck="' + escapeHtml(d.name) + '"><span>' + escapeHtml(d.name) + '</span><span>' + d.due + '</span></button>';
            }).join('');
          wMenu.querySelectorAll('[data-wdeck]').forEach(function (opt) {
            opt.addEventListener('click', function () {
              meta.activeDeck = opt.getAttribute('data-wdeck') || 'all';
              wMenu.hidden = true;
              pageLimit = PAGE_SIZE;
              practiceMode = false;
              flipped = false;
              persist();
              render();
            });
          });
        }

        // Deck pills
        var allPct = cards.length ? Math.round((masteredCount / cards.length) * 100) : 0;
        var pills = '<button type="button" class="deck-pill ' + (meta.activeDeck === 'all' ? 'active' : '') + '" data-deck="all">' +
          '<div class="deck-pill-top"><span class="deck-name">全部卡组</span><span class="deck-due ' + (allDue.length ? 'has-due' : '') + '">' + allDue.length + '</span></div>' +
          '<div class="deck-track"><div class="deck-fill" style="width:' + allPct + '%"></div></div></button>';
        decks.forEach(function (d) {
          var pct = d.total ? Math.round((d.mastered / d.total) * 100) : 0;
          pills += '<button type="button" class="deck-pill ' + (meta.activeDeck === d.name ? 'active' : '') + '" data-deck="' + escapeHtml(d.name) + '">' +
            '<div class="deck-pill-top"><span class="deck-name">' + escapeHtml(d.name) + '</span><span class="deck-due ' + (d.due ? 'has-due' : '') + '">' + d.due + '</span></div>' +
            '<div class="deck-track"><div class="deck-fill" style="width:' + pct + '%"></div></div></button>';
        });
        var deckBar = document.getElementById('deckBar');
        deckBar.innerHTML = pills;
        deckBar.querySelectorAll('[data-deck]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            meta.activeDeck = btn.getAttribute('data-deck') || 'all';
            pageLimit = PAGE_SIZE;
            practiceMode = false;
            flipped = false;
            persist();
            render();
          });
        });

        // Review progress
        var doneToday = meta.reviewedTodayCount || 0;
        var denom = doneToday + scopedDue.length;
        var progPct = denom > 0 ? Math.round((doneToday / denom) * 100) : 100;
        document.getElementById('reviewProgFill').style.width = progPct + '%';
        document.getElementById('reviewTitle').textContent = practiceMode
          ? '随机巩固模式'
          : (meta.activeDeck === 'all' ? '今日复习' : '复习 · ' + meta.activeDeck);
        document.getElementById('reviewStreak').textContent = meta.streakDays > 0 ? '🔥 连续 ' + meta.streakDays + ' 天' : '';
        document.getElementById('btnExitPractice').hidden = !practiceMode;

        // Active card
        var picked = pickActiveCard(scopedDue);
        activeCard = picked.card;
        var stage = document.getElementById('reviewStage');
        var rateBar = document.getElementById('rateBar');
        var wFoot = document.getElementById('wFoot');
        document.getElementById('btnEditActive').hidden = !activeCard;

        if (!activeCard) {
          stage.classList.remove('is-back');
          var emptyAction = cards.length > 0
            ? '<button class="btn btn-sm btn-soft" id="btnStartPractice" type="button" style="margin-top:8px;">随机巩固 5 张</button>'
            : '<button class="btn btn-sm btn-primary" id="btnEmptyAdd" type="button" style="margin-top:8px;">+ 新建卡片</button>';
          stage.innerHTML = '<div style="font-weight:700;font-size:15px;">' + (cards.length ? '今日待复习已完成' : '暂无卡片') + '</div>' + emptyAction;
          rateBar.hidden = true;
          wFoot.style.display = '';
          wFoot.textContent = cards.length ? '今日待复习已完成' : '暂无卡片';
          var pBtn = document.getElementById('btnStartPractice');
          if (pBtn) pBtn.addEventListener('click', function (e) { e.stopPropagation(); startPractice(); });
          var aBtn = document.getElementById('btnEmptyAdd');
          if (aBtn) aBtn.addEventListener('click', function (e) { e.stopPropagation(); openCardModal(null); });
        } else {
          var clozeCard = hasCloze(activeCard.front);
          var badgeClass = 'pill' + (practiceMode ? ' pill-practice' : (picked.isRequeue ? ' pill-requeue' : ''));
          var badgeText = (practiceMode ? '巩固 · ' : (picked.isRequeue ? '错卡重练 · ' : '')) + activeCard.deck;
          if (!flipped) {
            stage.classList.remove('is-back');
            stage.innerHTML = '<span class="' + badgeClass + '">' + escapeHtml(badgeText) + '</span>' +
              '<div class="flash-text">' + formatRich(activeCard.front, clozeCard ? 'front' : 'plain') + '</div>' +
              '<div class="muted fc-stage-tip" style="margin-top:14px;">查看答案</div>';
            rateBar.hidden = true;
            wFoot.textContent = '查看答案';
            wFoot.style.display = '';
          } else {
            stage.classList.add('is-back');
            var mainHtml = clozeCard
              ? '<div class="flash-text">' + formatRich(activeCard.front, 'back') + '</div>' +
                (activeCard.back ? '<div class="flash-sub">' + formatRich(activeCard.back, 'plain') + '</div>' : '')
              : '<div class="flash-text">' + formatRich(activeCard.back || '无背面内容', 'plain') + '</div>';
            stage.innerHTML = '<span class="' + badgeClass + '">答案 · ' + escapeHtml(activeCard.deck) + '</span>' + mainHtml;
            rateBar.hidden = false;
            wFoot.style.display = 'none';
            document.getElementById('subHard').textContent = practiceMode ? '跳过' : '+1 天';
            document.getElementById('subGood').textContent = practiceMode ? '下一张' : '+' + calcInterval('good', activeCard.stage).nextDays + ' 天';
            document.getElementById('subEasy').textContent = practiceMode ? '下一张' : '+' + calcInterval('easy', activeCard.stage).nextDays + ' 天';
          }
        }

        // Filtered list
        var kw = searchText.trim().toLowerCase();
        var filtered = cards.filter(function (c) {
          if (meta.activeDeck !== 'all' && c.deck !== meta.activeDeck) return false;
          var isDue = isCardDue(c, todayStart);
          var isMastered = (c.stage || 0) >= 3;
          if (statusFilter === 'due' && !isDue) return false;
          if (statusFilter === 'mastered' && !isMastered) return false;
          if (statusFilter === 'learning' && (isDue || isMastered)) return false;
          if (kw) {
            var hay = (c.front + ' ' + c.back + ' ' + c.deck).toLowerCase();
            if (hay.indexOf(kw) < 0) return false;
          }
          return true;
        });

        document.getElementById('listCount').textContent = filtered.length + ' / ' + cards.length + ' 张';
        var listEl = document.getElementById('cardList');
        if (!filtered.length) {
          listEl.innerHTML = '<div class="muted" style="text-align:center;padding:22px 0;">没有匹配的卡片</div>';
        } else {
          var visible = filtered.slice(0, pageLimit);
          var remaining = filtered.length - visible.length;
          listEl.innerHTML = visible.map(function (c) {
            var isDue = isCardDue(c, todayStart);
            var daysLeft = isDue ? 0 : Math.max(1, Math.round(((c.dueAt || 0) - todayStart) / 86400000));
            var badge = daysLeft === 0
              ? '<span class="tag-due">今日待复习</span>'
              : ((c.stage || 0) >= 3 ? '<span class="tag-master">' + daysLeft + ' 天后</span>' : daysLeft + ' 天后');
            var lapseTag = c.lapses > 0 ? '<span class="tag-lapse">错 ' + c.lapses + ' 次</span>' : '';
            return '<div class="list-item">' +
              '<div class="list-main">' +
                '<div class="list-front">' + escapeHtml(c.front.replace(/\s+/g, ' ')) + '</div>' +
                '<div class="list-meta"><span>' + escapeHtml(c.deck) + '</span>' + badge + '<span>阶段 ' + ((c.stage || 0) + 1) + '</span>' + lapseTag + '</div>' +
              '</div>' +
              '<div class="list-actions">' +
                '<button class="btn btn-sm" data-edit="' + escapeHtml(c.id) + '" type="button">编辑</button>' +
                '<button class="btn btn-sm btn-danger" data-del="' + escapeHtml(c.id) + '" type="button">删</button>' +
              '</div>' +
            '</div>';
          }).join('') + (remaining > 0
            ? '<div style="text-align:center;padding:6px 0;"><button class="btn btn-sm" id="btnLoadMore" type="button">加载更多 · 剩余 ' + remaining + ' 张</button></div>'
            : '');
          listEl.querySelectorAll('[data-edit]').forEach(function (b) {
            b.addEventListener('click', function () {
              var id = b.getAttribute('data-edit');
              var target = cards.find(function (x) { return x.id === id; });
              if (target) openCardModal(target);
            });
          });
          listEl.querySelectorAll('[data-del]').forEach(function (b) {
            b.addEventListener('click', function () { deleteCard(b.getAttribute('data-del')); });
          });
          var loadMoreBtn = document.getElementById('btnLoadMore');
          if (loadMoreBtn) {
            loadMoreBtn.addEventListener('click', function () {
              pageLimit += PAGE_SIZE;
              render();
            });
          }
        }
      }

      function startPractice() {
        var pool = cards.filter(function (c) { return meta.activeDeck === 'all' || c.deck === meta.activeDeck; });
        if (!pool.length) return;
        var copy = pool.slice();
        for (var i = copy.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
        }
        practiceQueue = copy.slice(0, 5).map(function (c) { return c.id; });
        practiceMode = true;
        flipped = false;
        render();
      }

      function rateActive(rate) {
        if (!activeCard || !flipped) return;
        if (practiceMode) {
          var curId = practiceQueue.shift();
          if (rate === 'again' && curId) {
            practiceQueue.splice(Math.min(2, practiceQueue.length), 0, curId);
            toast('已加入巩固队列，稍后再考', 'info');
          }
          flipped = false;
          render();
          return;
        }

        // Advance requeue wait counters
        sessionRequeue.forEach(function (r) { r.wait -= 1; });
        sessionRequeue = sessionRequeue.filter(function (r) { return r.id !== activeCard.id; });

        var calc = calcInterval(rate, activeCard.stage);
        var updated = Object.assign({}, activeCard, {
          reviews: (activeCard.reviews || 0) + 1,
          updatedAt: Date.now()
        });

        if (rate === 'again') {
          updated.stage = 0;
          updated.lapses = (updated.lapses || 0) + 1;
          updated.dueAt = 0;
          sessionRequeue.push({ id: activeCard.id, wait: 2 });
          toast('已加入本轮重练，2 张后再考', 'info');
        } else {
          updated.stage = calc.nextStage;
          updated.dueAt = futureDayTimestamp(calc.nextDays);
          toast('已安排在 ' + calc.nextDays + ' 天后复习', 'success');
        }

        cards = cards.map(function (c) { return c.id === activeCard.id ? updated : c; });
        recordReviewStreak();
        flipped = false;
        persist();
        render();
      }

      function deleteCard(id) {
        var idx = cards.findIndex(function (c) { return c.id === id; });
        if (idx < 0) return;
        var removed = cards[idx];
        cards.splice(idx, 1);
        sessionRequeue = sessionRequeue.filter(function (r) { return r.id !== id; });
        if (activeCard && activeCard.id === id) flipped = false;
        showUndo('已删除「' + removed.front.slice(0, 14) + '」', function () {
          cards.splice(Math.min(idx, cards.length), 0, removed);
          persist();
          render();
        });
        persist();
        render();
      }

      function showUndo(label, fn) {
        if (undoTimer) clearTimeout(undoTimer);
        undoPayload = fn;
        document.getElementById('undoText').textContent = label;
        document.getElementById('undoBar').hidden = false;
        undoTimer = setTimeout(function () {
          undoPayload = null;
          document.getElementById('undoBar').hidden = true;
        }, 5000);
      }

      function openModal(id) { document.getElementById(id).hidden = false; }
      function closeModal(id) { document.getElementById(id).hidden = true; }
      function anyModalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('.modal-mask'), function (el) { return !el.hidden; });
      }

      function openCardModal(card) {
        editingId = card ? card.id : null;
        document.getElementById('modalCardTitle').textContent = card ? '编辑闪卡' : '新建闪卡';
        document.getElementById('inpDeck').value = card ? card.deck : (meta.activeDeck === 'all' ? '' : meta.activeDeck);
        document.getElementById('inpFront').value = card ? card.front : '';
        document.getElementById('inpBack').value = card ? card.back : '';
        openModal('modalCard');
        setTimeout(function () { document.getElementById('inpFront').focus(); }, 30);
      }

      function saveCardFromModal() {
        var deck = document.getElementById('inpDeck').value.trim() || '默认';
        var front = document.getElementById('inpFront').value.trim();
        var back = document.getElementById('inpBack').value.trim();
        if (!front) { toast('请填写正面内容', 'error'); return; }
        if (!back && !hasCloze(front)) { toast('请填写背面答案，或在正面使用 {{挖空}}', 'error'); return; }
        if (editingId) {
          cards = cards.map(function (c) {
            return c.id === editingId ? Object.assign({}, c, { deck: deck, front: front, back: back, updatedAt: Date.now() }) : c;
          });
          toast('已更新卡片', 'success');
        } else {
          cards.unshift(normalizeCard({ id: uid('c'), deck: deck, front: front, back: back, stage: 0, dueAt: 0 }));
          toast('已添加新闪卡', 'success');
        }
        closeModal('modalCard');
        persist();
        render();
      }

      function parseBulkText(raw) {
        var lines = String(raw || '').split(/\r?\n/);
        var out = [];
        var i = 0;
        while (i < lines.length) {
          var line = lines[i].trim();
          if (!line) { i += 1; continue; }
          if (/^[Qq问][:：]/.test(line) && i + 1 < lines.length && /^[Aa答][:：]/.test(lines[i + 1].trim())) {
            var q = line.replace(/^[Qq问][:：]\s*/, '').trim();
            var a = lines[i + 1].trim().replace(/^[Aa答][:：]\s*/, '').trim();
            if (q && a) out.push({ front: q, back: a });
            i += 2;
            continue;
          }
          var sep = line.indexOf('\t') >= 0 ? '\t' : (line.indexOf('|') >= 0 ? '|' : (line.indexOf('｜') >= 0 ? '｜' : ''));
          if (sep) {
            var idx = line.indexOf(sep);
            var f = line.slice(0, idx).trim();
            var b = line.slice(idx + 1).trim();
            if (f && (b || hasCloze(f))) out.push({ front: f, back: b });
          } else if (hasCloze(line)) {
            out.push({ front: line, back: '' });
          }
          i += 1;
        }
        return out;
      }

      function existingFrontSet() {
        var s = {};
        cards.forEach(function (c) { s[c.front.toLowerCase()] = true; });
        return s;
      }

      function updateBulkPreview() {
        var parsed = parseBulkText(document.getElementById('bulkText').value);
        var exist = existingFrontSet();
        var fresh = parsed.filter(function (p) { return !exist[p.front.toLowerCase()]; });
        document.getElementById('bulkPreview').textContent = '已识别 ' + parsed.length + ' 张，新增 ' + fresh.length + ' 张';
      }

      function parseNoteToCards(content) {
        var lines = String(content || '').split(/\r?\n/);
        var out = [];
        // Try ## heading sections first
        var curH = '';
        var buf = [];
        lines.forEach(function (ln) {
          var m = ln.match(/^#{2,3}\s+(.+)/);
          if (m) {
            if (curH && buf.join('\n').trim()) {
              out.push({ front: curH.trim(), back: buf.join('\n').trim().slice(0, 600) });
            }
            curH = m[1];
            buf = [];
          } else if (curH) {
            buf.push(ln);
          }
        });
        if (curH && buf.join('\n').trim()) {
          out.push({ front: curH.trim(), back: buf.join('\n').trim().slice(0, 600) });
        }
        if (out.length === 0) out = parseBulkText(content);
        return out;
      }

      async function openNotesModal() {
        openModal('modalNotes');
        var listEl = document.getElementById('notesList');
        var previewEl = document.getElementById('notesPreview');
        var doBtn = document.getElementById('btnDoImportNotes');
        parsedNoteCards = [];
        doBtn.disabled = true;
        previewEl.textContent = '请选择一篇笔记';
        listEl.innerHTML = '<div class="muted">正在读取笔记…</div>';
        try {
          var notes = await window.DeskSill.notes.list();
          if (!Array.isArray(notes) || !notes.length) {
            listEl.innerHTML = '<div class="muted">暂无知识笔记，先去笔记模块写一篇吧。</div>';
            return;
          }
          listEl.innerHTML = notes.slice(0, 40).map(function (n, idx) {
            return '<button type="button" class="note-item" data-nidx="' + idx + '">' +
              '<span style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(n.title || '未命名笔记') + '</span>' +
              '<span class="muted" style="flex:none;">' + escapeHtml(n.folder || '默认') + '</span></button>';
          }).join('');
          listEl.querySelectorAll('[data-nidx]').forEach(function (btn) {
            btn.addEventListener('click', async function () {
              listEl.querySelectorAll('.note-item').forEach(function (x) { x.classList.remove('active'); });
              btn.classList.add('active');
              var note = notes[Number(btn.getAttribute('data-nidx'))];
              if (!note) return;
              var seq = ++noteLoadSeq;
              selectedNoteTitle = note.title || '笔记导入';
              parsedNoteCards = [];
              doBtn.disabled = true;
              previewEl.textContent = '正在读取笔记内容…';
              try {
                var detail = await window.DeskSill.notes.get(note.path);
                if (seq !== noteLoadSeq) return;
                var body = detail && typeof detail.content === 'string' ? detail.content : (note.content || '');
                parsedNoteCards = parseNoteToCards(body);
                previewEl.textContent = parsedNoteCards.length
                  ? '识别到 ' + parsedNoteCards.length + ' 张卡片，将导入卡组「' + selectedNoteTitle + '」'
                  : '未识别到可提取的卡片';
                doBtn.disabled = parsedNoteCards.length === 0;
              } catch (err) {
                if (seq !== noteLoadSeq) return;
                previewEl.textContent = '读取笔记内容失败：' + (err && err.message || err);
                doBtn.disabled = true;
              }
            });
          });
        } catch (err) {
          listEl.innerHTML = '<div class="muted">读取笔记失败：' + escapeHtml(err && err.message || err) + '</div>';
        }
      }

      function triggerDownload(filename, content, mime) {
        var blob = new Blob([content], { type: mime });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }

      // Wire events
      document.getElementById('reviewStage').addEventListener('click', function () {
        if (!activeCard) return;
        flipped = !flipped;
        render();
      });
      document.querySelectorAll('[data-rate]').forEach(function (btn) {
        btn.addEventListener('click', function () { rateActive(btn.getAttribute('data-rate')); });
      });
      document.getElementById('wDeckBtn').addEventListener('click', function (e) {
        e.stopPropagation();
        var menu = document.getElementById('wDeckMenu');
        menu.hidden = !menu.hidden;
      });
      document.addEventListener('click', function (e) {
        var dd = document.getElementById('wDeckDd');
        var menu = document.getElementById('wDeckMenu');
        if (dd && menu && !menu.hidden && !dd.contains(e.target)) {
          menu.hidden = true;
        }
      });
      document.getElementById('btnOpenAdd').addEventListener('click', function () { openCardModal(null); });
      document.getElementById('btnEditActive').addEventListener('click', function () { if (activeCard) openCardModal(activeCard); });
      document.getElementById('btnExitPractice').addEventListener('click', function () { practiceMode = false; flipped = false; render(); });
      document.getElementById('btnSaveCard').addEventListener('click', saveCardFromModal);
      document.getElementById('btnInsertCloze').addEventListener('click', function () {
        var el = document.getElementById('inpFront');
        var s = el.selectionStart || 0;
        var e = el.selectionEnd || 0;
        var val = el.value;
        var picked = val.slice(s, e) || '答案关键词';
        el.value = val.slice(0, s) + '{{' + picked + '}}' + val.slice(e);
        el.focus();
      });
      document.getElementById('btnClearSamples').addEventListener('click', function () {
        var backup = cards.slice();
        cards = [];
        flipped = false;
        sessionRequeue = [];
        practiceMode = false;
        practiceQueue = [];
        meta.dismissedSamples = true;
        showUndo('已清空示例卡片', function () { cards = backup; meta.dismissedSamples = false; persist(); render(); });
        persist();
        render();
      });

      document.getElementById('btnImportBulk').addEventListener('click', function () {
        document.getElementById('bulkDeck').value = meta.activeDeck === 'all' ? '' : meta.activeDeck;
        updateBulkPreview();
        openModal('modalBulk');
      });
      document.getElementById('bulkText').addEventListener('input', updateBulkPreview);
      document.getElementById('btnDoBulk').addEventListener('click', function () {
        var deck = document.getElementById('bulkDeck').value.trim() || '批量导入';
        var parsed = parseBulkText(document.getElementById('bulkText').value);
        var exist = existingFrontSet();
        var added = 0;
        parsed.forEach(function (p) {
          if (exist[p.front.toLowerCase()]) return;
          exist[p.front.toLowerCase()] = true;
          cards.unshift(normalizeCard({ id: uid('c'), deck: deck, front: p.front, back: p.back, stage: 0, dueAt: 0 }));
          added += 1;
        });
        if (!added) { toast('没有可新增的卡片', 'error'); return; }
        document.getElementById('bulkText').value = '';
        closeModal('modalBulk');
        toast('成功导入 ' + added + ' 张卡片', 'success');
        persist();
        render();
      });

      document.getElementById('btnImportNotes').addEventListener('click', openNotesModal);
      document.getElementById('btnDoImportNotes').addEventListener('click', function () {
        var exist = existingFrontSet();
        var added = 0;
        parsedNoteCards.forEach(function (p) {
          if (exist[p.front.toLowerCase()]) return;
          exist[p.front.toLowerCase()] = true;
          cards.unshift(normalizeCard({ id: uid('c'), deck: selectedNoteTitle, front: p.front, back: p.back, stage: 0, dueAt: 0 }));
          added += 1;
        });
        closeModal('modalNotes');
        toast(added ? '已从笔记导入 ' + added + ' 张卡片' : '这些卡片已存在', added ? 'success' : 'info');
        persist();
        render();
      });

      document.getElementById('btnExportWrongNote').addEventListener('click', async function () {
        var todayStart = startOfToday();
        var hard = cards.filter(function (c) { return (c.lapses || 0) > 0; });
        var target = hard.length ? hard : cards.filter(function (c) { return isCardDue(c, todayStart); });
        if (!target.length) { toast('暂无易错或待复习卡片', 'info'); return; }
        var title = (hard.length ? '闪卡易错回顾 ' : '闪卡待复习清单 ') + todayStr();
        var body = target.map(function (c, idx) {
          return '## ' + (idx + 1) + '. ' + c.front.replace(/\n/g, ' ') + '\n\n' +
            '- 卡组：' + c.deck + (c.lapses ? ' · 错误 ' + c.lapses + ' 次' : '') + '\n' +
            (c.back ? '\n' + c.back : '');
        }).join('\n\n---\n\n');
        try {
          await window.DeskSill.notes.create({ folder: '闪卡复盘', title: title, tags: ['闪卡', '复盘'], content: body });
          toast('已生成复盘笔记「' + title + '」', 'success');
        } catch (err) {
          toast('保存笔记失败：' + (err && err.message || err), 'error');
        }
      });

      document.getElementById('btnExportMenu').addEventListener('click', function () {
        document.getElementById('backupMsg').textContent = '当前共 ' + cards.length + ' 张卡片';
        openModal('modalBackup');
      });
      document.getElementById('btnExportJson').addEventListener('click', function () {
        var payload = JSON.stringify({ app: 'desksill-flashcards', version: 2, exportedAt: new Date().toISOString(), cards: cards, meta: meta }, null, 2);
        triggerDownload('desksill-flashcards-' + todayStr() + '.json', payload, 'application/json;charset=utf-8');
        toast('已导出 JSON 备份', 'success');
      });
      document.getElementById('btnExportCsv').addEventListener('click', function () {
        var csv = '\uFEFFFront,Back,Deck\n' + cards.map(function (c) {
          var q = function (s) { return '"' + String(s || '').replace(/"/g, '""') + '"'; };
          return q(c.front) + ',' + q(c.back) + ',' + q(c.deck);
        }).join('\n');
        triggerDownload('desksill-flashcards-' + todayStr() + '.csv', csv, 'text/csv;charset=utf-8');
        toast('已导出 CSV', 'success');
      });
      document.getElementById('btnPickJson').addEventListener('click', function () {
        document.getElementById('inpJsonFile').click();
      });
      document.getElementById('inpJsonFile').addEventListener('change', function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var data = JSON.parse(String(reader.result || '{}'));
            var incoming = Array.isArray(data) ? data : (data && Array.isArray(data.cards) ? data.cards : []);
            if (!incoming.length) { toast('备份文件中没有找到卡片', 'error'); return; }
            var existPair = {};
            var existIds = {};
            cards.forEach(function (c) {
              existPair[c.deck.toLowerCase() + '\0' + c.front.toLowerCase()] = true;
              existIds[c.id] = true;
            });
            var added = 0;
            incoming.forEach(function (c) {
              if (!c || typeof c !== 'object') return;
              var nc = normalizeCard(c);
              if (!nc.front) return;
              var pairKey = nc.deck.toLowerCase() + '\0' + nc.front.toLowerCase();
              if (existPair[pairKey]) return;
              if (existIds[nc.id]) nc.id = uid('c');
              existPair[pairKey] = true;
              existIds[nc.id] = true;
              cards.push(nc);
              added += 1;
            });
            if (data && !Array.isArray(data) && data.meta && typeof data.meta === 'object' && !Array.isArray(data.meta)) {
              var im = data.meta;
              if (typeof im.reviewedTodayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(im.reviewedTodayDate)) {
                meta.reviewedTodayDate = im.reviewedTodayDate;
              }
              if (typeof im.reviewedTodayCount === 'number' && Number.isFinite(im.reviewedTodayCount) && im.reviewedTodayCount >= 0) {
                meta.reviewedTodayCount = Math.max(meta.reviewedTodayCount || 0, Math.round(im.reviewedTodayCount));
              }
              if (typeof im.lastStudyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(im.lastStudyDate)) {
                if (!meta.lastStudyDate || im.lastStudyDate >= meta.lastStudyDate) {
                  meta.lastStudyDate = im.lastStudyDate;
                }
              }
              if (typeof im.streakDays === 'number' && Number.isFinite(im.streakDays) && im.streakDays >= 0) {
                meta.streakDays = Math.max(meta.streakDays || 0, Math.round(im.streakDays));
              }
              if (typeof im.dismissedSamples === 'boolean') {
                meta.dismissedSamples = meta.dismissedSamples || im.dismissedSamples;
              }
              checkMetaRollover();
            }
            persist();
            render();
            closeModal('modalBackup');
            toast('已合并导入 ' + added + ' 张卡片', 'success');
          } catch (err) {
            toast('JSON 解析失败', 'error');
          } finally {
            e.target.value = '';
          }
        };
        reader.readAsText(file, 'utf-8');
      });

      document.getElementById('inpSearch').addEventListener('input', function (e) {
        searchText = e.target.value || '';
        pageLimit = PAGE_SIZE;
        render();
      });
      document.querySelectorAll('#statusFilter [data-st]').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('#statusFilter [data-st]').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          statusFilter = b.getAttribute('data-st') || 'all';
          pageLimit = PAGE_SIZE;
          render();
        });
      });
      document.getElementById('btnJumpNotes').addEventListener('click', function () {
        window.DeskSill.navigate('notes').catch(function () {});
      });
      document.getElementById('btnUndo').addEventListener('click', function () {
        if (undoTimer) clearTimeout(undoTimer);
        if (undoPayload) { var fn = undoPayload; undoPayload = null; fn(); }
        document.getElementById('undoBar').hidden = true;
      });
      document.querySelectorAll('[data-close]').forEach(function (b) {
        b.addEventListener('click', function () { closeModal(b.getAttribute('data-close')); });
      });
      document.querySelectorAll('.modal-mask').forEach(function (mask) {
        mask.addEventListener('click', function (e) { if (e.target === mask) mask.hidden = true; });
      });

      // Keyboard shortcuts
      document.addEventListener('keydown', function (e) {
        var tag = (e.target && e.target.tagName || '').toLowerCase();
        var isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
        if (e.key === 'Escape' && anyModalOpen()) {
          document.querySelectorAll('.modal-mask').forEach(function (m) { m.hidden = true; });
          return;
        }
        if (isTyping || anyModalOpen()) return;
        if (e.code === 'Space' || e.key === 'Enter') {
          if (tag === 'button' || tag === 'a') return;
          if (activeCard) { e.preventDefault(); flipped = !flipped; render(); }
          return;
        }
        if (flipped && activeCard) {
          if (e.key === '1') { e.preventDefault(); rateActive('again'); return; }
          if (e.key === '2') { e.preventDefault(); rateActive('hard'); return; }
          if (e.key === '3') { e.preventDefault(); rateActive('good'); return; }
          if (e.key === '4') { e.preventDefault(); rateActive('easy'); return; }
        }
        if (e.key === 'e' || e.key === 'E') { if (activeCard) { e.preventDefault(); openCardModal(activeCard); } }
        if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openCardModal(null); }
      });

      load();
    })();
  </script>
</body>
</html>
`;
