import { createContext, useContext } from 'react';
import type { Integration, IntegrationType } from './api.ts';

export type AppCtx = {
  integrations: Integration[];
  meta: IntegrationType[];
  reloadIntegrations: () => Promise<void>;
  openIntegrations: (type?: string) => void;
  // Alle links van het dashboard; de plattegrond zoekt er het logo en adres van een container in op.
  links?: { name: string; href: string; icon?: string }[];
};

export const AppContext = createContext<AppCtx>({
  integrations: [], meta: [], reloadIntegrations: async () => {}, openIntegrations: () => {},
});

export const useApp = () => useContext(AppContext);
