import { useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, CoinPill } from './common';
import { ITEM_CATALOG, type DockTab } from '../data/catalog';
import type { ItemDefinition } from '../domain/types';
import { itemThumbUrl, themeSwatchUrl } from '../render/items';
import { Icon, tabIcon } from './Icon';
import { sound } from '../audio/sound';
import { josa } from '../domain/josa';

const thumbCache = new Map<string, string>();
function thumbFor(item: ItemDefinition): string {
  let url = thumbCache.get(item.id);
  if (!url) {
    url = item.category === 'wallpaper' || item.category === 'floor' ? themeSwatchUrl(item.id) : itemThumbUrl(item.id);
    thumbCache.set(item.id, url);
  }
  return url;
}

const FILTERS: Array<{ id: 'all' | DockTab; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'equipment', label: '설비' },
  { id: 'furniture', label: '가구' },
  { id: 'decor', label: '소품' },
  { id: 'plant', label: '꽃' },
  { id: 'theme', label: '벽지·바닥' },
];

function matchesFilter(item: ItemDefinition, f: 'all' | DockTab): boolean {
  if (f === 'all') return true;
  if (f === 'equipment') return item.category === 'equipment';
  if (f === 'furniture') return item.category === 'furniture' || item.category === 'rug';
  if (f === 'decor') return item.category === 'decor';
  if (f === 'plant') return item.category === 'plant';
  return item.category === 'wallpaper' || item.category === 'floor';
}

export default function ShopModal() {
  const data = useGame((s) => s.data);
  const closeModal = useGame((s) => s.closeModal);
  const unlockItem = useGame((s) => s.unlockItem);
  const setToast = useGame((s) => s.setToast);
  const [filter, setFilter] = useState<'all' | DockTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const unlocked = useMemo(() => new Set(data?.itemUnlocks.map((u) => u.itemId) ?? []), [data]);
  if (!data) return null;

  const shopItems = ITEM_CATALOG.filter((i) => i.unlockRule === 'shop' && matchesFilter(i, filter));
  const unlockedCount = ITEM_CATALOG.filter((i) => i.unlockRule === 'shop' && unlocked.has(i.id)).length;
  const totalShop = ITEM_CATALOG.filter((i) => i.unlockRule === 'shop').length;

  const buy = async (item: ItemDefinition) => {
    if (busyId) return;
    setBusyId(item.id);
    const res = await unlockItem(item.id);
    setBusyId(null);
    if (res.ok) {
      sound.play('unlock');
      setToast(`${item.name}${josa(item.name, '을/를')} 열었어요! 이제 어디에든 놓을 수 있어요.`, 'check', 'good');
    } else if (res.reason === 'insufficient_coins') {
      sound.play('softError');
      setToast('코인이 조금 모자라요! 주문을 완성하면 코인을 받아요.', 'info', 'soft');
    } else if (res.reason === 'already_unlocked') {
      setToast('이미 열린 가구예요!', 'check', 'info');
    }
  };

  return (
    <Modal title="가구 상점" icon="shop" onClose={closeModal} className="shop-card" testId="shop-modal">
      <div className="shop-head">
        <div className="shop-balance">
          <span>내 코인</span>
          <CoinPill coins={data.village.coins} />
        </div>
        <div className="shop-progress">
          <Icon name="gift" size={14} /> 연 가구 {unlockedCount} / {totalShop}
        </div>
      </div>
      <p className="shop-note">한 번 열면 이 마을 어디에든, 몇 개든 마음껏 놓을 수 있어요!</p>
      <div className="chip-row shop-filters" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            className={`chip sm ${filter === f.id ? 'on' : ''}`}
            data-testid={`shop-filter-${f.id}`}
            onClick={() => {
              sound.play('tap');
              setFilter(f.id);
            }}
          >
            <Icon name={f.id === 'all' ? 'stars' : tabIcon(f.id)} size={14} /> {f.label}
          </button>
        ))}
      </div>
      <div className="shop-grid" data-testid="shop-grid">
        {shopItems.map((item) => {
          const has = unlocked.has(item.id);
          const can = data.village.coins >= item.cost;
          return (
            <div key={item.id} className={`shop-item ${has ? 'owned' : ''}`} data-testid={`shop-item-${item.id}`}>
              <div className="shop-thumb">
                <img src={thumbFor(item)} alt="" draggable={false} />
              </div>
              <div className="shop-name">{item.name}</div>
              <div className="shop-desc">{item.description}</div>
              {has ? (
                <span className="shop-owned" data-testid={`shop-owned-${item.id}`}>
                  <Icon name="check" size={14} /> 열림
                </span>
              ) : (
                <button
                  className={`btn btn-sm ${can ? 'btn-wood' : 'btn-ghost'} shop-buy`}
                  data-testid={`shop-buy-${item.id}`}
                  disabled={busyId === item.id}
                  onClick={() => void buy(item)}
                >
                  <Icon name="coin" size={13} /> {item.cost} 열기
                </button>
              )}
            </div>
          );
        })}
      </div>
      {shopItems.length === 0 && <p className="shop-empty">이 종류의 가구는 모두 열었어요!</p>}
    </Modal>
  );
}
