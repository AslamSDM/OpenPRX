declare module "pdf-parse" {
  interface PdfParseResult {
    numpages: number;
    numrender: number;
    info: Record<string, unknown>;
    metadata: Record<string, unknown> | null;
    text: string;
    version: string;
  }
  interface PdfParseOptions {
    max?: number;
    version?: string;
  }
  function pdfParse(
    dataBuffer: Buffer | ArrayBuffer,
    options?: PdfParseOptions
  ): Promise<PdfParseResult>;
  export = pdfParse;
}
