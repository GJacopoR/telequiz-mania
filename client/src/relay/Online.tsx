import { Diagnostics } from './Diagnostics';
import { NoticeScreen } from './NoticeScreen';

// What the online host adds on top of every page.
export default function Online() {
  return (
    <>
      <NoticeScreen />
      {import.meta.env.VITE_RELAY_ENV === 'staging' && <Diagnostics />}
    </>
  );
}
