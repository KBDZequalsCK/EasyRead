/**
 * Minimal IDataSource for LazyForEach. Types are global ArkUI interfaces, so
 * this file has no runtime framework import and can be unit-tested in Node.
 */
export class ArrayListDataSource<T> implements IDataSource {
  private items: T[] = [];
  private listeners: DataChangeListener[] = [];

  totalCount(): number {
    return this.items.length;
  }

  getData(index: number): T {
    return this.items[index];
  }

  registerDataChangeListener(listener: DataChangeListener): void {
    if (this.listeners.indexOf(listener) < 0) {
      this.listeners.push(listener);
    }
  }

  unregisterDataChangeListener(listener: DataChangeListener): void {
    const index = this.listeners.indexOf(listener);
    if (index >= 0) {
      this.listeners.splice(index, 1);
    }
  }

  /** Structural changes (filter, sort, add/remove, TOC fold) reload data with stable keys. */
  setItems(next: T[]): void {
    this.items = next.slice();
    const snapshot = this.listeners.slice();
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i].onDataReloaded();
    }
  }

  /** Single-row updates keep the stable key and notify only that index. */
  updateAt(index: number, item: T): void {
    if (index < 0 || index >= this.items.length) {
      return;
    }
    this.items[index] = item;
    this.notifyChange(index);
  }

  private notifyChange(index: number): void {
    const snapshot = this.listeners.slice();
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i].onDataChange(index);
    }
  }

}
