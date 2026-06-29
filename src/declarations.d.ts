declare module "react-markdown" {
  import { ComponentType, ReactNode } from "react";
  interface Props {
    children: string;
    remarkPlugins?: any[];
    rehypePlugins?: any[];
    components?: Record<string, ComponentType<any>>;
  }
  const RM: ComponentType<Props>;
  export default RM;
}

declare module "remark-gfm" {
  const plugin: any;
  export default plugin;
}

declare module "rehype-highlight" {
  const plugin: any;
  export default plugin;
}

declare module "pdfjs-dist" {
  export interface TextContent {
    items: { str: string }[];
  }
  export interface PDFPageProxy {
    getTextContent(): Promise<TextContent>;
  }
  export interface PDFDocumentProxy {
    numPages: number;
    getPage(n: number): Promise<PDFPageProxy>;
  }
  export function getDocument(data: { data: ArrayBuffer }): { promise: Promise<PDFDocumentProxy> };
  export const GlobalWorkerOptions: { workerSrc: string };
}

declare module "pdfjs-dist/build/pdf.worker.min.mjs?url" {
  const url: string;
  export default url;
}

declare module "@tauri-apps/plugin-opener" {
  export function openUrl(url: string): Promise<void>;
}

declare module "react-dom/client" {
  import { ReactNode } from "react";
  interface Root {
    render(node: ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: Element | null): Root;
}
