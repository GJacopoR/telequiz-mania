import { jsonFile } from './json-file';
import { FlaggedItems } from './flagged-items';

// Kept in a file, or only in memory without a path.
export class Blacklist extends FlaggedItems {
  constructor(path?: string) {
    super(path ? jsonFile(path) : undefined);
  }
}
