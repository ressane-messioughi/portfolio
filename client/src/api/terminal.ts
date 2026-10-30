import { apiFetch } from "@/lib/api";
import type { ItemsResponse, TerminalCommand, TerminalCommandInput } from "./types";

export const TERMINAL_COMMANDS_PATH = "/api/terminal/commands";

export function createTerminalCommand(input: TerminalCommandInput): Promise<TerminalCommand> {
  return apiFetch<TerminalCommand>(TERMINAL_COMMANDS_PATH, { method: "POST", body: input });
}

/** PATCH partiel ; `action` est toujours remplacée entièrement (API §6 quater). */
export function updateTerminalCommand(id: number, patch: Partial<TerminalCommandInput>): Promise<TerminalCommand> {
  return apiFetch<TerminalCommand>(`${TERMINAL_COMMANDS_PATH}/${id}`, { method: "PATCH", body: patch });
}

export function deleteTerminalCommand(id: number): Promise<void> {
  return apiFetch<void>(`${TERMINAL_COMMANDS_PATH}/${id}`, { method: "DELETE" });
}

export function reorderTerminalCommands(ids: number[]): Promise<ItemsResponse<TerminalCommand>> {
  return apiFetch<ItemsResponse<TerminalCommand>>(`${TERMINAL_COMMANDS_PATH}/order`, { method: "PUT", body: { ids } });
}
