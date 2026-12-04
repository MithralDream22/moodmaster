import { StoreConsumer } from '@/components/store-consumer';
import { SharedModal } from '@/components/modals/shared';
import { SoundSearch } from '@/components/sound-search/sound-search';
import { SnackbarProvider } from '@/contexts/snackbar';
import { MediaControls } from '@/components/media-controls';
import { AudioEngine } from '@/components/engine/audio-engine';
import { Shell } from '@/components/shell/shell';

export function App() {
  return (
    <SnackbarProvider>
      <StoreConsumer>
        <MediaControls />
        <AudioEngine />
        <Shell />
        <SharedModal />
        <SoundSearch />
      </StoreConsumer>
    </SnackbarProvider>
  );
}
