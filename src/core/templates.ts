export interface NoteTemplate {
  id: string;
  name: string;
  description: string;
  defaultFolder: string;
  defaultTags: string[];
  badge: string;
  content: string;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'blank',
    name: '空白笔记',
    description: '空白画布',
    defaultFolder: '',
    defaultTags: [],
    badge: '通用',
    content: '',
  },
  {
    id: 'cornell',
    name: '康奈尔学习笔记',
    description: '线索提问 + 记录要点 + 三句话总结',
    defaultFolder: '学习笔记',
    defaultTags: ['康奈尔', '学习'],
    badge: '推荐',
    get content(): string {
      return `> 日期：${today()}　｜　主题：

## 线索区（关键词 & 核心问题）

- 这个知识解决什么核心问题？
- 它和我已学过的哪些概念相关？
- 最容易混淆的边界条件是什么？

## 笔记区（核心要点）

- **核心概念**：
- **原理拆解**：
- **例子 / 代码**：

\`\`\`text
在这里写示例代码或步骤流程
\`\`\`

## 总结区（用自己的话写 3 句话）

1. 
2. 
3. 

## 复习自检

- [ ] 24 小时内回顾线索区并尝试口头回答
- [ ] 将关键结构补充到思维导图
`;
    },
  },
  {
    id: 'feynman',
    name: '费曼学习法复盘',
    description: '以教促学，通过讲解定位知识盲区',
    defaultFolder: '学习笔记',
    defaultTags: ['费曼法', '深度理解'],
    badge: '理解',
    get content(): string {
      return `> 日期：${today()}　｜　目标概念：

## 1. 一句话解释（给 12 岁孩子听）



## 2. 完整类比与讲解



## 3. 卡壳 / 模糊的地方

- [ ] 卡点 1：
- [ ] 卡点 2：

## 4. 回到资料查漏补缺



## 5. 最终极简总结


`;
    },
  },
  {
    id: 'mistake',
    name: '错题复盘卡片',
    description: '记录错误原因、正确思路与避坑口诀',
    defaultFolder: '错题本',
    defaultTags: ['错题复盘'],
    badge: '复盘',
    get content(): string {
      return `> 日期：${today()}　｜　科目 / 模块：　｜　掌握状态：待重做

## 题目 / 场景描述



## 我的错误做法 / 想法



## 错因归类

- [ ] 概念理解偏差
- [ ] 审题遗漏条件
- [ ] 边界条件 / 细节疏忽
- [ ] 解题思路缺失

## 正确解法与关键步骤



## 一句话避坑口诀

> 

## 重做检验

- [ ] 3 天后重做
- [ ] 7 天后抽查
`;
    },
  },
  {
    id: 'reading',
    name: '读书 / 课程笔记',
    description: '提炼核心观点、金句摘录与行动项',
    defaultFolder: '读书笔记',
    defaultTags: ['阅读'],
    badge: '输入',
    get content(): string {
      return `> 书名 / 课程：　｜　作者 / 讲师：　｜　日期：${today()}

## 为什么读它？（我的期待）



## 核心框架（3-5 个关键论点）

1. **观点一**：
2. **观点二**：
3. **观点三**：

## 精彩摘录

> 

## 我的思考与关联

- 这让我联想到：

## 马上能落地的行动项

- [ ] 行动 1：
- [ ] 行动 2：
`;
    },
  },
];
