import { jsonFile } from './json-file';
import { PlayedItems } from './played-items';

// Kept in a file, or only in memory without a path.
export class History extends PlayedItems {
  constructor(path?: string) {
    super(path ? jsonFile(path) : undefined);
  }
}
