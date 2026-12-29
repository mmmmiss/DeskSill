import fs from 'node:fs';
import path from 'node:path';
import type { LocalDatabase } from '../db/database';
import { writeFileAtomicSync } from './atomicWrite';
import { serializeFrontmatter } from './markdownMeta';

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function seedWorkspaceIfEmpty(workspacePath: string, db: LocalDatabase): void {
  const markerPath = path.join(workspacePath, '.workbench', '.seeded');
  if (fs.existsSync(markerPath)) {
    return;
  }

  const notesDir = path.join(workspacePath, 'notes');
  const mindmapsDir = path.join(workspacePath, 'mindmaps');
  const flowchartsDir = path.join(workspacePath, 'flowcharts');
  const now = new Date().toISOString();
  const today = formatDate(new Date());

  const existingNotes = fs.existsSync(notesDir) ? fs.readdirSync(notesDir) : [];
  const existingMaps = fs.existsSync(mindmapsDir) ? fs.readdirSync(mindmapsDir) : [];
  const existingFlows = fs.existsSync(flowchartsDir) ? fs.readdirSync(flowchartsDir) : [];
  const todoCount = Number(db.get<{ c: number }>('SELECT COUNT(*) AS c FROM todos')?.c ?? 0);
  const checkinCount = Number(db.get<{ c: number }>('SELECT COUNT(*) AS c FROM checkins')?.c ?? 0);
  const pomoCount = Number(db.get<{ c: number }>('SELECT COUNT(*) AS c FROM pomodoro_sessions')?.c ?? 0);
  const goalCount = Number(db.get<{ c: number }>('SELECT COUNT(*) AS c FROM todo_goals')?.c ?? 0);

  // Existing workspace already has user data — record marker and never re-seed demo data
  if (
    existingNotes.length > 0 ||
    existingMaps.length > 0 ||
    existingFlows.length > 0 ||
    todoCount > 0 ||
    checkinCount > 0 ||
    pomoCount > 0 ||
    goalCount > 0
  ) {
    writeFileAtomicSync(markerPath, JSON.stringify({ seededAt: now, existingWorkspace: true }));
    return;
  }

  if (existingNotes.length === 0) {
    const guideDir = path.join(notesDir, '新手指南');
    fs.mkdirSync(guideDir, { recursive: true });

    const welcomeBody = `# 欢迎使用 DeskSill

这是一套**完全离线、数据本地掌控**的个人学习与效率桌面工作台。你的所有笔记以标准 \`.md\` 文件保存，导图与流程图以可读 \`.json\` 文件保存，随时可以用外部编辑器打开或通过 Git / 网盘备份。

## 核心工作流

1. **每日签到**：记录今天的状态与一句话心得，积累年度学习热力图
2. **待办与完成度**：把大目标拆成子任务，自动计算完成百分比，在统计页查看趋势
3. **番茄钟专注**：绑定任意待办开始计时，可打开**桌面置顶迷你小窗**随时查看进度
4. **知识笔记**：支持所见即所得 Markdown、\`/\` 斜杠快捷菜单、代码高亮、数学公式 $E = mc^2$ 与双向链接
5. **思维导图 & 流程图**：可视化梳理知识体系与业务流程，可直接嵌入笔记互链

## 知识联动示例

- 点击跳转到示例导图：[[mindmap:demo-learning-map|高效学习方法论导图]]
- 点击跳转到示例流程图：[[flowchart:demo-study-flow|费曼学习闭环流程图]]
- 另一篇学习笔记：[[康奈尔笔记法实践]]

## 常用快捷键

- \`Ctrl + K\`：全局秒搜笔记、待办、导图、流程图或执行快捷操作
- 在笔记中输入 \`[[\`：快速插入笔记/导图/流程图双链
- 在笔记中输入 \`/\`：呼出快捷内容块菜单
- 在思维导图中：\`Tab\` 新建子节点，\`Enter\` 新建同级节点，\`Space\` 编辑节点

> 💡 你可以在「设置」页面随时更改数据存储目录或一键导出 \`.zip\` 全量备份。
`;

    fs.writeFileSync(
      path.join(guideDir, '欢迎使用 DeskSill.md'),
      serializeFrontmatter({
        title: '欢迎使用 DeskSill',
        tags: ['指南', '效率'],
        pinned: true,
        createdAt: now,
        updatedAt: now,
      }) + welcomeBody,
      'utf-8'
    );

    const cornellBody = `# 康奈尔笔记法实践

## 线索区（核心问题 / 关键词）

- 为什么记了笔记却记不住？
- 如何把被动阅读变成主动输出？
- 什么时间复习效率最高？

## 笔记区（核心内容）

康奈尔笔记法把页面分为三块：**记录区**、**线索区**和**总结区**。

- [x] 上课/阅读时尽量用自己的话记录要点，而不是逐字抄写
- [x] 结束后 24 小时内提炼左侧关键词与提问
- [ ] 每周回顾总结区并整理进思维导图：[[mindmap:demo-learning-map|高效学习方法论导图]]

### 学习效果公式

$$\\text{掌握度} = \\text{理解深度} \\times \\text{主动回忆次数}$$

## 总结区（3 句话浓缩）

1. 笔记的价值不在于“存下来”，而在于**方便回顾与提问**。
2. 每次学完花 3 分钟写总结，比再读两遍原文更有效。
3. 结合 [[欢迎使用 DeskSill]] 中的番茄钟与流程图持续复盘。
`;

    fs.writeFileSync(
      path.join(guideDir, '康奈尔笔记法实践.md'),
      serializeFrontmatter({
        title: '康奈尔笔记法实践',
        tags: ['学习方法', '笔记模板'],
        pinned: false,
        createdAt: now,
        updatedAt: now,
      }) + cornellBody,
      'utf-8'
    );
  }

  if (existingMaps.length === 0) {
    const demoMap = {
      id: 'demo-learning-map',
      title: '高效学习方法论导图',
      kind: 'mindmap',
      tags: ['学习方法', '示例'],
      layout: 'mindmap',
      theme: 'indigo',
      createdAt: now,
      updatedAt: now,
      root: {
        id: 'root',
        text: '高效学习体系',
        children: [
          {
            id: 'n1',
            text: '输入阶段',
            children: [
              { id: 'n1-1', text: '明确问题目标', children: [] },
              { id: 'n1-2', text: '康奈尔笔记记录', children: [] },
              { id: 'n1-3', text: '筛选核心概念', children: [] },
            ],
          },
          {
            id: 'n2',
            text: '消化整理',
            children: [
              { id: 'n2-1', text: '绘制思维导图', children: [] },
              { id: 'n2-2', text: '梳理流程与因果', children: [] },
              { id: 'n2-3', text: '建立双链关联', children: [] },
            ],
          },
          {
            id: 'n3',
            text: '输出验证',
            children: [
              { id: 'n3-1', text: '费曼法讲给别人听', children: [] },
              { id: 'n3-2', text: '错题与实战复盘', children: [] },
            ],
          },
          {
            id: 'n4',
            text: '执行保障',
            children: [
              { id: 'n4-1', text: '番茄钟深度专注', children: [] },
              { id: 'n4-2', text: '每日签到保持节奏', children: [] },
            ],
          },
        ],
      },
    };
    fs.writeFileSync(
      path.join(mindmapsDir, 'demo-learning-map.mindmap.json'),
      JSON.stringify(demoMap, null, 2),
      'utf-8'
    );
  }

  if (existingFlows.length === 0) {
    const demoFlow = {
      id: 'demo-study-flow',
      title: '费曼学习闭环流程图',
      kind: 'flowchart',
      tags: ['学习方法', '示例'],
      createdAt: now,
      updatedAt: now,
      nodes: [
        { id: 'f1', type: 'startEnd', position: { x: 260, y: 20 }, data: { label: '选定学习主题' } },
        { id: 'f2', type: 'process', position: { x: 245, y: 120 }, data: { label: '精读并记康奈尔笔记' } },
        { id: 'f3', type: 'process', position: { x: 245, y: 220 }, data: { label: '用简单语言尝试复述' } },
        { id: 'f4', type: 'decision', position: { x: 245, y: 325 }, data: { label: '能否流畅讲清?' } },
        { id: 'f5', type: 'process', position: { x: 520, y: 342 }, data: { label: '回到资料查漏补缺' } },
        { id: 'f6', type: 'database', position: { x: 245, y: 470 }, data: { label: '沉淀导图与双链笔记' } },
        { id: 'f7', type: 'startEnd', position: { x: 260, y: 580 }, data: { label: '完成掌握闭环' } },
      ],
      edges: [
        { id: 'e1', source: 'f1', target: 'f2', type: 'smoothstep' },
        { id: 'e2', source: 'f2', target: 'f3', type: 'smoothstep' },
        { id: 'e3', source: 'f3', target: 'f4', type: 'smoothstep' },
        { id: 'e4', source: 'f4', target: 'f5', label: '卡壳', type: 'smoothstep' },
        { id: 'e5', source: 'f5', target: 'f3', label: '重新理解', type: 'smoothstep' },
        { id: 'e6', source: 'f4', target: 'f6', label: '清晰', type: 'smoothstep' },
        { id: 'e7', source: 'f6', target: 'f7', type: 'smoothstep' },
      ],
    };
    fs.writeFileSync(
      path.join(flowchartsDir, 'demo-study-flow.flowchart.json'),
      JSON.stringify(demoFlow, null, 2),
      'utf-8'
    );
  }

  // Seed initial todos only when database has zero todos
  if (todoCount === 0) {
    const r1 = db.run(
      `INSERT INTO todos (title, description, category, tags_json, priority, due_date, status, estimated_pomodoros, linked_note_path, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?, 0, ?, ?)`,
      [
        '熟悉 DeskSill 核心功能',
        '体验签到、番茄钟置顶小窗、双链笔记与可视化画布',
        '效率',
        JSON.stringify(['上手']),
        'high',
        today,
        2,
        '新手指南/欢迎使用 DeskSill.md',
        now,
        now,
      ]
    );
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, 0, ?)', [r1.lastInsertRowid, '完成今天的第一次签到打卡', now]);
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, 1, ?)', [r1.lastInsertRowid, '开启一次番茄钟并打开桌面置顶小窗', now]);
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, 2, ?)', [r1.lastInsertRowid, '创建自己的第一篇学习笔记', now]);

    const r2 = db.run(
      `INSERT INTO todos (title, description, category, tags_json, priority, due_date, status, estimated_pomodoros, linked_note_path, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?, 1, ?, ?)`,
      [
        '整理本周学习知识导图',
        '将本周阅读的重点用思维导图梳理一遍，并链接回笔记',
        '学习',
        JSON.stringify(['复盘']),
        'medium',
        today,
        2,
        '新手指南/康奈尔笔记法实践.md',
        now,
        now,
      ]
    );
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, 0, ?)', [r2.lastInsertRowid, '提炼 3 个核心问题', now]);
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, 1, ?)', [r2.lastInsertRowid, '导出导图并嵌入笔记', now]);
  }

  writeFileAtomicSync(markerPath, JSON.stringify({ seededAt: now }));
}
