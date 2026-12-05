export class Queue {
  #head = null;
  #tail = null;
  #length = 0;

  enqueue(value) {
    const node = { value, next: null };
    if (this.#tail === null) {
      this.#head = node;
    } else {
      this.#tail.next = node;
    }
    this.#tail = node;
    this.#length += 1;
  }

  dequeue() {
    if (this.#head === null) {
      return undefined;
    }

    const node = this.#head;
    this.#head = node.next;
    if (this.#head === null) {
      this.#tail = null;
    }
    this.#length -= 1;
    return node.value;
  }

  peek() {
    return this.#head?.value;
  }

  get size() {
    return this.#length;
  }
}
