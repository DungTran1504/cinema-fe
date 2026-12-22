/** jsdom không có ResizeObserver. Bản giả cho spec: `resize` báo chiều cao mới của phần tử đang theo dõi. */
export class FakeResizeObserver implements ResizeObserver {
  static all: FakeResizeObserver[] = [];
  private readonly targets = new Set<Element>();

  static install(): void {
    FakeResizeObserver.all = [];
    globalThis.ResizeObserver = FakeResizeObserver;
  }

  static resize(el: Element, height: number): void {
    for (const o of FakeResizeObserver.all.filter((x) => x.targets.has(el)))
      o.callback([{ target: el, contentRect: { height } } as unknown as ResizeObserverEntry], o);
  }

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.all.push(this);
  }

  observe(el: Element): void {
    this.targets.add(el);
  }

  unobserve(el: Element): void {
    this.targets.delete(el);
  }

  disconnect(): void {
    this.targets.clear();
  }
}
