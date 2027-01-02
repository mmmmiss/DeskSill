import React, { useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { FlowNodeData } from '../../types/workbench';
import { isImeComposing } from '../../core/ime';

const handleStyle = {
  width: 8,
  height: 8,
  background: 'var(--accent)',
  border: '2px solid var(--bg-card)',
};

function FourHandles() {
  return (
    <>
      <Handle type="target" position={Position.Top} id="t" style={handleStyle} />
      <Handle type="source" position={Position.Bottom} id="b" style={handleStyle} />
      <Handle type="target" position={Position.Left} id="l" style={handleStyle} />
      <Handle type="source" position={Position.Right} id="r" style={handleStyle} />
    </>
  );
}

interface EditableLabelProps {
  id: string;
  label: string;
  color?: string;
}

const EditableLabel: React.FC<EditableLabelProps> = ({ id, label, color }) => {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(label);

  const commit = () => {
    setEditing(false);
    const trimmed = val.trim() || label;
    window.dispatchEvent(new CustomEvent('flowchart-node-rename', { detail: { id, label: trimmed } }));
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (isImeComposing(e)) return;
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setVal(label);
            setEditing(false);
          }
        }}
        className="w-full bg-transparent text-center text-xs font-medium focus:outline-none nodrag"
        style={{ color: color || 'var(--text-primary)' }}
      />
    );
  }

  return (
    <span
      onDoubleClick={(e) => {
        e.stopPropagation();
        setVal(label);
        setEditing(true);
      }}
      className="text-xs font-medium text-center leading-tight break-words px-1 cursor-text select-none"
      style={{ color: color || 'var(--text-primary)' }}
    >
      {label}
    </span>
  );
};

export const StartEndNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  const fill = d.fill || '#4f46e5';
  return (
    <div
      style={{
        background: fill,
        borderColor: selected ? '#10b981' : fill,
        boxShadow: selected ? '0 0 0 3px rgba(16,185,129,0.28)' : '0 3px 10px rgba(79,70,229,0.2)',
      }}
      className="min-w-[138px] min-h-[46px] px-5 py-2.5 rounded-full border-2 flex items-center justify-center"
    >
      <FourHandles />
      <EditableLabel id={id} label={String(d.label || '开始 / 结束')} color={d.textColor || '#ffffff'} />
    </div>
  );
};

export const ProcessNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  return (
    <div
      style={{
        background: d.fill || 'var(--bg-card)',
        borderColor: selected ? 'var(--accent)' : d.stroke || 'var(--border-strong)',
        boxShadow: selected ? '0 0 0 3px rgba(99,102,241,0.2)' : '0 2px 6px rgba(15,23,42,0.06)',
      }}
      className="min-w-[164px] min-h-[52px] px-4 py-2.5 rounded-xl border-2 flex items-center justify-center"
    >
      <FourHandles />
      <EditableLabel id={id} label={String(d.label || '处理步骤')} color={d.textColor} />
    </div>
  );
};

export const DecisionNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  const fill = d.fill || 'var(--bg-card)';
  const stroke = selected ? 'var(--accent)' : d.stroke || '#f59e0b';
  return (
    <div className="relative w-[166px] h-[94px] flex items-center justify-center">
      <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 166 94">
        <polygon
          points="83,3 163,47 83,91 3,47"
          fill={fill}
          stroke={stroke}
          strokeWidth={selected ? 2.5 : 2}
        />
      </svg>
      <FourHandles />
      <div className="relative z-10 max-w-[116px]">
        <EditableLabel id={id} label={String(d.label || '条件判断?')} color={d.textColor} />
      </div>
    </div>
  );
};

export const IoNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  const fill = d.fill || 'var(--bg-card)';
  const stroke = selected ? 'var(--accent)' : d.stroke || '#0ea5e9';
  return (
    <div className="relative w-[176px] h-[56px] flex items-center justify-center">
      <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 176 56">
        <polygon
          points="18,2 174,2 158,54 2,54"
          fill={fill}
          stroke={stroke}
          strokeWidth={selected ? 2.5 : 2}
        />
      </svg>
      <FourHandles />
      <div className="relative z-10 px-4">
        <EditableLabel id={id} label={String(d.label || '输入 / 输出')} color={d.textColor} />
      </div>
    </div>
  );
};

export const DatabaseNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  const fill = d.fill || 'var(--bg-card)';
  const stroke = selected ? 'var(--accent)' : d.stroke || '#10b981';
  return (
    <div className="relative w-[176px] h-[78px] flex items-center justify-center">
      <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 176 78">
        <path
          d="M 4 14 A 84 11 0 0 0 172 14 L 172 64 A 84 11 0 0 1 4 64 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={2}
        />
        <ellipse cx="88" cy="14" rx="84" ry="11" fill={fill} stroke={stroke} strokeWidth={2} />
      </svg>
      <FourHandles />
      <div className="relative z-10 pt-3.5 px-4 text-center leading-tight">
        <EditableLabel id={id} label={String(d.label || '数据存储')} color={d.textColor} />
      </div>
    </div>
  );
};

export const NoteNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  return (
    <div
      style={
        d.fill
          ? {
              background: d.fill,
              borderColor: selected ? 'var(--accent)' : d.stroke || '#eab308',
            }
          : selected
            ? { borderColor: 'var(--accent)' }
            : undefined
      }
      className={`min-w-[140px] min-h-[54px] px-3 py-2 rounded-lg border border-dashed flex items-center justify-center ${
        d.fill ? '' : 'bg-amber-100/90 border-amber-400 text-amber-950 dark:bg-amber-950/70 dark:border-amber-700/60 dark:text-amber-100'
      }`}
    >
      <FourHandles />
      <EditableLabel id={id} label={String(d.label || '注释说明')} color={d.textColor} />
    </div>
  );
};

export const GroupNode: React.FC<NodeProps> = ({ id, data, selected }) => {
  const d = data as FlowNodeData;
  return (
    <div
      style={{
        background: d.fill || 'rgba(99,102,241,0.04)',
        borderColor: selected ? 'var(--accent)' : d.stroke || 'var(--border-strong)',
      }}
      className="w-[260px] h-[160px] rounded-2xl border-2 border-dashed p-2.5 flex items-start justify-start"
    >
      <EditableLabel id={id} label={String(d.label || '分组区域')} color={d.textColor || 'var(--text-secondary)'} />
    </div>
  );
};

export const FLOW_NODE_TYPES = {
  startEnd: StartEndNode,
  process: ProcessNode,
  decision: DecisionNode,
  io: IoNode,
  database: DatabaseNode,
  note: NoteNode,
  group: GroupNode,
};
