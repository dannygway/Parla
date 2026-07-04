import { LEVEL1 } from './level1.js';
import { LEVEL2 } from './level2.js';
import { LEVEL3 } from './level3.js';
import { LEVEL4 } from './level4.js';

export const COURSE = {
  title: 'Italiano',
  levels: [LEVEL1, LEVEL2, LEVEL3, LEVEL4],
};

export const ALL_UNITS = COURSE.levels.flatMap((l) => l.units);

export function unitById(id) {
  return ALL_UNITS.find((u) => u.id === id);
}

// A stable key for each vocab item, used by the SRS store.
export function vocabKey(unitId, index) {
  return `${unitId}:${index}`;
}

export function vocabByKey(key) {
  const [unitId, idx] = key.split(':');
  const unit = unitById(unitId);
  return unit ? unit.vocab[Number(idx)] : null;
}
