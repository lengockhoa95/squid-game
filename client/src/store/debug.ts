import type { RenderStats } from '../core/RenderManager.ts';
import { createStore } from './UIStore.ts';

export interface DebugState {
  visible: boolean;
  stats: Readonly<RenderStats> | null;
  entities: number;
  /** Scene-specific line (particles, effects, monsters). */
  extra?: string;
}

export const debugStore = createStore<DebugState>({ visible: false, stats: null, entities: 0 });
