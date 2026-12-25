// Web build's replacement for `import-statement.tsx` — importing reads a file into the phone's database, which does
// not exist on web, so this shows the "Android only" notice instead (same pattern as `data.web.tsx`).
import { SafeAreaView } from 'react-native-safe-area-context';

import { AndroidOnlyNotice } from '@/ui/android-only-notice';

export default function ImportStatementWebScreen() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <AndroidOnlyNotice />
    </SafeAreaView>
  );
}
