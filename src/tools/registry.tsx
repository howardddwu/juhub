import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { Texts } from '../shared/i18n';

export interface ToolProps {
  /** 工具内子路径：'#/split/abc/settle' → 'abc/settle'，工具首页为 '' */
  subpath: string;
}

export interface ToolMeta {
  id: string;
  icon: string;
  title: (t: Texts) => string;
  desc: (t: Texts) => string;
  path: string;
  component: LazyExoticComponent<ComponentType<ToolProps>>;
}

/** 工具注册表：新增工具 = tools/ 下一个目录 + 这里一行，hub 自动出卡片，lazy 保首屏 */
export const TOOLS: ToolMeta[] = [
  {
    id: 'split',
    icon: '💸',
    title: (t) => t.toolSplit,
    desc: (t) => t.toolSplitDesc,
    path: '/split',
    component: lazy(() => import('./split/SplitApp')),
  },
  {
    id: 'teams',
    icon: '🎲',
    title: (t) => t.toolTeams,
    desc: (t) => t.toolTeamsDesc,
    path: '/teams',
    component: lazy(() => import('./teams/TeamsApp')),
  },
  {
    id: 'vote',
    icon: '🗳️',
    title: (t) => t.toolVote,
    desc: (t) => t.toolVoteDesc,
    path: '/vote',
    component: lazy(() => import('./vote/VoteApp')),
  },
  {
    id: 'drink',
    icon: '🍻',
    title: (t) => t.toolDrink,
    desc: (t) => t.toolDrinkDesc,
    path: '/drink',
    component: lazy(() => import('./drink/DrinkApp')),
  },
  {
    id: 'telepathy',
    icon: '🔮',
    title: (t) => t.toolTelepathy,
    desc: (t) => t.toolTelepathyDesc,
    path: '/telepathy',
    component: lazy(() => import('./telepathy/TelepathyApp')),
  },
  {
    id: 'undercover',
    icon: '🎭',
    title: (t) => t.toolUndercover,
    desc: (t) => t.toolUndercoverDesc,
    path: '/undercover',
    component: lazy(() => import('./undercover/UndercoverApp')),
  },
  {
    id: 'hue',
    icon: '🎨',
    title: (t) => t.toolHue,
    desc: (t) => t.toolHueDesc,
    path: '/hue',
    component: lazy(() => import('./hue/HueApp')),
  },
  {
    id: 'reaction',
    icon: '⚡',
    title: (t) => t.toolReaction,
    desc: (t) => t.toolReactionDesc,
    path: '/reaction',
    component: lazy(() => import('./reaction/ReactionApp')),
  },
  {
    id: 'sketch',
    icon: '🖌️',
    title: (t) => t.toolSketch,
    desc: (t) => t.toolSketchDesc,
    path: '/sketch',
    component: lazy(() => import('./sketch/SketchApp')),
  },
  {
    id: 'scale',
    icon: '🎚️',
    title: (t) => t.toolScale,
    desc: (t) => t.toolScaleDesc,
    path: '/scale',
    component: lazy(() => import('./scale/ScaleApp')),
  },
];
