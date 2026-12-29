/**
 * vlist.js — 长列表「窗口化」渲染（变量表 / 变量监控 / 控件清单共用）
 *
 * 为什么需要：变量能到上万个，一次把 1 万行 DOM 建出来要 9 秒（实测），
 * 之后每敲一个字符再重建一次 → 完全没法用。这里只渲染**可视区那几十行**，
 * 上下各放一块撑高的占位，滚动时按 scrollTop 换窗口 —— 列表长度从几十到几万开销基本一样。
 *
 * 用法：
 *   const vl = createVList({
 *     scroller,                    // 滚动容器（.panel-body 之类）
 *     host,                        // 行挂在哪（tbody 或某个 div）
 *     rowH: 28,                    // 行高估值；fixedRowHeight 时须与样式相同
 *     makePad: h => 占位元素,       // 表格给 <tr>，div 列表给 <div>
 *     renderRow: (item, i) => element,
 *     keyOf: item => string,       // 用来在重绘后找回「正在编辑的那一行」
 *   });
 *   vl.setItems(list);             // 换数据（内部会重算窗口）
 *   vl.refresh();                  // 数据没换、但行内容要重画（重绘当前窗口）
 *   vl.scrollToKey('变量名');        // 滚到某一项（变量表"新建变量后跳到它"用）
 *   vl.destroy();
 *
 * 两个坑（都踩过）：
 *   · 行高必须固定：滚动位置 = 行号 × 行高，行高一变窗口就会跳；
 *   · 固定行高的列表滚动时保留重叠的行，只更新进出窗口的部分。数据变动时重新渲染。
 */
const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));
const cancelRaf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id));

export function createVList({ scroller, host, rowH = 28, buffer = 5, makePad, renderRow, keyOf, minForWindow = 200, fixedRowHeight = false }) {
  let items = [];
  let measured = rowH;
  let start = 0;
  let end = 0;
  let frame = null;
  let renderedRows = new Map();
  let rowsDirty = true;

  const focusedIndex = () => {
    const el = document.activeElement;
    if (!el || !host.contains(el)) return -1;
    const key = el.closest('[data-vrow]')?.dataset.vrow;
    return key ? items.findIndex(it => keyOf(it) === key) : -1;
  };

  /** host 在滚动内容里的纵向位置（host 上方还有筛选框之类的东西） */
  function hostTop() {
    const r = host.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    return r.top - s.top + scroller.scrollTop;
  }

  function windowRange(overscan = buffer) {
    const top = Math.max(0, scroller.scrollTop - hostTop());
    const viewH = scroller.clientHeight;
    let i0 = Math.min(items.length, Math.max(0, Math.floor(top / measured) - overscan));
    let i1 = Math.min(items.length, Math.ceil((top + viewH) / measured) + overscan);
    const idx = fixedRowHeight ? -1 : focusedIndex();
    if (idx >= 0) { i0 = Math.min(i0, idx); i1 = Math.max(i1, idx + 1); }
    return [i0, Math.max(i1, i0)];
  }

  function paint() {
    if (frame !== null) {
      cancelRaf(frame);
      frame = null;
    }
    const reuse = fixedRowHeight && !rowsDirty;
    if (items.length <= minForWindow) {
      start = 0; end = items.length;
    } else {
      [start, end] = windowRange();
    }
    const rows = new Map();
    const nodes = [];
    let nextIndex = 0;
    const addRow = (index) => {
      if (index > nextIndex) nodes.push(makePad((index - nextIndex) * measured));
      const existing = reuse ? renderedRows.get(index) : null;
      const el = existing || renderRow(items[index], index);
      if (!existing) el.dataset.vrow = keyOf(items[index]);
      rows.set(index, el);
      nodes.push(el);
      nextIndex = index + 1;
    };
    // 焦点移出可视区时保留那一行，用占位跨过中间的空档。
    const pinned = fixedRowHeight ? focusedIndex() : -1;
    if (pinned >= 0 && pinned < start) addRow(pinned);
    for (let i = start; i < end; i++) addRow(i);
    if (pinned >= 0 && pinned >= end) addRow(pinned);
    if (nextIndex < items.length) nodes.push(makePad((items.length - nextIndex) * measured));
    if (reuse) {
      // 保留窗口重叠处的节点和焦点，让 WebView2 只重排进出窗口的行。
      const keep = new Set(rows.values());
      for (const child of [...host.children]) {
        if (!keep.has(child)) child.remove();
      }
      let cursor = host.firstElementChild;
      for (const node of nodes) {
        if (node === cursor) cursor = cursor.nextElementSibling;
        else host.insertBefore(node, cursor);
      }
    } else {
      const fragment = document.createDocumentFragment();
      nodes.forEach(node => fragment.appendChild(node));
      host.replaceChildren(fragment);
    }
    renderedRows = rows;
    rowsDirty = false;
    const firstRow = rows.get(start);
    if (!fixedRowHeight && items.length > minForWindow && firstRow) {
      const h = firstRow.getBoundingClientRect().height;
      if (h > 4 && Math.abs(h - measured) > 0.5) {
        measured = h;
        schedule();
      }
    }
  }

  function schedule() {
    if (frame !== null) return;
    frame = raf(() => {
      frame = null;
      paint();
    });
  }

  const onScroll = () => {
    if (items.length <= minForWindow) return;
    const overscan = fixedRowHeight ? Math.floor(buffer / 2) : buffer;
    const [i0, i1] = windowRange(overscan);
    // 固定行高列表还有一半缓冲时沿用当前窗口，避免每滑过一行都调整。
    if (i0 >= start && i1 <= end) return;
    schedule();
  };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', schedule);

  // 面板切到别的页签时是 display:none —— 那时量出来的高度是 0，窗口会算成「只有头几行」，
  // 监听可视区尺寸。占位行随滚动换窗口时，列表自身的高度变化不应触发再次重绘。
  let lastH = -1;
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
    const h = entries[0].contentRect.height;
    if (Math.abs(h - lastH) < 0.5) return;
    lastH = h;
    schedule();
  }) : null;
  try { ro?.observe(scroller); } catch (e) { /* 老浏览器没有就算了，不影响滚动换窗口 */ }

  return {
    setItems(list) { items = list || []; rowsDirty = true; schedule(); },
    refresh() { rowsDirty = true; schedule(); },
    /**
     * **滚到某一项**（变量表"新建变量后跳到它"要用）：滚到它大致居中，并立刻把窗口换过去。
     * ⚠ 只对**已经渲染出来**的项生效（找不到返回 false）；面板不可见时（display:none）量出来
     *   的高度全是 0，算不出位置 —— 调用方先判一下面板是不是显示着（见 varsPanel 的 jumpToVar）。
     * ⚠ 要**算两次**：列表刚从短变长（新建变量 / 清掉搜索词）时，内容还没重新布局，
     *   浏览器会把 scrollTop 夹回"旧内容高度"那个最大值 —— 第一次设完再画一遍占位块，
     *   第二次才算得准（读 scrollTop 顺便强制一次布局）。
     */
    scrollToKey(key) {
      const idx = items.findIndex(it => keyOf(it) === key);
      if (idx < 0) return false;
      const want = () => Math.max(0, hostTop() + idx * measured - Math.max(0, (scroller.clientHeight - measured) / 2));
      scroller.scrollTop = want();
      paint();                       // 别等 scroll 事件（它是异步的），当场把新窗口画出来
      const again = want();
      if (Math.abs(scroller.scrollTop - again) > 1) { scroller.scrollTop = again; paint(); }
      return true;
    },
    get count() { return items.length; },
    get window() { return [start, end]; },
    destroy() {
      if (frame !== null) cancelRaf(frame);
      frame = null;
      scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', schedule);
      try { ro?.disconnect(); } catch (e) { /* ignore */ }
      host.innerHTML = '';
      renderedRows.clear();
    },
  };
}
