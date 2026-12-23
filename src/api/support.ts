// Menu "Bantuan Teknis": laporan ke tim klinik, dikelola di Support Center EpicSehat.
import * as Application from 'expo-application';

import { request } from './client';

export type SupportCategory = 'BUG' | 'COMPLAINT' | 'SUGGESTION' | 'QUESTION' | 'OTHER';

export interface SupportTicket {
  id: string;
  number: number;
  category: SupportCategory;
  /** OPEN | IN_PROGRESS | WAITING_USER | RESOLVED | CLOSED */
  status: string;
  subject: string;
  /** Ada balasan klinik yang belum dibuka. */
  unread: boolean;
  createdAt: string;
  lastMessageAt: string;
}

export interface SupportTicketThread extends SupportTicket {
  messages: { id: string; fromMe: boolean; body: string; createdAt: string }[];
}

export interface NewSupportTicket {
  category: SupportCategory;
  subject: string;
  message: string;
  appVersion?: string;
  deviceInfo?: string;
}

const call = <T>(token: string, method: 'GET' | 'POST', path = '', body?: unknown) =>
  request<T>(
    `api/v1/app/support-tickets${path}`,
    { method, token, body, headers: { 'X-App-Id': Application.applicationId ?? '' } },
    fetch,
  );

export const getSupportTickets = async (token: string) => (await call<{ tickets: SupportTicket[] }>(token, 'GET')).tickets;

export const createSupportTicket = (token: string, input: NewSupportTicket) => call<SupportTicketThread>(token, 'POST', '', input);

export const getSupportTicket = (token: string, id: string) =>
  call<SupportTicketThread>(token, 'GET', `/${encodeURIComponent(id)}`);

export const replySupportTicket = (token: string, id: string, message: string) =>
  call<SupportTicketThread>(token, 'POST', `/${encodeURIComponent(id)}/messages`, { message });
