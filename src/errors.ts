export class LazadaApiError extends Error {
  readonly statusCode: number;
  readonly apiStatus?: string;
  readonly responseBody?: unknown;

  constructor(
    message: string,
    statusCode: number,
    apiStatus?: string,
    responseBody?: unknown
  ) {
    super(message);
    this.name = "LazadaApiError";
    this.statusCode = statusCode;
    this.apiStatus = apiStatus;
    this.responseBody = responseBody;
  }
}
