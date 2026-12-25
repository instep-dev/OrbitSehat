// Program Wellness EpicSehat (api/v1/portal/*), endpoint yang juga dipakai Portal Pasien.
import { request } from './client';

export type ProgramStatus = 'DRAFT' | 'ACTIVE' | 'VERIFYING' | 'FINALIZED';

export interface ProgramInfo {
  name: string;
  sponsorName: string;
  status: ProgramStatus;
  startDate: string;
  endDate: string;
}

export interface Participation {
  status: 'INVITED' | 'ACTIVE' | 'WITHDRAWN' | 'DISQUALIFIED';
  teamName: string;
  displayName: string;
  nickname: string | null;
  program: ProgramInfo;
  consent: { version: string; points: string[] };
}

export interface Position {
  points: number;
  individualRank: number | null;
  individualCount: number;
  teamRank: number | null;
  teamCount: number;
}

export interface Challenge {
  title: string;
  unit: string;
  bonusPoints: number;
  current: number;
  target: number;
  percent: number;
  achieved: boolean;
  eligible: boolean;
}

export interface Summary {
  program: ProgramInfo;
  teamName: string;
  displayName: string;
  today: { points: number; fullTeamBonus: number; maxPoints: number | null; breakdown: Record<string, number>; components?: string[] | null };
  week: Position;
  total: Position;
  streak: number;
  clearanceStatus: 'CLEARED' | 'NEEDS_CLEARANCE';
  badges: { code: string; label: string; description: string }[];
  challenge: Challenge | null;
}

export interface Journey {
  name: string;
  distanceKm: number;
  totalKm: number;
  nextCity: { name: string; remainingKm: number } | null;
}

export type BoardKind = 'team' | 'individual';
export type BoardPeriod = 'week' | 'all' | 'season' | 'improved';

export interface BoardRow {
  rank: number | null;
  teamName: string;
  displayName?: string;
  points?: number;
  score?: number;
  streak?: number;
  isMe?: boolean;
  isMyTeam?: boolean;
}

export interface Board {
  period: { from: string; to: string };
  rows: BoardRow[];
}

function call<T>(token: string, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  return request<T>(`api/v1/portal/${path}`, { method, token, body }, fetch);
}

export const getProgram = async (token: string) =>
  (await call<{ participation: Participation | null }>(token, 'GET', 'wellness/program')).participation;

export const joinProgram = (token: string) => call<unknown>(token, 'POST', 'wellness/consent', { agreed: true });

export const leaveProgram = (token: string) => call<unknown>(token, 'POST', 'wellness/withdraw');

export const saveNickname = (token: string, nickname: string) => call<unknown>(token, 'PATCH', 'profile', { nickname });

export const getSummary = async (token: string) =>
  (await call<{ summary: Summary | null }>(token, 'GET', 'wellness/me')).summary;

export const getJourney = (token: string) => call<Journey>(token, 'GET', 'wellness/journey');

export const getBoard = (token: string, board: BoardKind, period: BoardPeriod) =>
  call<Board>(token, 'GET', `wellness/leaderboard?board=${board}&period=${period}`);
