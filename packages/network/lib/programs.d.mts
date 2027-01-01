export function build(options?: { folder?: string; say?: (name: string) => void }): Record<string, string>;
export function isBuilt(folder?: string): boolean;
export function programsFolder(): string;
