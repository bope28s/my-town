import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { makeTestDb } from '../src/db/db';
import { saveGame, loadGame, exportBackupText, importBackupText, deleteSlot } from '../src/db/repository';
import { GROWABLE_JOB_IDS as jobs } from '../src/data/jobs';
import { createFreeVillage, buildShopOnPlot, checkInvariants } from '../src/domain/logic';
import { homeJobIdOf, protagonistOf } from '../src/domain/firstJob';
import { defaultAppearanceForJob as outfit } from '../src/domain/jobOutfit';

it('7개 직업의 모든 첫 가게와 둘째 가게 조합에서 첫 가게 보존', async () => {
  const db = makeTestDb('qa26');
  const misses: string[] = [], fails: string[] = [], bad: string[] = [];
  let n = 0;
  for (const first of jobs)
    for (const second of jobs)
      if (first !== second) {
        let g = createFreeVillage(1, '산들', '봄이', outfit('vet'), 100);
        g.village.coins = 5000;
        const order = [first, second, ...jobs.filter((x) => x !== first && x !== second)];
        for (const [i, j] of order.entries()) {
          const r = buildShopOnPlot(g, 'p' + (i + 1), j, undefined, { name: '주민' + i, appearance: outfit(j) }, 150 + i);
          expect(r.ok).toBe(true);
          g = r.data;
          if (i !== 1 && i !== 6) continue;
          n++;
          await saveGame(db, g);
          const read = (await loadGame(db, 1))!;
          const tag = first + '-' + second + '-' + (i + 1);
          if (homeJobIdOf(read) !== first) misses.push(tag + '->' + homeJobIdOf(read));
          const re = await importBackupText(db, await exportBackupText(db, 1), 2);
          if (!re.data) bad.push(tag + JSON.stringify(re.errors));
          else {
            if (homeJobIdOf(re.data) !== first) fails.push(tag + '->' + homeJobIdOf(re.data));
            if (protagonistOf(re.data)?.name !== '봄이' || checkInvariants(re.data).length > 0) bad.push(tag + JSON.stringify(checkInvariants(re.data)));
          }
          await deleteSlot(db, 2);
          await deleteSlot(db, 1);
        }
      }
  console.log({ n, misses: misses.length, pairs: misses.filter((x) => x.includes('-2->')).length, example: misses.slice(-4), fails: fails.length, bad: bad.length, errors: bad.slice(0, 3) });
  expect([misses.length, fails.length, bad.length]).toEqual([0, 0, 0]);
}, 90000);
