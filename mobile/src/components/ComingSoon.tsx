// Placeholder for a Kidili section whose stage is not built yet (Plan K1.3): Shops on Home until K6b.
// Drawn like any other empty screen (Design Brief §16.14), so it reads as "almost ready", not broken.
import { useTranslation } from 'react-i18next';
import { type DoodleName } from './Doodle';
import { EmptyState } from './EmptyState';

export function ComingSoon({ doodle, body }: { doodle: DoodleName; body: string }) {
  const { t } = useTranslation();
  return <EmptyState doodle={doodle} tone="primary" title={t('soon.title')} body={body} />;
}
