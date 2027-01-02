import { it, expect } from 'vitest';
import { createFreeVillage, buildShopOnPlot } from '../src/domain/logic';
import { defaultAppearanceForJob as outfit } from '../src/domain/jobOutfit';
import { GROWABLE_JOB_IDS } from '../src/data/jobs';
import { ensureVillageEventsLegacy, availableQuestsOf, reportEventQuest, acceptEventQuest,
  advanceEventsForWork, inviteGuestToday, eventsStateOf, unlockedGuestsOf } from '../src/domain/villageEvents';

it.each(GROWABLE_JOB_IDS)('%s 가게의 진행 중·보고 대기 부탁을 새 초대가 덮어쓰지 않는다', (job) => {
  const start = createFreeVillage(1, '별', '하늘', outfit(job));
  const shop = buildShopOnPlot(start, 'p1', job, undefined, {name: '단비', appearance: outfit(job)});
  let d = ensureVillageEventsLegacy(shop.data).data;
  const guests = availableQuestsOf(d).filter(e => e.scope === 'surprise');
  expect(guests).toHaveLength(2);
  const third = unlockedGuestsOf(eventsStateOf(d.village)).find(g => !guests.some(e => e.guestId === g.id))!;
  const invite = () => inviteGuestToday(d, {guestId: third.id});
  d = acceptEventQuest(d, guests[0].eventId).data;
  const partial = invite();
  expect(partial.ok).toBe(true);
  expect(partial.data.village.villageEvents?.events.find(e => e.eventId === guests[0].eventId)?.status).toBe('active');
  d = acceptEventQuest(d, guests[1].eventId).data;
  expect(invite().ok).toBe(false);
  d = advanceEventsForWork(d, {id:'w1', title:'첫 작품', jobId:job}).data;
  const blocked = invite();
  expect(blocked.ok).toBe(false);
  expect(blocked.data).toEqual(d);
  const report = reportEventQuest(blocked.data, guests[0].eventId);
  expect(report.completion?.rewardCoins).toBe(15);
  d = report.data;
  expect(reportEventQuest(d, guests[0].eventId).ok).toBe(false);
  expect(invite().ok).toBe(true);
});
