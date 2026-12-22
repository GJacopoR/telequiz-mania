import { jsonFile } from './json-file';
import { RoomStore } from './room-store';

export type { RoomSnapshot } from './room-store';

export class SavedRoom extends RoomStore {
  constructor(path: string) {
    super(jsonFile(path));
  }
}
