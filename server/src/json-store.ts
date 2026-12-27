// Where a piece of saved data lives: a file on the PC, something else in a browser.
export interface JsonStore {
  // Shown in warnings.
  readonly name: string;
  // Undefined if nothing was saved. Throws if it cannot be read.
  read(): unknown;
  write(value: unknown): void;
  remove(): void;
}
