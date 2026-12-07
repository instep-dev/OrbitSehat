import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseGoals, type Goals } from '../domain/goalsRules';

export * from '../domain/goalsRules';

const GOALS_KEY = 'orbitsehat_goals';

export async function loadGoals(): Promise<Goals> {
  try {
    const raw = await AsyncStorage.getItem(GOALS_KEY);
    return raw ? parseGoals(JSON.parse(raw)) : parseGoals(null);
  } catch {
    return parseGoals(null);
  }
}

export async function saveGoals(goals: Goals): Promise<void> {
  await AsyncStorage.setItem(GOALS_KEY, JSON.stringify(parseGoals(goals)));
}
