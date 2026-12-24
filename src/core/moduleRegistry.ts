import type { ComponentType } from 'react';
import {
  CalendarCheck,
  CheckSquare,
  FileText,
  GitBranch,
  Home,
  Network,
  Puzzle,
  Settings,
  Timer,
} from 'lucide-react';
import type { BuiltinToggleableModuleId, ModuleId } from '../types/workbench';

export interface WorkbenchModuleDescriptor {
  id: ModuleId;
  label: string;
  shortLabel: string;
  description: string;
  group: 'core' | 'knowledge' | 'system';
  icon: ComponentType<{ className?: string }>;
  shortcut?: string;
  toggleable?: boolean;
}

export const DEFAULT_ENABLED_BUILTIN_MODULES: BuiltinToggleableModuleId[] = [
  'checkin',
  'pomodoro',
  'todos',
  'notes',
  'mindmap',
  'flowchart',
];

/**
 * 可扩展模块注册中心：
 * 所有内置业务模块均支持在「插件中心」自由开关与排序；
 * 外部/AI Agent 生成的插件会动态挂载为 plugin:<id>。
 */
export const WORKBENCH_MODULES: WorkbenchModuleDescriptor[] = [
  {
    id: 'dashboard',
    label: '工作台首页',
    shortLabel: '首页',
    description: '今日签到、待办完成度、快捷番茄钟与活跃热力图总览',
    group: 'core',
    icon: Home,
    shortcut: 'Alt+1',
  },
  {
    id: 'checkin',
    label: '签到打卡',
    shortLabel: '签到',
    description: '每日一键签到、心情心得与年度学习热力图',
    group: 'core',
    icon: CalendarCheck,
    toggleable: true,
  },
  {
    id: 'pomodoro',
    label: '番茄钟专注',
    shortLabel: '番茄钟',
    description: '倒计时/正计时、全屏动态壁纸沉浸专注与置顶小窗',
    group: 'core',
    icon: Timer,
    toggleable: true,
  },
  {
    id: 'todos',
    label: '待办与完成度',
    shortLabel: '待办',
    description: '子任务自动算百分比与多维度完成率统计图表',
    group: 'core',
    icon: CheckSquare,
    toggleable: true,
  },
  {
    id: 'notes',
    label: '知识笔记',
    shortLabel: '笔记',
    description: '所见即所得 Markdown、公式代码、模板与双向链接',
    group: 'knowledge',
    icon: FileText,
    toggleable: true,
  },
  {
    id: 'mindmap',
    label: '思维导图',
    shortLabel: '导图',
    description: '类 XMind 快捷键交互画布，支持 Markdown 互转与导出',
    group: 'knowledge',
    icon: Network,
    toggleable: true,
  },
  {
    id: 'flowchart',
    label: '流程图',
    shortLabel: '流程图',
    description: '标准流程图形拖拽连线、条件标注与自动排版',
    group: 'knowledge',
    icon: GitBranch,
    toggleable: true,
  },
  {
    id: 'plugins',
    label: '插件中心',
    shortLabel: '插件',
    description: '自由开关内置模块、安装社区插件或用 AI Agent 定制功能',
    group: 'system',
    icon: Puzzle,
  },
  {
    id: 'settings',
    label: '设置与备份',
    shortLabel: '设置',
    description: '本地数据目录、ZIP 全量备份、主题配色与番茄钟默认参数',
    group: 'system',
    icon: Settings,
  },
];

export const TOGGLEABLE_BUILTIN_MODULES = WORKBENCH_MODULES.filter(
  (m): m is WorkbenchModuleDescriptor & { id: BuiltinToggleableModuleId } => Boolean(m.toggleable)
);

export function getOrderedEnabledBuiltinModules(
  enabledIds: BuiltinToggleableModuleId[]
): WorkbenchModuleDescriptor[] {
  const byId = new Map(TOGGLEABLE_BUILTIN_MODULES.map((m) => [m.id, m]));
  const out: WorkbenchModuleDescriptor[] = [];
  for (const id of enabledIds) {
    const desc = byId.get(id);
    if (desc) out.push(desc);
  }
  return out;
}

export function getModuleById(id: ModuleId): WorkbenchModuleDescriptor {
  return WORKBENCH_MODULES.find((m) => m.id === id) || WORKBENCH_MODULES[0];
}
