"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface MyDataSettings {
  enabled: boolean;
  cashboxId: string | null;
  hasToken: boolean;
  tokenHint: string | null;
  providerUrl: string | null;
  effectiveProviderUrl: string;
  queueId: string | null;
  vatNumber: string | null;
  sandbox: boolean;
}

export interface MyDataTestResult {
  reachable: boolean;
  sandbox: boolean;
  usingDbSettings: boolean;
  error?: string;
}

export type MyDataSettingsUpdate = {
  enabled: boolean;
  cashboxId: string;
  accessToken: string;
  providerUrl?: string | null;
  queueId?: string | null;
  vatNumber?: string | null;
};

const q = (branchId: string) => `branchId=${encodeURIComponent(branchId)}`;

export function useMyDataSettings(branchId: string | null) {
  return useQuery({
    queryKey: ["mydata", "settings", branchId],
    queryFn: () => api.get<MyDataSettings>(`/mydata/settings?${q(branchId!)}`),
    enabled: !!branchId,
  });
}

export function useMyDataActions(branchId: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["mydata"] });
  return {
    save: useMutation({
      mutationFn: (dto: MyDataSettingsUpdate) =>
        api.put<MyDataSettings>(`/mydata/settings?${q(branchId)}`, dto),
      onSuccess: refresh,
    }),
    test: useMutation({
      mutationFn: () => api.post<MyDataTestResult>(`/mydata/test?${q(branchId)}`),
    }),
  };
}
