import { InteractionScreen } from './InteractionScreen';
import { ReportScreen } from './ReportScreen';

const PAGES = {
  'Raport Singkat': ReportScreen,
  'Interaksi Medis': InteractionScreen,
};

export const isMedicalPage = (title: string) => title in PAGES;

/** Layar submenu Pantauan EpicSehat menurut judul menunya. */
export function MedicalPage(props: { title: string; token: string; onBack: () => void }) {
  const Screen = PAGES[props.title as keyof typeof PAGES];
  return <Screen token={props.token} onBack={props.onBack} />;
}
