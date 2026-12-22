import { ActivityScreen } from './ActivityScreen';
import { METRIC_PAGES } from './checkinModel';
import { MealScreen } from './MealScreen';
import { MedicationScreen } from './MedicationScreen';
import { MetricScreen } from './MetricScreen';

const OTHER_PAGES = {
  'Kepatuhan Obat': MedicationScreen,
  'Foto Makanan': MealScreen,
  'Foto Aktifitas': ActivityScreen,
};

export const isCheckinPage = (title: string) => title in METRIC_PAGES || title in OTHER_PAGES;

/** Layar submenu Check-in Medis / Lifestyle menurut judul menunya. */
export function CheckinPage(props: { title: string; token: string; onBack: () => void }) {
  const Screen = OTHER_PAGES[props.title as keyof typeof OTHER_PAGES] ?? MetricScreen;
  return <Screen {...props} />;
}
