import { apiDownload } from "@/lib/api";

/** Registre des traitements (API v1.10 §6 terdecies), admin. */
export const PRIVACY_REGISTER_PATH = "/api/privacy/register";
export const downloadRegisterCsv = () => apiDownload(`${PRIVACY_REGISTER_PATH}.csv`);
