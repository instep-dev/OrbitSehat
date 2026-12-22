import { AboutProgramScreen } from './AboutProgramScreen';
import { LeaderboardScreen } from './LeaderboardScreen';
import { ScoreScreen } from './ScoreScreen';

const PAGES = {
  'Tentang Program': AboutProgramScreen,
  'Score Personal': ScoreScreen,
  Leaderboard: LeaderboardScreen,
};

export const isWellnessPage = (title: string) => title in PAGES;

/** Layar submenu Wellness & Health Program menurut judul menunya. */
export function WellnessPage(props: { title: string; token: string; onBack: () => void }) {
  const Screen = PAGES[props.title as keyof typeof PAGES];
  return <Screen token={props.token} onBack={props.onBack} />;
}
