export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
export const bad = (m: string, data?: Record<string, unknown>) => new ApiError(400, m, data);
export const missing = (m = "العنصر غير موجود") => new ApiError(404, m);
export const forbidden = (m = "ما عندك صلاحية لهذا الإجراء") => new ApiError(403, m);
