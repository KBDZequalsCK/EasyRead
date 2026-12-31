export class SimpleLruCache<K, V> {
  private capacity: number;
  private values: Map<K, V> = new Map<K, V>();
  private order: K[] = [];

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
  }

  get(key: K): V | undefined {
    if (!this.values.has(key)) {
      return undefined;
    }
    const value = this.values.get(key);
    this.touch(key);
    return value;
  }

  has(key: K): boolean {
    return this.values.has(key);
  }

  set(key: K, value: V): void {
    if (this.values.has(key)) {
      this.values.set(key, value);
      this.touch(key);
      return;
    }
    while (this.values.size >= this.capacity && this.order.length > 0) {
      const oldest = this.order.shift();
      if (oldest !== undefined) {
        this.values.delete(oldest);
      }
    }
    this.values.set(key, value);
    this.order.push(key);
  }

  clear(): void {
    this.values.clear();
    this.order = [];
  }

  size(): number {
    return this.values.size;
  }

  private touch(key: K): void {
    const index = this.order.indexOf(key);
    if (index >= 0) {
      this.order.splice(index, 1);
    }
    this.order.push(key);
  }
}
